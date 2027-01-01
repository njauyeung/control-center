import assert from "node:assert/strict";
import { test } from "node:test";
import { readdirSync, readFileSync } from "node:fs";
import { checkLink, fire } from "../src/bots/claude/start.ts";
import { BOTS, botFrom, toolsFor } from "../src/bots/index.ts";
import { checkWhen, describe, fromCron, nextRun, UserError } from "../src/jobs.ts";
import { checkEndpoint, makeKeys, nudge } from "../src/push.ts";
import { readPreferences, undecided } from "../src/preferences.ts";
import { place, trees } from "../public/flow.js";
import { findings, fromPrompt, readQueues, type Routine, scan, schedule, stuck } from "../src/scan.ts";

const files = new Map([
  ["README.md", '| Folder | Channel | What it does | Runs |\n|---|---|---|---|\n| [`agents/comments/`](x) | comments (Grok Bot) | Drafts comments | Routine "Daily comments", 7 AM |\n| [`agents/jobs/`](x) | jobs | Finds jobs | Routine "Job sweep", Tue |\n'],
  ["agents/comments/instructions.md", "---\nname: comments\nstatus: live\n---\nRead `hooks/hooks.md` and `tools/gone.py`. Uses Attio and `github.com/me/my-voice`."],
  ["agents/comments/hooks/hooks.md", "Ask first."],
  ["agents/comments/data/queue/1.json", '{"id":"1","title":"Reply","rag":"red","added":"2020-01-01","draft":null}'],
  ["agents/comments/data/queue/bad.json", "{"],
  ["agents/jobs/instructions.md", "Find jobs."],
  ["agents/_old/instructions.md", "Ignored."],
]);
const s = scan(files, BOTS, "duet", "me/agents");
const routine = (r: Partial<Routine>): Routine => ({ id: "1", bot: "claude", name: "A", schedule: "", enabled: true, nextRun: "", lastRun: "", lastStatus: "succeeded", apps: [], prompt: "", ...r });

test("reads agents, what they use and their queue", () => {
  assert.deepEqual(s.agents.map((a) => [a.name, a.bot, a.queue]), [["comments", "grok-bot", 1], ["jobs", "duet", 0]]);
  assert.deepEqual(s.agents[0].missing, ["tools/gone.py"]);
  assert.deepEqual(s.agents[0].reads.map((r) => r.name).sort(), ["Attio", "agents/comments/hooks/hooks.md", "me/my-voice"]);
  assert.equal(s.queue[0].draft, "");
});

test("instructions.md alone is enough for a new agent", () => {
  const one = (head: string) => scan(new Map([["agents/new/instructions.md", `---\nname: new\n${head}\n---\nWork.`]]), BOTS, "duet", "me/agents").agents.map((a) => [a.bot, a.runs])[0];
  assert.deepEqual(one('bot: grok-bot\nschedule: "Daily news", daily 8 AM Toronto'), ["grok-bot", '"Daily news", daily 8 AM Toronto']);
  assert.deepEqual([one("bot: Muse"), one("bot: duet\nstatus: live (not Grok Bot)"), one("status: live")], [["muse", ""], ["duet", ""], ["duet", ""]]);
});

test("a closed posting becomes a warning, next to any other", () => {
  const check = (notes: string, more = {}) => readQueues(new Map([["queues/jobs/1.json", JSON.stringify({ title: "Role", details: { notes }, ...more })]])).items[0].check;
  assert.equal(check("From the sweep. Posting closed or unavailable; waiting."), "Posting may be closed");
  assert.equal(check("Posting closed.", { check: "no folder" }), "Posting may be closed · no folder");
  assert.equal(check("Check the posting is still open."), "");
});

test("flags a schedule that exists only on paper", () => {
  const titles = (r: Routine[]) => findings(s, r, "").map((f) => f.title);
  const paper = "The schedule for jobs isn't confirmed";
  assert.ok(!titles([]).includes(paper));
  assert.ok(titles([routine({})]).includes(paper));
  assert.ok(!titles([routine({ name: "Job sweep" })]).includes(paper));
  assert.ok(titles([routine({ lastStatus: "failed" })]).includes("A did not finish its last run"));
  assert.ok(titles([routine({ apps: ["Gmail", "Attio", "Slack", "Calendly"], prompt: "write to me@gmail.com" })]).includes("A can reach 4 apps"));
});

test("writes schedules in plain words", () => {
  assert.equal(schedule("CRON_TZ=America/Toronto 47 6 * * 2-6"), "Tue-Sat 6:47 AM Toronto");
  assert.equal(schedule("36 0,12 * * *"), "Daily 12:36 AM, 12:36 PM UTC");
  assert.equal(schedule("*/5 * * * *"), "*/5 * * * *");
});

test("every bot has a folder, a guide and only the tools it needs", () => {
  const folders = readdirSync("src/bots", { withFileTypes: true }).filter((f) => f.isDirectory()).map((f) => f.name).sort();
  assert.deepEqual(folders, BOTS.map((b) => b.id).sort());
  for (const f of folders) assert.match(readFileSync(`src/bots/${f}/README.md`, "utf8"), /## Done when/);
  assert.deepEqual(BOTS.filter((b) => b.tools.includes("save_job")).map((b) => b.id), ["claude"]);
  assert.deepEqual(["claude.ai", "www.cursor.com", "evilcursor.com", "localhost"].map(botFrom), ["claude", "grok-bot", "claude", "claude"]);
  assert.ok(!toolsFor("made-up").includes("save_job"));
  // A bot that is started here must say how. One that collects work must be able to, and be told to.
  assert.ok(toolsFor("claude").includes("wait_for_work"));
  for (const b of BOTS.filter((b) => !["claude", "duet"].includes(b.id))) {
    assert.ok(b.tools.includes("get_work") && b.setup.work.includes(`get_work`) && b.setup.work.includes(`"${b.id}"`), b.id);
    assert.equal(!!b.connect?.wake, b.starts === "now", b.id);
  }
});

const link = "https://api.anthropic.com/v1/claude_code/routines/trig_1/fire";
test("refuses anything that would bill per use", () => {
  assert.throws(() => checkLink(link, "sk-ant-api03-x"), UserError);
  assert.throws(() => checkLink("https://api.anthropic.com/v1/messages", "sk-ant-oat01-x"), UserError);
  assert.equal(checkLink(link, "Authorization: Bearer sk-ant-oat01-x").key, "sk-ant-oat01-x");
});

test("explains a refused run", async () => {
  const reply = (status: number) => (async () => new Response("{}", { status })) as unknown as typeof fetch;
  const run = { run_id: "1", job: "b", model: "opus", instructions: "hi", context: "", known_problems: [] };
  await assert.rejects(fire({ url: link, key: "k" }, run, reply(401)), /refused the token/);
  await assert.rejects(fire({ url: link, key: "k" }, run, reply(429)), /limit/);
  await assert.rejects(fire({ url: link, key: "k" }, { ...run, context: "x".repeat(66_000) }, reply(200)), /too long/);
});

test("works out when a job is next due, across clock changes", () => {
  const next = (cron: string, after: string) => new Date(nextRun(fromCron(cron), Date.parse(after))).toISOString();
  assert.equal(next("CRON_TZ=America/Toronto 47 6 * * 2-6", "2026-12-27T18:00:00Z"), "2026-12-29T11:47:00.000Z");
  assert.equal(next("CRON_TZ=America/Toronto 47 6 * * 2-6", "2026-12-29T11:47:00Z"), "2026-12-30T11:47:00.000Z");
  assert.equal(next("CRON_TZ=America/Toronto 47 19 1 * *", "2026-12-27T18:00:00Z"), "2027-01-02T00:47:00.000Z");
  assert.equal(next("CRON_TZ=America/Toronto 0 9 * * *", "2027-03-13T15:00:00Z"), "2027-03-14T13:00:00.000Z");
  assert.equal(next("CRON_TZ=America/Toronto 0 9 * * *", "2027-11-06T14:00:00Z"), "2027-11-07T14:00:00.000Z");
  assert.equal(nextRun(checkWhen({}), 0), 0);
  assert.equal(describe(fromCron("CRON_TZ=America/Toronto 47 6 * * 2-6")), "Tue-Sat 6:47 AM Toronto");
  assert.throws(() => fromCron("*/5 * * * *"), UserError);
  assert.throws(() => checkWhen({ days: [1], time: "25:00" }), UserError);
});

test("waking a bot says plainly when it fails, and never leaks the key", async () => {
  for (const b of BOTS.filter((b) => b.connect?.wake)) for (const status of [401, 429, 500]) {
    const send = (async () => new Response("", { status })) as unknown as typeof fetch;
    await assert.rejects(b.connect!.wake!({ url: "https://x.test", key: "topsecret" }, send), (e: Error) => e instanceof UserError && !e.message.includes("topsecret"));
  }
});

test("signs notifications correctly and only sends to real services", async () => {
  const keys = await makeKeys();
  let auth = "";
  const gone = (async (_: string, o: RequestInit) => { auth = (o.headers as Record<string, string>).Authorization; return new Response(null, { status: 410 }); }) as unknown as typeof fetch;
  assert.equal(await nudge("https://web.push.apple.com/abc", keys, "https://me.test", gone), false);
  const [, head, body, sig] = auth.match(/t=([\w-]+)\.([\w-]+)\.([\w-]+), k=/)!;
  const bin = (x: string) => Uint8Array.from(Buffer.from(x, "base64url"));
  const pub = await crypto.subtle.importKey("raw", bin(keys.publicKey), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  assert.ok(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pub, bin(sig), new TextEncoder().encode(`${head}.${body}`)));
  assert.equal(JSON.parse(Buffer.from(body, "base64url").toString()).aud, "https://web.push.apple.com");
  assert.throws(() => checkEndpoint("https://evil.test/push.apple.com"), UserError);
});

test("an item carries the post, person and recent activity it is about", () => {
  const read = (d: object) => readQueues(new Map([["queues/a/1.json", JSON.stringify({ id: "1", title: "T", ...d })]])).items[0].about;
  const li = read({ person: "Ann", link: "https://www.linkedin.com/posts/ann_1", details: { cat: "gtm", profile_url: "https://www.linkedin.com/in/ann", text: "Hello", date_display: "Jan 2", reactions: 1, comments: 1200, media: { kind: "video_thumbnail" } } });
  assert.deepEqual([li.profile, li.post?.stats, li.kind], ["https://www.linkedin.com/in/ann", { reactions: 1, comments: 1200 }, "GTM"]);
  assert.equal(read({ link: "https://www.instagram.com/reel/1/", details: { account: "ann.films" } }).profile, "https://www.instagram.com/ann.films/");
  assert.equal(read({ details: { handle: "@ann", text: "Hi", media: { asset: "asset:x.jpg" } } }).profile, "https://x.com/ann");
  const c = read({ link: "https://www.linkedin.com/in/bo", details: { type: "GTM", recent_posts: [["Dec 1", "Post", "One", "https://l.test/1"], ["", "", "", ""], ["", "", "", ""], ["Old", "", "", ""]] } });
  assert.deepEqual([c.profile, c.recent.length, c.recent[0].kind, c.facts], ["https://www.linkedin.com/in/bo", 3, "Post", []]);
});

test("a task with no folder is described from its prompt", () => {
  const a = fromPrompt("Screener", "claude", "Daily", "Write today's report. Clone https://github.com/me/research first, then follow `.claude/commands/screen.md`.");
  assert.deepEqual([a.description, a.reads.map((r) => r.name)], ["Write today's report.", [".claude/commands/screen.md", "me/research"]]);
});

test("reads an agent's workflow from its Connections table", () => {
  const table = ["| App | Used for | Access |", "|---|---|---|", "| GitHub: `me/agents` | this folder | read |", "| GitHub: `me/my-voice` | voice | read first; push only on approve |", "| Microsoft 365 (OneDrive) | log | read/write the log only |",
    "| Gmail: a@b.test | replies | read; send after the owner's yes |", "| LinkedIn | posted by hand | never write |", "| MCP (Control Center) | `save_report`, then `log_run` | write |"].join("\n");
  const [a] = scan(new Map([["agents/new/instructions.md", `---\nname: new\nafter: one, two\n---\n## Connections\n${table}\n\n## Files\n| x | y | write |`]]), BOTS, "duet", "me/agents").agents;
  assert.deepEqual(a.flow.reads.map((r) => r.name), ["my-voice", "OneDrive", "Gmail"]);
  assert.deepEqual(a.flow.writes.map((w) => [w.name, w.asks]), [["my-voice", true], ["OneDrive", false], ["Gmail", true], ["Reports tab", false]]);
  assert.deepEqual([a.flow.after, a.flow.asks, a.home], [["one", "two"], true, "agents/new/instructions.md"]);
  const p = fromPrompt("Screener", "claude", "Daily", "The repo me/research is attached. Write it, then commit and push to main. Finish with SendUserMessage.");
  assert.deepEqual([p.flow.reads.map((r) => r.name), p.flow.writes.map((w) => w.name), p.home], [["research"], ["research", "Message to you"], ""]);
});

test("the map draws every source, links jobs left to right and survives a circle", () => {
  const job = (name: string, after: string[] = [], reads = 1, files = 0, writes = 2) => ({ name, after, start: { title: "Daily" }, reads: Array.from({ length: reads }, (_, i) => ({ name: `R${i}`, use: "" })), files: Array.from({ length: files }, (_, i) => ({ name: `F${i}`, path: `a/F${i}`, use: "" })), writes: Array.from({ length: writes }, (_, i) => ({ name: `W${i}`, use: "", asks: i % 2 === 1 })), asks: writes > 1 });
  const groups = trees([job("alone", [], 6, 25, 7), job("both", ["b", "a"]), job("a"), job("b"), job("third", ["both"], 2, 14), job("lost", ["gone"], 0, 0, 0)]);
  assert.deepEqual(groups.map((g: any) => g.map((j: any) => j.name)), [["both", "a", "b", "third"], ["alone"], ["lost"]]);
  for (const g of groups) {
    const p = place(g), of = (n: string, kind: string) => p.nodes.filter((x: any) => x.job.name === n && x.kind === kind);
    for (const j of g) assert.deepEqual([of(j.name, "read").length, of(j.name, "file").length, of(j.name, "write").length], [j.reads.length, j.files.length, j.writes.length]);
    for (const m of p.nodes) for (const o of p.nodes) assert.ok(m === o || Math.abs(m.x - o.x) >= p.w || Math.abs(m.y - o.y) >= p.h);
    assert.ok(p.nodes.every((n: any) => n.x >= 0 && n.y >= 0 && n.x + p.w <= p.width && n.y + p.h <= p.height));
    if (g.length > 1) { assert.equal(p.lines.filter((l: any) => l.kind === "join").length, 3); assert.ok(of("both", "agent")[0].x > of("a", "agent")[0].x && of("third", "agent")[0].x > of("both", "agent")[0].x); }
    // In two columns, a line from the first runs between the boxes of the second.
    const agent = of("alone", "agent")[0], ins = p.nodes.filter((x: any) => x.job.name === "alone" && x.x < agent?.x), first = ins.filter((x: any) => x.x === 0), second = ins.filter((x: any) => x.x > 0);
    for (const a of first) for (const b of second) assert.ok(a.y + p.h / 2 <= b.y || a.y + p.h / 2 >= b.y + p.h);
  }
  assert.equal(place([job("a", ["b"]), job("b", ["a"])]).nodes.filter((x: any) => x.kind === "agent").length, 2);
});

test("work between bots is read apart from what waits for the owner", () => {
  const task = (d: object) => JSON.stringify({ from: "events", sent_by: "grok-bot", title: "Draft it", action: "Draft one.", status: "open", added: "2026-01-02", ...d });
  const q = readQueues(new Map([
    ["queues/jobs/1.json", JSON.stringify({ id: "1", title: "Yours", expires: "2026-02-01" })],
    ["bot-queues/README.md", "x"], ["bot-queues/emails/a.json", task({})], ["bot-queues/emails/b.json", task({ status: "started", started: "2026-01-03T09:00-05:00", started_by: "duet" })], ["bot-queues/emails/bad.json", "{"],
    ["history/log.csv", 'closed,agent,outcome,edited,title,person,company,sent_by,added,file\n2026-01-02,jobs,approved,no,"Analyst, ""Acme""\nToronto",,,duet,2026-01-01,jobs/2026-01/1.json\n'],
    ["bot-history/log.csv", "closed,from,to,outcome,title,sent_by,done_by,result,added,file\n2026-01-02,events,emails,done,Draft,grok-bot,duet,Drafted,2026-01-01,emails/2026-01/a.json\n"],
  ]));
  assert.deepEqual([q.items[0].expires, q.tasks![0].expires], ["2026-02-01", ""]);
  assert.deepEqual([q.folders, q.items.map((i) => i.title), q.tasks!.map((t) => [t.to, t.id, t.startedBy])], [["jobs"], ["Yours"], [["emails", "a", ""], ["emails", "b", "duet"]]]);
  assert.deepEqual([q.decided![0].title, q.decided![0].from, q.decided![0].sentBy, q.decided![0].to], ['Analyst, "Acme"\nToronto', "jobs", "duet", ""]);
  assert.deepEqual([q.done![0].to, q.done![0].by, q.done![0].result, q.done![0].file], ["emails", "duet", "Drafted", "bot-history/emails/2026-01/a.json"]);
  assert.deepEqual(stuck(q.tasks!, Date.parse("2026-01-03T15:00:00Z")), []);
  assert.deepEqual(stuck(q.tasks!, Date.parse("2026-01-09T15:00:00Z")).map((f) => f.title), ["emails started 1 task for another bot and hasn't finished", "emails hasn't picked up 1 task from another bot"]);
});

test("an agent says whether it picks up other agents' work, and that never counts as waiting for the owner", () => {
  const read = (use: string, body = "") => scan(new Map([["agents/a/instructions.md", `Go. ${body}\n\n## Connections\n| App | Used for | Access |\n|---|---|---|\n| GitHub \`me/my-queue\` | ${use} | write |\n`]]), [{ id: "duet", name: "Duet" }] as any, "duet", "me/my-agents").agents[0];
  assert.deepEqual([read("Bot queue: work from other agents", "Work `bot-queues/a/`.").picks, read("Bot queue: work from other agents").flow.asks], [true, false]);
  const here = scan(new Map([["agents/a/instructions.md", "Go.\n\n## Connections\n| App | Used for | Access |\n|---|---|---|\n| Control Center connector | the queue | `read_queue`, `add_to_queue` |\n"]]), [{ id: "duet", name: "Duet" }] as any, "duet", "me/my-agents").agents[0];
  assert.equal(here.flow.asks, true);
  assert.deepEqual([read("Open items").picks, read("Open items").flow.asks], [false, true]);
});

test("only undecided preferences that propose something join the queue, once", () => {
  const log = (id: string, status: string, idea: string) => [`logs/${id}.md`, `---\nname: N\nbot: Grok Bot\nstatus: ${status}\n---\n\n## Proposed preference\n${idea}\n`] as [string, string];
  const p = readPreferences(new Map([log("2026-01-02-01", "pending", "Do it."), log("2026-01-02-02", "approved", "Done."), log("2026-01-02-03", "pending", "None"), log("2026-01-02-04", "pending", "Queued.")]));
  const queued = readQueues(new Map([["queues/preferences/2026-01-02-04.json", JSON.stringify({ id: "2026-01-02-04", title: "N" })]])).items;
  assert.deepEqual(undecided(p, queued).map((i) => [i.agent, i.id, i.draft, i.sentBy]), [["preferences", "2026-01-02-01", "Do it.", "grok-bot"]]);
});
