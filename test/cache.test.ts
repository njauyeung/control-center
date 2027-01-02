import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { Files } from "../src/files.ts";

const setup = (room: number) => {
  const db = new DatabaseSync(":memory:");
  db.exec("create table chat(id text); create table decisions(subject text, action text, status text); create table jobs(id text, data text); create table job_runs(job text, status text); create table flows(id text)");
  const sql = (q: string, ...a: any[]) => db.prepare(q).all(...a.map((x) => (x instanceof ArrayBuffer ? new Uint8Array(x) : x))) as any[];
  const f = new Files(sql, room);
  const add = (name: string, owner: string) => { const k = f.add(name, "text/plain", new Uint8Array(100)); if (typeof k === "string") return k; f.give([k.id], owner); return k.id; };
  const message = (id: string, status: string) => { sql("insert into chat values(?)", id); sql("insert into decisions values(?,'message',?)", id, status); };
  const job = (id: string, origin: string, status: string) => { sql("insert into jobs values(?,?)", id, JSON.stringify({ origin })); sql("insert into job_runs values(?,?)", id, status); };
  const left = () => [...f.all()].flatMap(([o, l]) => l.filter((x) => !x.gone).map(() => o)).sort();
  return { f, sql, add, message, job, left };
};

test("a chat file is cleared at a refresh once it is answered, and its name stays", async () => {
  const t = setup(1e6), old = new Date(Date.now() - 2 * 36e5).toISOString();
  t.message("a", "done"); t.message("b", "queued"); t.message("c", "done"); t.message("d", "done"); t.sql("insert into decisions values('d','message','started')"); t.job("s", "", "done"); t.job("o", "once", "done");
  const ids = Object.fromEntries(["chat:a", "chat:b", "chat:d", "job:s", "job:o"].map((o) => [o, t.add("x.txt", o)]));
  t.sql("update files set at = ?", old); t.add("new.txt", "chat:c");
  await t.f.open(ids["chat:a"]!, 0, "https://x.test"); t.f.tidy();
  assert.ok(t.left().includes("chat:a"), "kept while a link still works");
  t.sql("update file_links set until = 0"); t.f.tidy();
  assert.deepEqual(t.left(), ["chat:b", "chat:c", "chat:d", "job:o", "job:s"]);
  assert.deepEqual(t.f.all().get("chat:a")!.map((x) => [x.name, x.gone]), [["x.txt", true]]);
  assert.equal(t.f.note("chat:a"), ""); assert.equal(t.f.bytes(ids["chat:a"]!), null);
  assert.match((await t.f.open(ids["chat:a"]!, 0, "https://x.test")).text, /attach it again/);
});

test("a full cache lets go of the oldest finished files, and never of a schedule's or unfinished work's", () => {
  const t = setup(600);
  t.message("a", "done"); t.message("b", "done"); t.message("w", "queued"); t.job("s", "", "done"); t.job("o", "once", "done"); t.job("r", "once", "started");
  for (const o of ["job:s", "job:o", "job:r", "chat:w", "chat:a", "chat:b"]) t.add("x.txt", o);
  const gone = []; let before = t.left();
  for (const n of [1, 2, 3]) { t.message(`n${n}`, "queued"); t.add("x.txt", `chat:n${n}`); const now = t.left(); gone.push(before.find((o) => !now.includes(o))); before = now; }
  assert.deepEqual(gone, ["chat:a", "chat:b", "job:o"]);
  t.message("n4", "queued"); assert.match(t.add("x.txt", "chat:n4"), /no room/);
  assert.deepEqual(t.left(), ["chat:n1", "chat:n2", "chat:n3", "chat:w", "job:r", "job:s"]);
});
