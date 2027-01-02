import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { DatabaseSync } from "node:sqlite";
import { Doorbell } from "../src/ping.ts";
import { LIMITS, Work } from "../src/work.ts";
import { PASSWORD, start } from "./local.ts";

let app: Awaited<ReturnType<typeof start>>, muse: Client, chatgpt: Client;
const use = async (c: Client, name: string, args: object) => { const t = ((await c.callTool({ name, arguments: args as any })).content as any)[0].text as string; try { return JSON.parse(t); } catch { return t; } };
const ok = async (path: string, body: object) => { const r = await app.call(path, body); assert.equal(r.status, 200, r.body.error); return r.body; };
const join_ = async (bot: string) => { const c = new Client({ name: "t", version: "1" }), { key } = await ok("key", { id: bot }); await c.connect(new StreamableHTTPClientTransport(new URL(`${app.url}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${key}` } } })); return c; };
/** Plain fetch, with no cookie and no key, the way the detector asks. */
const ping = async () => (await (await fetch(`${app.url}/api/muse/ping`)).json()) as { pending: number; version: number };
const collect = async () => { const w = await use(muse, "get_work", { bot: "muse" }); return { ...w, count: ["jobs", "changes", "decisions", "tasks"].reduce((n, k) => n + (w[k]?.length ?? 0), 0) }; };
/** Does something, and checks that the number went up (or didn't) and that pending is what get_work would give. */
async function step(what: string, work: () => Promise<unknown>, pending: number, rings = true) {
  const was = await ping(), out = await work(), is = await ping();
  assert.equal(is.pending, pending, `${what}: pending`);
  assert.ok(rings ? is.version > was.version : is.version === was.version, `${what}: version went from ${was.version} to ${is.version}`);
  return out as any;
}
const agent = (bot: string, picks = false) => `---\nbot: ${bot}\nschedule: On demand\n---\n\nDo it.${picks ? "\n\nCall claim_task for work others leave." : ""}`;
const FILES: Record<string, string> = { "agents/style-board/instructions.md": agent("muse", true), "agents/storytelling/instructions.md": agent("muse"), "agents/posts/instructions.md": agent("grok-bot", true) };
const task = (x: object = {}) => ({ from: "storytelling", to: "style-board", title: "Pick a photo", action: "Pick one", ...x });

before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "p-"));
  for (const [p, t] of Object.entries(FILES)) { mkdirSync(dirname(join(dir, "a", p)), { recursive: true }); writeFileSync(join(dir, "a", p), t); }
  const repo = execFileSync("tar", ["--format=pax", "-czf", "-", "-C", dir, "a"]);
  app = await start(repo);
  await ok("sign-in", { password: PASSWORD });
  await ok("repo", { repo: "me/my-agents", token: "good", queue: "" });
  muse = await join_("muse");
  chatgpt = await join_("chatgpt");
  // A backup that says the bot-to-bot queue lives here is the shortest way to switch it on.
  await ok("restore", { app: "control-center", jobs: [], breaks: [], here: ["bot-to-bot"] });
});
after(async () => { for (const c of [muse, chatgpt]) await c?.close(); await app?.mf.dispose(); });

test("anyone can ask, and learns two numbers and nothing else", async () => {
  const r = await fetch(`${app.url}/api/muse/ping`);
  assert.deepEqual([r.status, r.headers.get("cache-control"), r.headers.get("set-cookie")], [200, "no-store", null]);
  assert.match(await r.text(), /^\{"pending":0,"version":\d+\}$/);
  for (const [path, method] of [["muse/ping", "POST"], ["duet/ping", "GET"], ["state", "GET"]]) assert.ok([401, 403].includes((await fetch(`${app.url}/api/${path}`, { method })).status), path);
});

test("a job rings when it is queued and again when it is collected", async () => {
  await step("queue a test", () => ok("runner-test", { bot: "muse" }), 1);
  const w = await step("collect it", collect, 0);
  assert.equal(w.count, 1);
  await step("report it", () => use(muse, "log_run", { agent: w.jobs[0].id, status: "ok", summary: "x" }), 0, false);
  await step("collect nothing", collect, 0, false);
  const { id } = await step("save a job that is off", () => ok("job-save", { name: "Board", bot: "muse", instructions: "Do it" }), 0, false);
  await step("run it", () => ok("job-run", { id }), 1);
  await step("remove it while it waits", () => ok("job-remove", { id }), 0);
});

test("a job that comes due rings", async () => {
  const at = new Date(Date.now() + 61_000), two = (n: number) => String(n).padStart(2, "0"), was = await ping();
  const { id } = await ok("job-save", { name: "Due soon", bot: "muse", instructions: "Do it", when: { days: [0, 1, 2, 3, 4, 5, 6], time: `${two(at.getUTCHours())}:${two(at.getUTCMinutes())}`, tz: "UTC" } });
  await ok("job-turn", { id, on: true });
  assert.deepEqual(await ping(), was);
  for (let n = 0; n < 90 && (await ping()).pending === 0; n++) await new Promise((r) => setTimeout(r, 1000));
  const is = await ping();
  assert.deepEqual([is.pending, is.version > was.version], [1, true]);
  assert.equal((await collect()).jobs[0].job, "Due soon");
  await ok("job-remove", { id });
});

test("schedule changes and messages ring", async () => {
  await use(muse, "save_routines", { routines: [{ id: "r1", name: "Morning board", bot: "muse", cron_expression: "0 7 * * *", enabled: true }] });
  const id = (await app.call("state")).body.routines.find((r: any) => r.name === "Morning board").id;
  await step("ask for a pause", () => ok("change", { id, action: "pause", detail: "" }), 1);
  await step("write to Muse", () => ok("say", { text: "Hello", to: ["muse"] }), 2);
  assert.equal((await step("collect both", collect, 0)).count, 2);
  await step("write to another bot", () => ok("say", { text: "Hello", to: ["chatgpt"] }), 0, false);
});

test("an answer rings when it is sent, not while it is held", async () => {
  const { added } = await step("ask the owner", () => use(muse, "add_to_queue", { agent: "storytelling", items: [{ title: "A story", action: "Save it", draft: "Once" }] }), 0, false);
  await step("decide", () => ok("decide", { agent: "storytelling", id: added[0], action: "approve", text: "Once" }), 0, false);
  await step("send", () => ok("send-held", { bot: "" }), 1);
  const w = await step("collect", collect, 0);
  assert.equal(w.decisions[0].decision, "approve");
});

test("tasks count while they are open, and only for agents Muse runs", async () => {
  const { id } = await step("leave one", () => use(chatgpt, "leave_task", task()), 1);
  await step("collecting lists it but leaves it open", collect, 1, false);
  const { claim } = await step("claim", () => use(muse, "claim_task", { agent: "style-board", id }), 0);
  await step("put back", () => use(muse, "finish_task", { agent: "style-board", id, claim, outcome: "put back" }), 1);
  await step("cancel", () => ok("task-cancel", { agent: "style-board", id }), 0);
  await step("leave one for Grok Bot's agent", () => use(chatgpt, "leave_task", task({ to: "posts" })), 0, false);
  await step("leave one for an agent that takes none", () => use(chatgpt, "leave_task", task({ from: "posts", to: "storytelling" })), 0, false);
  for (let n = 0; n < 22; n++) await use(chatgpt, "leave_task", task({ title: `Photo ${n}` }));
  assert.equal((await ping()).pending, (await collect()).count);
});

test("nothing happening, and reading the repos again, leaves it alone", async () => {
  const was = await ping();
  await ok("refresh", {});
  await app.call("state");
  for (let n = 0; n < 5; n++) assert.deepEqual(await ping(), was);
});

/** The real SQL, on a database in memory. */
function open() {
  const db = new DatabaseSync(":memory:"), sql = (q: string, ...a: unknown[]) => { if (/^\s*create/i.test(q)) { db.exec(q); return []; } return db.prepare(q).all(...(a as any[])) as any[]; };
  for (const t of ["job_runs", "changes", "decisions"]) sql(`create table ${t}(id text primary key, bot text not null, owner text not null default '', status text not null)`);
  return { sql, work: new Work(sql), bell: new Doorbell(sql) };
}

test("an agent that moves takes its open tasks along, and a list that didn't change rings nothing", () => {
  const { work, bell, sql } = open(), is = () => Object.values(bell.read("muse"));
  work.leave("duet", { ...task(), to: "style-board" }, ["style-board"], LIMITS);
  assert.deepEqual([is(), bell.fresh, new Doorbell(sql).fresh], [[0, 1], true, false]);
  bell.pickers([{ agent: "style-board", bot: "muse" }]);
  assert.deepEqual(is(), [1, 2]);
  bell.pickers([{ agent: "style-board", bot: "muse" }, { agent: "posts", bot: "muse" }]); // no open tasks
  assert.deepEqual(is(), [1, 2]);
  bell.pickers([{ agent: "style-board", bot: "duet" }]);
  assert.deepEqual(is(), [0, 3]);
});

test("an answer handed from one bot to another rings, and one for others doesn't", () => {
  const { bell, sql } = open(), is = () => Object.values(bell.read("muse"));
  sql("insert into decisions values('a', 'grok-bot', '', 'queued')");
  assert.deepEqual(is(), [0, 1]);
  sql("update decisions set bot = 'muse' where id = 'a'");
  assert.deepEqual(is(), [1, 2]);
  sql("update decisions set status = 'started' where id = 'a'");
  sql("update decisions set status = 'ok' where id = 'a'");
  assert.deepEqual(is(), [0, 3]);
});

test("a poll never reads through the history", () => {
  const { sql } = open();
  for (const t of ["job_runs", "changes", "decisions"]) assert.match(sql(`explain query plan select count(*) from ${t} where bot = ?1 and status = 'queued'`, "muse")[0].detail, new RegExp(`INDEX ${t}_waiting`));
});
