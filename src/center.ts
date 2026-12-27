/** Everything the app remembers and does. One instance, one owner, one small database. */
import { DurableObject } from "cloudflare:workers";
import { type Bot, checkLink, DEFAULT_BOTS, deliver, FALLBACK_BOT, INBOX_PROMPT, KEY_PREFIX, SCHEDULE_QUEUE, type Kind, type Link, SETUP, UserError } from "./bots.ts";
import { checkEndpoint, type Keys, makeKeys, nudge } from "./push.ts";
import { type Finding, findings, type Routine, type Scan, scan, schedule } from "./scan.ts";
import { untar } from "./tar.ts";

export interface Env {
  CENTER: DurableObjectNamespace<Center>;
  ASSETS: Fetcher;
  OAUTH_KV: KVNamespace;
  APP_PASSWORD?: string;
}
/** RPC loses error types, so expected failures travel as values. */
export type Result<T> = { ok: true; value: T } | { ok: false; error: string };
type Row = Record<string, any>;

const now = () => new Date().toISOString();
const short = (s: string, len: number) => (s.length > len ? `${s.slice(0, len - 1)}…` : s);
const hex = async (s: string) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, "0")).join("");
const MINUTE = 60_000;

export class Center extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec(`
      create table if not exists settings(key text primary key, value text not null);
      create table if not exists bots(id text primary key, name text not null, kind text not null, home text not null, url text, key text, pos integer);
      create table if not exists commands(id text primary key, at text not null, bot text not null, agent text not null, text text not null, status text not null, reply text, replied text, watch text);
      create table if not exists chats(bot text primary key, since text not null);
      create table if not exists routines(id text primary key, bot text not null, data text not null);
      create table if not exists runs(id integer primary key, at text not null, agent text not null, status text not null, summary text not null);
      create table if not exists breaks(id integer primary key, opened text not null, agent text not null, what text not null, fix text, fixed text, came_back text);
      create table if not exists hidden(agent text not null, item text not null, primary key(agent, item));
      create table if not exists notices(id integer primary key, at text not null, title text not null, body text not null, view text not null);
      create table if not exists phones(endpoint text primary key, at text not null);
      create table if not exists sessions(id text primary key, until integer not null);
      create table if not exists keys(bot text primary key, hash text not null, made text not null);
      create table if not exists seen(bot text primary key, at text not null);
      create table if not exists tries(who text not null, at integer not null);
    `);
    if (!this.one("select 1 from bots")) DEFAULT_BOTS.forEach((b, i) => this.sql("insert into bots(id, name, kind, home, pos) values(?,?,?,?,?)", b.id, b.name, b.kind, b.home, i));
    // Muse could only be opened by hand in the first version.
    this.sql("update bots set kind = 'pickup' where id = 'muse' and kind = 'open'");
  }

  private sql(q: string, ...a: unknown[]): Row[] { return this.ctx.storage.sql.exec(q, ...(a as SqlStorageValue[])).toArray(); }
  private one(q: string, ...a: unknown[]): Row | undefined { return this.sql(q, ...a)[0]; }
  private get<T>(key: string): T | null { const r = this.one("select value from settings where key = ?", key); return r ? JSON.parse(r.value) : null; }
  private set(key: string, value: unknown) { this.sql("insert or replace into settings values(?,?)", key, JSON.stringify(value)); }
  private async wrap<T>(work: () => Promise<T> | T): Promise<Result<T>> {
    try { return { ok: true, value: await work() }; } catch (e) {
      if (e instanceof UserError) return { ok: false, error: e.message };
      console.error(e);
      return { ok: false, error: "Something went wrong on the server. Try again." };
    }
  }

  // Sign-in ------------------------------------------------------------------

  /** One shared answer for a wrong password and too many tries would hide the lockout, so they differ. */
  async signIn(password: string, who: string): Promise<Result<string>> {
    return this.wrap(async () => {
      const real = this.env.APP_PASSWORD ?? "";
      if (real.length < 12) throw new UserError("Set APP_PASSWORD in Cloudflare first, with at least 12 characters.");
      this.sql("delete from tries where at < ?", Date.now() - 15 * MINUTE);
      if (this.one("select count(*) c from tries where who = ?", who)!.c >= 8 || this.one("select count(*) c from tries")!.c >= 100)
        throw new UserError("Too many wrong passwords. Wait 15 minutes, then try again.");
      const [a, b] = await Promise.all([hex(password), hex(real)]);
      let diff = 0;
      for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
      if (diff) { this.sql("insert into tries values(?,?)", who, Date.now()); throw new UserError("That password isn't right."); }
      const token = crypto.randomUUID() + crypto.randomUUID();
      this.sql("delete from sessions where until < ?", Date.now());
      this.sql("insert into sessions values(?,?)", await this.sessionId(token), Date.now() + 90 * 864e5);
      return token;
    });
  }
  /** Changing the password signs every device out, because it is part of the stored id. */
  private sessionId(token: string) { return hex(`${token}.${this.env.APP_PASSWORD}`); }
  async signedIn(token: string): Promise<boolean> {
    return !!token && !!this.env.APP_PASSWORD && !!this.one("select 1 from sessions where id = ? and until > ?", await this.sessionId(token), Date.now());
  }
  async signOut(token: string) { this.sql("delete from sessions where id = ?", await this.sessionId(token)); }

  // Reading the agents repo ----------------------------------------------------

  private snapshot(): Scan { return this.get<Scan>("scan") ?? { agents: [], queue: [] }; }
  private bots(): (Bot & { connected: boolean; seen: string; hasKey: boolean })[] {
    return this.sql("select b.*, s.at seen, k.bot has_key from bots b left join seen s on s.bot = b.id left join keys k on k.bot = b.id order by pos")
      .map((b) => ({ id: b.id, name: b.name, kind: b.kind, home: b.home, connected: !!b.url, seen: b.seen ?? "", hasKey: !!b.has_key }));
  }

  async connectRepo(repo: string, token: string): Promise<Result<null>> {
    return this.wrap(async () => {
      repo = repo.trim().replace(/^https:\/\/github\.com\//, "").replace(/(\.git)?\/?$/, "");
      if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new UserError("Write the repo as owner/name, for example me/my-agents.");
      token = token.trim() || (this.get<{ token: string }>("repo")?.token ?? "");
      if (!token) throw new UserError("Paste a GitHub token that can read the repo.");
      await this.readRepo(repo, token);
      this.set("repo", { repo, token });
      return null;
    });
  }

  private async readRepo(repo: string, token: string) {
    const res = await fetch(`https://api.github.com/repos/${repo}/tarball`, {
      headers: { Authorization: `Bearer ${token}`, "User-Agent": "control-center", Accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(30_000),
    }).catch(() => { throw new UserError("GitHub didn't answer. Try again in a minute."); });
    if (res.status === 401) throw new UserError("GitHub refused that token. It may have expired.");
    if (res.status === 403 || res.status === 404) throw new UserError(`That token can't read ${repo}. Give it read access to the repo's Contents.`);
    if (!res.ok || !res.body) throw new UserError(`GitHub had a problem (${res.status}). Try again in a minute.`);
    const next = scan(await untar(res.body), this.bots(), FALLBACK_BOT, repo);
    if (!next.agents.length) throw new UserError(`${repo} has no agents/<name>/instructions.md files, so there is nothing to show.`);
    const before = this.get<Scan>("scan");
    this.set("scan", next);
    this.set("scanned", now());
    this.set("scan-error", null);
    if (before) {
      const old = new Set(before.queue.filter((i) => i.rag === "red").map((i) => `${i.agent}/${i.id}`));
      const fresh = next.queue.filter((i) => i.rag === "red" && !old.has(`${i.agent}/${i.id}`));
      if (fresh.length) await this.notify("queue", fresh.length === 1 ? fresh[0].title : `${fresh.length} new urgent items`, fresh.length === 1 ? fresh[0].agent : [...new Set(fresh.map((i) => i.agent))].join(", "), "queue");
    }
  }

  async refresh(): Promise<Result<null>> {
    return this.wrap(async () => {
      const r = this.get<{ repo: string; token: string }>("repo");
      if (!r) return null;
      try { await this.readRepo(r.repo, r.token); } catch (e) {
        if (!(e instanceof UserError)) throw e;
        if (!this.get("scan-error")) await this.notify("problems", "I can't read your agents repo", e.message, "settings");
        this.set("scan-error", e.message);
        throw e;
      }
      return null;
    });
  }

  // What the page shows --------------------------------------------------------

  private routines(): Routine[] { return this.sql("select data from routines").map((r) => JSON.parse(r.data) as Routine).sort((a, b) => a.name.localeCompare(b.name)); }
  private breaks() {
    return this.sql("select * from breaks order by id desc").map((b) => ({ ...b, state: b.came_back ? "came back" : b.fixed ? "fix holding" : "open" })) as Row[];
  }
  private findings(s: Scan): Finding[] {
    const err = this.get<string>("scan-error");
    return [
      ...(err ? [{ level: "fix" as const, title: "I can't read your agents repo", detail: err }] : []),
      ...this.breaks().filter((b) => b.state !== "fix holding").map((b) => ({ level: "fix" as const, title: b.what as string, detail: b.came_back ? "The fix didn't hold." : "Not fixed yet." })),
      ...findings(s, this.routines(), this.get<string>("routines-seen") ?? ""),
    ];
  }

  state() {
    const s = this.snapshot(), hidden = new Set(this.sql("select agent, item from hidden").map((h) => `${h.agent}/${h.item}`));
    return {
      agents: s.agents, queue: s.queue.map((i) => ({ ...i, hidden: hidden.has(`${i.agent}/${i.id}`) })), findings: this.findings(s),
      routines: this.routines().map(({ prompt, ...r }) => r), routinesSeen: this.get<string>("routines-seen"),
      changes: this.sql("select agent routine, at, text, status, reply, replied from commands where bot = ? and (status in ('waiting', 'sent') or replied > ?) order by at", SCHEDULE_QUEUE, new Date(Date.now() - 2 * 864e5).toISOString()),
      runs: this.sql("select * from runs order by id desc limit 50"), breaks: this.breaks(), bots: this.bots(),
      waiting: this.sql("select bot, count(*) c from commands where status = 'needs_you' and id in (select id from commands c2 where c2.bot = commands.bot order by at desc limit 1) group by bot").map((r) => r.bot),
      repo: this.get<{ repo: string }>("repo")?.repo ?? "", scanned: this.get<string>("scanned"), alerts: this.alerts(),
      phones: this.one("select count(*) c from phones")!.c as number, bridged: this.get<string>("bridged"), inboxPrompt: INBOX_PROMPT, setup: SETUP,
    };
  }

  // Messages -------------------------------------------------------------------

  messages(bot: string) {
    const since = this.one("select since from chats where bot = ?", bot)?.since ?? "";
    return this.sql("select * from (select * from commands where bot = ? and at > ? order by at desc limit 60) order by at", bot, since);
  }
  newChat(bot: string) { this.sql("insert or replace into chats values(?,?)", bot, now()); }

  async send(bot: string, agent: string, text: string): Promise<Result<null>> {
    return this.wrap(async () => {
      const b = this.one("select * from bots where id = ?", bot);
      text = text.trim();
      if (!b) throw new UserError("That bot isn't set up.");
      if (!text) throw new UserError("Type a message first.");
      if (text.length > 8000) throw new UserError("That's too long. Keep it under 8,000 characters.");
      if (b.kind === "open") throw new UserError(`${b.name} can't take messages from here.`);
      if (b.kind !== "pickup" && !b.url) throw new UserError(`Connect ${b.name} in Settings first.`);
      const recent = this.messages(bot).slice(-6).flatMap((c) => [{ who: "me", text: short(c.text, 1500) }, ...(c.reply ? [{ who: "you", text: short(c.reply, 1500) }] : [])]);
      const id = crypto.randomUUID().slice(0, 8);
      this.sql("insert into commands(id, at, bot, agent, text, status) values(?,?,?,?,?,?)", id, now(), bot, agent, text, b.kind === "pickup" ? "waiting" : "sent");
      if (b.kind === "pickup") return null;
      try {
        const watch = await deliver(b.kind, { url: b.url, key: b.key }, { id, bot, agent, text, recent });
        this.sql("update commands set watch = ? where id = ?", watch, id);
      } catch (e) {
        this.sql("update commands set status = 'failed', reply = ? where id = ? and status = 'sent'", e instanceof UserError ? e.message : "It didn't go through.", id);
        if (!(e instanceof UserError)) throw e;
      }
      return null;
    });
  }

  /** Asks for a change to one Claude or Duet schedule. A newer request replaces one that hasn't been picked up. */
  async changeSchedule(id: string, action: string, detail: string): Promise<Result<null>> {
    return this.wrap(() => {
      const r = this.routines().find((x) => x.id === id && ["claude", "duet"].includes(x.bot));
      if (!r) throw new UserError("That schedule isn't in the list any more. Refresh and try again.");
      detail = detail.trim();
      this.sql("delete from commands where bot = ? and agent = ? and status = 'waiting'", SCHEDULE_QUEUE, id);
      if (action === "cancel") return null;
      if (!["pause", "resume", "change"].includes(action)) throw new UserError("Unknown change.");
      if (action === "change" && !detail) throw new UserError("Say what should change first.");
      const text = action === "change" ? `Change the scheduled task "${r.name}" (${id}): ${short(detail, 1000)}` : `${action === "pause" ? "Pause" : "Resume"} the scheduled task "${r.name}" (${id}).`;
      this.sql("insert into commands(id, at, bot, agent, text, status) values(?,?,?,?,?,'waiting')", crypto.randomUUID().slice(0, 8), now(), SCHEDULE_QUEUE, id, text);
      return null;
    });
  }

  hide(agent: string, item: string, on: boolean) {
    this.sql(on ? "insert or ignore into hidden values(?,?)" : "delete from hidden where agent = ? and item = ?", agent, item);
  }

  // Settings -------------------------------------------------------------------

  async connectBot(id: string, url: string, key: string): Promise<Result<null>> {
    return this.wrap(() => {
      const b = this.one("select kind from bots where id = ?", id);
      if (!b) throw new UserError("That bot isn't set up.");
      const link: Link = checkLink(b.kind as Kind, url, key);
      this.sql("update bots set url = ?, key = ? where id = ?", link.url, link.key, id);
      return null;
    });
  }
  disconnectBot(id: string) { this.sql("update bots set url = null, key = null where id = ?", id); }
  async addBot(name: string, kind: string, home: string): Promise<Result<null>> {
    return this.wrap(() => {
      name = name.trim();
      const id = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      if (!id) throw new UserError("Give the bot a name.");
      if (!["webhook", "pickup", "open"].includes(kind)) throw new UserError("Choose how it takes messages.");
      if (home && !/^https:\/\//.test(home)) throw new UserError("Its web address must start with https://.");
      if (this.one("select 1 from bots where id = ?", id)) throw new UserError(`${name} is already here.`);
      this.sql("insert into bots(id, name, kind, home, pos) values(?,?,?,?,(select max(pos) + 1 from bots))", id, name, kind, home);
      return null;
    });
  }
  removeBot(id: string) {
    if (DEFAULT_BOTS.some((b) => b.id === id)) return;
    for (const t of ["keys", "seen", "routines"]) this.sql(`delete from ${t} where bot = ?`, id);
    this.sql("delete from bots where id = ?", id);
  }

  /** Makes the key a bot signs in with when it can't use the sign-in page. Only its hash is kept. */
  async makeKey(bot: string): Promise<Result<{ key: string }>> {
    return this.wrap(async () => {
      if (!this.one("select 1 from bots where id = ?", bot)) throw new UserError("That bot isn't set up.");
      const key = KEY_PREFIX + [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("");
      this.sql("insert or replace into keys values(?,?,?)", bot, await hex(key), now());
      return { key };
    });
  }
  dropKey(bot: string) { this.sql("delete from keys where bot = ?", bot); }
  /** Which bot a key belongs to, or "" when it isn't valid. */
  async keyOwner(key: string): Promise<string> { return this.one("select bot from keys where hash = ?", await hex(key))?.bot ?? ""; }

  // Notifications ----------------------------------------------------------------

  private alerts(): Record<string, boolean> { return { replies: true, problems: true, queue: true, ...this.get<Record<string, boolean>>("alerts") }; }
  setAlert(kind: string, on: boolean) { if (kind in this.alerts()) this.set("alerts", { ...this.alerts(), [kind]: on }); }

  private async keys(): Promise<Keys> {
    let k = this.get<Keys>("push-keys");
    if (!k) { const made = await makeKeys(); k = this.get<Keys>("push-keys") ?? made; this.set("push-keys", k); }
    return k;
  }
  async pushKey() { return (await this.keys()).publicKey; }
  async addPhone(endpoint: string, origin: string): Promise<Result<null>> {
    return this.wrap(async () => {
      this.sql("insert or replace into phones values(?,?)", checkEndpoint(endpoint), now());
      this.set("origin", origin);
      await this.notify("test", "Notifications are on", "You'll hear when a bot replies or something breaks.", "overview");
      return null;
    });
  }
  removePhone(endpoint: string) { this.sql("delete from phones where endpoint = ?", endpoint); }
  /** What a phone shows after a nudge. */
  notices() { return this.sql("select * from notices where at > ? order by id desc limit 4", new Date(Date.now() - 3 * MINUTE).toISOString()); }
  lastNotice() { return this.sql("select * from notices order by id desc limit 1"); }

  private async notify(kind: string, title: string, body: string, view: string) {
    if (kind !== "test" && !this.alerts()[kind]) return;
    this.sql("insert into notices(at, title, body, view) values(?,?,?,?)", now(), short(title, 80), short(body, 180), view);
    this.sql("delete from notices where id <= (select max(id) from notices) - 100");
    const phones = this.sql("select endpoint from phones");
    if (!phones.length) return;
    const keys = await this.keys(), contact = this.get<string>("origin") ?? "https://github.com";
    await Promise.all(phones.map(async ({ endpoint }) => {
      try { if (!(await nudge(endpoint, keys, contact))) this.removePhone(endpoint); } catch (e) { console.warn("push failed", String(e)); }
    }));
  }

  // What bots call, through MCP ----------------------------------------------------

  /** Remembers that a bot has reached us, so setup can tick itself off. */
  bridged() { this.set("bridged", now()); }
  private saw(bot: string) { if (this.one("select 1 from bots where id = ?", bot)) this.sql("insert or replace into seen values(?,?)", bot, now()); }

  takeCommands(bot: string) {
    this.saw(bot);
    const rows = this.sql("select id, at, agent, text from commands where bot = ? and status = 'waiting' order by at", bot);
    this.sql("update commands set status = 'sent' where bot = ? and status = 'waiting'", bot);
    return rows.map((r) => ({ command_id: r.id, sent_at: r.at, agent: r.agent, message: r.text }));
  }
  async reply(id: string, text: string, status: string): Promise<string> {
    const c = this.one("select bot, (select name from bots where id = commands.bot) name from commands where id = ?", id);
    if (!c) return `There is no command ${id}. Check the command_id you were given.`;
    const mine = c.bot === SCHEDULE_QUEUE;
    this.sql("update commands set reply = ?, status = ?, replied = ? where id = ?", text.slice(0, 20_000), status, now(), id);
    await this.notify("replies", mine ? (status === "done" ? "Schedule updated" : "A schedule wasn't changed") : status === "needs_you" ? `${c.name} needs your OK` : status === "failed" ? `${c.name} couldn't do it` : `${c.name} replied`, text, mine ? "overview" : `bots/${c.bot}`);
    return "Delivered.";
  }
  async logRun(agent: string, status: string, summary: string) {
    this.sql("insert into runs(at, agent, status, summary) values(?,?,?,?)", now(), agent, status, short(summary, 300));
    this.sql("delete from runs where id <= (select max(id) from runs) - 1000");
    if (status !== "ok") await this.notify("problems", status === "failed" ? `${agent} failed` : `${agent} is waiting for you`, summary, status === "failed" ? "health" : "queue");
  }
  async addBreak(what: string, agent = "", fromBot = false): Promise<Result<null>> {
    return this.wrap(async () => {
      if (!what.trim()) throw new UserError("Say what broke first.");
      this.sql("insert into breaks(opened, agent, what) values(?,?,?)", now(), agent, short(what.trim(), 300));
      if (fromBot) await this.notify("problems", agent ? `${agent} hit a problem` : "Something broke", what, "health");
      return null;
    });
  }
  async fixBreak(id: number, fix: string): Promise<Result<null>> {
    return this.wrap(() => {
      if (!fix.trim()) throw new UserError("Say what fixed it first.");
      this.sql("update breaks set fix = ?, fixed = ?, came_back = null where id = ?", short(fix.trim(), 300), now(), id);
      return null;
    });
  }
  reopenBreak(id: number) { this.sql("update breaks set came_back = ? where id = ? and fixed is not null", now(), id); }

  async saveRoutines(list: Row[], owner = ""): Promise<string> {
    const known = new Set(this.bots().map((b) => b.id)), odd = list.find((r) => !known.has(r.bot));
    if (odd) return `There is no bot "${odd.bot}". Use one of: ${[...known].join(", ")}.`;
    const rows: Routine[] = list.map((r) => ({
      id: ["claude", "duet"].includes(r.bot) && r.id ? r.id : [r.bot, owner, r.id || r.name].filter(Boolean).join(":"),
      bot: r.bot, ...(owner && { owner }), name: r.name, schedule: r.schedule || schedule(r.cron_expression ?? ""), enabled: r.enabled,
      nextRun: r.next_run_at ?? "", lastRun: r.last_run_at ?? "", lastStatus: (r.last_status ?? "").replace("ROUTINE_RUN_STATUS_", "").toLowerCase(),
      apps: (r.apps ?? []).map((a: string) => a.replaceAll("_", " ")).sort(), prompt: (r.prompt ?? "").slice(0, 2000),
    }));
    const before = new Map(this.routines().map((r) => [r.id, r.lastStatus]));
    this.ctx.storage.transactionSync(() => {
      // Claude lists Duet's routines with its own, so a new list from either replaces both.
      const from = new Set(rows.map((r) => r.bot));
      if (from.has("claude") || from.has("duet")) from.add("claude").add("duet");
      for (const b of from) this.sql("delete from routines where bot = ? and coalesce(json_extract(data, '$.owner'), '') = ?", b, owner);
      for (const r of rows) this.sql("insert or replace into routines values(?,?,?)", r.id, r.bot, JSON.stringify(r));
    });
    for (const b of new Set(rows.map((r) => r.bot))) if (!["claude", "duet"].includes(b)) this.saw(b);
    if (rows.some((r) => ["claude", "duet"].includes(r.bot))) this.set("routines-seen", now());
    const bad = rows.filter((r) => r.lastStatus.includes("fail") && before.get(r.id) !== r.lastStatus);
    if (bad.length) await this.notify("problems", `${bad[0].name} failed`, bad.length > 1 ? `And ${bad.length - 1} more.` : "Its last run did not finish.", "health");
    return `Saved ${rows.length} routines.`;
  }

  listAgents() { return this.snapshot().agents.map(({ name, bot, description, runs, queue }) => ({ name, bot, description, runs, queue })); }
  agent(name: string) {
    const s = this.snapshot(), a = s.agents.find((x) => x.name === name);
    return a ? { ...a, open_items: s.queue.filter((i) => i.agent === name) } : { error: `No agent called "${name}".` };
  }
  health() { return this.findings(this.snapshot()); }
}
