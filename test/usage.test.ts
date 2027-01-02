import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test, before, after } from "node:test";
import { Usage } from "../src/usage.ts";
import { PASSWORD, start } from "./local.ts";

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

test("junk from the helper is refused, not stored", () => {
  const u = fresh();
  for (const meters of ["x", [null], [5]]) assert.notEqual(u.save({ bot: "claude", meters }), "");
  assert.equal(u.list().length, 0);
});

let app: Awaited<ReturnType<typeof start>>;
const state = async () => (await app.call("state")).body;
const helper = async (key: string, body?: object) => { const r = await fetch(`${app.url}/usage`, { method: body ? "POST" : "GET", headers: { Authorization: `Bearer ${key}` }, body: body && JSON.stringify(body) }); return { status: r.status, body: (await r.json()) as any }; };
before(async () => { app = await start(Buffer.from("")); await app.call("sign-in", { password: PASSWORD }); });
after(async () => { await app?.mf.dispose(); });

test("the button leaves word, the helper answers, and no bot is started", async () => {
  assert.match((await app.call("usage", {})).body.error, /set up first/);
  const { key } = (await app.call("usage-key", {})).body;
  assert.deepEqual((await helper(key)).body, { wanted: false });
  assert.equal((await app.call("usage", {})).status, 200);
  assert.equal((await state()).usage.asking, true);
  assert.deepEqual((await helper(key)).body, { wanted: true });
  const sent = await helper(key, { bots: [{ bot: "claude", meters: [week()] }, { bot: "muse", problem: "Can't be read" }, { bot: "nobody", problem: "x" }, { bot: "grok-bot", meters: [week({ used_percent: 400 })] }] });
  assert.deepEqual([sent.body.saved.claude, sent.body.saved.muse], ["saved", "saved"]);
  assert.match(sent.body.saved.nobody + sent.body.saved["grok-bot"], /no bot.*0 to 100/);
  const s = await state();
  assert.deepEqual([s.usage.asking, s.usage.readings.length, s.jobRuns.length], [false, 2, 0]);
  assert.deepEqual((await helper(key)).body, { wanted: false });
  assert.ok(!app.sent.some((x) => x.url.includes("/fire")));
});

test("the helper's key opens nothing else, and no other key opens this", async () => {
  const { key } = (await app.call("usage-key", {})).body, muse = (await app.call("key", { id: "muse" })).body.key;
  for (const k of ["", "cck_wrong", muse]) assert.equal((await helper(k)).status, 401);
  assert.equal((await fetch(`${app.url}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: "{}" })).status, 401);
  assert.equal((await fetch(`${app.url}/archive`, { headers: { Authorization: `Bearer ${key}` } })).status, 401);
  assert.equal((await helper(key, { bots: "x" })).status, 400);
});
