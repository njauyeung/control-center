/**
 * Files the owner hands to a bot, with a chat message or a task. Each belongs to one message or one job, and is deleted
 * with it. A row can hold 2 MB at most, so a file is kept in pieces.
 */
import { OFFICE, words } from "./office.ts";

type Row = Record<string, any>;
type Sql = (q: string, ...a: unknown[]) => Row[];
export type Kept = { id: string; name: string; type: string; size: number };
export const MB = 1024 * 1024, BIGGEST = 5 * MB, MOST = 4, ROOM = 500 * MB, PAGE = 40_000;
/** Bigger pictures go by link, because a bot can't take them in an answer. */
const SEEN = 3.5 * MB, HOUR = 36e5, PIECE = MB;
const TEXT = /\.(txt|md|markdown|csv|tsv|json|jsonl|ya?ml|xml|html?|css|js|mjs|ts|tsx|jsx|py|sql|sh|log|ini|toml|r|ics|vtt|srt|svg)$/i, PICTURE = /^image\/(png|jpeg|gif|webp)$/;
const now = () => new Date().toISOString();

export class Files {
  private sql: Sql;
  constructor(sql: Sql) {
    this.sql = sql;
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
    if ((this.sql("select coalesce(sum(size), 0) s from files")[0]!.s as number) + data.length > ROOM) return "There is no room for more files. Delete old tasks that have files first.";
    const f = { id: crypto.randomUUID().slice(0, 13), name, type: /^[\w.+-]+\/[\w.+-]+$/.test(type) ? type : "application/octet-stream", size: data.length };
    this.sql("insert into files values(?,?,?,?,?,'')", f.id, now(), f.name, f.type, f.size);
    for (let i = 0; i * PIECE < data.length; i++) this.sql("insert into file_parts values(?,?,?)", f.id, i, data.slice(i * PIECE, (i + 1) * PIECE).buffer);
    return f;
  }
  /** Gives files to a message or a job. What that job had before and isn't named again is deleted. */
  give(ids: unknown, owner: string) {
    const want = (Array.isArray(ids) ? ids : []).filter((x): x is string => typeof x === "string").slice(0, MOST);
    for (const f of this.of(owner)) if (!want.includes(f.id)) this.drop(f.id);
    for (const id of want) this.sql("update files set owner = ? where id = ? and owner in ('', ?)", owner, id, owner);
  }
  of(owner: string): Kept[] { return this.sql("select id, name, type, size from files where owner = ? order by at, rowid", owner) as Kept[]; }
  owner(id: string): string | undefined { return this.sql("select owner from files where id = ?", id)[0]?.owner; }
  /** Every owner's files at once, for the page. */
  all(): Map<string, Kept[]> {
    const m = new Map<string, Kept[]>();
    for (const { owner, ...f } of this.sql("select id, name, type, size, owner from files where owner <> '' order by at, rowid")) m.set(owner, [...(m.get(owner) ?? []), f as Kept]);
    return m;
  }
  drop(id: string) { for (const t of ["file_parts", "file_links"]) this.sql(`delete from ${t} where file = ?`, id); this.sql("delete from files where id = ?", id); }
  /** Lets go of files without deleting them, so a task that failed to start can be tried again with the same ones. */
  release(owner: string) { this.sql("update files set owner = '', at = ? where owner = ?", now(), owner); }
  dropFor(owner: string) { for (const f of this.of(owner)) this.drop(f.id); }
  /** Files nobody sent, and the ones whose message or job is gone. */
  clean() {
    this.sql("delete from file_links where until < ?", Date.now());
    for (const f of this.sql(`select id from files where (owner = '' and at < ?) or (owner like 'chat:%' and substr(owner, 6) not in (select id from chat)) or (owner like 'job:%' and substr(owner, 5) not in (select id from jobs))`, new Date(Date.now() - 24 * HOUR).toISOString())) this.drop(f.id);
  }
  bytes(id: string): (Kept & { data: Uint8Array }) | null {
    const f = this.sql("select id, name, type, size from files where id = ?", id)[0] as Kept | undefined;
    if (!f) return null;
    const data = new Uint8Array(f.size);
    for (const p of this.sql("select n, data from file_parts where file = ? order by n", id)) data.set(new Uint8Array(p.data), p.n * PIECE);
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
    if (!f) return { text: "That file is gone." };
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
