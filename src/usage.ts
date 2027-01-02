/**
 * How much of each bot's plan is used, and when it resets. The makers only tell their own signed-in apps, so a small
 * helper asks those apps and sends the percentages here. It never sends a login. This file keeps the last reading.
 */
type Row = Record<string, any>;
type Sql = (q: string, ...a: unknown[]) => Row[];
/** One limit. `used` is a percentage, and `resets` a moment in time, or "" when the page doesn't say. */
export type Meter = { label: string; used: number; resets: string; detail: string };
export type Reading = { bot: string; at: string; meters: Meter[]; problem: string; tried: string };

/** Names the key the helper signs in with. */
export const USAGE = "usage";
/** Minutes before a press that got no answer is forgotten, and before a helper that went quiet counts as away. */
export const USAGE_WAIT = 2, USAGE_AWAY = 5;
const MOST = 6, clip = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);

export class Usage {
  private sql: Sql;
  constructor(sql: Sql) {
    this.sql = sql;
    sql("create table if not exists usage(bot text primary key, at text not null, meters text not null, problem text not null, tried text not null)");
  }
  list(): Reading[] { return this.sql("select * from usage").map((r) => ({ bot: r.bot, at: r.at, meters: JSON.parse(r.meters), problem: r.problem, tried: r.tried })); }
  /** A page that couldn't be read keeps its last numbers, with the reason next to them. Returns what was wrong, or "". */
  save(d: Row, now = new Date()): string {
    const meters: Meter[] = [];
    for (const m of (Array.isArray(d.meters) ? d.meters : []) as Row[]) {
      const at = m?.resets_at ? Date.parse(m.resets_at) : NaN;
      if (!clip(m?.label, 60)) return "Every limit needs a label.";
      if (typeof m.used_percent !== "number" || !(m.used_percent >= 0 && m.used_percent <= 100)) return `used_percent for "${m.label}" must be from 0 to 100.`;
      if (m.resets_at && (Number.isNaN(at) || !/T.*(Z|[+-]\d\d:?\d\d)$/.test(m.resets_at))) return `resets_at for "${m.label}" must be a full time with its offset, such as 2027-01-03T16:00:00-05:00.`;
      meters.push({ label: clip(m.label, 60), used: Math.round(m.used_percent), resets: m.resets_at ? new Date(at).toISOString() : "", detail: clip(m.detail, 120) });
    }
    if (meters.length > MOST) return `Send at most ${MOST} limits.`;
    const problem = clip(d.problem, 200), at = now.toISOString();
    if (meters.length) this.sql("insert or replace into usage values(?,?,?,?,?)", d.bot, at, JSON.stringify(meters), problem, at);
    else if (problem) this.sql("insert into usage values(?,'','[]',?,?) on conflict(bot) do update set problem = excluded.problem, tried = excluded.tried", d.bot, problem, at);
    else return "Send its limits, or a problem that says why you couldn't read them.";
    return "";
  }
  drop(bot: string) { this.sql("delete from usage where bot = ?", bot); }
}
