import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { findPlan } from "../src/flows.ts";
import { mine } from "../src/match.ts";
import { PASSWORD, start } from "./local.ts";

let app: Awaited<ReturnType<typeof start>>, muse: Client, grok: Client;
const ok = async (path: string, body: object) => { const r = await app.call(path, body); assert.equal(r.status, 200, r.body.error); return r.body; };
const state = async () => (await app.call("state")).body, last = async () => (await state()).flowRuns[0];
const join = async (key: string) => { const c = new Client({ name: "t", version: "1" }); await c.connect(new StreamableHTTPClientTransport(new URL(`${app.url}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${key}` } } })); return c; };
const use = async (c: Client, name: string, args: object) => { const t = ((await c.callTool({ name, arguments: args as any })).content as any)[0].text; try { return JSON.parse(t); } catch { return t; } };
const take = async (c: Client, bot: string) => (await use(c, "get_work", { bot })).jobs;
const two = [{ bot: "muse", what: "Find three ideas." }, { bot: "scout", title: "Write them up", what: "Write each one up.", ask: true }];

before(async () => {
  app = await start(Buffer.alloc(0));
  await ok("sign-in", { password: PASSWORD });
  muse = await join((await ok("key", { id: "muse" })).key);
  await ok("bot-add", { name: "Scout", home: "" }); grok = await join((await ok("key", { id: "scout" })).key);
  for (const [id, c] of [["muse", muse], ["scout", grok]] as const) { await ok("runner-test", { bot: id }); await use(c, "log_run", { agent: (await take(c, id))[0].id, status: "ok", summary: "x" }); }
});
after(async () => { for (const c of [muse, grok]) await c?.close(); await app?.mf.dispose(); });

test("each stage gets what the one before it made, and waits for the owner where he asked", async () => {
  await ok("flow-save", { name: "Ideas", stages: two });
  const [a] = await take(muse, "muse"); assert.equal(a.job, "Ideas, stage 1"); assert.match(a.instructions, /Find three ideas[\s\S]*stage 1 of 2[\s\S]*Write them up follows/);
  assert.equal((await take(grok, "scout")).length, 0);
  await use(muse, "save_report", { agent: a.id, title: "Three ideas", report: "One, two, three" }); await use(muse, "log_run", { agent: a.id, status: "ok", summary: "Found three" });
  assert.deepEqual([(await last()).status, (await last()).step, (await take(grok, "scout")).length], ["asking", 1, 0]);
  await ok("flow-step", { id: (await last()).id, what: "go", note: "Keep them short" });
  const [b] = await take(grok, "scout"); assert.match(b.context, /Stage 1[\s\S]*Found three[\s\S]*One, two, three/); assert.match(b.instructions, /Keep them short/);
  await use(grok, "log_run", { agent: b.id, status: "ok", summary: "Written" });
  const r = await last(); assert.deepEqual([r.status, r.note, r.runs.map((x: any) => x.status)], ["done", "Written", ["ok", "ok"]]);
  assert.equal((await app.call("flow-step", { id: r.id, what: "go" })).status, 400);
});

test("a stage that fails holds the job until it is tried again, skipped or stopped", async () => {
  await ok("flow-save", { name: "Shaky", stages: two.map((s) => ({ ...s, ask: false })) });
  await use(muse, "log_run", { agent: (await take(muse, "muse"))[0].id, status: "failed", summary: "No sign-in" });
  assert.deepEqual([(await last()).status, (await last()).note], ["stuck", "No sign-in"]);
  await ok("flow-step", { id: (await last()).id, what: "again" }); await use(muse, "log_run", { agent: (await take(muse, "muse"))[0].id, status: "waiting", summary: "Which account?" });
  assert.equal((await last()).status, "stuck");
  await ok("flow-step", { id: (await last()).id, what: "skip" }); assert.equal((await last()).step, 1);
  await ok("flow-step", { id: (await last()).id, what: "stop" }); assert.deepEqual([(await last()).status, (await take(grok, "scout")).length], ["stopped", 0]);
});

test("a repeating one is a schedule, with files every stage can open, and only for bots that take schedules", async () => {
  const when = { days: [1], monthday: 0, time: "07:00", tz: "America/Toronto" };
  const f = await (await fetch(`${app.url}/api/file`, { method: "POST", headers: { Origin: app.url, Cookie: app.cookie(), "X-File-Name": "brand.txt" }, body: "Blue" })).json() as any;
  const { id } = await ok("flow-save", { name: "Weekly", stages: two, when, files: [f.id] });
  let w = (await state()).flows.find((x: any) => x.id === id); assert.deepEqual([w.on, w.once, !!w.next, w.files[0].name], [true, false, true, "brand.txt"]);
  await ok("flow-turn", { id, on: false }); w = (await state()).flows.find((x: any) => x.id === id); assert.deepEqual([w.on, w.next], [false, ""]);
  await ok("flow-run", { id }); const [a] = await take(muse, "muse"); assert.match(a.context, /brand\.txt/); assert.equal((await use(muse, "get_file", { id: f.id })).text, "Blue");
  assert.match((await app.call("flow-run", { id })).body.error, /already running/);
  assert.match((await app.call("flow-save", { name: "Weekly", stages: two, when })).body.error, /already a job/);
  assert.match((await app.call("flow-save", { name: "One", stages: two.slice(0, 1) })).body.error, /at least two/);
  assert.match((await app.call("flow-save", { name: "Chat", stages: [{ bot: "chatgpt", what: "x" }, two[0]], when })).body.error, /ChatGPT doesn't take schedules/);
  await ok("flow-remove", { id }); assert.ok(!(await state()).flows.some((x: any) => x.id === id));
});

test("a plan from a bot waits for the owner, and only he can start it", async () => {
  await use(muse, "ask_bot", { bot: "muse", title: "Brand week", instructions: "A week of posts", why: "Plays to each bot", stages: [{ bot: "muse", title: "Gather", instructions: "Gather." }, { bot: "scout", title: "Post", instructions: "Post it.", ask: true }], cron_expression: "CRON_TZ=America/Toronto 0 9 * * 1" });
  const i = (await state()).queue.find((x: any) => x.agent === "handoffs"); assert.deepEqual([i.suggestion.flow.stages.length, i.suggestion.flow.when.days], [2, [1]]);
  assert.match((await app.call("decide", { agent: "handoffs", id: i.id, action: "approve", text: "x" })).body.error, /check its stages/);
  assert.ok(!(await state()).flows.some((f: any) => f.name === "Brand week"));
  await ok("flow-save", { ...i.suggestion.flow, item: i.id });
  const s = await state(); assert.ok(s.flows.some((f: any) => f.name === "Brand week" && f.on)); assert.ok(!s.queue.some((x: any) => x.id === i.id));
  assert.match(JSON.stringify(await use(muse, "ask_bot", { bot: "muse", title: "Bad", instructions: "x", stages: [{ bot: "nobody", title: "a", instructions: "b" }, { bot: "muse", title: "a", instructions: "b" }] })), /Pick a bot for stage 1/);
});

test("a plan is found in an answer with words around it", () => {
  assert.equal(findPlan('Here it is:\n```json\n{"name":"A","stages":[]}\n```\nRan on: Opus').name, "A");
  assert.throws(() => findPlan("I couldn't."), /not with a plan/);
});

test("your own icon is a picture, never a file that can run", async () => {
  const put = (id: string, body: any) => fetch(`${app.url}/api/icon?id=${encodeURIComponent(id)}`, { method: "POST", headers: { Origin: app.url, Cookie: app.cookie() }, body }), png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1]);
  assert.equal((await put("bot/muse", png)).status, 200);
  assert.ok((await state()).icons["bot/muse"]);
  const r = await fetch(`${app.url}/api/icon?id=bot/muse`, { headers: { Cookie: app.cookie() } }); assert.deepEqual([r.status, r.headers.get("content-type")], [200, "image/png"]);
  assert.equal((await fetch(`${app.url}/api/icon?id=bot/muse`)).status, 401);
  assert.equal((await put("bot/muse", "<svg onload=alert(1)>")).status, 400); assert.equal((await put("../x", png)).status, 400);
  await ok("icon-drop", { id: "bot/muse" }); assert.equal((await state()).icons["bot/muse"], undefined);
});

test("only schedules that belong to an agent in the agents repo are kept", () => {
  const agents = [{ name: "jobs", bot: "grok-bot", runs: '"Job sweep", Monday' }, { name: "x-posts", bot: "grok-bot", runs: '"X idea drafts", daily; "X weekly scorecard", Sundays' }, { name: "finance", bot: "duet", runs: "On demand" }, { name: "research-screeners", bot: "duet", runs: '"research-screeners", daily' }];
  const r = (name: string, bot = "grok-bot", owner = "") => ({ id: name, bot, owner, name, enabled: true, lastRun: "" });
  const got = mine([r("Job application sweeps (Monday/Wednesday/Friday)"), r("X idea drafts"), r("Research_screeners", "duet"), r("Heartbeat", "duet"), r("Morning brief", "duet"), r("Daily sweep"), r("X weekly")], agents);
  assert.deepEqual(got.map((x) => [x.agent, x.slot]), [["jobs", "Job sweep"], ["x-posts", "X idea drafts"], ["research-screeners", "research-screeners"]]);
  assert.equal(mine([r("Heartbeat")], [], true).length, 1);
});
