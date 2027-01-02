/**
 * The live queue: what waits for the owner, and what bots leave for each other. Both are rows in one table.
 * Every change here runs start to finish without a pause, and there is only one copy of this app's database,
 * so two bots can never take the same task or write over each other.
 */
import { type Closed, type Item, type Task, toItem } from "./scan.ts";
import { TASKS_SHOWN } from "./ping.ts";

type Row = Record<string, any>;
type Sql = (q: string, ...a: unknown[]) => Row[];
/** "you" waits for the owner. "bots" is work one agent leaves for another. */
export type Lane = "you" | "bots";
/** Proposals have their own folders, because they belong to no single agent's run. */
export const PREFS = "preferences", FIXES = "agent-fixes";
/** Tasks one bot wants another to do. Each waits for the owner, and his yes starts it on that bot. */
export const HANDOFFS = "handoffs";
/** What the switch for the bot-to-bot queue is called, next to the agents' names. */
export const BOT_LANE = "bot-to-bot";
export const OUTCOME: Record<string, string> = { approve: "approved", skip: "rejected", manual: "done by hand" };
export const HOLD_MINUTES = 180;
const MOST_STEPS = 4, MOST_TRIES = 2, TEXT = 20_000, MANY = 50;

/** Something the bot has to put right. Its message is what the bot reads. */
export class Refused extends Error {}

/** How long items stay fresh and open. The queue repo's rag.json can change these. */
export type Limits = { expires_days: Record<string, number | null>; thresholds_days: Record<string, { amber: number; red: number }> };
export const LIMITS: Limits = { expires_days: { default: 30, [BOT_LANE]: 14, [PREFS]: null, [FIXES]: null }, thresholds_days: { default: { amber: 3, red: 7 } } };
export function readLimits(raw: string | undefined): Limits {
  try {
    const d = JSON.parse(raw ?? "");
    return { expires_days: { ...LIMITS.expires_days, ...d.expires_days }, thresholds_days: { ...LIMITS.thresholds_days, ...d.thresholds_days } };
  } catch { return LIMITS; }
}

const now = () => new Date().toISOString();
export const today = (at: string | number | Date = Date.now()) => new Date(at).toLocaleDateString("en-CA", { timeZone: "America/Toronto" });
const plus = (day: string, days: number) => new Date(Date.parse(day + "T12:00Z") + days * 864e5).toISOString().slice(0, 10);
const slug = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 60).replace(/^-|-$/g, "");
const NAME = /^[a-z0-9][a-z0-9-]*$/, ITEM_ID = /^[A-Za-z0-9][\w.-]*$/;
const str = (v: unknown, most = TEXT) => (typeof v === "string" ? v.trim().slice(0, most) : "");
/** Email addresses stay in the source, never in the queue or its history. */
function scrub<T>(v: T): T {
  if (typeof v === "string") return v.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[address in the source]") as T;
  if (Array.isArray(v)) return v.map(scrub) as T;
  return v && typeof v === "object" ? (Object.fromEntries(Object.entries(v).map(([k, x]) => [k, scrub(x)])) as T) : v;
}
function expiry(kind: string, wanted: unknown, limits: Limits): string {
  if (wanted === "never") return "";
  if (wanted) {
    if (!/^\d{4}-\d\d-\d\d$/.test(String(wanted)) || Number.isNaN(Date.parse(String(wanted)))) throw new Refused(`"${wanted}" isn't a date. Write it as YYYY-MM-DD, or never. Nothing was added.`);
    return String(wanted);
  }
  const days = kind in limits.expires_days ? limits.expires_days[kind] : limits.expires_days.default;
  return days ? plus(today(), days) : "";
}
/** Red is blocked or open too long, amber has something to check or is getting old. */
export function rag(d: Row, agent: string, added: string, limits: Limits): [string, string] {
  const t = limits.thresholds_days[agent] ?? limits.thresholds_days.default, age = Math.round((Date.parse(today()) - Date.parse(added)) / 864e5) || 0, span = `open ${age} day${age === 1 ? "" : "s"}`;
  if (d.blocked) return ["red", d.blocked];
  if (d.urgent) return ["red", [d.urgent, span].join("; ")];
  if (age >= t.red) return ["red", [span, d.check].filter(Boolean).join("; ")];
  if (d.check) return ["amber", `${d.check}; ${span}`];
  return [age >= t.amber ? "amber" : "green", span];
}

export type Change = { file: string; before: string; after: string };
/**
 * Checks a proposed edit against the files as they are now, so the owner never approves a change to text that isn't there.
 * `folder` is the agent's own. A shared file would change other agents too.
 */
export function checkChanges(list: unknown, folder: string, files: Map<string, string>): Change[] {
  if (!Array.isArray(list) || !list.length || list.length > 10) throw new Refused("Give 1 to 10 changes, each with the file, the text before and the text after. Nothing was added.");
  return list.map((c: Row) => {
    const file = str(c?.file, 300), before = typeof c?.before === "string" ? c.before : "", after = typeof c?.after === "string" ? c.after : "";
    if (!file.startsWith(folder) || file.includes("..")) throw new Refused(`${file || "A change"} is outside ${folder}. An agent_fix only changes that agent's own files. If a shared file is wrong, send a rule instead. Nothing was added.`);
    const text = files.get(file);
    // The one kind of file that may be new: how another bot does this agent's work.
    if (text === undefined && !before && after.trim() && /^bots\/[\w-]+\.md$/.test(file.slice(folder.length)) && after.length <= 12_000) {
      if (scrub(after) !== after) throw new Refused("Leave email addresses out of the file. Nothing was added.");
      return { file, before: "", after };
    }
    if (!text) throw new Refused(`${file} isn't in the repo, or can't be read. Nothing was added.`);
    if (!before.trim() || before === after || before.length + after.length > 12_000) throw new Refused("Each change needs the exact text it replaces, and something different after it. To add a line, quote the line above it in both. Nothing was added.");
    const found = text.split(before).length - 1;
    if (found !== 1) throw new Refused(`The "before" text appears ${found} times in ${file}. Copy it exactly, and enough of it to appear once. Nothing was added.`);
    if (scrub(before + after) !== before + after) throw new Refused("Leave email addresses out of the quoted text. Nothing was added.");
    return { file, before, after };
  });
}

export class Work {
  private sql: Sql;
  constructor(sql: Sql) {
    this.sql = sql;
    sql(`create table if not exists work(lane text not null, agent text not null, id text not null, ref text not null, status text not null, data text not null, added text not null, expires text not null, updated text not null,
      claim text not null default '', by text not null default '', took text not null default '', tries integer not null default 0, told integer not null default 0,
      outcome text not null default '', final text not null default '', subject text not null default '', note text not null default '', closed text not null default '', in_repo integer not null default 0, archived text not null default '', primary key(lane, agent, id))`);
    sql("create index if not exists work_open on work(status, lane, agent)");
  }
  private one(q: string, ...a: unknown[]): Row | undefined { return this.sql(q, ...a)[0]; }
  private row(lane: Lane, agent: string, id: string) { return this.one("select * from work where lane = ? and agent = ? and id = ?", lane, agent, id); }
  private open(lane: Lane, agent: string, id: string): Row {
    const r = this.row(lane, agent, id);
    if (!r) throw new Refused(`There is no item "${id}" for ${agent}. Call read_queue to see what is open.`);
    if (r.status === "closed") throw new Refused(`"${id}" is already closed: ${r.outcome}. Don't do it again.`);
    return r;
  }
  /** The same record is never queued twice, whether the first one is open or finished. */
  private had(lane: Lane, agent: string, ref: string) { return ref ? this.one("select * from work where lane = ? and agent = ? and ref = ?", lane, agent, ref) : undefined; }
  private newId(lane: Lane, agent: string, title: string) {
    const base = `${today()}-${slug(title) || "item"}`;
    for (let n = 1; ; n++) { const id = n === 1 ? base : `${base}-${n}`; if (!this.row(lane, agent, id)) return id; }
  }
  private put(lane: Lane, agent: string, id: string, ref: string, d: Row, added: string, expires: string, inRepo = 0) {
    this.sql("insert into work(lane, agent, id, ref, status, data, added, expires, updated, in_repo) values(?,?,?,?,'open',?,?,?,?,?)", lane, agent, id, ref, JSON.stringify(d), added, expires, now(), inRepo);
  }

  // For the owner ----------------------------------------------------------------

  /** Adds several at once. Every one is checked before any is saved. */
  add(agent: string, sentBy: string, list: Row[], limits: Limits): { added: string[]; already: number } {
    if (!list.length || list.length > MANY) throw new Refused(`Send 1 to ${MANY} items at a time. Nothing was added.`);
    const ready = list.map((v) => {
      const title = str(v.title, 200), action = str(v.action, 2000);
      if (!title || !action) throw new Refused("Every item needs a title and an action. Nothing was added.");
      if (JSON.stringify(v).length > 60_000) throw new Refused(`"${title}" is too long. Link to the source instead of copying it in. Nothing was added.`);
      const ref = str(v.ref, 300), d = scrub({
        schema: 1, agent, sent_by: sentBy, title, action, ...Object.fromEntries(["link", "action_link", "person", "company", "role", "draft", "check", "blocked"].map((k) => [k, str(v[k]) || null])),
        source: { system: ref ? "control-center" : "manual", ref: ref || null }, details: { ...(v.details && typeof v.details === "object" && !Array.isArray(v.details) ? v.details : {}), ...(v.subject && { subject: str(v.subject, 500) }) },
      });
      const id = str(v.id, 120);
      if (id && !ITEM_ID.test(id)) throw new Refused(`"${id}" can't be an id. Use letters, digits, dots, dashes and underscores. Nothing was added.`);
      return { id, title, ref, d, expires: expiry(agent, v.expires, limits) };
    });
    const added: string[] = [];
    for (const x of ready) {
      if (this.had("you", agent, x.ref) || (x.id && this.row("you", agent, x.id))) continue;
      const id = x.id || this.newId("you", agent, x.title);
      this.put("you", agent, id, x.ref, x.d, today(), x.expires);
      added.push(id);
    }
    return { added, already: list.length - added.length };
  }
  change(agent: string, id: string, v: Row) {
    const r = this.open("you", agent, id), d = JSON.parse(r.data), set: Row = {};
    for (const k of ["title", "action", "link", "person", "company", "role", "draft", "check", "blocked"]) if (typeof v[k] === "string") set[k] = str(v[k]) || null;
    if (set.title === null || set.action === null) throw new Refused("An item needs a title and an action. Nothing was changed.");
    const details = { ...d.details, ...(v.details && typeof v.details === "object" && !Array.isArray(v.details) ? v.details : {}), ...(typeof v.subject === "string" && { subject: str(v.subject, 500) }) };
    this.sql("update work set data = ?, updated = ? where lane = 'you' and agent = ? and id = ?", JSON.stringify(scrub({ ...d, ...set, details })), now(), agent, id);
  }
  /** Replaces the edits in a fix the owner asked to have rewritten. */
  rechange(agent: string, id: string, check: (agent: string) => Change[]) {
    const r = this.open("you", agent, id), d = JSON.parse(r.data), s = d.details?.suggestion;
    if (s?.kind !== "agent_fix") throw new Refused("Only an agent fix has changes to files. Nothing was changed.");
    d.details.suggestion = { ...s, changes: check(s.agent) };
    this.sql("update work set data = ?, updated = ? where lane = 'you' and agent = ? and id = ?", JSON.stringify(d), now(), agent, id);
  }
  close(agent: string, id: string, outcome: string, x: { final?: string; subject?: string; note?: string } = {}): boolean {
    const r = this.row("you", agent, id);
    if (!r || r.status === "closed") return false;
    this.sql("update work set status = 'closed', outcome = ?, final = ?, subject = ?, note = ?, closed = ?, updated = ? where lane = 'you' and agent = ? and id = ?", outcome, scrub(x.final ?? ""), scrub(x.subject ?? ""), scrub(x.note ?? ""), today(), now(), agent, id);
    return true;
  }

  /**
   * A bot's idea for a standing rule, or for a change to one agent. Neither does anything until the owner approves it.
   * A rule has to help more than one agent. What only one agent needs belongs in that agent's own instructions.
   */
  suggest(sentBy: string, v: Row, agents: string[], limits: Limits, check: (agent: string) => Change[] = () => []): { kind: string; id: string; already: boolean } {
    if (v.talking !== true) throw new Refused("Suggestions are only for a live conversation with the owner, not a scheduled run. Carry on without one.");
    const proposal = str(v.proposal, 2000), why = str(v.why, 2000), said = str(v.said, 1000), title = str(v.title, 120), about = [...new Set((Array.isArray(v.applies_to) ? v.applies_to : []).map((x: unknown) => str(x, 80)).filter(Boolean))] as string[];
    if (!title || !proposal || !why || !about.length) throw new Refused("Give a title, the proposal, why it came up and what it applies to. Nothing was added.");
    const named = about.filter((a) => agents.includes(a)), fix = v.kind === "agent_fix";
    if (fix && (about.length !== 1 || !named.length)) throw new Refused(`An agent_fix is for exactly one agent. Use one of: ${agents.join(", ")}. If more than one needs it, send it as a rule.`);
    if (!fix && about.length === 1 && named.length) throw new Refused(`This only applies to ${named[0]}, so it isn't a rule for every bot. Send it again with kind "agent_fix", and it will go into that agent's own instructions once approved.`);
    const agent = fix ? FIXES : PREFS, ref = `suggest:${fix ? named[0] : "rule"}:${slug(proposal)}:${proposal.length}`, old = this.had("you", agent, ref);
    if (old) {
      if (old.status === "closed" && old.outcome === "rejected") throw new Refused(`The owner turned this down on ${old.closed}. Don't suggest it again.`);
      return { kind: v.kind, id: old.id, already: true };
    }
    const id = this.newId("you", agent, title);
    const suggestion = { kind: fix ? "agent_fix" : "rule", applies_to: about, why, said, ...(fix ? { agent: named[0], changes: check(named[0]) } : { topic: slug(str(v.topic, 80)) }) };
    this.put("you", agent, id, ref, scrub({ schema: 1, agent, sent_by: sentBy, title, action: fix ? `Change how ${named[0]} works` : "Make this a rule for every bot", draft: proposal, source: { system: "control-center", ref }, details: { suggestion } }), today(), expiry(agent, v.expires, limits));
    return { kind: suggestion.kind, id, already: false };
  }

  handoff(sentBy: string, v: Row, limits: Limits): { id: string; already: boolean } {
    const title = str(v.title, 70), what = str(v.instructions, 12_000), bot = str(v.bot, 40), ref = `handoff:${bot}:${slug(title)}`, old = this.had("you", HANDOFFS, ref);
    if (!title || !what) throw new Refused("Give a title and the whole instructions. Nothing was added.");
    if (old && old.status !== "closed") return { id: old.id, already: true };
    const id = this.newId("you", HANDOFFS, title);
    this.put("you", HANDOFFS, id, old ? `${ref}:${id}` : ref, scrub({ schema: 1, agent: HANDOFFS, sent_by: sentBy, title, action: v.flow ? "Check its stages, then start it" : `Start it on ${str(v.bot_name, 60) || bot}`, draft: what, source: { system: "control-center", ref }, details: { suggestion: { kind: "handoff", bot, applies_to: [bot], why: str(v.why, 500), said: "", ...(v.flow && { flow: v.flow }) } } }), today(), expiry(HANDOFFS, v.expires, limits));
    return { id, already: false };
  }

  /** How a bot will do an agent's work, written while it gets ready to take that agent over. Urgent, because the switch waits for it. */
  guide(sentBy: string, agent: string, move: string, change: Change, why: string): string {
    const id = this.newId("you", FIXES, `${agent} on ${sentBy}`);
    this.put("you", FIXES, id, `switch:${move}`, scrub({ schema: 1, agent: FIXES, sent_by: sentBy, title: `How ${sentBy} runs ${agent}`, urgent: "The switch is waiting for this", action: `Add ${change.file}`, draft: `Adds ${change.file}. Only ${sentBy} reads it. The agent's own instructions stay as they are.`,
      source: { system: "control-center", ref: `switch:${move}` }, details: { suggestion: { kind: "agent_fix", applies_to: [agent], agent, why, said: "", by: sentBy, changes: [change] } } }), today(), "");
    return id;
  }

  items(limits: Limits, agent = ""): Item[] {
    return this.sql("select * from work where lane = 'you' and status <> 'closed' and (?1 = '' or agent = ?1)", agent).map((r) => this.item(r, limits));
  }
  item(r: Row, limits: Limits): Item {
    const d = JSON.parse(r.data), [color, reason] = rag(d, r.agent, r.added, limits);
    return { ...toItem({ ...d, id: r.id, added: r.added, expires: r.expires, rag: color, rag_reason: reason }, r.agent, r.id), here: true, ...(d.details?.suggestion && { suggestion: d.details.suggestion }) };
  }
  has(agent: string, id: string) { const r = this.row("you", agent, id); return !!r && r.status !== "closed"; }
  /** The whole item, for the bot that has to work on it. */
  full(lane: Lane, agent: string, id: string) {
    const r = this.row(lane, agent, id);
    if (!r) throw new Refused(`There is no item "${id}" for ${agent}.`);
    return { ...JSON.parse(r.data), id, status: r.status, added: r.added, expires: r.expires || null, ...(r.outcome && { outcome: r.outcome, final: r.final || null, note: r.note || null }) };
  }

  // Between bots -------------------------------------------------------------------

  leave(sentBy: string, v: Row, agents: string[], limits: Limits): { to: string; id: string; already: boolean } {
    const from = str(v.from, 80), to = str(v.to, 80), title = str(v.title, 200), action = str(v.action, 4000), ref = str(v.ref, 300);
    if (JSON.stringify(v).length > 60_000) throw new Refused("That task is too long. Link to the source instead. Nothing was added.");
    if (!title || !action) throw new Refused("Give a title, and an action that says exactly what to do. Nothing was added.");
    if (!agents.includes(to)) throw new Refused(`There is no agent called "${to}". Use one of: ${agents.join(", ")}. Nothing was added.`);
    if (!NAME.test(from) || from === to) throw new Refused("Say which agent this is from. A task goes to another agent. Nothing was added.");
    const old = this.had("bots", to, ref);
    if (old) return { to, id: old.id, already: true };
    let step = 1;
    if (v.parent) {
      const [a, id] = String(v.parent).split("/"), p = this.row("bots", a, id ?? "");
      if (!p) throw new Refused(`There is no task "${v.parent}" to follow from. Nothing was added.`);
      step = (JSON.parse(p.data).step ?? 1) + 1;
      if (step > MOST_STEPS) throw new Refused(`This work has already passed through ${MOST_STEPS} agents. Put it in the owner's queue with add_to_queue instead. Nothing was added.`);
    }
    const id = this.newId("bots", to, title), links = str(v.link, 1000);
    this.put("bots", to, id, ref, scrub({ schema: 1, from, to, sent_by: sentBy, title, action, link: links || null, notes: str(v.notes, 8000) || null, ref: ref || null, parent: str(v.parent, 200) || null, step, urgent: v.urgent === true, once: v.only_once === true, details: v.details && typeof v.details === "object" && !Array.isArray(v.details) ? v.details : {} }), today(), expiry(BOT_LANE, v.expires, limits));
    return { to, id, already: false };
  }
  /** Hands a task to one run. The claim it returns is needed to finish it, so a second run of the same bot can't either. */
  claim(agent: string, id: string, by: string) {
    const r = this.open("bots", agent, id);
    if (r.status === "started") throw new Refused(`${r.by} has been on this since ${r.took}. Leave it.`);
    const claim = crypto.randomUUID().slice(0, 12);
    this.sql("update work set status = 'started', claim = ?, by = ?, took = ?, tries = tries + 1, updated = ? where lane = 'bots' and agent = ? and id = ?", claim, by, now(), now(), agent, id);
    return { ...this.full("bots", agent, id), claim, ...(r.tries && { warning: `${r.by} started this at ${r.took} and never finished. Check what is already done before you repeat anything.` }) };
  }
  finish(agent: string, id: string, claim: string, outcome: string, result: string) {
    const r = this.open("bots", agent, id);
    if (r.status !== "started" || r.claim !== claim) throw new Refused("That claim isn't current, so nothing was saved. Another run may have this task now. Don't do any more work on it.");
    if (outcome === "put back") { this.reopen(agent, id, false); return; }
    if (!result.trim()) throw new Refused("Say what you did, or why you couldn't.");
    this.end(agent, id, outcome, result);
  }
  private end(agent: string, id: string, outcome: string, result: string) {
    this.sql("update work set status = 'closed', outcome = ?, note = ?, claim = '', closed = ?, updated = ? where lane = 'bots' and agent = ? and id = ?", outcome, scrub(result.slice(0, 2000)), today(), now(), agent, id);
  }
  /** `tried` keeps the warning about an unfinished start for whoever takes it next. */
  reopen(agent: string, id: string, tried = true) {
    this.sql(`update work set status = 'open', claim = '', told = 0, updated = ?${tried ? "" : ", tries = tries - 1"} where lane = 'bots' and agent = ? and id = ? and status = 'started'`, now(), agent, id);
  }
  /** The owner's own buttons. */
  cancel(agent: string, id: string) { this.open("bots", agent, id); this.end(agent, id, "cancelled", "Cancelled by the owner"); }

  tasks(): Task[] {
    return this.sql("select * from work where lane = 'bots' and status <> 'closed' order by added, id").map((r) => {
      const d = JSON.parse(r.data), on = r.status === "started";
      return { id: r.id, to: r.agent, from: d.from ?? "", sentBy: d.sent_by ?? "", title: d.title ?? r.id, action: d.action ?? "", notes: d.notes ?? "", link: d.link ?? "", added: r.added, expires: r.expires, started: on ? r.took : "", startedBy: on ? r.by : "", here: true };
    });
  }
  /** Open work for these agents, one short line each. `news` is only what is urgent and hasn't been mentioned yet. */
  forAgents(agents: string[], news = false) {
    return this.sql("select * from work where lane = 'bots' and status = 'open' order by added, id").filter((r) => agents.includes(r.agent) && (!news || (!r.told && JSON.parse(r.data).urgent))).slice(0, TASKS_SHOWN).map((r) => {
      if (news) this.sql("update work set told = 1 where lane = 'bots' and agent = ? and id = ?", r.agent, r.id);
      const d = JSON.parse(r.data);
      return { agent: r.agent, id: r.id, from: d.from, title: d.title, ...(d.urgent && { urgent: true }) };
    });
  }
  newest(agents: string[]): string { return this.sql("select agent, updated, data from work where lane = 'bots' and status = 'open' and told = 0").filter((r) => agents.includes(r.agent) && JSON.parse(r.data).urgent).map((r) => r.updated as string).sort().at(-1) ?? ""; }

  // Housekeeping -----------------------------------------------------------------------

  /** Gives unfinished work back, unless doing it twice could do harm or it has already failed twice. Returns what needs the owner. */
  release(): { agent: string; id: string; title: string }[] {
    const stuck: { agent: string; id: string; title: string }[] = [];
    for (const r of this.sql("select * from work where lane = 'bots' and status = 'started' and took < ?", new Date(Date.now() - HOLD_MINUTES * 60_000).toISOString())) {
      const d = JSON.parse(r.data);
      if (!d.once && r.tries < MOST_TRIES) this.reopen(r.agent, r.id);
      else if (r.told < 2) { this.sql("update work set told = 2 where lane = 'bots' and agent = ? and id = ?", r.agent, r.id); stuck.push({ agent: r.agent, id: r.id, title: d.title }); }
    }
    return stuck;
  }
  /** Clears what nobody got to in time. An item the owner has answered is kept, and so is a task a bot has started. */
  expire(answered: (agent: string, id: string) => boolean) {
    for (const r of this.sql("select lane, agent, id, expires from work where status = 'open' and expires <> '' and expires < ?", today()))
      if (r.lane === "bots") this.end(r.agent, r.id, "not actioned", `Expired ${r.expires} before any bot started it`); else if (!answered(r.agent, r.id)) this.close(r.agent, r.id, "not actioned");
  }

  // The queue repo -------------------------------------------------------------------------

  /** Brings in files this app hasn't seen. Run on every read, so an item a bot still writes to the repo isn't lost. */
  adopt(files: Map<string, string>, here: string[]): number {
    let added = 0;
    for (const [path, raw] of files) {
      const [, lane, agent, id] = path.match(/^(bot-)?queues\/([^/]+)\/([^/]+)\.json$/) ?? [];
      if (!agent || !here.includes(lane ? BOT_LANE : agent)) continue;
      let d: Row;
      try { d = JSON.parse(raw); } catch { continue; }
      if (!d || typeof d !== "object" || Array.isArray(d) || this.row(lane ? "bots" : "you", agent, id)) continue;
      // The same record may already have come through the connector under another id.
      if (this.had(lane ? "bots" : "you", agent, str(lane ? d.ref : d.source?.ref, 300))) continue;
      const day = (v: unknown) => (/^\d{4}-\d\d-\d\d$/.test(String(v)) ? String(v) : "");
      if (d.status === "started") d.notes = [d.notes, `${d.started_by} started this on ${d.started}, before the queue moved here. Check what is already done.`].filter(Boolean).join("\n\n");
      this.put(lane ? "bots" : "you", agent, id, str(lane ? d.ref : d.source?.ref, 300), { ...d, status: undefined, started: undefined, started_by: undefined }, day(d.added) || today(), day(d.expires), 1);
      added++;
    }
    return added;
  }
  /** Finished work that isn't in the queue repo yet, in the shape its history already has. */
  unsaved(): { path: string; record: Row }[] {
    return this.sql("select * from work where status = 'closed' and archived = '' order by closed limit 200").map((r) => {
      const d = JSON.parse(r.data), month = r.added.slice(0, 7), base = { ...d, id: r.id, added: r.added, expires: r.expires || null };
      if (r.lane === "bots") return { path: `bot-history/${r.agent}/${month}/${r.id}.json`, record: { schema: 1, id: r.id, outcome: r.outcome, closed: r.closed, done_by: r.by || null, result: r.note || null, task: { ...base, to: r.agent, started: r.took || null, started_by: r.by || null } } };
      const draft = d.draft ?? null, was = d.details?.subject ?? null, final = r.final || null, subject = r.subject || null;
      return { path: `history/${r.agent}/${month}/${r.id}.json`, record: { schema: 1, id: r.id, agent: r.agent, title: d.title, outcome: r.outcome, decided: ["approved", "rejected", "done by hand"].includes(r.outcome) ? r.closed : null, closed: r.closed,
        edited: !!((final && final !== String(draft ?? "").trim()) || (subject && subject !== String(was ?? "").trim())), draft, final, draft_subject: was, final_subject: subject, note: r.note || null, item: { ...base, agent: r.agent } } };
    });
  }
  /** Files in the repo that this app has taken over, so the archive run can clear them. */
  inRepo(): string[] { return this.sql("select lane, agent, id from work where in_repo = 1").map((r) => `${r.lane === "bots" ? "bot-" : ""}queues/${r.agent}/${r.id}.json`); }
  saved(paths: string[]) {
    for (const p of paths) {
      const [, bots, old, agent, id] = p.match(/^(bot-)?(history|queues)\/([^/]+)\/(?:\d{4}-\d\d\/)?([^/]+)\.json$/) ?? [];
      const lane = bots ? "bots" : "you";
      if (old === "history") this.sql("update work set archived = ? where status = 'closed' and lane = ? and agent = ? and id = ?", now(), lane, agent, id);
      else if (old) this.sql("update work set in_repo = 0 where lane = ? and agent = ? and id = ?", lane, agent, id);
    }
  }
  /** Finished here and not in the repo's own list yet. */
  closed(lane: Lane): Closed[] {
    return this.sql("select * from work where lane = ? and status = 'closed' and archived = '' order by closed desc, updated desc limit 100", lane).map((r) => {
      const d = JSON.parse(r.data);
      return { day: r.closed, title: d.title, outcome: r.outcome, from: lane === "bots" ? d.from : r.agent, sentBy: d.sent_by ?? "", to: lane === "bots" ? r.agent : "", by: r.by, result: lane === "bots" ? r.note : "", file: "" };
    });
  }
  backup(): Row[] { return this.sql("select lane, agent, id, ref, status, data, added, expires, updated, by, took, tries, outcome, final, subject, note, closed, archived from work order by added"); }
  restore(r: Row): boolean {
    const keys = ["lane", "agent", "id", "ref", "status", "data", "added", "expires", "updated", "by", "took", "outcome", "final", "subject", "note", "closed", "archived"];
    if (!["you", "bots"].includes(r?.lane) || !["open", "started", "closed"].includes(r.status) || !keys.every((k) => typeof r[k] === "string") || this.row(r.lane, r.agent, r.id)) return false;
    try { JSON.parse(r.data); } catch { return false; }
    this.sql(`insert into work(${keys.join(", ")}) values(${keys.map(() => "?").join(", ")})`, ...keys.map((k) => (k === "status" && r[k] === "started" ? "open" : r[k])));
    return true;
  }
}
