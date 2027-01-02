/**
 * How much of each plan is left, and when it resets. One press asks every bot at once, the same way they get any other
 * request, and each answers for its own plan with report_usage. Two bots on one plan share one answer.
 */
type Row = Record<string, any>;
type Sql = (q: string, ...a: unknown[]) => Row[];
/** One limit. `used` is a percentage, and `resets` a moment in time, or "" when it isn't known. */
export type Meter = { label: string; used: number; resets: string; detail: string };
export type Reading = { bot: string; at: string; meters: Meter[]; problem: string; tried: string };

/** What the request is called among a bot's changes. */
export const USAGE = "usage";
/** Minutes a card says it is asking, and hours before a request nobody collected is dropped. */
export const USAGE_WAIT = 5, USAGE_KEEP = 6;
const MOST = 6, clip = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);

export class Usage {
  private sql: Sql;
  constructor(sql: Sql) {
    this.sql = sql;
    sql("create table if not exists usage(bot text primary key, at text not null, meters text not null, problem text not null, tried text not null)");
  }
  list(): Reading[] { return this.sql("select * from usage").map((r) => ({ bot: r.bot, at: r.at, meters: JSON.parse(r.meters), problem: r.problem, tried: r.tried })); }
  /** A bot that couldn't tell keeps its last numbers, with the reason next to them. Returns what was wrong, or "". */
  save(bot: string, d: Row, now = new Date()): string {
    const meters: Meter[] = [];
    for (const m of (d.limits ?? []) as Row[]) {
      const at = m.resets_at ? Date.parse(m.resets_at) : NaN;
      if (!clip(m.name, 60)) return "Every limit needs a name.";
      if (typeof m.used_percent !== "number" || !(m.used_percent >= 0 && m.used_percent <= 100)) return `used_percent for "${m.name}" must be from 0 to 100.`;
      if (m.resets_at && (Number.isNaN(at) || !/T.*(Z|[+-]\d\d:?\d\d)$/.test(m.resets_at))) return `resets_at for "${m.name}" must be a full time with its offset, such as 2027-01-03T16:00:00-05:00.`;
      meters.push({ label: clip(m.name, 60), used: Math.round(m.used_percent), resets: m.resets_at ? new Date(at).toISOString() : "", detail: clip(m.detail, 120) });
    }
    if (meters.length > MOST) return `Send at most ${MOST} limits.`;
    const problem = clip(d.problem, 200), at = now.toISOString();
    if (meters.length) this.sql("insert or replace into usage values(?,?,?,?,?)", bot, at, JSON.stringify(meters), problem, at);
    else if (problem) this.sql("insert into usage values(?,'','[]',?,?) on conflict(bot) do update set problem = excluded.problem, tried = excluded.tried", bot, problem, at);
    else return "Send your limits, or a problem that says why you can't see them.";
    return "";
  }
  drop(bot: string) { this.sql("delete from usage where bot = ?", bot); }
}

/** What each bot is sent. Short, because reading it is most of what a refresh costs. */
export const askUsage = (whose: string) => `Tell Control Center how much of ${whose} is used. Look it up now, the quickest way you have. Only send numbers you can see: never estimate them or repeat old ones. Then call report_usage with every limit it shows, above all the weekly one. If you can't see it, send only a short "problem". That call is the whole job: start no thread, change nothing, and skip log_run, save_routines and any message in chat.`;
