/**
 * Wakes a bot that signs up for events over the connector, the way ChatGPT does (MCP Events, webhook delivery only).
 * The bot gives an address and a secret. This app proves the address answers, then sends it one signed note when work
 * arrives. The note only says how much is waiting, so the work itself still comes from get_work.
 */
import { type McpServer, ProtocolError, type ServerExtension } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Center } from "./center.ts";

type Row = Record<string, any>;
type Sql = (q: string, ...a: unknown[]) => Row[];
export const WORK = "work.waiting";
const HOUR = 36e5, MINUTE = 6e4, LONGEST = 30 * 24 * HOUR, USUAL = 7 * 24 * HOUR, SHORTEST = 10 * MINUTE;
/** An hour and a little, because the two clocks may differ. */
const WINDOW = HOUR + MINUTE;
/** One note is enough until the bot collects, unless it went missing. After this many it is left alone, because each one costs the bot a run. */
const AGAIN = 20 * MINUTE, MOST = 3;

const EVENT = {
  name: WORK, delivery: ["webhook"],
  description: "Work is waiting for you in Control Center: a job that is due, an answer from the owner, a schedule change, a message or an urgent task. Collect it with get_work.",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  payloadSchema: { type: "object", properties: { pending: { type: "integer", description: "How many things are waiting" } }, required: ["pending"], additionalProperties: false },
};
/** What goes back to the bot when it can't be signed up. Plain data, because errors lose their type on the way out of the database. */
export type No = { code: number; error: string; reason?: string };
const BAD = -32602, CALLBACK = -32015;

const Params = z.looseObject({ name: z.string(), arguments: z.record(z.string(), z.unknown()).nullish(), delivery: z.looseObject({ mode: z.string().optional(), url: z.string(), secret: z.string().optional() }), ttlMs: z.number().nullish() });
export const events = (center: DurableObjectStub<Center>, bot: string): ServerExtension => ({
  id: "io.modelcontextprotocol/events",
  setup({ mcp, setRequestHandler }) {
    // ChatGPT looks for the draft's own capability, which the library doesn't know yet.
    (mcp as McpServer).server.registerCapabilities({ events: {} } as object);
    const given = <T extends object>(r: T | No): T => { if ("error" in r) throw new ProtocolError(r.code, r.error, r.reason && { reason: r.reason }); return r as T; };
    setRequestHandler("events/list", { params: z.looseObject({}) }, async () => ({ events: [EVENT] }) as any);
    setRequestHandler("events/subscribe", { params: Params }, async (p) => given(await center.subscribe(bot, { name: p.name, args: p.arguments ?? {}, url: p.delivery.url, mode: p.delivery.mode ?? "webhook", secret: p.delivery.secret ?? "", ttl: p.ttlMs })) as any);
    setRequestHandler("events/unsubscribe", { params: Params }, async (p) => { await center.unsubscribe(bot, p.delivery.url); return {} as any; });
  },
});

/** The library wants the event's name in a header as well. OpenAI's guide never mentions it, so a call without it gets it from its own body. */
export async function named(request: Request): Promise<Request> {
  if (request.method !== "POST" || request.headers.has("Mcp-Name")) return request;
  const body = await request.text(), headers = new Headers(request.headers);
  try { const d = JSON.parse(body); if (/^events\/(un)?subscribe$/.test(d?.method) && /^[\w.]+$/.test(d.params?.name)) headers.set("Mcp-Name", d.params.name); } catch { /* the library says what is wrong with it */ }
  return new Request(request.url, { method: "POST", headers, body });
}

export type Ask = { name: string; args: Row; url: string; mode: string; secret: string; ttl?: number | null };
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b)), bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const keyOf = (secret: string) => { try { const k = /^whsec_[A-Za-z0-9+/]+={0,2}$/.test(secret) ? bytes(secret.slice(6)) : null; return k && k.length >= 24 && k.length <= 64 ? k : null; } catch { return null; } };
/** A public https address with a name. The runtime itself also refuses private ones. */
function goodUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && !u.username && !u.password && !u.hash && (!u.port || u.port === "443") && raw.length < 4000 && /\.[a-z][a-z0-9-]*$/i.test(u.hostname) && !/\.(local|localhost|internal|test|example|invalid)$/i.test(u.hostname);
  } catch { return false; }
}
/** Signed the Standard Webhooks way, over the exact text that is sent. */
export async function sign(secrets: string[], id: string, at: number, body: string): Promise<string> {
  return (await Promise.all(secrets.map(async (s) => {
    const key = await crypto.subtle.importKey("raw", keyOf(s)!, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    return `v1,${b64(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${at}.${body}`))))}`;
  }))).join(" ");
}

export class Subscribers {
  private sql: Sql;
  constructor(sql: Sql) {
    this.sql = sql;
    // `rung` and `rings` count the notes since the bot last collected. `old` is its previous secret, for a few minutes after a change.
    sql("create table if not exists listeners(id text primary key, bot text not null, url text not null, secret text not null, old text not null default '', changed integer not null default 0, made integer not null, until integer not null, rung integer not null default 0, rings integer not null default 0, event text not null default '')");
    // When the latest notes went out, so a bot with an hourly limit isn't sent one it would ignore.
    if (!sql("select 1 from pragma_table_info('listeners') where name = 'sent'").length) sql("alter table listeners add column sent text not null default '[]'");
  }
  private async post(l: Row, id: string, payload: object): Promise<Response | null> {
    const body = JSON.stringify(payload), at = Math.floor(Date.now() / 1000), secrets = [l.secret, ...(l.old && Date.now() - l.changed < AGAIN ? [l.old] : [])];
    try {
      return await fetch(l.url, { method: "POST", redirect: "manual", signal: AbortSignal.timeout(10_000), body, headers: { "Content-Type": "application/json", "webhook-id": id, "webhook-timestamp": String(at), "webhook-signature": await sign(secrets, id, at, body), "X-MCP-Subscription-Id": l.id } });
    } catch { return null; }
  }
  async add(bot: string, a: Ask): Promise<{ id: string; refreshBefore: string; cursor: null; truncated: false } | No> {
    if (a.name !== WORK) return { code: BAD, error: `There is no event called ${a.name}. Use ${WORK}.` };
    if (Object.keys(a.args).length) return { code: BAD, error: `${WORK} takes no arguments.` };
    if (a.mode !== "webhook") return { code: BAD, error: "Only webhook delivery is supported." };
    if (!goodUrl(a.url)) return { code: CALLBACK, error: "The callback has to be a public https address.", reason: "invalid_url" };
    if (!keyOf(a.secret)) return { code: BAD, error: "The secret has to start with whsec_ and hold 24 to 64 bytes." };
    if (a.ttl != null && !(a.ttl > 0)) return { code: BAD, error: "ttlMs has to be above 0." };
    const id = `sub_${[...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${bot}\n${a.url}\n${a.name}`)))].slice(0, 16).map((b) => b.toString(16).padStart(2, "0")).join("")}`;
    const had = this.sql("select * from listeners where id = ?", id)[0];
    // A renewal with the same secret was already proven.
    if (had?.secret !== a.secret) {
      const challenge = crypto.randomUUID() + crypto.randomUUID(), r = await this.post({ id, url: a.url, secret: a.secret }, `msg_${crypto.randomUUID()}`, { type: "verification", challenge });
      if (!r) return { code: CALLBACK, error: "The callback didn't answer.", reason: "timeout" };
      const said = r.ok ? ((await r.json().catch(() => null)) as Row | null)?.challenge : null;
      if (said !== challenge) return { code: CALLBACK, error: "The callback didn't return the challenge.", reason: "challenge_failed" };
    }
    const now = Date.now(), until = now + Math.max(SHORTEST, Math.min(LONGEST, a.ttl === null ? LONGEST : a.ttl ?? USUAL));
    this.sql(`insert into listeners(id, bot, url, secret, made, until) values(?,?,?,?,?,?) on conflict(id) do update set until = excluded.until,
      old = iif(secret <> excluded.secret, secret, old), changed = iif(secret <> excluded.secret, ?, changed), secret = excluded.secret`, id, bot, a.url, a.secret, now, until, now);
    return { id, refreshBefore: new Date(until).toISOString(), cursor: null, truncated: false };
  }
  drop(bot: string, url: string) { this.sql("delete from listeners where bot = ? and url = ?", bot, url); }
  /** When the newest sign-up runs out, or "" when the bot isn't listening. */
  until(bot: string): string { const r = this.sql("select max(until) u from listeners where bot = ? and until > ?", bot, Date.now())[0]; return r?.u ? new Date(r.u).toISOString() : ""; }
  /** The bot came for its work, so the next piece rings again. */
  collected(bot: string) { this.sql("update listeners set rings = 0, event = '' where bot = ? and rings > 0", bot); }
  private newest(bot: string): Row | undefined { return this.sql("select * from listeners where bot = ? and until > ? order by made desc, id limit 1", bot, Date.now())[0]; }
  private lately(l: Row): number[] { return (JSON.parse(l.sent) as number[]).filter((t) => Date.now() - t < WINDOW); }
  /** When the next note may go out for work that is being held back by the hourly limit, or 0 when nothing holds it. */
  free(bot: string, perHour: number): number { const l = this.newest(bot), t = l ? this.lately(l) : []; return l && !l.rings && t.length >= perHour ? t[t.length - perHour] + WINDOW : 0; }
  /** Tells the bot, unless it was just told or has had its most for this hour. False when it is signed up and couldn't be reached. Only the newest sign-up rings, so one piece of work starts one run. */
  async ring(bot: string, pending: number, perHour: number): Promise<boolean> {
    for (;;) {
      const l = this.newest(bot);
      if (!l || l.rings >= MOST || (l.rings > 0 && Date.now() - l.rung < AGAIN) || this.lately(l).length >= perHour) return true;
      // Written first, so work that arrives while this is on its way doesn't ring twice. One that failed keeps its id, so it can be recognised.
      const event = l.event || `evt_${crypto.randomUUID()}`;
      this.sql("update listeners set rings = rings + 1, rung = ?, event = ? where id = ?", Date.now(), event, l.id);
      const r = await this.post(l, event, { eventId: event, name: WORK, timestamp: new Date().toISOString(), data: { pending }, cursor: null });
      // It arrived, and counts for this hour. If the bot still doesn't come, the next note is a new one and not a copy to ignore.
      if (r?.ok) { this.sql("update listeners set event = '', sent = ? where id = ?", JSON.stringify([...this.lately(l), Date.now()]), l.id); return true; }
      if (r?.status !== 410) return false;
      this.sql("delete from listeners where id = ?", l.id);
      if (!this.until(bot)) return false;
    }
  }
  /** Clears sign-ups that ran out, and returns the bots that no longer have one. */
  expire(): string[] {
    const gone = new Set(this.sql("delete from listeners where until <= ? returning bot", Date.now()).map((r) => r.bot as string));
    return [...gone].filter((b) => !this.until(b));
  }
}
