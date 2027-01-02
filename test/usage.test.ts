import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test, before, after } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { askUsage, Usage } from "../src/usage.ts";
import { connect, PASSWORD, start } from "./local.ts";

const fresh = () => { const db = new DatabaseSync(":memory:"); return new Usage((q, ...a) => { const s = db.prepare(q); return s.all(...(a as any[])) as any[]; }); };
const week = (x: object = {}) => ({ label: "This week", used_percent: 74, resets_at: "2027-01-03T16:00:00-05:00", ...x });

test("a reading is kept, and a page that can't be read keeps the last one", () => {
  const u = fresh();
  assert.equal(u.save({ bot: "claude", meters: [week()] }, new Date("2027-01-02T05:00Z")), "");
  assert.deepEqual(u.list()[0].meters, [{ label: "This week", used: 74, resets: "2027-01-03T21:00:00.000Z", detail: "" }]);
  assert.equal(u.save({ bot: "claude", problem: "Signed out in Chrome" }, new Date("2027-01-02T06:00Z")), "");
  const [r] = u.list();
  assert.deepEqual([r.at, r.meters.length, r.problem, r.tried], ["2027-01-02T05:00:00.000Z", 1, "Signed out in Chrome", "2027-01-02T06:00:00.000Z"]);
  assert.equal(u.save({ bot: "claude", meters: [week({ used_percent: 75 })] }), "");
  assert.equal(u.list()[0].problem, "");
  u.save({ bot: "muse", problem: "Signed out" });
  assert.deepEqual(u.list().find((x) => x.bot === "muse")!.meters, []);
});

test("numbers that can't be right are refused", () => {
  const u = fresh();
  for (const [m, why] of [[week({ used_percent: 140 }), /0 to 100/], [week({ resets_at: "Sunday 4 PM" }), /full time/], [week({ resets_at: "2027-01-03T16:00:00" }), /offset/], [week({ label: " " }), /label/]] as const) assert.match(u.save({ bot: "claude", meters: [m] }), why);
  assert.match(u.save({ bot: "claude" }), /problem/);
  assert.equal(u.list().length, 0);
});

test("the run is told every page, to only look, and never to guess", () => {
  const t = askUsage([{ bot: "muse", name: "Muse", page: "https://muse.test", find: "Look." }]);
  assert.match(t, /- muse \(Muse\): https:\/\/muse\.test Look\./);
  assert.match(t, /never sign in[\s\S]*Never guess/);
});

let app: Awaited<ReturnType<typeof start>>, claude: Client, muse: Client;
const use = async (c: Client, args: object, name = "report_usage") => ((await c.callTool({ name, arguments: args as any })).content as any)[0].text as string;
const join = async (key: string) => { const c = new Client({ name: "t", version: "1" }); await c.connect(new StreamableHTTPClientTransport(new URL(`${app.url}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${key}` } } })); return c; };
const state = async () => (await app.call("state")).body;
before(async () => {
  app = await start(Buffer.from(""));
  await app.call("sign-in", { password: PASSWORD });
  claude = await join(await connect(app.url, PASSWORD));
  muse = await join((await app.call("key", { id: "muse" })).body.key);
});
after(async () => { for (const c of [claude, muse]) await c?.close(); await app?.mf.dispose(); });

test("the button starts one Claude run, and its numbers reach the page", async () => {
  assert.match((await app.call("usage", {})).body.error, /Settings/);
  await app.call("runner", { url: "https://api.anthropic.com/v1/claude_code/routines/trig_o/fire", key: "sk-ant-oat01-one" });
  await app.call("runner-test", {});
  const last = () => JSON.parse(JSON.parse(app.sent.filter((x) => x.url.includes("/fire")).at(-1)!.body).text);
  await use(claude, { agent: last().run_id, status: "ok", summary: "x\nInstructions version: 2\nRan on: Opus 5.6, Sonnet 5.6, Haiku 5.5" }, "log_run");
  assert.equal((await app.call("usage", {})).status, 200);
  assert.match(last().instructions, /claude\.ai\/settings\/usage[\s\S]*grok\.com[\s\S]*chatgpt\.com/);
  assert.equal((await state()).usage.asking, true);
  const fires = app.sent.filter((x) => x.url.includes("/fire")).length;
  assert.match((await app.call("usage", {})).body.error, /already/);
  assert.equal(app.sent.filter((x) => x.url.includes("/fire")).length, fires);
  const said = await use(claude, { bots: [{ bot: "claude", meters: [week()] }, { bot: "muse", problem: "Signed out" }, { bot: "nobody", problem: "x" }] });
  assert.equal(said, "claude: saved.\nmuse: saved.\nnobody: not saved. There is no bot with that name.");
  await use(claude, { agent: last().run_id, status: "failed", summary: "Chrome was closed" }, "log_run");
  const s = await state();
  assert.deepEqual([s.usage.asking, s.usage.readings.length, s.breaks.length], [false, 2, 0]);
});

test("bots that don't read the pages don't get the tool", async () => assert.ok(!(await muse.listTools()).tools.some((t) => t.name === "report_usage")));
