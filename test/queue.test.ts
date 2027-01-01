import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { connect, PASSWORD, start } from "./local.ts";

let app: Awaited<ReturnType<typeof start>>, claude: Client, muse: Client, grok: Client;
const join_ = async (key: string) => { const c = new Client({ name: "t", version: "1" }); await c.connect(new StreamableHTTPClientTransport(new URL(`${app.url}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${key}` } } })); return c; };
const raw = async (c: Client, name: string, args: object) => ((await c.callTool({ name, arguments: args as any })).content as any)[0].text as string;
const use = async (c: Client, name: string, args: object) => { const t = await raw(c, name, args); try { return JSON.parse(t); } catch { return t; } };
const state = async () => (await app.call("state")).body;
const ok = async (path: string, body: object) => { const r = await app.call(path, body); assert.equal(r.status, 200, r.body.error); return r.body; };

before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "q-")), put = (f: string, text: string) => { mkdirSync(join(dir, f, ".."), { recursive: true }); writeFileSync(join(dir, f), text); };
  const agent = (name: string, bot: string, more = "") => put(`me-agents-1/agents/${name}/instructions.md`, `---\nname: ${name}\nbot: ${bot}\n---\n\nDo it.${more}`);
  agent("notes", "muse", " ## Bot queue\nUse claim_task."); agent("ideas", "grok-bot", " Use claim_task."); agent("outlook", "claude"); agent("fresh", "muse");
  put("me-my-queue-1/queues/notes/README.md", "x"); put("me-my-queue-1/queues/ideas/README.md", "x"); put("me-my-queue-1/queues/outlook/README.md", "x");
  put("me-my-queue-1/queues/notes/old.json", JSON.stringify({ id: "old", title: "Old note", action: "Save", draft: "Words", added: "2026-12-20", sent_by: "muse", details: {} }));
  put("me-my-queue-1/bot-queues/notes/t.json", JSON.stringify({ from: "ideas", to: "notes", title: "Old task", action: "Do", status: "open", added: "2026-12-30" }));
  put("me-my-queue-1/rag.json", JSON.stringify({ expires_days: { fresh: 3 } }));
  const pack = (name: string) => execFileSync("tar", ["--format=pax", "-czf", "-", "-C", dir, name]), agents = pack("me-agents-1"), queue = pack("me-my-queue-1");
  app = await start((url) => (url.includes("/my-queue/") ? queue : agents));
  await ok("sign-in", { password: PASSWORD });
  await ok("repo", { repo: "me/agents", token: "good", queue: "me/my-queue" });
  claude = await join_(await connect(app.url, PASSWORD));
  muse = await join_((await ok("key", { id: "muse" })).key);
  grok = await join_(await connect(app.url, PASSWORD, "https://www.cursor.com/agents/mcp/oauth/callback"));
  // Muse passes its test, so it can be given answers.
  await ok("runner-test", { bot: "muse" });
  await use(muse, "log_run", { agent: (await use(muse, "get_work", { bot: "muse" })).jobs[0].id, status: "ok", summary: "fine" });
});
after(async () => { for (const c of [claude, muse, grok]) await c?.close(); await app?.mf.dispose(); });

test("until a queue moves, bots are sent back to the repo", async () => {
  assert.match(await use(muse, "add_to_queue", { agent: "notes", items: [{ title: "x", action: "y" }] }), /still lives in the my-queue repo/);
  assert.match(await use(grok, "leave_task", { from: "ideas", to: "notes", title: "x", action: "y" }), /still lives in the my-queue repo/);
  assert.match(await use(muse, "add_to_queue", { agent: "nope", items: [{ title: "x", action: "y" }] }), /no agent called/);
  const s = await state();
  assert.deepEqual([s.queue.map((i: any) => i.id), s.tasks.map((t: any) => t.id), s.homes.map((h: any) => [h.name, h.here, h.open])], [["old"], ["t"], [["bot-to-bot", false, 1], ["ideas", false, 0], ["notes", false, 1], ["outlook", false, 0]]]);
});

test("a queue moves with its open items, once, and a new agent starts here", async () => {
  assert.deepEqual(await ok("queue-move", { name: "notes" }), { moved: 1, waiting: [] });
  assert.match((await app.call("queue-move", { name: "notes" })).body.error, /already lives here/);
  assert.match((await app.call("queue-move", { name: "made-up" })).body.error, /isn't in your queue repo/);
  await ok("refresh", {});
  const s = await state();
  assert.deepEqual([s.queue.map((i: any) => [i.id, i.here]), s.agents.find((a: any) => a.name === "notes").queue], [[["old", true]], 1]);
  const { added } = await use(muse, "add_to_queue", { agent: "fresh", items: [{ title: "First", action: "Look" }] });
  const i = (await state()).queue.find((x: any) => x.id === added[0]);
  assert.deepEqual([i.sentBy, Math.round((Date.parse(i.expires) - Date.parse(i.added)) / 864e5)], ["muse", 3]);
});

test("an approved item is handed over once with its exact text, and closes itself", async () => {
  const { added: [id] } = await use(muse, "add_to_queue", { agent: "notes", items: [{ title: "Save this", action: "Save it", draft: "First words" }] });
  await ok("decide", { agent: "notes", id, action: "revise", note: "Shorter" });
  assert.match(await use(muse, "change_item", { agent: "notes", id, close: "approved", reason: "x" }), /on its way to you/);
  await ok("send-held", {});
  let [d] = (await use(muse, "get_work", { bot: "muse" })).decisions;
  assert.deepEqual([d.decision, d.kept_in, d.note], ["revise", "control-center", "Shorter"]);
  assert.equal(await use(muse, "change_item", { agent: "notes", id, draft: "Words" }), "Changed.");
  await use(muse, "log_run", { agent: d.id, status: "ok", summary: "Shorter now" });
  assert.equal((await state()).queue.find((i: any) => i.id === id).draft, "Words");
  await ok("decide", { agent: "notes", id, action: "approve", text: "My words" });
  await ok("send-held", {});
  const work = await use(muse, "get_work", { bot: "muse" });
  [d] = work.decisions;
  assert.deepEqual([d.decision, d.text, d.shown, /log_run with status ok closes it/.test(work.how)], ["approve", "My words", "Words", true]);
  await use(muse, "log_run", { agent: d.id, status: "ok", summary: "Saved" });
  const s = await state();
  assert.deepEqual([s.queue.some((i: any) => i.id === id), s.decided[0].title, s.decided[0].outcome], [false, "Save this", "approved"]);
});

test("ten runs reach for one task at the same moment, and one gets it", async () => {
  assert.deepEqual(await ok("queue-move", { name: "bot-to-bot" }), { moved: 1, waiting: [] });
  const { id } = await use(grok, "leave_task", { from: "ideas", to: "notes", title: "Race", action: "Do it once", ref: "r", details: { handle: "sam", expires_at: "2027-01-02T09:00:00-05:00" } });
  const all = await Promise.all(Array.from({ length: 10 }, (_, n) => use(n % 2 ? muse : claude, "claim_task", { agent: "notes", id })));
  const won = all.filter((x) => x.claim);
  assert.equal(won[0].details.handle, "sam");
  assert.deepEqual([won.length, all.filter((x) => /Leave it/.test(String(x))).length], [1, 9]);
  // Ten bots leaving work together lose nothing either.
  await Promise.all(Array.from({ length: 10 }, (_, n) => use(grok, "leave_task", { from: "ideas", to: "notes", title: "Same title", action: `Number ${n}` })));
  assert.equal((await state()).tasks.filter((t: any) => t.title === "Same title").length, 10);
  assert.equal(await use(muse, "finish_task", { agent: "notes", id, claim: won[0].claim, outcome: "done", result: "Done" }), "Recorded.");
  assert.equal((await state()).done[0].title, "Race");
});

test("a check-in is told about open tasks, and the owner can cancel one", async () => {
  const got = await use(muse, "get_work", { bot: "muse" });
  assert.ok(got.tasks.some((t: any) => t.id === "t") && /claim_task/.test(got.how));
  for (const t of (await state()).tasks) await ok("task-cancel", { agent: t.to, id: t.id });
  assert.equal((await use(muse, "get_work", { bot: "muse" })).tasks, undefined);
});

test("only an urgent task wakes a bot", async () => {
  await ok("runner", { bot: "grok-bot", url: "https://api2.cursor.sh/automations/webhook/abc", key: "k" });
  const pings = () => app.sent.filter((x) => x.url.includes("cursor.sh")).length, was = pings();
  await use(muse, "leave_task", { from: "notes", to: "ideas", title: "Later", action: "x" });
  assert.equal(pings(), was);
  await use(muse, "leave_task", { from: "notes", to: "ideas", title: "Now", action: "x", urgent: true });
  assert.equal(pings(), was + 1);
});

test("a suggestion waits for the owner, and turning it down needs no bot", async () => {
  const s = { talking: true, title: "Pull five", proposal: "Pull 5 documents, not 10.", why: "It pulled 10.", said: "only five" };
  assert.match(await use(claude, "suggest", { ...s, kind: "rule", applies_to: ["notes"] }), /agent_fix/);
  const edit = (before: string) => ({ ...s, kind: "agent_fix", applies_to: ["notes"], changes: [{ file: "agents/notes/instructions.md", before, after: "Do it with 5 documents." }] });
  assert.match(await use(claude, "suggest", { ...edit("Do it."), talking: false }), /live conversation/);
  assert.match(await use(claude, "suggest", edit("Not there")), /appears 0 times/);
  assert.match(await use(claude, "suggest", edit("Do it.")), /until he approves/);
  assert.match(await use(muse, "suggest", { ...s, title: "Keep it short", proposal: "Keep reports to one page.", kind: "rule", applies_to: ["everything"], topic: "reports" }), /until he approves/);
  const find = async (agent: string) => (await state()).queue.find((i: any) => i.agent === agent), fix = await find("agent-fixes"), rule = await find("preferences");
  assert.deepEqual([fix.bot, fix.can, fix.suggestion.changes[0].file, rule.suggestion.applies_to], ["muse", true, "agents/notes/instructions.md", ["everything"]]);
  assert.match(await use(muse, "change_item", { agent: "preferences", id: rule.id, close: "approved", reason: "I like it" }), /Only the owner/);
  const again = [{ file: "agents/notes/instructions.md", before: "Do it.", after: "Do it with only 5 documents." }];
  assert.equal(await use(muse, "change_item", { agent: "agent-fixes", id: fix.id, changes: again }), "Changed.");
  await ok("decide", { agent: "preferences", id: rule.id, action: "skip" });
  await ok("decide", { agent: "agent-fixes", id: fix.id, action: "approve", text: fix.draft });
  assert.deepEqual(await ok("send-held", {}), { sent: 2 });
  const { decisions } = await use(muse, "get_work", { bot: "muse" });
  assert.deepEqual(decisions.map((d: any) => [d.agent, d.decision, d.suggestion.agent, d.suggestion.changes]), [["agent-fixes", "approve", "notes", again]]);
  await use(muse, "log_run", { agent: decisions[0].id, status: "ok", summary: "Changed instructions.md" });
  const end = await state();
  assert.deepEqual([end.queue.some((i: any) => /preferences|agent-fixes/.test(i.agent)), end.decided.slice(0, 2).map((c: any) => c.outcome).sort()], [false, ["approved", "rejected"]]);
});

test("answers for plain Claude go out as one run", async () => {
  await ok("queue-move", { name: "*" });
  assert.ok((await state()).homes.every((h: any) => h.here));
  assert.match((await app.call("queue-move", { name: "*" })).body.error, /already lives here/);
  const { added } = await use(claude, "add_to_queue", { agent: "outlook", items: [{ title: "One", action: "a", draft: "A" }, { title: "Two", action: "b" }] });
  assert.match((await app.call("decide", { agent: "outlook", id: added[0], action: "approve", text: "A" })).body.error, /Settings|Connect/i);
  await ok("runner", { bot: "claude", url: "https://api.anthropic.com/v1/claude_code/routines/abc/fire", key: "sk-ant-oat01-x" });
  await ok("runner-test", { bot: "claude" });
  const sent = () => JSON.parse(JSON.parse(app.sent.findLast((x) => x.url.includes("anthropic"))!.body).text);
  await use(claude, "log_run", { agent: sent().run_id, status: "ok", summary: "x\nInstructions version: 2\nRan on: Opus 5.6, Sonnet 5.6, Haiku 5.5" });
  await ok("decide", { agent: "outlook", id: added[0], action: "approve", text: "A, edited" });
  await ok("decide", { agent: "outlook", id: added[1], action: "skip" });
  const fires = app.sent.filter((x) => x.url.includes("anthropic")).length;
  assert.deepEqual(await ok("send-held", {}), { sent: 2 });
  assert.equal(app.sent.filter((x) => x.url.includes("anthropic")).length, fires + 1);
  const { decisions } = JSON.parse(sent().instructions.match(/\{"decisions".*\}/)[0]);
  assert.deepEqual(decisions.map((d: any) => [d.item, d.decision, d.text]), [[added[0], "approve", "A, edited"], [added[1], "skip", undefined]]);
  for (const d of decisions) await use(claude, "log_run", { agent: d.id, status: "ok", summary: "Done" });
  await use(claude, "log_run", { agent: sent().run_id, status: "ok", summary: "All done\nRan on: Sonnet 5.6" });
  assert.equal((await state()).queue.some((i: any) => i.agent === "outlook"), false);
});

test("the archive key collects finished work and nothing else", async () => {
  const { key } = await ok("key", { id: "archive" }), call = (k: string, body?: object) => fetch(`${app.url}/archive`, { method: body ? "POST" : "GET", headers: { Authorization: `Bearer ${k}` }, ...(body && { body: JSON.stringify(body) }) });
  assert.deepEqual([(await call("")).status, (await call("cck_wrong")).status], [401, 401]);
  assert.equal((await fetch(`${app.url}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: "{}" })).status, 401);
  const a: any = await (await call(key)).json();
  assert.ok(a.records.some((r: any) => /^history\/notes\/\d{4}-\d\d\/.*\.json$/.test(r.path) && r.record.final === "My words" && r.record.edited));
  assert.deepEqual([a.clear.sort(), a.here], [["bot-queues/notes/t.json", "queues/notes/old.json"], ["notes", "bot-to-bot", "ideas", "outlook"]]);
  assert.equal((await call(key, { saved: [...a.records.map((r: any) => r.path), ...a.clear] })).status, 200);
  const b: any = await (await call(key)).json(), s = await state();
  assert.deepEqual([b.records, b.clear, !!s.archived, JSON.stringify(s).includes(key)], [[], [], true, false]);
});
