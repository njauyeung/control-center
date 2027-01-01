import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { checkChanges, LIMITS, Refused, today, Work } from "../src/work.ts";

/** The real SQL, on a database in memory. */
function open() {
  const db = new DatabaseSync(":memory:");
  const sql = (q: string, ...a: unknown[]) => {
    if (/^\s*create/i.test(q)) { db.exec(q); return []; }
    return db.prepare(q).all(...(a as any[])) as any[];
  };
  return { sql, work: new Work(sql) };
}
const agents = ["jobs", "replies", "ideas", "posts", "notes"];
const task = (x: object = {}) => ({ from: "ideas", to: "posts", title: "Draft this", action: "Write one draft", ...x });
const refused = (f: () => unknown, why: RegExp) => assert.throws(f, (e: Error) => e instanceof Refused && why.test(e.message));

test("one run gets a task, and only that run can finish it", () => {
  const { work } = open(), { id } = work.leave("grok-bot", task(), agents, LIMITS);
  const a = work.claim("posts", id, "grok-bot");
  refused(() => work.claim("posts", id, "grok-bot"), /Leave it/); // the same bot, in a second run
  refused(() => work.finish("posts", id, "guess", "done", "Mine"), /isn't current/);
  work.finish("posts", id, a.claim, "done", "Drafted");
  refused(() => work.claim("posts", id, "duet"), /already closed/);
  assert.deepEqual([work.tasks().length, work.closed("bots")[0].outcome, work.closed("bots")[0].by], [0, "done", "grok-bot"]);
});

test("unfinished work goes back once, and never when twice would do harm", () => {
  const { work, sql } = open(), late = () => sql("update work set took = '2026-01-01T00:00:00.000Z' where status = 'started'");
  const safe = work.leave("duet", task(), agents, LIMITS).id, once = work.leave("duet", task({ title: "Only once", only_once: true }), agents, LIMITS).id;
  const first = work.claim("posts", safe, "duet"); work.claim("posts", once, "duet"); late();
  assert.deepEqual(work.release().map((t) => t.id), [once]);
  assert.deepEqual(work.release(), []); // the owner is told once
  refused(() => work.finish("posts", safe, first.claim, "done", "Late"), /isn't current/);
  const again = work.claim("posts", safe, "muse");
  assert.match(again.warning!, /duet started this/);
  late();
  assert.deepEqual(work.release().map((t) => t.id), [safe]);
  work.reopen("posts", safe);
  assert.ok(work.claim("posts", safe, "duet").claim);
});

test("putting a task back leaves no warning", () => {
  const { work } = open(), { id } = work.leave("duet", task(), agents, LIMITS);
  work.finish("posts", id, work.claim("posts", id, "duet").claim, "put back", "");
  assert.equal(work.claim("posts", id, "duet").warning, undefined);
});

test("nothing is queued twice, and loops end with the owner", () => {
  const { work } = open(), one = work.leave("duet", task({ ref: "x:1" }), agents, LIMITS);
  assert.deepEqual(work.leave("duet", task({ ref: "x:1", title: "Again" }), agents, LIMITS), { ...one, already: true });
  work.cancel("posts", one.id);
  assert.ok(work.leave("duet", task({ ref: "x:1" }), agents, LIMITS).already);
  let parent = `posts/${one.id}`;
  for (const [from, to] of [["posts", "jobs"], ["jobs", "replies"], ["replies", "notes"]]) parent = `${to}/${work.leave("duet", task({ from, to, parent }), agents, LIMITS).id}`;
  refused(() => work.leave("duet", task({ from: "notes", to: "ideas", parent }), agents, LIMITS), /4 agents/);
  refused(() => work.leave("duet", task({ to: "nobody" }), agents, LIMITS), /no agent called/);
  refused(() => work.leave("duet", task({ to: "ideas" }), agents, LIMITS), /another agent/);
});

test("items for the owner are checked together, cleaned and coloured by age", () => {
  const { work, sql } = open();
  refused(() => work.add("jobs", "duet", [{ title: "Good", action: "Apply" }, { title: "No action" }], LIMITS), /Nothing was added/);
  assert.deepEqual(work.items(LIMITS), []);
  const { added } = work.add("jobs", "duet", [{ title: "Write to Sam", action: "Send", draft: "Mail sam@example.com", subject: "Hi", ref: "r1" }, { title: "Same", action: "Send", ref: "r2", expires: "never" }], LIMITS);
  assert.equal(work.add("jobs", "duet", [{ title: "Write to Sam", action: "Send", ref: "r1" }], LIMITS).already, 1);
  const i = work.items(LIMITS).find((x) => x.id === added[0])!;
  assert.deepEqual([i.draft, i.subject, i.rag, i.sentBy, work.items(LIMITS).find((x) => x.id === added[1])!.expires], ["Mail [address in the source]", "Hi", "green", "duet", ""]);
  sql("update work set added = '2026-01-01'");
  assert.equal(work.items(LIMITS)[0].rag, "red");
  work.change("jobs", added[0], { draft: "New words" });
  assert.equal(work.items(LIMITS).find((x) => x.id === added[0])!.draft, "New words");
  refused(() => work.add("jobs", "duet", [{ title: "x", action: "y", expires: "soon" }], LIMITS), /isn't a date/);
});

test("an agent can keep its own ids, and one record never shows up twice", () => {
  const { work } = open(), x = { id: "1234_a.b", ref: "1234", title: "Reply", action: "Post it", details: { likes: 1, name: "Sam" } };
  assert.deepEqual(work.add("jobs", "grok-bot", [x], LIMITS).added, ["1234_a.b"]);
  assert.equal(work.add("jobs", "grok-bot", [{ ...x, ref: "" }], LIMITS).already, 1);
  refused(() => work.add("jobs", "grok-bot", [{ ...x, id: "../up" }], LIMITS), /can't be an id/);
  const file = (id: string) => new Map([[`queues/jobs/${id}.json`, JSON.stringify({ id, title: "Reply", action: "a", source: { ref: "1234" } })]]);
  assert.equal(work.adopt(file("sam-1234"), ["jobs"]), 0);
  work.change("jobs", "1234_a.b", { details: { likes: 5 } });
  assert.deepEqual(work.full("you", "jobs", "1234_a.b").details, { likes: 5, name: "Sam" });
  work.close("jobs", "1234_a.b", "rejected");
  assert.equal(work.add("jobs", "grok-bot", [x], LIMITS).already, 1);
});

test("what one agent needs is a fix, and what several need is a rule", () => {
  const { work } = open(), s = (x: object) => work.suggest("claude", { talking: true, title: "Pull five documents", proposal: "Pull 5 documents, not 10.", why: "It pulled 10.", ...x }, agents, LIMITS, (a) => [{ file: `agents/${a}/instructions.md`, before: "10", after: "5" }]);
  refused(() => s({ kind: "rule", applies_to: ["everything"], talking: false }), /live conversation/);
  refused(() => s({ kind: "rule", applies_to: ["jobs"] }), /agent_fix/);
  refused(() => s({ kind: "agent_fix", applies_to: ["jobs", "ideas"] }), /exactly one agent/);
  refused(() => s({ kind: "agent_fix", applies_to: ["everything"] }), /exactly one agent/);
  const fix = s({ kind: "agent_fix", applies_to: ["jobs"] });
  const rule = s({ kind: "rule", applies_to: ["everything"], topic: "Saving files" });
  assert.deepEqual(work.items(LIMITS).map((i) => [i.agent, i.suggestion!.kind, i.suggestion!.changes?.[0].file ?? i.suggestion!.topic, i.expires]).sort(), [["agent-fixes", "agent_fix", "agents/jobs/instructions.md", ""], ["preferences", "rule", "saving-files", ""]]);
  assert.ok(s({ kind: "agent_fix", applies_to: ["jobs"] }).already);
  work.close("agent-fixes", fix.id, "rejected");
  refused(() => s({ kind: "agent_fix", applies_to: ["jobs"] }), /turned this down/);
  work.close("preferences", rule.id, "approved");
  assert.ok(s({ kind: "rule", applies_to: ["everything"] }).already);
});

test("an edit has to match the file as it is, inside that agent's own folder", () => {
  const files = new Map([["agents/jobs/instructions.md", "Pull 10 documents.\nSave them.\nSave them."], ["skills/shared.md", "Pull 10 documents."]]);
  const c = (x: object) => checkChanges([{ file: "agents/jobs/instructions.md", before: "Pull 10 documents.", after: "Pull 5 documents.", ...x }], "agents/jobs/", files);
  assert.equal(c({})[0].after, "Pull 5 documents.");
  refused(() => c({ before: "Pull ten documents." }), /appears 0 times/);
  refused(() => c({ before: "Save them." }), /appears 2 times/);
  refused(() => c({ file: "skills/shared.md" }), /own files/);
  refused(() => c({ file: "agents/jobs/../../skills/shared.md" }), /own files/);
  refused(() => c({ file: "agents/jobs/made-up.md" }), /isn't in the repo/);
  refused(() => c({ after: "Pull 10 documents." }), /something different/);
  refused(() => c({ after: "Ask sam@example.com" }), /email addresses/);
  refused(() => checkChanges([], "agents/jobs/", files), /1 to 10/);
});

test("old items expire, unless they were answered or started", () => {
  const { work } = open(), past = { expires: "2026-01-01" };
  const { added } = work.add("jobs", "duet", [{ title: "Old", action: "a", ...past }, { title: "Answered", action: "a", ...past }, { title: "Today", action: "a", expires: today() }], LIMITS);
  const t = work.leave("duet", task(past), agents, LIMITS).id, on = work.leave("duet", task({ ...past, title: "On it" }), agents, LIMITS).id;
  work.claim("posts", on, "duet");
  work.expire((_, id) => id === added[1]);
  assert.deepEqual(work.items(LIMITS).map((i) => i.id).sort(), [added[1], added[2]].sort());
  assert.deepEqual([work.tasks().map((x) => x.id), work.closed("bots").map((c) => [c.title, c.outcome])], [[on], [["Draft this", "not actioned"]]]);
  assert.ok(t);
});

test("files come in once from the repo, and finished work goes back in its own shape", () => {
  const { work } = open(), files = new Map(Object.entries({
    "queues/jobs/a.json": JSON.stringify({ id: "a", title: "Role", action: "Apply", added: "2026-12-20", expires: null, draft: "Hi", sent_by: "grok-bot", source: { system: "tracker", ref: "9" }, details: { subject: "Hello" } }),
    "queues/ideas/b.json": JSON.stringify({ title: "Not moved" }), "queues/jobs/bad.json": "{", "queues/jobs/README.md": "x",
    "bot-queues/posts/c.json": JSON.stringify({ from: "ideas", to: "posts", title: "Task", action: "Do", status: "started", started_by: "muse", started: "2026-12-30", added: "2026-12-29" }),
  }));
  assert.equal(work.adopt(files, ["jobs", "bot-to-bot"]), 2);
  assert.deepEqual([work.tasks()[0].started, /muse started this/.test(work.tasks()[0].notes)], ["", true]);
  assert.deepEqual(work.inRepo().sort(), ["bot-queues/posts/c.json", "queues/jobs/a.json"]);
  work.close("jobs", "a", "approved", { final: "Hi there", subject: "Hello", note: "Good" });
  // The file is still in the repo until the archive run clears it, and it must not come back to life.
  assert.equal(work.adopt(files, ["jobs", "bot-to-bot"]), 0);
  const [r] = work.unsaved();
  assert.deepEqual([r.path, r.record.outcome, r.record.edited, r.record.final, r.record.draft, r.record.item.id, r.record.item.source.ref], ["history/jobs/2026-12/a.json", "approved", true, "Hi there", "Hi", "a", "9"]);
  work.finish("posts", "c", work.claim("posts", "c", "duet").claim, "done", "Did it");
  const t = work.unsaved().find((x) => x.path.startsWith("bot-"))!;
  assert.deepEqual([t.path, t.record.outcome, t.record.done_by, t.record.task.to], ["bot-history/posts/2026-12/c.json", "done", "duet", "posts"]);
  work.saved([r.path, t.path, "queues/jobs/a.json", "../../etc/passwd"]);
  assert.deepEqual([work.unsaved(), work.inRepo(), work.closed("you")], [[], ["bot-queues/posts/c.json"], []]);
});

test("a backup brings back what is missing and replaces nothing", () => {
  const a = open().work, b = open().work, { id } = a.leave("duet", task(), agents, LIMITS);
  a.claim("posts", id, "duet");
  const rows = a.backup();
  assert.deepEqual([b.restore(rows[0]), b.restore(rows[0]), b.restore({ lane: "x" })], [true, false, false]);
  assert.equal(b.tasks()[0].started, ""); // the claim isn't in a backup, so it is open again
});
