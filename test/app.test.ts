import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { connect, PASSWORD, start } from "./local.ts";

let app: Awaited<ReturnType<typeof start>>, bot: Client;
const long = "x".repeat(110);

before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "repo-")), a = join(dir, "me-agents-abc/agents/jobs");
  mkdirSync(join(a, "data/queue"), { recursive: true });
  mkdirSync(join(a, "skills"), { recursive: true });
  writeFileSync(join(a, "instructions.md"), "Find jobs. Read `skills/" + long + ".md`.");
  writeFileSync(join(a, "skills", long + ".md"), "A long name.");
  writeFileSync(join(a, "data/queue/1.json"), JSON.stringify({ id: "1", title: "Apply", rag: "red" }));
  app = await start(execFileSync("tar", ["--format=pax", "-czf", "-", "-C", dir, "me-agents-abc"]));
});
after(async () => { await bot?.close(); await app.mf.dispose(); });

test("nothing works before signing in", async () => {
  assert.equal((await app.call("state")).status, 401);
  assert.equal((await app.call("send", { bot: "claude", text: "hi" })).status, 401);
  assert.equal((await app.call("sign-in", { password: "wrong" })).status, 400);
  assert.equal((await app.call("sign-in", { password: PASSWORD }, { Origin: "https://evil.test" })).status, 403);
  assert.equal((await app.call("sign-in", { password: PASSWORD })).status, 200);
});

test("reads the agents repo", async () => {
  assert.match((await app.call("repo", { repo: "me/agents", token: "bad" })).body.error, /refused that token/);
  assert.equal((await app.call("repo", { repo: "https://github.com/me/agents", token: "good" })).status, 200);
  const s = (await app.call("state")).body;
  assert.deepEqual([s.agents[0].name, s.agents[0].missing, s.queue[0].title, s.repo], ["jobs", [], "Apply", "me/agents"]);
});

test("a message goes out on the plan, and the answer comes back", async () => {
  assert.match((await app.call("send", { bot: "claude", text: "hi" })).body.error, /Connect Claude/);
  await app.call("bot-connect", { id: "claude", url: "https://api.anthropic.com/v1/claude_code/routines/trig_1/fire", key: "sk-ant-oat01-secret" });
  await app.call("phone-add", { endpoint: "https://web.push.apple.com/abc" });
  assert.equal((await app.call("send", { bot: "claude", agent: "jobs", text: "How many jobs?" })).status, 200);
  const out = app.sent.findLast((x) => x.url.includes("anthropic"))!;
  assert.equal(out.headers.authorization, "Bearer sk-ant-oat01-secret");
  const { command_id, message, agent } = JSON.parse(JSON.parse(out.body).text);
  assert.deepEqual([message, agent], ["How many jobs?", "jobs"]);

  assert.equal(await connect(app.url, "wrong password"), "");
  const key = await connect(app.url, PASSWORD);
  assert.ok(key);
  bot = new Client({ name: "test", version: "1" });
  await bot.connect(new StreamableHTTPClientTransport(new URL(`${app.url}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${key}` } } }));
  assert.equal((await bot.listTools()).tools.length, 8);
  const nudges = () => app.sent.filter((x) => x.url.includes("push.apple")).length, was = nudges();
  await bot.callTool({ name: "reply", arguments: { command_id, text: "One." } });
  const [m] = (await app.call("messages?bot=claude")).body;
  assert.deepEqual([m.reply, m.status, m.watch], ["One.", "done", "https://claude.ai/code/session_1"]);
  assert.equal(nudges(), was + 1);
  assert.equal((await app.call("notices")).body[0].title, "Claude replied");
});

test("a bot that checks in gets each message once", async () => {
  await app.call("send", { bot: "duet", text: "Morning" });
  const take = async () => JSON.parse(((await bot.callTool({ name: "get_messages", arguments: { bot: "duet" } })).content as any)[0].text);
  assert.equal((await take())[0].message, "Morning");
  assert.deepEqual(await take(), []);
});

test("bots report routines, runs and problems", async () => {
  await bot.callTool({ name: "save_routines", arguments: { routines: [{ id: "1", name: "Sweep", bot: "duet", enabled: true, cron_expression: "0 9 * * *", last_status: "ROUTINE_RUN_STATUS_FAILED", apps: ["Google_Drive"] }] } });
  await bot.callTool({ name: "log_run", arguments: { agent: "jobs", status: "failed", summary: "No page" } });
  await bot.callTool({ name: "report_problem", arguments: { what: "It stopped" } });
  const s = (await app.call("state")).body;
  assert.deepEqual([s.routines[0].schedule, s.routines[0].lastStatus, s.runs[0].status, s.breaks[0].state], ["Daily 9:00 AM UTC", "failed", "failed", "open"]);
  await app.call("fix", { id: s.breaks[0].id, fix: "Restarted" });
  assert.equal((await app.call("state")).body.breaks[0].state, "fix holding");
});

test("a bot can sign in with its own key, and only act as itself", async () => {
  const { key } = (await app.call("key", { id: "muse" })).body;
  const join = async (k: string) => { const c = new Client({ name: "muse", version: "1" }); await c.connect(new StreamableHTTPClientTransport(new URL(`${app.url}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${k}` } } })); return c; };
  const muse = await join(key);
  await app.call("send", { bot: "duet", text: "Not for Muse" });
  assert.deepEqual(JSON.parse(((await muse.callTool({ name: "get_messages", arguments: { bot: "duet" } })).content as any)[0].text), []);
  await muse.callTool({ name: "save_routines", arguments: { routines: [{ name: "Weekly review", bot: "claude", enabled: true, schedule: "Sundays 6 PM" }] } });
  const s = (await app.call("state")).body, by = (b: string) => s.routines.filter((r: any) => r.bot === b).map((r: any) => r.name);
  assert.deepEqual([by("muse"), by("duet")], [["Weekly review"], ["Sweep"]]);
  assert.ok(s.bots.find((b: any) => b.id === "muse").seen && !JSON.stringify(s).includes(key));
  await muse.close();
  await app.call("key-drop", { id: "muse" });
  await assert.rejects(join(key));
});

test("each Grok bot reports its own list without erasing the others", async () => {
  const save = (reporter: string, name: string, b = "grok-bot") => bot.callTool({ name: "save_routines", arguments: { reporter, routines: [{ name, bot: b, enabled: true }] } });
  await save("Events", "Luma scan"); await save("LinkedIn", "Old"); await save("LinkedIn", "Comments");
  assert.match(((await save("", "x", "nobody")) as any).content[0].text, /no bot "nobody"/);
  const names = (await app.call("state")).body.routines.filter((r: any) => r.bot === "grok-bot").map((r: any) => `${r.owner}: ${r.name}`);
  assert.deepEqual(names.sort(), ["Events: Luma scan", "LinkedIn: Comments"]);
});

test("a schedule change waits for the check-in, and a newer one replaces it", async () => {
  await bot.callTool({ name: "save_routines", arguments: { routines: [{ id: "trig_9", name: "Drafts", bot: "duet", enabled: true }] } });
  assert.equal((await app.call("schedule", { id: "nope", action: "pause" })).status, 400);
  await app.call("schedule", { id: "trig_9", action: "pause" });
  await app.call("schedule", { id: "trig_9", action: "change", detail: "Run at 8 AM" });
  const got = JSON.parse(((await bot.callTool({ name: "get_messages", arguments: { bot: "schedules" } })).content as any)[0].text);
  assert.deepEqual(got.map((m: any) => m.message), ['Change the scheduled task "Drafts" (trig_9): Run at 8 AM']);
  await bot.callTool({ name: "reply", arguments: { command_id: got[0].command_id, text: "Now 8 AM." } });
  assert.deepEqual((await app.call("state")).body.changes.map((c: any) => [c.routine, c.status, c.reply]), [["trig_9", "done", "Now 8 AM."]]);
  assert.equal((await app.call("notices")).body[0].title, "Schedule updated");
});

test("saved keys never reach the page, and signing out works", async () => {
  const text = JSON.stringify((await app.call("state")).body);
  assert.ok(!text.includes("sk-ant") && !text.includes('"good"'));
  await app.call("sign-out", {});
  assert.equal((await app.call("state")).status, 401);
});

test("guessing the password is cut off", async () => {
  for (let i = 0; i < 8; i++) await app.call("sign-in", { password: "guess" });
  assert.match((await app.call("sign-in", { password: PASSWORD })).body.error, /Too many/);
});
