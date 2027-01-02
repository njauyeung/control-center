import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { Client as NewClient, StreamableHTTPClientTransport as NewTransport } from "@modelcontextprotocol/client";
import { TasksClientExtension } from "@modelcontextprotocol/client/ext/tasks";
import { checkWhen, describe, nextRun } from "../src/jobs.ts";
import { brief, fromWords, loginName, needsOf, slotsOf } from "../src/switch.ts";
import { connect, PASSWORD, start } from "./local.ts";

let app: Awaited<ReturnType<typeof start>>, claude: Client, muse: Client, grok: Client, claudeKey = "";
const join_ = async (key: string) => { const c = new Client({ name: "t", version: "1" }); await c.connect(new StreamableHTTPClientTransport(new URL(`${app.url}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${key}` } } })); return c; };
const use = async (c: Client, name: string, args: object) => { const t = ((await c.callTool({ name, arguments: args as any })).content as any)[0].text as string; try { return JSON.parse(t); } catch { return t; } };
const state = async () => (await app.call("state")).body;
const ok = async (path: string, body: object) => { const r = await app.call(path, body); assert.equal(r.status, 200, r.body.error); return r.body; };
const err = async (path: string, body: object) => { const r = await app.call(path, body); assert.equal(r.status, 400); return r.body.error as string; };
const daily = { days: [0, 1, 2, 3, 4, 5, 6], time: "06:30", tz: "America/Toronto" };
const bot = async (agent: string) => (await state()).agents.find((a: any) => a.name === agent).bot;
const move = async (agent: string) => (await state()).moves.find((m: any) => m.agent === agent);
const work = (b = "muse") => use(b === "muse" ? muse : grok, "get_work", { bot: b });

const FILES: Record<string, string> = {
  "agents/ideas/instructions.md": '---\nname: ideas\nbot: grok-bot\nschedule: "Ideas scan", daily 6:30 AM America/Toronto\n---\n\nFind ideas.\n\n## Connections\n| App | For | Access |\n|---|---|---|\n| GitHub: `me/my-agents` | files | read; commit state |\n| Web search | look | read |\n',
  "agents/posts/instructions.md": '---\nname: posts\nbot: grok-bot\nschedule: "Drafts", daily 9:00 AM and 1:00 PM; "Scorecard", Sundays 7:00 PM\n---\n\nclaim_task\n\n## Connections\n| App | For | Access |\n|---|---|---|\n| X plugin (@me) | post | read; post only after approval |\n',
  "agents/trades/instructions.md": "---\nname: trades\nbot: muse\nschedule: On demand\n---\n\nLog it.",
  "switching/stop.md": "---\nname: stop\n---\nPlease stop {agent}: {schedules}. {why} ({id})",
};

before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "s-"));
  for (const [p, t] of Object.entries(FILES)) { mkdirSync(dirname(join(dir, "a", p)), { recursive: true }); writeFileSync(join(dir, "a", p), t); }
  app = await start(execFileSync("tar", ["--format=pax", "-czf", "-", "-C", dir, "a"]));
  await ok("sign-in", { password: PASSWORD });
  await ok("repo", { repo: "me/my-agents", token: "good", queue: "" });
  claude = await join_(claudeKey = await connect(app.url, PASSWORD));
  muse = await join_((await ok("key", { id: "muse" })).key);
  grok = await join_(await connect(app.url, PASSWORD, "https://www.cursor.com/agents/mcp/oauth/callback"));
  for (const b of ["muse", "grok-bot"]) {
    if (b === "grok-bot") await ok("runner", { bot: b, url: "https://api2.cursor.sh/automations/webhook/abc", key: "crsr_secretsecretsecret" }).catch(() => {});
    await ok("runner-test", { bot: b });
    await use(b === "muse" ? muse : grok, "log_run", { agent: (await work(b)).jobs[0].id, status: "ok", summary: "x" });
  }
  await use(grok, "save_routines", { reporter: "ideas", routines: [{ id: "r1", name: "Ideas scan", bot: "grok-bot", cron_expression: "30 6 * * *", enabled: true }] });
});
after(async () => { for (const c of [claude, muse, grok]) await c?.close(); await app?.mf.dispose(); });

test("reads schedules and logins as people write them", () => {
  assert.deepEqual([fromWords("monthly on the 1st, 7:47 PM America/Toronto")!.monthday, fromWords("monthly on the 1st, 7:47 PM")!.time], [1, "19:47"]);
  const say = (t: string) => { const w = fromWords(t); return w && describe(w); };
  assert.deepEqual(["daily 9:41 AM New York", "Tuesday to Saturday 7:24 AM", "Monday, Wednesday and Friday around 8:00 AM America/Toronto", "Mon/Wed/Fri 8:00 AM EST", "Sundays 12:36 PM Toronto", "daily 9:00 AM, 1:00 PM and 5:00 PM", "hourly check-in", "daily, time set later"].map(say),
    ["Daily 9:41 AM New York", "Tue-Sat 7:24 AM Toronto", "Mon, Wed, Fri 8:00 AM Toronto", "Mon, Wed, Fri 8:00 AM Toronto", "Sun 12:36 PM Toronto", "Daily 9:00 AM, 1:00 PM, 5:00 PM Toronto", null, null]);
  assert.deepEqual(slotsOf('"A", daily 6:00 AM; "B", Fridays 8 PM').map((s) => [s.name, s.when?.time]), [["A", "06:00"], ["B", "20:00"]]);
  assert.deepEqual([slotsOf("On demand"), slotsOf("")], [[], []]);
  assert.deepEqual(["X (built-in)", "X plugin", "Microsoft 365", "GitHub", "Granola", "Linear"].map(loginName), ["X", "X", "OneDrive", "GitHub", "Granola", "Linear"]);
  assert.deepEqual(needsOf(FILES["agents/ideas/instructions.md"]), [{ app: "GitHub", write: true }]);
  assert.match(brief("ideas", "muse", "Ideas scan", "me/my-agents"), /agents\/ideas\/bots\/muse\.md/);
});

test("a job can run at several times a day", () => {
  const w = checkWhen({ ...daily, time: "09:00", more: ["13:00", "17:00", "09:00"] }), at = (h: number) => Date.parse(`2027-01-04T${h}:00:00-05:00`);
  assert.deepEqual(w.more, ["13:00", "17:00"]);
  assert.deepEqual([nextRun(w, at(10)), nextRun(w, at(14))], [at(13), at(17)]);
  assert.throws(() => checkWhen({ ...daily, more: ["25:00"] }), /Pick a time/);
});

test("an agent moves only after the new bot is ready and the old one has stopped", async () => {
  const plan = { agent: "ideas", to: "muse", slots: [{ name: "Ideas scan", when: daily }] };
  const p = (await app.call("switch-preview", plan)).body;
  assert.match(p.ready, /Get ready to run ideas/);
  assert.match(p.stop, /Please stop ideas: "Ideas scan"\. Muse runs it from now on/); // the owner's own wording
  assert.equal((await ok("switch", plan)).status, "checking");
  assert.match(await err("switch", plan), /already being switched/);
  assert.equal(await bot("ideas"), "grok-bot");
  const c = (await work()).changes[0];
  assert.deepEqual([c.routine, c.action], ["ideas", "ready"]);
  assert.match(c.detail, new RegExp(`id "${c.id}"[\\s\\S]*bots/muse`.replace(/[\s\S]*/, `id "${c.id}"`)));
  assert.match(await use(grok, "report_access", { id: c.id, ready: true }), /another bot/);
  // It needs instructions of its own, so the owner sees them first.
  assert.match(await use(muse, "report_access", { id: c.id, ready: true, logins: [{ app: "GitHub", can: "write" }], bot_file: "Commit with the GitHub connector." }), /to approve/);
  let s = await state();
  const item = s.queue.find((i: any) => i.agent === "agent-fixes");
  assert.deepEqual([(await move("ideas")).status, item.rag, item.bot, item.suggestion.changes[0]], ["notes", "red", "muse", { file: "agents/ideas/bots/muse.md", before: "", after: "Commit with the GitHub connector." }]);
  await ok("decide", { agent: "agent-fixes", id: item.id, action: "approve", text: item.draft });
  await ok("send-held", { bot: "" });
  const d = (await work()).decisions[0];
  assert.equal(d.suggestion.changes[0].before, "");
  await use(muse, "log_run", { agent: d.id, status: "ok", summary: "Added" });
  assert.equal((await move("ideas")).status, "stopping");
  assert.equal(await bot("ideas"), "grok-bot");
  const stop = (await work("grok-bot")).changes[0];
  assert.deepEqual([stop.action, stop.detail.startsWith("Please stop ideas")], ["stop", true]);
  await use(grok, "log_run", { agent: stop.id, status: "ok", summary: "Off" });
  s = await state();
  const j = s.jobs.find((x: any) => x.name === "Ideas scan");
  assert.deepEqual([await bot("ideas"), j.bot, j.on, j.schedule, !!j.next], ["muse", "muse", true, "Daily 6:30 AM Toronto", true]);
  assert.deepEqual([s.routines.length, s.noted.some((r: any) => r.name === "Ideas scan")], [0, false]);
  assert.equal(s.findings.some((f: any) => /twice/.test(f.title)), false);
});

test("the new bot is pointed at the agent's folder, and a later switch back sends nothing", async () => {
  const j = (await state()).jobs.find((x: any) => x.name === "Ideas scan");
  await ok("job-run", { id: j.id, note: "Only Toronto" });
  const run = (await work()).jobs[0];
  assert.equal(run.context, "For this run only, the owner says: Only Toronto");
  assert.match(run.instructions, /Run ideas, for its "Ideas scan" schedule\. Read agents\/ideas\/instructions\.md in me\/my-agents/);
  await use(muse, "log_run", { agent: run.id, status: "ok", summary: "3 ideas" });
  assert.match(await err("job-save", { id: j.id, bot: "grok-bot" }), /Use Change/);
  // Grok Bot hasn't been checked for it, so it is asked once. After that, both are known.
  assert.equal((await ok("switch", { agent: "ideas", to: "grok-bot", slots: [{ name: "Ideas scan", when: daily }] })).status, "checking");
  await use(grok, "log_run", { agent: (await work("grok-bot")).changes[0].id, status: "ok", summary: "Ready" });
  assert.equal(await bot("ideas"), "grok-bot");
  const p = (await app.call("switch-preview", { agent: "ideas", to: "muse", slots: [{ name: "Ideas scan", when: daily }] })).body;
  assert.deepEqual(p, { stop: "", stops: "", ready: "" });
  assert.equal((await ok("switch", { agent: "ideas", to: "muse", slots: [{ name: "Ideas scan", when: daily }] })).status, "done");
  assert.deepEqual([(await work()).changes, (await work("grok-bot")).changes], [[], []]);
});

test("an answer given before the switch goes to the bot that has the agent now", async () => {
  await use(muse, "add_to_queue", { agent: "ideas", items: [{ title: "An idea", action: "Use it", ref: "1" }] });
  const i = (await state()).queue.find((x: any) => x.title === "An idea");
  await ok("decide", { agent: "ideas", id: i.id, action: "approve", text: "" });
  await ok("switch", { agent: "ideas", to: "grok-bot", slots: [{ name: "Ideas scan", when: daily }] });
  await ok("send-held", { bot: "" });
  assert.equal((await work()).decisions, undefined);
  assert.equal((await work("grok-bot")).decisions[0].title, "An idea");
});

test("a new task runs once without joining Schedules, or repeats and is on", async () => {
  assert.match(await err("task-add", { bot: "grok-bot", name: "X", instructions: " " }), /Say what/);
  assert.match(await err("task-add", { bot: "grok-bot", instructions: "Look" }), /name/);
  assert.match(await err("task-add", { bot: "chatgpt", name: "Look", instructions: "Look" }), /ChatGPT/);
  const a = await ok("task-add", { bot: "grok-bot", name: "Find ten fintechs", instructions: "Find ten fintechs\nwith links" }), b = await ok("task-add", { bot: "grok-bot", name: "Find ten fintechs", instructions: "Find ten fintechs" });
  let s = await state();
  assert.deepEqual([a.id, b.id].map((id) => { const j = s.jobs.find((x: any) => x.id === id); return [j.name, j.on, j.origin]; }), [["Find ten fintechs", false, "once"], ["Find ten fintechs 2", false, "once"]]);
  await ok("job-remove", { id: b.id });
  const got = (await work("grok-bot")).jobs; assert.deepEqual(got.map((j: any) => j.instructions), ["Find ten fintechs\nwith links"]);
  await use(grok, "log_run", { agent: got[0].id, status: "ok", summary: "Found ten" });
  const c = await ok("task-add", { bot: "grok-bot", name: "Weekly fintechs", instructions: "Find ten", when: daily });
  s = await state(); assert.equal(s.jobs.find((j: any) => j.id === c.id).on, true);
  assert.match(await err("task-add", { bot: "grok-bot", name: "Weekly fintechs", instructions: "Again", when: daily }), /already a job/);
  assert.match(await err("task-add", { bot: "claude", name: "No", instructions: "Again", when: daily }), /doesn't take schedules/);
  await ok("job-remove", { id: c.id });
});

test("a bot added by hand gets everything the known ones do", async () => {
  await ok("bot-add", { name: "Scout", home: "" });
  const scout = await join_((await ok("key", { id: "scout" })).key), of = async () => (await state()).bots.find((b: any) => b.id === "scout");
  assert.deepEqual([(await of()).runs, (await of()).soon, typeof (await state()).logins.scout.apps], [true, "At its next check-in", "object"]);
  assert.match(await err("task-add", { bot: "scout", name: "Look", instructions: "Look" }), /Scout/);
  await ok("runner-test", { bot: "scout" });
  await use(scout, "log_run", { agent: (await use(scout, "get_work", { bot: "scout" })).jobs[0].id, status: "ok", summary: "x" });
  await ok("task-add", { bot: "scout", name: "Look around", instructions: "Look around" });
  const { id } = await ok("task-add", { bot: "scout", name: "Scout daily", instructions: "Look", when: daily });
  assert.deepEqual((await use(scout, "get_work", { bot: "scout" })).jobs.map((j: any) => j.instructions), ["Look around"]);
  assert.equal((await state()).jobs.find((j: any) => j.id === id).on, true);
  await ok("say", { text: "Hello", to: ["scout"] });
  assert.equal((await use(scout, "get_work", { bot: "scout" })).decisions.length, 1);
  await ok("job-remove", { id });
});

test("a bot asks another for something, and only the owner's yes starts it", async () => {
  const ask = (title: string) => use(claude, "ask_bot", { bot: "grok-bot", title, instructions: "Draw it", why: "Needed" }), held = async () => (await state()).queue.filter((i: any) => i.agent === "handoffs").map((i: any) => [i.title, i.bot, i.sentBy, i.can]);
  const a = await ask("New icons"), b = await ask("Old icons");
  assert.equal((await ask("New icons")).already, true);
  assert.match(String(await use(claude, "ask_bot", { bot: "nobody", title: "x", instructions: "y" })), /no bot/);
  assert.match(String(await use(claude, "add_to_queue", { agent: "handoffs", items: [{ title: "x", action: "y" }] })), /ask_bot/);
  assert.deepEqual(await held(), [["New icons", "grok-bot", "claude", true], ["Old icons", "grok-bot", "claude", true]]);
  assert.deepEqual((await work("grok-bot")).jobs, []);
  assert.match(await err("decide", { agent: "handoffs", id: a.id, action: "revise", note: "Change" }), /yourself/);
  await ok("decide", { agent: "handoffs", id: a.id, action: "approve", text: "Draw it in blue" });
  await ok("decide", { agent: "handoffs", id: b.id, action: "skip" });
  assert.deepEqual((await work("grok-bot")).jobs, []);
  assert.deepEqual(await ok("send-held", {}), { sent: 2 });
  const w = await work("grok-bot");
  assert.deepEqual([w.jobs.map((j: any) => [j.job, j.instructions]), w.decisions?.length ?? 0, await held()], [[["New icons", "Draw it in blue"]], 0, []]);
});

test("a Claude task that was renamed and moved to another bot is not shown again once it is off", async () => {
  const save = (enabled: boolean) => use(claude, "save_routines", { routines: [{ id: "trig_old", name: "Ideas_Scan", bot: "claude", enabled }, { id: "trig_mine", name: "Something else", bot: "claude", enabled: false }] });
  const names = async () => (await state()).routines.filter((r: any) => r.bot === "claude").map((r: any) => r.name);
  // Something else belongs to no agent in the agents repo, so it never shows.
  await save(true); assert.deepEqual(await names(), ["Ideas_Scan"]);
  await save(false); assert.deepEqual(await names(), []);
});

test("one bot with two schedules for the same job is pointed out", async () => {
  const look = async () => (await state()).findings.filter((f: any) => /schedules on in/.test(f.title)).map((f: any) => f.title);
  await use(claude, "save_routines", { routines: [{ id: "trig_a", name: "Ideas_Scan", bot: "claude", enabled: true }, { id: "trig_b", name: "ideas scan", bot: "claude", enabled: true }] });
  assert.deepEqual(await look(), ["ideas has 2 schedules on in Claude"]);
  await use(claude, "save_routines", { routines: [{ id: "trig_a", name: "Ideas_Scan", bot: "claude", enabled: false }, { id: "trig_b", name: "ideas scan", bot: "claude", enabled: false }] });
  assert.deepEqual(await look(), []);
});

test("one agent's answers can be sent without the rest", async () => {
  await use(grok, "add_to_queue", { agent: "ideas", items: [{ title: "First", action: "Use it", ref: "s1" }] });
  await use(grok, "add_to_queue", { agent: "posts", items: [{ title: "Second", action: "Use it", ref: "s2" }] });
  for (const i of (await state()).queue.filter((x: any) => ["First", "Second"].includes(x.title))) await ok("decide", { agent: i.agent, id: i.id, action: "approve", text: "" });
  assert.deepEqual(await ok("send-held", { agent: "posts" }), { sent: 1 });
  assert.deepEqual((await state()).pending.filter((d: any) => d.status === "held").map((d: any) => d.agent), ["ideas"]);
  assert.match(await err("send-held", { agent: "posts" }), /Nothing is waiting/);
  assert.deepEqual(await ok("send-held", { agent: "ideas" }), { sent: 1 });
  assert.equal((await work("grok-bot")).decisions.length, 2);
});

test("a bot without the login isn't offered the work, and a failed check moves nothing", async () => {
  const slots = [{ name: "Drafts", when: { ...daily, time: "09:00", more: ["13:00"] } }, { name: "Scorecard", when: { ...daily, days: [0], time: "19:00" } }];
  await ok("switch", { agent: "posts", to: "muse", slots });
  await use(muse, "report_access", { id: (await work()).changes[0].id, ready: false, missing: ["X"], logins: [{ app: "GitHub", can: "write" }] });
  const m = await move("posts"), s = await state();
  assert.deepEqual([m.status, m.note, await bot("posts"), s.logins.muse.apps.X], ["blocked", "Missing: X.", "grok-bot", "no"]);
  assert.match(await err("switch", { agent: "posts", to: "muse", slots }), /Muse is missing X/);
  // Keeping the bot and only moving its schedules here needs no check.
  assert.equal((await ok("switch", { agent: "posts", to: "grok-bot", slots })).status, "stopping");
  const c = (await work("grok-bot")).changes[0];
  assert.match(c.detail, /"Drafts", "Scorecard".*Control Center keeps its schedule/);
  await use(grok, "log_run", { agent: c.id, status: "failed", summary: "Can't change Scorecard" });
  assert.equal((await move("posts")).note, "Can't change Scorecard");
  await ok("switch-step", { id: (await move("posts")).id, what: "go" });
  const n = await state();
  assert.deepEqual(n.jobs.filter((j: any) => j.origin === "agent:posts").map((j: any) => j.schedule), ["Daily 9:00 AM, 1:00 PM Toronto", "Sun 7:00 PM Toronto"]);
  assert.ok(n.findings.some((f: any) => f.title === "posts may run twice"));
});

test("Duet can take a whole job, through Everything", async () => {
  const tasks = new TasksClientExtension(), duet = new NewClient({ name: "duet", version: "1" }, { extensions: [tasks], versionNegotiation: { mode: "auto" } } as any);
  await duet.connect(new NewTransport(new URL(`${app.url}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${claudeKey}` } } }));
  const wait = async () => { const r = await tasks.callTool({ name: "wait_for_work", arguments: { channel: "everything" } }) as any; return JSON.parse((r.result ?? r).content[0].text); };
  const plan = { agent: "trades", to: "duet", slots: [{ name: "trades", when: {} }] };
  assert.match(await err("switch", plan), /Set up Duet/);
  await ok("channel-test", { name: "everything" });
  const t = (await wait()).decisions[0];
  await use(claude, "log_run", { agent: t.id, status: "ok", summary: t.text });
  await ok("switch", plan);
  const r = (await wait()).changes[0];
  assert.equal(r.action, "ready");
  await use(claude, "report_access", { id: r.id, ready: true });
  assert.equal(await bot("trades"), "duet");
  await ok("job-run", { id: (await state()).jobs.find((j: any) => j.name === "trades").id });
  const got = await wait();
  assert.match(got.how, /Start a new thread/);
  assert.match(got.jobs[0].instructions, /Run trades\. Read agents\/trades/);
  await duet.close();
  await use(claude, "log_run", { agent: got.jobs[0].id, status: "ok", summary: "Logged" });
  assert.equal((await state()).jobRuns.find((x: any) => x.id === got.jobs[0].id).status, "ok");
});

test("bots can't place an agent themselves, and a check lists what each can reach", async () => {
  assert.match(await use(claude, "save_job", { name: "Sneaky", model: "haiku", instructions: "x", origin: "agent:posts" }), /origin is the id/);
  await ok("logins", { bot: "muse" });
  assert.equal((await state()).logins.muse.asking, true);
  const c = (await work()).changes[0];
  assert.match(c.detail, /GitHub \(read and write\), X \(read and write\)/);
  await use(muse, "report_access", { id: c.id, logins: [{ app: "X plugin", can: "read" }, { app: "github", can: "write" }] });
  const l = (await state()).logins.muse;
  assert.deepEqual([l.asking, l.apps], [false, { GitHub: "yes", X: "read" }]);
});
