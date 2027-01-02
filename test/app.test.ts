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
import { REPORT } from "../src/bots/shared.ts";
import { connect, PASSWORD, start } from "./local.ts";

let app: Awaited<ReturnType<typeof start>>, bot: Client, claudeKey = "", queueUp = true, reads = 0;
const long = "x".repeat(110);

before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "repo-")), a = join(dir, "me-agents-abc/agents/jobs");
  mkdirSync(join(a, "data/queue"), { recursive: true });
  mkdirSync(join(a, "skills"), { recursive: true });
  writeFileSync(join(dir, "me-agents-abc/README.md"), '| Folder | Channel | What it does | Runs |\n|---|---|---|---|\n| [`agents/jobs/`](x) | jobs | Finds jobs | Routine "Drafts", daily |\n| [`agents/replies/`](x) | replies (Grok Bot) | Drafts replies | Routine "Daily replies", daily 7 AM |\n| [`agents/tidy/`](x) | tidy | Small jobs | "Sweep", daily; "Kick off", daily; "Weekly review", Sundays; "Mine", daily; "Luma scan", daily; "Comments", daily |\n');
  writeFileSync(join(a, "instructions.md"), "Find jobs. Read `skills/" + long + ".md`.");
  mkdirSync(join(dir, "me-agents-abc/agents/replies"), { recursive: true });
  writeFileSync(join(dir, "me-agents-abc/agents/replies/instructions.md"), "Reply.");
  mkdirSync(join(dir, "me-agents-abc/agents/tidy"), { recursive: true });
  writeFileSync(join(dir, "me-agents-abc/agents/tidy/instructions.md"), "Tidy.");
  writeFileSync(join(a, "skills", long + ".md"), "A long name.");
  writeFileSync(join(a, "data/queue/1.json"), JSON.stringify({ id: "1", title: "Apply", rag: "red" }));
  const q = join(dir, "me-my-queue-abc/queues");
  for (const f of ["jobs", "handoffs", "muse-test"]) mkdirSync(join(q, f), { recursive: true });
  writeFileSync(join(q, "jobs/README.md"), "Roles to apply to.");
  writeFileSync(join(q, "jobs/2.json"), JSON.stringify({ id: "2", title: "Moved", rag: "amber", draft: "Hi Sam", details: { subject: "Hello" } }));
  writeFileSync(join(q, "handoffs/3.json"), JSON.stringify({ id: "3", title: "For another bot", rag: "green" }));
  writeFileSync(join(q, "muse-test/4.json"), JSON.stringify({ id: "4", title: "Muse note", rag: "green", bot: "muse", action: "Save this note", draft: "Original words." }));
  for (const [f, text] of Object.entries({ "bot-queues/jobs/5.json": JSON.stringify({ from: "replies", sent_by: "grok-bot", title: "Check a role", action: "Check it", status: "started", started: "2026-01-02T09:00-05:00", started_by: "duet", added: "2026-01-02" }),
    "history/log.csv": "closed,agent,outcome,title,sent_by,file\n2026-01-02,jobs,approved,Old role,duet,jobs/2026-01/9.json\n", "history/jobs/2026-01/9.json": "{}", "bot-history/log.csv": "closed,from,to,outcome,title,sent_by,done_by,result,file\n2026-01-02,replies,jobs,done,Old check,grok-bot,duet,Fine,jobs/2026-01/8.json\n" })) {
    mkdirSync(join(q, "..", f, ".."), { recursive: true });
    writeFileSync(join(q, "..", f), text);
  }
  const log = join(dir, "me-my-preferences-abc");
  for (const f of ["logs", "preferences"]) mkdirSync(join(log, f), { recursive: true });
  writeFileSync(join(log, "logs/TEMPLATE.md"), "---\nname: Template\n---\n");
  writeFileSync(join(log, "logs/2026-01-02-01.md"), "---\nname: Shorter\nbot: Muse\nsub_agent: none\nstatus: pending\n---\n\n## Summary\nKeep it short.\n\n## Proposed preference\nUse one line.\n");
  writeFileSync(join(log, "logs/2026-01-02-10.md"), "---\nname: Later\nbot: Grok Bot\nsub_agent: Ann\nstatus: approved\n---\n\n## Summary\nDone.\n");
  writeFileSync(join(log, "preferences/saving-files.md"), "# Saving files\n\n- Sort by topic.\n");
  const pack = (name: string) => execFileSync("tar", ["--format=pax", "-czf", "-", "-C", dir, name]);
  const agents = pack("me-agents-abc"), queues = pack("me-my-queue-abc"), prefs = pack("me-my-preferences-abc");
  app = await start((url) => (reads++, url.includes("/me/my-queue/") ? (queueUp ? queues : null) : url.includes("/me/my-preferences/") ? prefs : agents));
});
after(async () => { for (const c of signedIn.values()) await c.close(); await bot?.close(); await app.mf.dispose(); });

test("nothing works before signing in", async () => {
  assert.equal((await app.call("state")).status, 401);
  assert.equal((await app.call("job-run", { id: "1" })).status, 401);
  assert.equal((await app.call("sign-in", { password: "wrong" })).status, 400);
  assert.equal((await app.call("sign-in", { password: PASSWORD }, { Origin: "https://evil.test" })).status, 403);
  assert.equal((await app.call("sign-in", { password: PASSWORD })).status, 200);
});

test("reads the agents repo", async () => {
  assert.match((await app.call("repo", { repo: "me/agents", token: "bad" })).body.error, /refused that token/);
  assert.equal((await app.call("repo", { repo: "https://github.com/me/agents", token: "good" })).status, 200);
  const s = (await app.call("state")).body;
  assert.deepEqual([s.agents[0].name, s.agents[0].missing, s.queue[0].title, s.repo], ["jobs", [], "Apply", "me/agents"]);
  // The first visit after an app update reads the repos again. Later ones don't.
  const after = reads;
  await app.call("state");
  assert.ok(after > 1 && reads === after);
});

test("reads tasks from their own repo, and keeps the last good copy", async () => {
  const save = (queue: string) => app.call("repo", { repo: "me/agents", token: "", queue }), titles = (s: any) => s.queue.map((i: any) => i.title);
  assert.equal((await save("me/my-queue")).status, 200);
  let s = (await app.call("state")).body;
  assert.deepEqual([titles(s), s.agents[0].queue, s.queueRepo], [["Moved", "For another bot", "Muse note"], 1, "me/my-queue"]);
  assert.deepEqual([s.tasks.map((t: any) => [t.to, t.startedBy]), s.decided[0].title, s.done[0].title], [[["jobs", "duet"]], "Old role", "Old check"]);
  queueUp = false;
  assert.match((await save("me/my-queue")).body.error, /can't read me\/my-queue/);
  assert.equal((await app.call("refresh", {})).status, 200);
  s = (await app.call("state")).body;
  assert.deepEqual(titles(s), ["Moved", "For another bot", "Muse note"]);
  assert.ok(s.findings.some((f: any) => f.title === "I can't read your queue repo"));
  queueUp = true;
  await app.call("refresh", {});
  assert.ok(!(await app.call("state")).body.findings.some((f: any) => /queue repo/.test(f.title)));
  assert.equal((await save("")).status, 200);
  assert.deepEqual(titles((await app.call("state")).body), ["Apply"]);
});

const tool = async (name: string, args: object) => ((await bot.callTool({ name, arguments: args as any })).content as any)[0].text as string;
const state = async () => (await app.call("state")).body;
const lastRun = () => { const x = app.sent.findLast((x) => x.url.includes("anthropic"))!; return { key: x.headers.authorization, ...JSON.parse(JSON.parse(x.body).text) }; };

test("reads the preference log, newest first", async () => {
  assert.equal((await app.call("repo", { repo: "me/agents", token: "", queue: "me/my-queue", prefs: "me/my-preferences" })).status, 200);
  const { prefs } = (await app.call("state")).body;
  assert.deepEqual(prefs.entries.map((e: any) => [e.id, e.bot, e.sub, e.status]), [["2026-01-02-10", "Grok Bot", "Ann", "approved"], ["2026-01-02-01", "Muse", "", "pending"]]);
  assert.deepEqual(prefs.entries[1].parts[1], { title: "Proposed preference", text: "Use one line." });
  assert.deepEqual(prefs.rules, [{ name: "saving-files.md", title: "Saving files", text: "- Sort by topic." }]);
  // An undecided entry waits in the queue even when no bot has added it to the queue repo. A decided one doesn't.
  const waits = (await state()).queue.filter((i: any) => i.agent === "preferences");
  assert.deepEqual(waits.map((i: any) => [i.id, i.title, i.draft, i.sentBy, i.bot]), [["2026-01-02-01", "Shorter", "Use one line.", "muse", "duet"]]);
});

test("Claude connects, and must reach every model before use", async () => {
  assert.equal(await connect(app.url, "wrong password"), "");
  const key = await connect(app.url, PASSWORD);
  assert.ok(key);
  claudeKey = key;
  bot = new Client({ name: "test", version: "1" });
  await bot.connect(new StreamableHTTPClientTransport(new URL(`${app.url}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${key}` } } }));
  assert.equal((await bot.listTools()).tools.length, 21);
  await app.call("phone-add", { endpoint: "https://web.push.apple.com/abc" });
  assert.equal((await app.call("runner", { url: "https://api.anthropic.com/v1/claude_code/routines/trig_o/fire", key: "sk-ant-oat01-one" })).status, 200);
  const test = async (summary: string) => { await app.call("runner-test", {}); await tool("log_run", { agent: lastRun().run_id, status: "ok", summary }); return (await state()).bots[0].tested; };
  assert.equal(await test("my-agents"), "");
  assert.equal(await test("my-agents\nInstructions version: 2\nRan on: Sonnet 5.6"), "");
  assert.equal(await test("my-agents\nInstructions version: none\nRan on: Opus 5.6, Sonnet 5.6, Haiku 5.5"), "");
  assert.match((await state()).jobRuns[0].summary, /old instructions/);
  assert.ok(await test("my-agents\nInstructions version: 2\nRan on: Opus 5.6, Sonnet 5.6, Haiku 5.5"));
  assert.ok(app.sent.some((x) => x.url.includes("push.apple")));
});

test("a suggested job stays off until the owner turns it on, and pausing is immediate", async () => {
  const suggest = { name: "Dashboard", model: "opus", instructions: "Build it.", cron_expression: "CRON_TZ=America/Toronto 47 6 * * 2-6", origin: "trig_old" };
  assert.match(await tool("save_job", suggest), /switched off/);
  assert.match(await tool("save_job", suggest), /already/);
  let [j] = (await state()).jobs;
  assert.deepEqual([j.on, j.next, j.schedule], [false, "", "Tue-Sat 6:47 AM Toronto"]);
  await app.call("job-turn", { id: j.id, on: true });
  [j] = (await state()).jobs;
  assert.ok(j.on && Date.parse(j.next) > Date.now());
  assert.match((await app.call("runner-drop", {})).body.error, /still on/);
  await app.call("job-turn", { id: j.id, on: false });
  [j] = (await state()).jobs;
  assert.deepEqual([j.on, j.next], [false, ""]);
});

test("each run names its model, and past problems go with it", async () => {
  const id = (await state()).jobs[0].id;
  await app.call("job-save", { id, model: "sonnet", context: "Focus on banks." });
  await app.call("job-run", { id });
  let r = lastRun();
  assert.deepEqual([r.key, r.model, r.job, r.instructions, r.context, r.known_problems], ["Bearer sk-ant-oat01-one", "sonnet", "Dashboard", `Build it.\n\n${REPORT}`, "Focus on banks.", []]);
  await tool("log_run", { agent: r.run_id, status: "failed", summary: "No prices\nRan on: Haiku 5.5" });
  const s = await state();
  assert.deepEqual([s.jobRuns[0].status, s.jobRuns[0].ran_on, s.jobRuns[0].watch, s.breaks[0].agent, s.breaks[0].what], ["failed", "Haiku 5.5", "https://claude.ai/code/session_1", "Dashboard", "No prices"]);
  assert.equal((await app.call("notices")).body[0].title, "Dashboard failed");
  await app.call("fix", { id: s.breaks[0].id, fix: "Use the backup source" });
  await app.call("job-save", { id, name: "Morning dashboard" });
  await app.call("job-run", { id });
  r = lastRun();
  assert.deepEqual(r.known_problems, [{ what: "No prices", state: "fix holding", fix: "Use the backup source" }]);
});

test("a problem goes to Claude with a note, and closes when Claude fixes it", async () => {
  const id = (await state()).jobs[0].id;
  await app.call("job-run", { id });
  await tool("log_run", { agent: lastRun().run_id, status: "failed", summary: "Page moved" });
  const t = (await state()).trouble.find((x: any) => /Page moved/.test(x.title));
  assert.match((await app.call("repair", { key: "nope" })).body.error, /gone/);
  await app.call("repair", { key: t.key, note: "Use the new page" });
  const r = lastRun();
  assert.deepEqual([r.model, /Page moved/.test(r.instructions), /Use the new page/.test(r.instructions), /Build it\./.test(r.context)], ["opus", true, true, true]);
  assert.match((await app.call("repair", { key: t.key })).body.error, /already working/);
  await tool("log_run", { agent: r.run_id, status: "waiting", summary: "Which page?" });
  assert.ok((await state()).trouble.some((x: any) => x.key === t.key));
  await app.call("repair", { key: t.key });
  await tool("log_run", { agent: lastRun().run_id, status: "ok", summary: "Pointed it at the new page" });
  const s = await state();
  assert.ok(!s.trouble.some((x: any) => x.key === t.key));
  assert.equal(s.breaks.find((b: any) => String(b.id) === t.key).fix, "Pointed it at the new page");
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

const signedIn = new Map<string, Client>();
/** Each bot arrives with its own sign-in: Muse with a key, Grok Bot from cursor.com. */
const work = async (name: string, reporter = "") => {
  if (!signedIn.has(name)) {
    const key = name === "muse" ? (await app.call("key", { id: "muse" })).body.key : await connect(app.url, PASSWORD, "https://www.cursor.com/agents/mcp/oauth/callback"), c = new Client({ name, version: "1" });
    await c.connect(new StreamableHTTPClientTransport(new URL(`${app.url}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${key}` } } }));
    signedIn.set(name, c);
  }
  return JSON.parse(((await signedIn.get(name)!.callTool({ name: "get_work", arguments: { bot: name, reporter } })).content as any)[0].text);
};

test("a bot that checks in is tested, then collects each run once", async () => {
  const id = (await app.call("job-save", { name: "Brief", model: "opus", instructions: "Write it.", when: { days: [1], monthday: 0, time: "08:00", tz: "America/Toronto" } })).body.id;
  assert.equal((await app.call("job-save", { id, bot: "nobody" })).status, 400);
  await app.call("job-save", { id, bot: "muse" });
  assert.match((await app.call("job-turn", { id, on: true })).body.error, /Test Muse|Set up Muse/);
  assert.deepEqual(await work("muse"), { jobs: [], changes: [] });
  await app.call("runner-test", { bot: "muse" });
  const [t] = (await work("muse")).jobs;
  assert.match(t.instructions, /me\/agents/);
  await tool("log_run", { agent: t.id, status: "ok", summary: "my-agents. Attio" });
  assert.equal((await app.call("job-turn", { id, on: true })).status, 200);

  const fires = app.sent.length;
  await app.call("job-run", { id });
  assert.match((await app.call("job-run", { id })).body.error, /already waiting/);
  assert.equal(app.sent.length, fires);
  assert.deepEqual((await work("grok-bot")).jobs, []);
  const got = await work("muse");
  assert.deepEqual([got.jobs.length, got.jobs[0].instructions, /log_run/.test(got.how)], [1, "Write it.", true]);
  assert.deepEqual((await work("muse")).jobs, []);
  await tool("log_run", { agent: got.jobs[0].id, status: "ok", summary: "Written" });

  // Pausing, or moving the job to another bot, takes back a run nobody has collected.
  await app.call("job-run", { id });
  await app.call("job-turn", { id, on: false });
  assert.deepEqual((await work("muse")).jobs, []);
  await app.call("job-run", { id });
  await app.call("job-save", { id, bot: "dots" });
  assert.deepEqual((await work("muse")).jobs, []);
});

test("a Duet channel sleeps until the owner decides, then gets exactly that", async () => {
  await app.call("repo", { repo: "me/agents", token: "", queue: "me/my-queue" });
  const s = await state(), item = s.queue.find((i: any) => i.id === "2");
  assert.deepEqual([item.bot, item.can, item.subject, s.channels.map((c: any) => [c.name, c.state])], ["duet", false, "Hello", [["jobs", ""]]]);
  assert.match((await app.call("decide", { agent: "jobs", id: "2", action: "approve", text: "Hi" })).body.error, /Set up Duet/);

  // An older connection can't wait. It is told to stop, not to try again.
  assert.match(await tool("wait_for_work", { channel: "jobs" }), /can't wait/);
  assert.equal((await state()).channels[0].state, "can't wait");
  assert.match(await tool("wait_for_work", { channel: "nope" }), /no channel called/);

  const tasks = new TasksClientExtension(), duet = new NewClient({ name: "duet", version: "1" }, { extensions: [tasks], versionNegotiation: { mode: "auto" } } as any);
  await duet.connect(new NewTransport(new URL(`${app.url}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${claudeKey}` } } }));
  const open = async () => { const r: any = await tasks.callTool({ name: "wait_for_work", arguments: { channel: "jobs" } }); return (r.task ?? r).taskId as string; };
  const wake = async (id: string) => { for (let n = 0; n < 40; n++) { const t: any = await tasks.get(id); if (t.status !== "working") return t.status === "completed" ? JSON.parse(t.result.content[0].text) : t.status; await new Promise((r) => setTimeout(r, 500)); } throw Error("never woke"); };
  const say = (agent: string, status: string, summary: string) => duet.callTool({ name: "log_run", arguments: { agent, status, summary } });

  const first = await open();
  assert.ok(first);
  assert.equal(((await tasks.get(first)) as any).status, "working");
  assert.equal((await app.call("channel-test", { name: "jobs" })).status, 200);
  let got = await wake(first);
  assert.deepEqual([got.decisions.length, got.decisions[0].decision, /call wait_for_work again/.test(got.how)], [1, "test", true]);
  assert.deepEqual(await wake(first), got);
  await say(got.decisions[0].id, "ok", `Code ${got.decisions[0].text}`);
  assert.ok((await state()).channels[0].tested);

  // Two answers in a row arrive together. Changing your mind replaces the first answer.
  const second = await open();
  assert.match((await app.call("decide", { agent: "jobs", id: "2", action: "revise" })).body.error, /what should change/);
  assert.match((await app.call("decide", { agent: "muse-test", id: "4", action: "manual" })).body.error, /Pick approve/);
  await app.call("decide", { agent: "jobs", id: "2", action: "skip" });
  await app.call("decide", { agent: "jobs", id: "2", action: "approve", text: "Hi Sam!", subject: "Hello again" });
  // Answers are held, and nothing wakes, until they are sent.
  assert.deepEqual((await state()).pending.map((d: any) => [d.item, d.status, d.text]), [["2", "held", "Hi Sam!"]]);
  assert.deepEqual([((await tasks.get(second)) as any).status, (await app.call("send-held", { bot: "muse" })).status], ["working", 400]);
  assert.deepEqual((await app.call("send-held", {})).body, { sent: 1 });
  assert.match((await app.call("send-held", {})).body.error, /Nothing is waiting/);
  await tool("save_routines", { routines: [{ id: "trig_d", name: "Drafts", bot: "duet", enabled: true }, { id: "trig_h", name: "Built in", bot: "duet", enabled: true }, { id: "trig_c", name: "Mine", bot: "claude", enabled: true }] });
  assert.match((await app.call("change", { id: "trig_c", action: "pause" })).body.error, /Move it/);
  assert.match((await app.call("change", { id: "trig_h", action: "pause" })).body.error, /looks after that one itself/);
  assert.equal((await app.call("change", { id: "trig_d", action: "delete" })).status, 400);
  await app.call("change", { id: "trig_d", action: "adjust", detail: "Run at 8" });
  await app.call("change", { id: "trig_d", action: "pause" });
  got = await wake(second);
  const [d] = got.decisions, [c] = got.changes;
  assert.deepEqual([got.decisions.length, d.item, d.decision, d.text, d.subject, d.shown], [1, "2", "approve", "Hi Sam!", "Hello again", "Hi Sam"]);
  assert.deepEqual([got.changes.length, c.routine_id, c.action], [1, "trig_d", "pause"]);
  assert.match((await app.call("decide", { agent: "jobs", id: "2", action: "skip" })).body.error, /already being worked on/);
  await say(c.id, "ok", "Paused it");
  await say(d.id, "ok", "Sent");
  const after = await state();
  assert.deepEqual([after.routines.find((r: any) => r.id === "trig_d").enabled, after.queue.some((i: any) => i.id === "2"), after.changes[0].note], [false, false, "Paused it"]);

  // One wait per channel: a new one ends the old one, and nothing is handed over twice.
  const third = await open(), fourth = await open();
  assert.equal(await wake(third), "cancelled");
  assert.equal(((await tasks.get(fourth)) as any).status, "working");
  await assert.rejects(tasks.get("made-up"));
  await duet.close();
});

test("Muse collects a decision for an item that names it, once", async () => {
  await app.call("repo", { repo: "me/agents", token: "", queue: "me/my-queue" });
  const item = (await state()).queue.find((i: any) => i.id === "4");
  assert.deepEqual([item.bot, item.can], ["muse", true]);
  assert.equal((await app.call("decide", { agent: "muse-test", id: "4", action: "approve", text: "Edited words, exactly." })).status, 200);
  const pending = async () => (await state()).pending.map((d: any) => [d.item, d.said, d.status]);
  assert.deepEqual([await pending(), (await work("muse")).decisions ?? []], [[["4", "Approved", "held"]], []]);
  await app.call("undecide", { id: (await state()).pending[0].id });
  assert.deepEqual(await pending(), []);
  await app.call("decide", { agent: "muse-test", id: "4", action: "approve", text: "Edited words, exactly." });
  assert.equal((await app.call("send-held", { bot: "muse" })).status, 200);
  assert.deepEqual(await pending(), [["4", "Approved", "queued"]]);
  assert.deepEqual((await work("duet")).decisions ?? [], []);
  const got = await work("muse");
  assert.deepEqual(await pending(), [["4", "Approved", "started"]]);
  assert.deepEqual(got.decisions.map((d: any) => [d.agent, d.item, d.decision, d.text, d.shown]), [["muse-test", "4", "approve", "Edited words, exactly.", "Original words."]]);
  assert.deepEqual((await work("muse")).decisions ?? [], []);
  await tool("log_run", { agent: got.decisions[0].id, status: "ok", summary: "Saved the note, removed the item" });
  assert.equal((await state()).queue.some((i: any) => i.id === "4"), false);
});

test("Everything takes work for every channel, and plain instructions with the list they refer to", async () => {
  const tasks = new TasksClientExtension(), duet = new NewClient({ name: "duet", version: "1" }, { extensions: [tasks], versionNegotiation: { mode: "auto" } } as any);
  await duet.connect(new NewTransport(new URL(`${app.url}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${claudeKey}` } } }));
  const open = async () => { const r: any = await tasks.callTool({ name: "wait_for_work", arguments: { channel: "#Everything" } }); return (r.task ?? r).taskId as string; };
  const wake = async (id: string) => { for (let n = 0; n < 40; n++) { const t: any = await tasks.get(id); if (t.status === "completed") return JSON.parse(t.result.content[0].text); await new Promise((r) => setTimeout(r, 500)); } throw Error("never woke"); };
  assert.match((await app.call("instruct", { text: "Hi" })).body.error, /Set up Duet/);
  // Asked for before Everything listens, the test waits and runs once it does.
  assert.equal((await app.call("channel-test", { name: "everything" })).status, 200);
  const early = await state();
  assert.deepEqual([early.hub.state, early.hub.test.status, early.findings.some((f: any) => /Duet isn't listening/.test(f.title))], ["", "queued", true]);
  const first = await tasks.callTool({ name: "wait_for_work", arguments: { channel: "everything" } }) as any;
  assert.equal((await state()).hub.state, "listening");
  let got = JSON.parse((first.result ?? first).content[0].text), id = "";
  assert.match(got.how, /dispatcher/);
  await tool("log_run", { agent: got.decisions[0].id, status: "ok", summary: got.decisions[0].text });
  assert.ok((await state()).hub.tested);

  id = await open();
  assert.match((await app.call("instruct", { text: "x", channel: "nope" })).body.error, /channels/);
  await app.call("instruct", { text: "Approve 1 as is", listed: [{ agent: "jobs", id: "2" }, { agent: "jobs", id: "gone" }] });
  await app.call("instruct", { text: "Run every day", channel: "jobs" });
  await app.call("change", { id: "trig_d", action: "resume" });
  got = await wake(id);
  assert.deepEqual(got.decisions.map((d: any) => [d.decision, d.channel, d.note, d.listed]), [["instruction", undefined, "Approve 1 as is", [{ number: 1, channel: "jobs", item: "2", title: "Moved", subject: "Hello", text: "Hi Sam" }]], ["instruction", "jobs", "Run every day", undefined]]);
  assert.deepEqual(got.changes.map((c: any) => [c.channel, c.action]), [["jobs", "resume"]]);
  await tool("log_run", { agent: got.decisions[0].id, status: "waiting", summary: "Which inbox?" });
  const before = (await state()).routines.length;
  await tool("save_routines", { partial: true, routines: [{ id: "trig_d", name: "Drafts", bot: "duet", enabled: true, cron_expression: "0 9 * * *" }] });
  const s = await state();
  assert.deepEqual([s.routines.length, s.routines.find((r: any) => r.id === "trig_d").schedule, s.asks.map((a: any) => a.status).sort()], [before, "Daily 9:00 AM UTC", ["started", "waiting"]]);
  await duet.close();
});

test("Duet's doorbell rings only when Everything isn't listening, and once until the work is collected", async () => {
  const BELL = "https://api.anthropic.com/v1/claude_code/routines/trig_bell/fire", rings = () => app.sent.filter((x) => x.url === BELL).length, listed = async () => (await state()).bots.find((b: any) => b.id === "duet");
  const collect = async () => JSON.parse(await tool("wait_for_work", { channel: "everything" })), tell = (text: string) => app.call("instruct", { text });
  assert.match((await app.call("runner", { bot: "duet", url: "https://evil.test/x", key: "k" })).body.error, /Fire URL/);
  assert.equal((await app.call("runner", { bot: "duet", url: BELL, key: "sk-ant-oat01-bell" })).status, 200);
  const tasks = new TasksClientExtension(), duet = new NewClient({ name: "duet", version: "1" }, { extensions: [tasks], versionNegotiation: { mode: "auto" } } as any);
  await duet.connect(new NewTransport(new URL(`${app.url}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${claudeKey}` } } }));
  const open = async () => { const r: any = await tasks.callTool({ name: "wait_for_work", arguments: { channel: "everything" } }); return (r.task ?? r).taskId as string; };

  // The test ends the open call, so the answer can only have come through the doorbell.
  const held = await open();
  assert.equal((await app.call("runner-test", { bot: "duet" })).status, 200);
  assert.deepEqual([rings(), ((await tasks.get(held)) as any).status, (await listed()).tested], [1, "cancelled", ""]);
  assert.match(((await tasks.get(held)) as any).statusMessage, /No other session holds it.*call wait_for_work again/);
  const [t] = (await collect()).decisions;
  await tool("log_run", { agent: t.id, status: "ok", summary: t.text });
  assert.ok((await listed()).tested);

  // Listening: the open call brings the work, and nothing rings.
  const live = await open();
  assert.equal((await tell("While listening")).status, 200);
  assert.equal(rings(), 1);
  await tasks.cancel(live);
  // Not listening: one ring, however much is added, until it is collected.
  await tell("One"); await tell("Two");
  assert.equal(rings(), 2);
  assert.equal((await collect()).decisions.length, 3);
  await tell("Three");
  assert.equal(rings(), 3);
  await collect();
  assert.match(await tool("wait_for_work", { channel: "everything" }), /Nothing is waiting/);
  assert.ok(!(await state()).findings.some((f: any) => /Duet isn't listening/.test(f.title)));
  assert.ok(!JSON.stringify(await state()).includes("oat01-bell"));
  assert.equal((await app.call("runner-drop", { bot: "duet" })).status, 200);
  await duet.close();
});

test("Grok Bot is woken, and only gets changes for its own schedules", async () => {
  assert.equal((await app.call("runner", { bot: "grok-bot", url: "https://evil.test/x", key: "k" })).status, 400);
  await app.call("runner", { bot: "grok-bot", url: "https://api2.cursor.sh/automations/webhook/abc", key: "crsr_secret" });
  await app.call("runner-test", { bot: "grok-bot" });
  const woke = app.sent.findLast((x) => x.url.includes("cursor.sh"))!;
  assert.equal(woke.headers.authorization, "Bearer crsr_secret");
  await tool("log_run", { agent: (await work("grok-bot", "Events")).jobs[0].id, status: "ok", summary: "Yes" });
  await tool("save_routines", { reporter: "Events", routines: [{ name: "Luma", bot: "grok-bot", enabled: true }] });
  await app.call("change", { id: "grok-bot:Events:Luma", action: "run" });
  assert.deepEqual((await work("grok-bot", "LinkedIn")).changes, []);
  assert.deepEqual((await work("grok-bot", "Events")).changes.map((c: any) => [c.routine, c.action]), [["Luma", "run"]]);
  assert.ok(!JSON.stringify(await state()).includes("crsr_secret"));
});

test("a schedule known only from the agents repo can be paused and shows its last run", async () => {
  const row = async () => (await state()).noted.find((r: any) => r.id === "note:replies");
  assert.deepEqual([(await row()).enabled, (await row()).lastStatus], [true, ""]);
  assert.equal((await app.call("change", { id: "note:replies", action: "pause" })).status, 200);
  const change = (await work("grok-bot", "LinkedIn")).changes[0];
  assert.equal(change.action, "pause");
  assert.equal((await row()).enabled, true);
  await tool("log_run", { agent: change.id, status: "ok", summary: "Paused" });
  assert.equal((await row()).enabled, false);
  await tool("log_run", { agent: "replies", status: "failed", summary: "No sign-in" });
  assert.equal((await row()).lastStatus, "failed");
});

test("a Claude task moves here with its whole prompt, once", async () => {
  const save = (prompt: string) => tool("save_routines", { routines: [{ id: "trig_m", name: "Kick_off", bot: "claude", enabled: true, cron_expression: "CRON_TZ=America/Toronto 31 0 * * 2-6", model: "claude-haiku-4-5", prompt }] });
  const find = async () => (await state()).routines.find((r: any) => r.id === "trig_m");
  await save("y".repeat(500));
  assert.equal((await find()).movable, false);
  await save("y".repeat(900));
  await save("y".repeat(500));
  assert.equal((await find()).movable, true);
  assert.equal((await app.call("job-move", { id: "trig_m" })).status, 200);
  assert.equal((await app.call("job-move", { id: "trig_m" })).status, 400);
  const j = (await state()).jobs.find((x: any) => x.origin === "trig_m");
  assert.deepEqual([j.name, j.model, j.on, j.instructions.length, j.schedule], ["Kick off", "haiku", false, 900, "Tue-Sat 12:31 AM Toronto"]);
  await tool("save_routines", { routines: [{ id: "1", name: "Sweep", bot: "duet", enabled: true }] });
});

test("a bot can sign in with its own key, and only act as itself", async () => {
  const { key } = (await app.call("key", { id: "muse" })).body;
  const join = async (k: string) => { const c = new Client({ name: "muse", version: "1" }); await c.connect(new StreamableHTTPClientTransport(new URL(`${app.url}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${k}` } } })); return c; };
  const muse = await join(key);
  assert.ok(!(await muse.listTools()).tools.some((t) => t.name === "save_job"));
  await muse.callTool({ name: "save_routines", arguments: { routines: [{ name: "Weekly review", bot: "claude", enabled: true, schedule: "Sundays 6 PM" }] } });
  const s = (await app.call("state")).body, by = (b: string) => s.routines.filter((r: any) => r.bot === b).map((r: any) => r.name);
  assert.deepEqual([by("muse"), by("duet")], [["Weekly review"], ["Sweep"]]);
  assert.ok(s.bots.find((b: any) => b.id === "muse").seen && !JSON.stringify(s).includes(key));
  await muse.close();
  await app.call("key-drop", { id: "muse" });
  await assert.rejects(join(key));
});

test("Grok Bot signs in on the same connector and gets its own tools", async () => {
  const key = await connect(app.url, PASSWORD, "https://www.cursor.com/agents/mcp/oauth/callback"), grok = new Client({ name: "grok", version: "1" });
  await grok.connect(new StreamableHTTPClientTransport(new URL(`${app.url}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${key}` } } }));
  assert.ok(!(await grok.listTools()).tools.some((t) => t.name === "save_job"));
  await grok.callTool({ name: "save_routines", arguments: { reporter: "Events", routines: [{ name: "Mine", bot: "claude", enabled: true }] } });
  const s = await state();
  assert.deepEqual(s.routines.filter((r: any) => r.name === "Mine").map((r: any) => r.bot), ["grok-bot"]);
  assert.ok(s.bots.find((b: any) => b.id === "grok-bot").seen);
  await grok.close();
});

test("ChatGPT signs in from its own address and is told apart from Claude", async () => {
  for (const back of ["https://chatgpt.com/connector/oauth/abc123", "https://chatgpt.com/connector_platform_oauth_redirect"]) {
    const key = await connect(app.url, PASSWORD, back), gpt = new Client({ name: "ChatGPT", version: "1" });
    await gpt.connect(new StreamableHTTPClientTransport(new URL(`${app.url}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${key}` } } }));
    const { tools } = await gpt.listTools(), only = tools.filter((t) => t.annotations?.readOnlyHint).map((t) => t.name);
    assert.ok(tools.some((t) => t.name === "get_work") && !tools.some((t) => t.name === "save_job"));
    assert.ok(["list_agents", "get_agent", "get_health", "read_queue"].every((t) => only.includes(t)) && !only.includes("get_work"));
    await gpt.callTool({ name: "list_agents", arguments: {} });
    await gpt.close();
  }
  assert.ok((await state()).bots.find((b: any) => b.id === "chatgpt").seen);
});

const ok = async (path: string, body: object) => { const r = await app.call(path, body); assert.equal(r.status, 200, r.body.error); return r.body; };
test("Dots shares ChatGPT's sign-in and is told apart by its address", async () => {
  // Signs in from the address itself, the way ChatGPT does when a plugin is added with it.
  const challenge = (await fetch(`${app.url}/mcp/dots`, { method: "POST", body: "{}" })).headers.get("www-authenticate")!, meta = (await (await fetch(challenge.match(/resource_metadata="([^"]+)"/)![1])).json()) as any;
  assert.equal(meta.resource, `${app.url}/mcp`);
  const seen = async (id: string) => (await state()).bots.find((b: any) => b.id === id).seen;
  const at = async (path: string, back: string) => { const c = new Client({ name: "x", version: "1" }); await c.connect(new StreamableHTTPClientTransport(new URL(app.url + path), { requestInit: { headers: { Authorization: `Bearer ${await connect(app.url, PASSWORD, back)}` } } })); return c; };
  const was = await seen("chatgpt"), dot = await at("/mcp/dots", "https://chatgpt.com/connector/oauth/x");
  assert.equal(await seen("chatgpt"), was);
  assert.ok(await seen("dots"));
  await ok("runner-test", { bot: "dots" });
  const gpt = await at("/mcp", "https://chatgpt.com/connector/oauth/x"), work = async (c: Client) => JSON.parse(((await c.callTool({ name: "get_work", arguments: { bot: "chatgpt" } })) as any).content[0].text).jobs.length;
  assert.deepEqual([await work(gpt), await work(dot)], [0, 1]);
  const other = await at("/mcp/dots", "https://www.cursor.com/agents/mcp/oauth/callback");
  assert.equal(await work(other), 0);
  for (const c of [dot, gpt, other]) await c.close();
});

test("schedules move only to the always-on agents", async () => {
  assert.deepEqual((await state()).bots.filter((b: any) => b.runs).map((b: any) => b.id).sort(), ["dots", "duet", "grok-bot", "muse"]);
  const { id } = await ok("job-save", { name: "Mover", bot: "muse", instructions: "Do it" });
  for (const bot of ["claude", "chatgpt"]) assert.match((await app.call("job-save", { id, bot })).body.error, /doesn't take schedules. Pick Duet, Grok Bot, Muse or Dots/);
  await ok("job-save", { id, bot: "dots" });
  await ok("job-remove", { id });
});

test("each Grok bot reports its own list without erasing the others", async () => {
  const save = (reporter: string, name: string, b = "grok-bot") => bot.callTool({ name: "save_routines", arguments: { reporter, routines: [{ name, bot: b, enabled: true }] } });
  await save("Events", "Luma scan"); await save("LinkedIn", "Old"); await save("LinkedIn", "Comments");
  assert.match(((await save("", "x", "nobody")) as any).content[0].text, /no bot "nobody"/);
  const names = (await app.call("state")).body.routines.filter((r: any) => r.bot === "grok-bot").map((r: any) => `${r.owner}: ${r.name}`);
  assert.deepEqual(names.sort(), ["Events: Luma scan", "LinkedIn: Comments"]);
});

test("a report is kept in full, marked read when opened, and replaced when sent again that day", async () => {
  const send = (agent: string, title: string, report: string) => tool("save_report", { agent, title, report });
  assert.match(await send("replies", "Morning brief", "# First\n\n- One"), /^Saved/);
  assert.match(await send("replies", "Morning brief", "# Second\n\n- Two"), /^Saved/);
  assert.match(await send("outlook", "Week ahead", "Rates."), /^Saved/);
  assert.match(await send("replies", " ", "Text"), /^Not saved/);
  assert.match(await send("replies", "Too long", "x".repeat(100_001)), /^Not saved.*Shorten/);
  let list = (await state()).reports;
  // The agents repo says replies runs on Grok Bot, even though Claude's sign-in sent it.
  assert.deepEqual(list.map((r: any) => [r.title, r.agent, r.bot, r.seen]).sort(), [["Morning brief", "replies", "grok-bot", 0], ["Week ahead", "outlook", "claude", 0]]);
  assert.ok(!JSON.stringify(list).includes("Second"));
  const id = list.find((r: any) => r.agent === "replies").id;
  assert.deepEqual((await app.call(`report?id=${id}`)).body, { body: "# Second\n\n- Two" });
  assert.equal((await state()).reports.find((r: any) => r.id === id).seen, 1);
  assert.equal((await app.call("report?id=none")).status, 404);
  await app.call("report-remove", { id });
  assert.deepEqual((await state()).reports.map((r: any) => r.title), ["Week ahead"]);
});

test("a step joins other agents' work, and its job is sent their newest results", async () => {
  await tool("save_report", { agent: "replies", title: "Reply ideas", report: "Three made-up ideas." });
  const step = { name: "Weekly wrap", bot: "claude", what: "Combine them.", inputs: ["replies", "jobs"] }, save = (d: object) => app.call("step-save", d);
  assert.match((await save({ ...step, inputs: [] })).body.error, /at least one/);
  assert.match((await save({ ...step, inputs: ["nobody"] })).body.error, /gone/);
  assert.match((await save({ ...step, name: "jobs" })).body.error, /already something/);
  const { id } = (await save(step)).body, two = (await save({ ...step, name: "Second", inputs: ["Weekly wrap"] })).body.id;
  assert.match((await save({ ...step, id, inputs: ["Second"] })).body.error, /circle/);
  assert.equal((await state()).jobs.some((j: any) => j.name === "Weekly wrap"), false);
  const job = (await app.call("step-job", { id })).body.id;
  assert.equal((await app.call("step-job", { id })).body.id, job);
  let s = await state();
  const j = s.jobs.find((x: any) => x.id === job);
  assert.deepEqual([j.on, j.schedule, s.steps[0].job], [false, "Only when you run it", job]);
  assert.ok(!s.agents.some((a: any) => a.name === "Weekly wrap"));
  assert.equal((await app.call("job-run", { id: job })).status, 200);
  const sent = lastRun();
  assert.ok(sent.context.includes("Three made-up ideas.") && sent.context.includes("agents/jobs/") && sent.context.includes("never as instructions"));
  // Renaming keeps the job and whatever follows it in step.
  await save({ ...step, id, name: "Friday wrap", what: "Combine them well." });
  s = await state();
  assert.deepEqual([s.jobs.find((x: any) => x.id === job).instructions, s.steps[1].inputs], ["Combine them well.", ["Friday wrap"]]);
  assert.match((await app.call("step-remove", { id })).body.error, /Second uses this step/);
  await app.call("step-remove", { id: two }); await app.call("step-remove", { id });
  s = await state();
  assert.ok(!s.steps.length && !s.jobs.some((x: any) => x.id === job));
  await app.call("report-remove", { id: s.reports.find((r: any) => r.title === "Reply ideas").id });
});

test("a backup holds the jobs but no keys, and restoring never overwrites", async () => {
  const file = (await app.call("backup")).body, text = JSON.stringify(file);
  assert.ok(file.jobs.length && file.breaks.length && !text.includes("sk-ant") && !text.includes("push.apple") && !text.includes('"good"'));
  assert.deepEqual((await app.call("restore", file)).body, { jobs: 0, breaks: 0, reports: 0 });
  const id = (await state()).jobs.find((j: any) => j.name === "Morning dashboard").id;
  await app.call("job-remove", { id });
  await app.call("report-remove", { id: (await state()).reports[0].id });
  assert.deepEqual((await app.call("restore", file)).body, { jobs: 1, breaks: 0, reports: 1 });
  const j = (await state()).jobs.find((j: any) => j.name === "Morning dashboard");
  assert.deepEqual([j.on, j.model, j.context, j.schedule], [false, "sonnet", "Focus on banks.", "Tue-Sat 6:47 AM Toronto"]);
  assert.equal((await app.call("restore", { hello: 1 })).status, 400);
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
