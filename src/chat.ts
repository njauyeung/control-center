/**
 * The owner's conversation with the bots. What they write is handed to each bot as a decision called "message", so it
 * travels the way answers do. This file keeps the words themselves, and works out what a bot needs to read first.
 */
type Row = Record<string, any>;
export const MESSAGE = "message", YOU = "you", LONGEST = 20_000;
const now = () => new Date().toISOString(), EARLIER = 6, CLIP = 1500, WEEK = 7 * 864e5;

export class Chat {
  private sql: (q: string, ...a: unknown[]) => Row[];
  constructor(sql: (q: string, ...a: unknown[]) => Row[]) {
    this.sql = sql;
    sql("create table if not exists chat(id text primary key, at text not null, who text not null, agent text not null, about text not null, body text not null, seen integer not null)");
  }
  /** `about` is the delivery a reply answers, or "" for something the owner wrote. */
  add(who: string, body: string, about = "", agent = ""): string {
    const id = crypto.randomUUID().slice(0, 8);
    this.sql("insert into chat values(?,?,?,?,?,?,?)", id, now(), who, agent, about, body.slice(0, LONGEST), who === YOU ? 1 : 0);
    return id;
  }
  replied(about: string) { return !!this.sql("select 1 from chat where about = ? limit 1", about).length; }
  /** What this bot and the owner said before, oldest first. Other bots' replies are left out, so no bot can steer another. */
  earlier(bot: string) {
    return this.sql("select who, body from chat where at > ?2 and (who = ?1 or id in (select subject from decisions where action = 'message' and bot = ?1)) order by at desc, rowid desc limit ?3", bot, new Date(Date.now() - WEEK).toISOString(), EARLIER)
      .reverse().map((m) => ({ from: m.who === YOU ? "owner" : YOU, text: m.body.length > CLIP ? `${m.body.slice(0, CLIP)}…` : m.body }));
  }
  /** The newest part of the conversation, with how far each message got. */
  list() {
    const sent = new Map<string, Row[]>();
    for (const d of this.sql("select id, bot, subject, status, result, at from decisions where action = 'message' order by rowid")) sent.set(d.subject, [...(sent.get(d.subject) ?? []), { id: d.id, bot: d.bot, status: d.status, note: d.result, at: d.at }]);
    return this.sql("select * from chat order by at desc, rowid desc limit 200").reverse().map((m) => ({ id: m.id, at: m.at, who: m.who, agent: m.agent, about: m.about, body: m.body, seen: !!m.seen, to: sent.get(m.id) ?? [] }));
  }
  read() { this.sql("update chat set seen = 1 where seen = 0"); }
  clean(before: string) { this.sql("delete from chat where at < ?", before); }
  backup() { return this.sql("select at, who, agent, body from chat order by at"); }
  restore(m: Row): boolean {
    if (![m?.at, m?.who, m?.agent, m?.body].every((v) => typeof v === "string") || this.sql("select 1 from chat where at = ? and who = ?", m.at, m.who).length) return false;
    this.sql("insert into chat values(?,?,?,?,'',?,1)", crypto.randomUUID().slice(0, 8), m.at, m.who, m.agent, m.body.slice(0, LONGEST));
    return true;
  }
}
