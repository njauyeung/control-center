/**
 * Files the owner hands to a bot, with a chat message or a task. Each belongs to one message or one job, and is deleted
 * with it. This is a cache, not a store: a chat file is cleared once the bots it went to have answered, and only its name
 * stays. A row can hold 2 MB at most, so a file is kept in pieces.
 */
import { OFFICE, words } from "./office.ts";

type Row = Record<string, any>;
type Sql = (q: string, ...a: unknown[]) => Row[];
export type Kept = { id: string; name: string; type: string; size: number; gone?: true };
export const MB = 1024 * 1024, BIGGEST = 5 * MB, MOST = 4, ROOM = 500 * MB, PAGE = 40_000;
/** Bigger pictures go by link, because a bot can't take them in an answer. */
const SEEN = 3.5 * MB, HOUR = 36e5, PIECE = MB;
const TEXT = /\.(txt|md|markdown|csv|tsv|json|jsonl|ya?ml|xml|html?|css|js|mjs|ts|tsx|jsx|py|sql|sh|log|ini|toml|r|ics|vtt|srt|svg)$/i, PICTURE = /^image\/(png|jpeg|gif|webp)$/;
const now = () => new Date().toISOString();

/** Files that still have their contents. One without them has been cleared. */
const HELD = "exists (select 1 from file_parts p where p.file = files.id)";
const BUSY = "('held', 'queued', 'started')";
/** Every bot a message went to is done with it, and nobody is still holding a link. */
const ANSWERED = `owner like 'chat:%' and not exists (select 1 from decisions d where d.subject = substr(owner, 6) and d.action = 'message' and d.status in ${BUSY}) and not exists (select 1 from file_links l where l.file = files.id and l.until > ?)`;
/** A task that ran once and is over. A schedule needs its files for the next run, so its files are never in here. */
const OVER = `owner like 'job:%' and exists (select 1 from jobs j where j.id = substr(owner, 5) and json_extract(j.data, '$.origin') = 'once') and exists (select 1 from job_runs r where r.job = substr(owner, 5)) and not exists (select 1 from job_runs r where r.job = substr(owner, 5) and r.status in ${BUSY})`;

export class Files {
  private sql: Sql; private room: number;
  constructor(sql: Sql, room = ROOM) {
    this.sql = sql; this.room = room;
    sql("create table if not exists files(id text primary key, at text not null, name text not null, type text not null, size integer not null, owner text not null)");
    sql("create table if not exists file_parts(file text not null, n integer not null, data blob not null, primary key(file, n))");
    sql("create table if not exists file_links(token text primary key, file text not null, until integer not null)");
  }
  /** Returns why it can't be kept, or what was kept. It belongs to nothing until it is sent, and goes after a day if it never is. */
  add(name: string, type: string, data: Uint8Array): Kept | string {
    name = name.replace(/[\\/\u0000-\u001f]/g, " ").trim().slice(-120) || "file";
    if (!data.length) return `${name} is empty.`;
    if (data.length > BIGGEST) return `${name} is over 5 MB.`;
    this.clean();
    if (!this.makeRoom(data.length)) return "There is no room for more files. What is left belongs to schedules and to work that isn't finished. Take files off a schedule first.";
    const f = { id: crypto.randomUUID().slice(0, 13), name, type: /^[\w.+-]+\/[\w.+-]+$/.test(type) ? type : "application/octet-stream", size: data.length };
    this.sql("insert into files values(?,?,?,?,?,'')", f.id, now(), f.name, f.type, f.size);
    for (let i = 0; i * PIECE < data.length; i++) this.sql("insert into file_parts values(?,?,?)", f.id, i, data.slice(i * PIECE, (i + 1) * PIECE).buffer);
    return f;
  }
  /** Gives files to a message or a job. What that job had before and isn't named again is deleted. */
  give(ids: unknown, owner: string) {
    const want = (Array.isArray(ids) ? ids : []).filter((x): x is string => typeof x === "string").slice(0, MOST);
    for (const f of this.sql("select id from files where owner = ?", owner)) if (!want.includes(f.id)) this.drop(f.id);
    for (const id of want) this.sql("update files set owner = ? where id = ? and owner in ('', ?)", owner, id, owner);
  }
  of(owner: string): Kept[] { return this.sql(`select id, name, type, size from files where owner = ? and ${HELD} order by at, rowid`, owner) as Kept[]; }
  owner(id: string): string | undefined { return this.sql("select owner from files where id = ?", id)[0]?.owner; }
  /** Every owner's files at once, for the page. */
  all(): Map<string, Kept[]> {
    const m = new Map<string, Kept[]>();
    for (const { owner, held, ...f } of this.sql(`select id, name, type, size, owner, ${HELD} held from files where owner <> '' order by at, rowid`)) m.set(owner, [...(m.get(owner) ?? []), { ...f, ...(!held && { gone: true }) } as Kept]);
    return m;
  }
  drop(id: string) { for (const t of ["file_parts", "file_links"]) this.sql(`delete from ${t} where file = ?`, id); this.sql("delete from files where id = ?", id); }
  /** Lets go of files without deleting them, so a task that failed to start can be tried again with the same ones. */
  release(owner: string) { this.sql("update files set owner = '', at = ? where owner = ?", now(), owner); }
  dropFor(owner: string) { for (const f of this.sql("select id from files where owner = ?", owner)) this.drop(f.id); }
  /** Lets go of what is in a file and keeps its name, so the chat still shows what was sent. */
  private clear(id: string) { for (const t of ["file_parts", "file_links"]) this.sql(`delete from ${t} where file = ?`, id); }
  private used(): number { return this.sql(`select coalesce(sum(size), 0) s from files where ${HELD}`)[0]!.s; }
  /** When the cache is full, the oldest answered chat files go first, then the oldest files of finished one-time tasks. */
  private makeRoom(need: number): boolean {
    let over = this.used() + need - this.room;
    if (over <= 0) return true;
    const spare = [...this.sql(`select id, size from files where ${HELD} and ${ANSWERED} order by at, rowid`, Date.now()), ...this.sql(`select id, size from files where ${HELD} and ${OVER} order by at, rowid`)];
    if (spare.reduce((n, f) => n + f.size, 0) < over) return false;
    for (const f of spare) { if (over <= 0) break; this.clear(f.id); over -= f.size; }
    return true;
  }
  /** Runs with each refresh. An hour's grace leaves time for a follow-up question. */
  tidy() {
    this.clean();
    for (const f of this.sql(`select id from files where at < ? and ${HELD} and ${ANSWERED}`, new Date(Date.now() - HOUR).toISOString(), Date.now())) this.clear(f.id);
  }
  /** Files nobody sent, and the ones whose message or job is gone. */
  clean() {
    this.sql("delete from file_links where until < ?", Date.now());
    for (const f of this.sql(`select id from files where (owner = '' and at < ?) or (owner like 'chat:%' and substr(owner, 6) not in (select id from chat)) or (owner like 'job:%' and substr(owner, 5) not in (select id from jobs)) or (owner like 'flow:%' and substr(owner, 6) not in (select id from flows))`, new Date(Date.now() - 24 * HOUR).toISOString())) this.drop(f.id);
  }
  bytes(id: string): (Kept & { data: Uint8Array }) | null {
    const f = this.sql("select id, name, type, size from files where id = ?", id)[0] as Kept | undefined;
    const parts = f ? this.sql("select n, data from file_parts where file = ? order by n", id) : [];
    if (!f || !parts.length) return null;
    const data = new Uint8Array(f.size);
    for (const p of parts) data.set(new Uint8Array(p.data), p.n * PIECE);
    return { ...f, data };
  }
  /** What goes with the work, so a bot knows what it was given and how to open it. */
  note(owner: string): string {
    const l = this.of(owner);
    return l.length ? `The owner attached ${l.length === 1 ? "a file" : `${l.length} files`}. Open each with get_file on the Control Center connector before you start:\n${l.map((f) => `- ${f.name}, id ${f.id}`).join("\n")}` : "";
  }
  /** One file, in the way a bot can best take it. The link works for an hour, for bots that can fetch or need the file itself. */
  async open(id: string, offset: number, origin: string): Promise<{ text: string; picture?: { data: string; type: string } }> {
    const f = this.bytes(id);
    if (!f) return { text: "That file was cleared after the message was answered. Ask the owner to attach it again if you still need it." };
    const token = [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, "0")).join("");
    this.sql("insert into file_links values(?,?,?)", token, id, Date.now() + HOUR);
    const about = { name: f.name, type: f.type, bytes: f.size, link: `${origin}/files/${token}/${encodeURIComponent(f.name)}`, link_lasts: "1 hour. Keep it to yourself" };
    if (PICTURE.test(f.type) && f.size <= SEEN) { let s = ""; for (let i = 0; i < f.data.length; i += 32768) s += String.fromCharCode(...f.data.subarray(i, i + 32768)); return { text: JSON.stringify(about), picture: { data: btoa(s), type: f.type } }; }
    if (!TEXT.test(f.name) && !OFFICE.test(f.name) && !f.type.startsWith("text/")) return { text: JSON.stringify({ ...about, note: "Open the link to read this one." }) };
    try {
      const all = OFFICE.test(f.name) ? await words(f.name, f.data) : new TextDecoder().decode(f.data), end = offset + PAGE;
      return { text: JSON.stringify({ ...about, text: all.slice(offset, end), ...(end < all.length && { next_offset: end, characters: all.length }) }) };
    } catch { return { text: JSON.stringify({ ...about, note: "Its words couldn't be read here. It may have a password. Try the link." }) }; }
  }
  linked(token: string) { const l = this.sql("select file from file_links where token = ? and until > ?", token, Date.now())[0]; return l ? this.bytes(l.file) : null; }
}
