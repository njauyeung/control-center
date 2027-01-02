/** Pictures the owner picked for a bot or an agent. The page shrinks them first, so each is a small square. */
type Row = Record<string, any>;
type Sql = (q: string, ...a: unknown[]) => Row[];
const MOST = 500_000;
/** What the file really is, whatever it says. An SVG can hold scripts, so it isn't taken. */
const kind = (d: Uint8Array) => d[0] === 0x89 && d[1] === 0x50 ? "image/png" : d[0] === 0xff && d[1] === 0xd8 ? "image/jpeg" : d[0] === 0x52 && d[8] === 0x57 ? "image/webp" : "";

export class Icons {
  private sql: Sql;
  constructor(sql: Sql) { this.sql = sql; sql("create table if not exists icons(id text primary key, at text not null, type text not null, data blob not null)"); }
  /** Each picture's id, such as bot/muse, and when it was set, which the page adds to the address. */
  list(): Record<string, string> { return Object.fromEntries(this.sql("select id, at from icons").map((r) => [r.id, r.at])); }
  save(id: string, d: Uint8Array): string {
    if (!/^(bot|agent)\/[\w .-]{1,80}$/.test(id)) return "That isn't something with an icon.";
    const type = kind(d);
    if (!type) return "Use a PNG, JPEG or WebP picture.";
    if (d.length > MOST) return "That picture is too big.";
    this.sql("insert or replace into icons values(?,?,?,?)", id, new Date().toISOString(), type, d.slice().buffer);
    return "";
  }
  drop(id: string) { this.sql("delete from icons where id = ?", id); }
  get(id: string): { type: string; data: Uint8Array } | null { const r = this.sql("select type, data from icons where id = ?", id)[0]; return r ? { type: r.type, data: new Uint8Array(r.data) } : null; }
}
