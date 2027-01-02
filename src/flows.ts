/**
 * Multi-stage jobs. One request goes through several bots in order, and each stage gets what the earlier ones made.
 * This file keeps the jobs and how far each run has got. Starting a stage is the same as starting any other job, and
 * lives in center.ts.
 */
import { fromCron, type Model, MODELS, UserError, type When } from "./jobs.ts";

type Row = Record<string, any>;
type Sql = (q: string, ...a: unknown[]) => Row[];
/** `ask` holds the job before this stage until the owner says go on. */
export type Stage = { bot: string; title: string; what: string; model: Model; ask: boolean };
export type Flow = { id: string; name: string; stages: Stage[]; when: When; on: boolean; /** Runs once, so it stays out of Schedules. */ once: boolean; at: string };
/** running: a bot has it. asking: waiting for the owner's go-ahead. stuck: a stage failed or needs him. */
export type FlowRun = { id: string; flow: string; name: string; at: string; stages: Stage[]; step: number; status: "running" | "asking" | "stuck" | "done" | "stopped"; /** The run of each stage so far. */ runs: string[]; note: string; /** When it last moved. */ moved: string };

/** Marks a stage's run, followed by the flow's run and the stage's place in it. */
export const FLOW = "flow:";
/** Names the run in which Claude plans a multi-stage job. */
export const PLAN = "plan:";
export const MOST_STAGES = 8;
const clip = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);
/** A stage is known by its first line when it has no title. */
const first = (s: string) => { const l = s.split("\n")[0]!.trim(); return l.length > 60 ? `${l.slice(0, 59).trimEnd()}…` : l; };

export class Flows {
  private sql: Sql;
  constructor(sql: Sql) {
    this.sql = sql;
    sql("create table if not exists flows(id text primary key, data text not null, next integer not null)");
    sql("create table if not exists flow_runs(id text primary key, flow text not null, at text not null, status text not null, data text not null)");
  }
  list(): (Flow & { next: string })[] { return this.sql("select data, next from flows").map((r) => ({ ...JSON.parse(r.data), next: r.next ? new Date(r.next).toISOString() : "" })).sort((a, b) => a.name.localeCompare(b.name)); }
  get(id: string): Flow {
    const r = this.sql("select data from flows where id = ?", id)[0];
    if (!r) throw new UserError("That job is gone. Refresh the page.");
    return JSON.parse(r.data);
  }
  save(f: Flow, next: number) { this.sql("insert or replace into flows values(?,?,?)", f.id, JSON.stringify(f), next); }
  drop(id: string) { this.sql("delete from flows where id = ?", id); }
  due(at: number): { id: string; next: number }[] { return this.sql("select id, next from flows where next > 0 and next <= ?", at) as { id: string; next: number }[]; }
  next(): number { return this.sql("select min(next) n from flows where next > 0")[0]?.n ?? 0; }

  runs(most = 40): FlowRun[] { return this.sql("select data from flow_runs order by at desc limit ?", most).map((r) => JSON.parse(r.data)); }
  run(id: string): FlowRun | undefined { const r = this.sql("select data from flow_runs where id = ?", id)[0]; return r && JSON.parse(r.data); }
  live(): FlowRun[] { return this.sql("select data from flow_runs where status = 'running'").map((r) => JSON.parse(r.data)); }
  keep(r: FlowRun, change: Partial<FlowRun> = {}): FlowRun {
    const n = { ...r, ...change, moved: new Date().toISOString() };
    this.sql("insert or replace into flow_runs values(?,?,?,?,?)", n.id, n.flow, n.at, n.status, JSON.stringify(n));
    return n;
  }
  clean(before: string) { this.sql("delete from flow_runs where at < ? and status in ('done', 'stopped')", before); }
}

/** The stages as they were sent, checked. `bots` are the ones that may be used. */
export function checkStages(raw: unknown, bots: { id: string; name: string }[]): Stage[] {
  const list = (Array.isArray(raw) ? raw : []) as Row[];
  if (list.length < 2) throw new UserError("Add at least two stages. For one, use a single bot.");
  if (list.length > MOST_STAGES) throw new UserError(`Use at most ${MOST_STAGES} stages.`);
  return list.map((s, k) => {
    const what = clip(s.what ?? s.instructions, 12_000), bot = clip(s.bot, 40);
    if (!bots.some((b) => b.id === bot)) throw new UserError(`Pick a bot for stage ${k + 1}.`);
    if (!what) throw new UserError(`Say what stage ${k + 1} should do.`);
    return { bot, title: clip(s.title, 70) || first(what), what, model: MODELS.includes(s.model) ? s.model : "sonnet", ask: k > 0 && s.ask === true };
  });
}

/** What a bot sends when it plans one. Returns what it made, or throws with what was wrong. */
export function readPlan(v: Row, bots: { id: string; name: string }[]): { name: string; stages: Stage[]; when?: When } {
  const name = clip(v.name ?? v.title, 70);
  if (!name) throw new UserError("The plan has no name.");
  return { name, stages: checkStages(v.stages ?? v.steps, bots), ...(v.cron_expression && { when: fromCron(String(v.cron_expression)) }) };
}
/** Finds the plan in an answer that may have words around it. */
export function findPlan(text: string): Row {
  const a = text.indexOf("{"), b = text.lastIndexOf("}");
  try { if (a >= 0 && b > a) return JSON.parse(text.slice(a, b + 1)); } catch { /* said below */ }
  throw new UserError("Claude answered, but not with a plan this app can read. Try again.");
}

/** What each bot is best at, so a plan hands each stage to the right one. */
const GOOD: Record<string, string> = {
  claude: "building, code, research, writing, and any GitHub repo. The planner and builder",
  duet: "the owner's email, calendar, CRM and files, and agents that run every day",
  "grok-bot": "X and LinkedIn: finding, drafting and posting",
  muse: "images, style, brand material, Instagram and looking through the web",
  dots: "always-on work inside ChatGPT",
  chatgpt: "images and building. Nothing can wake it, so the owner has to ask it to collect its work",
};
/** The whole request for a plan. It asks for JSON in log_run, so it needs no tool a bot might not have yet. */
export const askPlan = (name: string, goal: string, bots: { id: string; name: string; runs: boolean; apps: string[] }[], agents: string[], repo: string) => `Plan a multi-stage job for my bots. Only plan it. Don't do any of the work, and change nothing.

Its name: ${name}
What I want: ${goal}

My bots:
${bots.map((b) => `- ${b.id}: ${GOOD[b.id] ?? "a bot I added myself"}.${b.apps.length ? ` Signed in to ${b.apps.join(", ")}.` : ""}${b.runs ? "" : " Can't be in a job that repeats."}`).join("\n")}
${agents.length ? `\nAgents I already have in ${repo}, each in agents/<name>/: ${agents.join(", ")}. Read the ones that matter, and use them instead of planning their work again.\n` : ""}
How it runs: one stage at a time. Each bot sees only its own instructions, plus what the stages before it reported. So write each stage's instructions in full, as if to someone who knows nothing else: what to do, what to use, what to hand on and where files go, and what finished looks like.

Rules:
- Use 2 to ${MOST_STAGES} stages, and as few as will do. Give each to the bot that is best at it.
- Set "ask" to true on any stage that sends, posts, buys, applies for or deletes anything, and wherever I should look before it goes on. It then waits for my OK.
- If I want something that repeats, add "cron_expression", daily, weekly or monthly, such as "CRON_TZ=America/Toronto 30 6 * * 1-5". Otherwise leave it out, and it runs once.
- If what I want is a new agent, give the build to claude: a folder for it in ${repo || "my agents repo"}, made from _template, and its row in the README. It shows up in Schedules by itself, where I switch it on.

Finish with log_run, status ok. Its summary must be only this JSON, with no other words before it:
{"name": "${name.replace(/"/g, "'")}", "why": "one or two sentences on how it fits together", "stages": [{"bot": "claude", "title": "A few words", "instructions": "Everything that stage needs", "ask": false}]}
If you can't plan it, use status waiting and say what you need to know.`;

/** What one stage is sent: its own instructions, its place, and how to hand on. */
export const stageOrders = (r: FlowRun, k: number) => `${r.stages[k]!.what}

This is stage ${k + 1} of ${r.stages.length} in "${r.name}", a job that goes from bot to bot. Do only this stage. ${k + 1 < r.stages.length ? `Then ${r.stages[k + 1]!.title} follows, done by another bot that sees nothing but what you report. Put your whole result in save_report under this run's id, with a link to every file you made, before you call log_run.` : "It is the last one, so its result is what the owner reads. Put it in save_report under this run's id before you call log_run."} If save_report isn't there, put the result in the log_run summary. If you need something from the owner first, use status waiting and say what.`;
