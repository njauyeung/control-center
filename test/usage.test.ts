import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { after, before, test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { HOW_TO_SAY, readUsage, Usage } from "../src/usage.ts";
import { PASSWORD, start } from "./local.ts";

const fresh = () => { const db = new DatabaseSync(":memory:"); return new Usage((q, ...a) => db.prepare(q).all(...(a as any[])) as any[]); };
const week = (x: object = {}) => ({ name: "Weekly", used_percent: 74, resets_at: "2027-01-03T16:00:00-05:00", ...x });

test("a bot that can't see its usage keeps its last numbers", () => {
  const u = fresh();
  assert.equal(u.save("duet", { limits: [week()] }, new Date("2027-01-02T05:00Z")), "");
  assert.deepEqual(u.list()[0].meters, [{ label: "Weekly", used: 74, resets: "2027-01-03T21:00:00.000Z", detail: "" }]);
  assert.equal(u.save("duet", { problem: "No usage tool" }, new Date("2027-01-02T06:00Z")), "");
  const [r] = u.list();
  assert.deepEqual([r.at, r.meters.length, r.problem], ["2027-01-02T05:00:00.000Z", 1, "No usage tool"]);
  u.save("duet", { limits: [week()] });
  assert.equal(u.list()[0].problem, "");
});

test("numbers that can't be right are refused", () => {
  const u = fresh();
  for (const [m, why] of [[week({ used_percent: 140 }), /0 to 100/], [week({ resets_at: "Sunday" }), /full time/], [week({ resets_at: "2027-01-03T16:00:00" }), /offset/], [week({ name: " " }), /name/]] as const) assert.match(u.save("duet", { limits: [m] }), why);
  assert.match(u.save("duet", {}), /problem/);
  assert.equal(u.list().length, 0);
});

let app: Awaited<ReturnType<typeof start>>, muse: Client, gpt: Client;
const state = async () => (await app.call("state")).body;
const use = async (c: Client, name: string, args: object) => { const t = ((await c.callTool({ name, arguments: args as any })).content as any)[0].text as string; try { return JSON.parse(t); } catch { return t; } };
const join = async (id: string) => { const { key } = (await app.call("key", { id })).body, c = new Client({ name: "t", version: "1" }); await c.connect(new StreamableHTTPClientTransport(new URL(`${app.url}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${key}` } } })); return c; };
before(async () => {
  app = await start(Buffer.from(""));
  await app.call("sign-in", { password: PASSWORD });
  muse = await join("muse"); gpt = await join("chatgpt");
});
after(async () => { for (const c of [muse, gpt]) await c?.close(); await app?.mf.dispose(); });

test("one press asks each bot once, and its answer closes the request", async () => {
  assert.match((await app.call("usage", {})).body.error, /set up/);
  await app.call("runner-test", { bot: "muse" });
  const t = await use(muse, "get_work", { bot: "muse" });
  await use(muse, "log_run", { agent: t.jobs[0].id, status: "ok", summary: "x" });
  assert.deepEqual((await app.call("usage", {})).body, { asked: 1 });
  assert.deepEqual((await state()).usage.asking, ["muse"]);
  assert.match((await app.call("usage", {})).body.error, /Already asking/);
  const w = await use(muse, "get_work", { bot: "muse" });
  assert.deepEqual(w.changes.map((c: any) => c.action), ["usage"]);
  assert.match(w.changes[0].detail, /report_usage[\s\S]*never estimate|never estimate[\s\S]*report_usage/);
  assert.match(await use(muse, "report_usage", { limits: [week({ used_percent: 400 })] }), /Not saved/);
  assert.deepEqual((await state()).usage.asking, ["muse"]);
  assert.match(await use(muse, "report_usage", { limits: [week()] }), /^Saved/);
  const s = await state();
  assert.deepEqual([s.usage.asking, s.usage.readings.map((r: any) => r.bot)], [[], ["muse"]]);
  assert.deepEqual((await use(muse, "get_work", { bot: "muse" })).changes, []);
});

test("a request left open is replaced, never doubled, and a failed run is shown as the reason", async () => {
  await app.call("usage", {});
  const w = await use(muse, "get_work", { bot: "muse" });
  await use(muse, "log_run", { agent: w.changes[0].id, status: "failed", summary: "No usage tool here" });
  const [r] = (await state()).usage.readings;
  assert.deepEqual([r.problem, r.meters.length], ["No usage tool here", 1]);
  assert.equal((await app.call("usage", {})).status, 200);
  assert.equal((await use(muse, "get_work", { bot: "muse" })).changes.length, 1);
});

test("two bots on one plan share one answer", async () => {
  await use(gpt, "report_usage", { limits: [week({ used_percent: 9 })] });
  const { usage } = await state();
  assert.deepEqual([usage.from.chatgpt, usage.from.dots, usage.from.claude, usage.from.duet], ["dots", "dots", "duet", "duet"]);
  assert.equal(usage.readings.find((r: any) => r.bot === "dots").meters[0].used, 9);
});

test("usage written as text is read, and only numbers that are really there", () => {
  assert.deepEqual(readUsage(HOW_TO_SAY), [{ name: "Weekly", used_percent: 74, resets_at: "2027-01-03T16:00:00-05:00" }, { name: "5-hour", used_percent: 10, resets_at: "2027-01-02T05:00:00-05:00" }]);
  assert.deepEqual(readUsage("Usage: Weekly: 93.5% used, resets Sunday"), [{ name: "Weekly", used_percent: 93.5 }]);
  assert.deepEqual(readUsage("- Weekly limit: 91% left"), [{ name: "Weekly limit", used_percent: 9 }]);
  for (const t of ["", "I checked my usage", "About 74 percent"]) assert.deepEqual(readUsage(t), []);
});

test("a bot without the new tool answers with log_run, and its open problem closes", async () => {
  await use(muse, "report_problem", { what: "My connector does not expose report_usage.", agent: "muse" });
  await use(muse, "report_problem", { what: "Something else broke.", agent: "muse" });
  const ask = async () => { await use(muse, "report_usage", { problem: "x" }); await app.call("usage", {}); return (await use(muse, "get_work", { bot: "muse" })).changes[0]; };
  const c = await ask();
  assert.ok(c.detail.includes(`agent "${c.id}"`));
  assert.match(await use(muse, "log_run", { agent: c.id, status: "ok", summary: "All checked" }), /Not saved.*Weekly/s);
  assert.deepEqual((await state()).usage.asking, ["muse"]);
  assert.match(await use(muse, "log_run", { agent: c.id, status: "ok", summary: "Weekly: 41% used, resets 2027-01-05T09:00:00-05:00" }), /^Saved/);
  const s = await state(), r = s.usage.readings.find((x: any) => x.bot === "muse");
  assert.deepEqual([r.meters[0].used, r.problem, s.usage.asking], [41, "", []]);
  assert.deepEqual(s.breaks.map((b: any) => !!b.fixed).sort(), [false, true]);
});

test("one card asks only its own plan, and Claude's card asks Duet", async () => {
  await use(muse, "report_usage", { limits: [week()] });
  assert.match((await app.call("usage", { bot: "claude" })).body.error, /\w/);
  assert.deepEqual((await state()).usage.asking, []);
  assert.deepEqual((await app.call("usage", { bot: "muse" })).body, { asked: 1 });
  assert.match((await app.call("usage", { bot: "muse" })).body.error, /Already/);
  assert.equal((await app.call("usage", { bot: "nobody" })).status, 400);
});
