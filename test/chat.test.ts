import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { Client as NewClient, StreamableHTTPClientTransport as NewTransport } from "@modelcontextprotocol/client";
import { TasksClientExtension } from "@modelcontextprotocol/client/ext/tasks";
import { connect, PASSWORD, start } from "./local.ts";

let app: Awaited<ReturnType<typeof start>>, claude: Client, muse: Client, grok: Client, gpt: Client, claudeKey = "";
const join_ = async (key: string) => { const c = new Client({ name: "t", version: "1" }); await c.connect(new StreamableHTTPClientTransport(new URL(`${app.url}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${key}` } } })); return c; };
const use = async (c: Client, name: string, args: object) => { const t = ((await c.callTool({ name, arguments: args as any })).content as any)[0].text as string; try { return JSON.parse(t); } catch { return t; } };
const state = async () => (await app.call("state")).body;
const ok = async (path: string, body: object) => { const r = await app.call(path, body); assert.equal(r.status, 200, r.body.error); return r.body; };
const err = async (body: object) => (await app.call("say", body)).body.error;

before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "c-"));
  for (const [name, bot] of [["jobs", "grok-bot"], ["notes", "muse"]]) { mkdirSync(join(dir, `a/agents/${name}`), { recursive: true }); writeFileSync(join(dir, `a/agents/${name}/instructions.md`), `---\nname: ${name}\nbot: ${bot}\n---\n\nDo it.`); }
  app = await start(execFileSync("tar", ["--format=pax", "-czf", "-", "-C", dir, "a"]));
  await ok("sign-in", { password: PASSWORD });
  await ok("repo", { repo: "me/agents", token: "good", queue: "" });
  claude = await join_(claudeKey = await connect(app.url, PASSWORD));
  muse = await join_((await ok("key", { id: "muse" })).key);
  grok = await join_(await connect(app.url, PASSWORD, "https://www.cursor.com/agents/mcp/oauth/callback"));
  gpt = await join_(await connect(app.url, PASSWORD, "https://chatgpt.com/connector/oauth/x"));
});
after(async () => { for (const c of [claude, muse, grok, gpt]) await c?.close(); await app?.mf.dispose(); });

test("one message reaches each bot picked, once, and each answers for itself", async () => {
  assert.match(await err({ text: " ", to: ["muse"] }), /Write a message/);
  assert.match(await err({ text: "Hi", to: [] }), /Pick who/);
  assert.match(await err({ text: "Hi", to: ["muse", "duet"] }), /isn't set up/);
  assert.match(await err({ text: "Hi", to: ["muse"], agent: "jobs" }), /one of its own agents/);
  assert.equal((await state()).chat.length, 0);
  assert.deepEqual(await ok("say", { text: "What are you working on?", to: ["muse", "chatgpt"] }), { sent: 2 });
  const got = await use(muse, "get_work", { bot: "muse" }), m = got.decisions[0];
  assert.deepEqual([m.decision, m.note, m.earlier, m.agent, m.title, m.subject], ["message", "What are you working on?", [], undefined, undefined, undefined]);
  assert.match(got.how, /chat page/);
  assert.equal((await use(muse, "get_work", { bot: "muse" })).decisions, undefined);
  assert.match(await use(grok, "reply", { id: m.id, text: "Me" }), /another bot/);
  assert.equal(await use(muse, "reply", { id: m.id, text: "Two **reels**" }), "Sent.");
  const g = (await use(gpt, "get_work", { bot: "chatgpt" })).decisions[0];
  // A bot without the new tool answers with log_run.
  assert.equal(await use(gpt, "log_run", { agent: g.id, status: "waiting", summary: "Which project?" }), "Sent.");
  const c = (await state()).chat;
  assert.deepEqual((await app.call("chat")).body, c);
  assert.deepEqual(c.map((x: any) => [x.who, x.body, x.seen]), [["you", "What are you working on?", true], ["muse", "Two **reels**", false], ["chatgpt", "Which project?", false]]);
  assert.deepEqual(c[0].to.map((d: any) => [d.bot, d.status]), [["muse", "ok"], ["chatgpt", "waiting"]]);
  await ok("chat-read", {});
  assert.ok((await state()).chat.every((x: any) => x.seen));
});

test("a bot is told what you two said before, and never what another bot said", async () => {
  await ok("say", { text: "Carry on", to: ["muse"], agent: "notes" });
  const m = (await use(muse, "get_work", { bot: "muse" })).decisions[0];
  assert.deepEqual([m.agent, m.earlier], ["notes", [{ from: "owner", text: "What are you working on?" }, { from: "you", text: "Two **reels**" }]]);
  await use(muse, "reply", { id: m.id, text: "Started" });
  await use(muse, "reply", { id: m.id, text: "Finished" });
  assert.equal(await use(muse, "log_run", { agent: m.id, status: "ok", summary: "Same again" }), "Recorded.");
  assert.deepEqual((await state()).chat.slice(-2).map((x: any) => [x.agent, x.body]), [["notes", "Started"], ["notes", "Finished"]]);
});

test("a message can be taken back until it is collected, and sits apart from the queue", async () => {
  await ok("say", { text: "Never mind", to: ["muse"] });
  const s = await state(), d = s.chat.at(-1).to[0];
  assert.deepEqual([d.status, s.pending.length, s.asks.length], ["queued", 0, 0]);
  await ok("undecide", { id: d.id });
  assert.equal((await use(muse, "get_work", { bot: "muse" })).decisions, undefined);
});

test("Claude gets each message as a run, and the run's own summary is the answer if it never replied", async () => {
  assert.match(await err({ text: "Hi", to: ["claude"] }), /isn't set up/);
  await ok("runner", { bot: "claude", url: "https://api.anthropic.com/v1/claude_code/routines/trig_1/fire", key: "t" });
  await ok("runner-test", {});
  await use(claude, "log_run", { agent: (await state()).jobRuns[0].id, status: "ok", summary: "Instructions version: 2\nRan on: opus, sonnet, haiku" });
  await ok("say", { text: "Say hello", to: ["claude"] });
  const fired = app.sent.filter((x) => x.url.includes("api.anthropic.com")).at(-1)!, run = JSON.parse(JSON.parse(fired.body).text), inside = JSON.parse(run.instructions.match(/\{"decisions".*\}/)![0]).decisions;
  assert.deepEqual([run.job, inside.length, inside[0].note], ["Your message", 1, "Say hello"]);
  await use(claude, "log_run", { agent: run.run_id, status: "ok", summary: "Hello\nRan on: Sonnet" });
  const s = await state();
  assert.deepEqual([s.chat.at(-1).who, s.chat.at(-1).body, s.chat.at(-2).to[0].status], ["claude", "Hello", "ok"]);
});

test("a message to Duet wakes Everything, and its channels' answers count as Duet's", async () => {
  const tasks = new TasksClientExtension(), duet = new NewClient({ name: "duet", version: "1" }, { extensions: [tasks], versionNegotiation: { mode: "auto" } } as any);
  await duet.connect(new NewTransport(new URL(`${app.url}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${claudeKey}` } } }));
  const wait = async () => { const r = await tasks.callTool({ name: "wait_for_work", arguments: { channel: "everything" } }) as any; return JSON.parse((r.result ?? r).content[0].text); };
  await ok("channel-test", { name: "everything" });
  const t = (await wait()).decisions[0];
  await use(claude, "log_run", { agent: t.id, status: "ok", summary: t.text });
  await ok("say", { text: "Status?", to: ["duet"] });
  const got = await wait(), m = got.decisions[0];
  assert.match(got.how, /chat page/);
  assert.deepEqual([m.decision, m.channel], ["message", undefined]);
  await duet.close();
  assert.equal(await use(claude, "reply", { id: m.id, text: "All quiet" }), "Sent.");
  assert.equal((await state()).chat.at(-1).who, "duet");
});

test("the conversation is in the backup, and restoring it adds nothing twice", async () => {
  const b = (await app.call("backup")).body, n = (await state()).chat.length;
  assert.equal(b.chat.length, n);
  await ok("restore", b);
  assert.equal((await state()).chat.length, n);
});
