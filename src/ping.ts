/**
 * The doorbell: a number that goes up whenever what a bot would collect with get_work changes. A bot that can't be woken
 * polls it for next to nothing, and only starts a run when it moved. It says how much is waiting, never what.
 * Triggers keep it, so it moves with the write itself and no code that touches the queues has to remember it.
 */
type Row = Record<string, any>;
type Sql = (q: string, ...a: unknown[]) => Row[];
export type Ping = { pending: number; version: number };

/** Bots with a doorbell. */
const BELLS = ["muse"];
/** The most tasks get_work lists at once. */
export const TASKS_SHOWN = 20;
/** Tables whose rows wait for a bot while they are queued. */
const QUEUED = ["job_runs", "changes", "decisions"];

const SETUP = [
  "create table if not exists doorbells(bot text primary key, version integer not null)",
  // Which agents take work from others, and who runs them. The agents repo and the owner's picks decide, and this is a copy to count with.
  "create table if not exists pickers(agent text primary key, bot text not null)",
  ...QUEUED.flatMap((t) => [
    // Only the few waiting rows are indexed, so a poll never reads through the history.
    `create index if not exists ${t}_waiting on ${t}(bot) where status = 'queued'`,
    `create trigger if not exists ${t}_ring_in after insert on ${t} when new.status = 'queued' begin update doorbells set version = version + 1 where bot = new.bot; end`,
    `create trigger if not exists ${t}_ring_out after delete on ${t} when old.status = 'queued' begin update doorbells set version = version + 1 where bot = old.bot; end`,
    `create trigger if not exists ${t}_ring_on after update on ${t} when (old.status = 'queued') <> (new.status = 'queued') or (new.status = 'queued' and old.bot <> new.bot)
      begin update doorbells set version = version + 1 where (old.status = 'queued' and bot = old.bot) or (new.status = 'queued' and bot = new.bot); end`,
  ]),
  "create trigger if not exists work_ring_in after insert on work when new.lane = 'bots' and new.status = 'open' begin update doorbells set version = version + 1 where bot = (select bot from pickers where agent = new.agent); end",
  "create trigger if not exists work_ring_on after update on work when new.lane = 'bots' and (old.status = 'open') <> (new.status = 'open') begin update doorbells set version = version + 1 where bot = (select bot from pickers where agent = new.agent); end",
  // An agent that changes bots takes its open tasks along.
  ...[["in", "insert", "new"], ["out", "delete", "old"]].map(([name, on, row]) => `create trigger if not exists pickers_ring_${name} after ${on} on pickers when exists (select 1 from work where status = 'open' and lane = 'bots' and agent = ${row}.agent) begin update doorbells set version = version + 1 where bot = ${row}.bot; end`),
];

export class Doorbell {
  private sql: Sql;
  /** True the first time, when the agents still have to be copied in. */
  readonly fresh: boolean;
  constructor(sql: Sql) {
    this.sql = sql;
    for (const q of SETUP) sql(q);
    this.fresh = BELLS.map((b) => sql("insert or ignore into doorbells values(?, 1) returning bot", b).length).some(Boolean);
  }
  /** Keeps the copy of who picks up tasks current. Only what differs is written, so a read that finds nothing new rings nothing. */
  pickers(now: { agent: string; bot: string }[]) {
    const had = new Map(this.sql("select agent, bot from pickers").map((r) => [r.agent as string, r.bot as string])), next = new Map(now.map((p) => [p.agent, p.bot]));
    for (const [agent, bot] of had) if (next.get(agent) !== bot) this.sql("delete from pickers where agent = ?", agent);
    for (const [agent, bot] of next) if (had.get(agent) !== bot) this.sql("insert into pickers values(?,?)", agent, bot);
  }
  /** What get_work would hand this bot right now, as a count. */
  read(bot: string): Ping {
    const [r] = this.sql(`select (select version from doorbells where bot = ?1) version,
      (select count(*) from job_runs where bot = ?1 and status = 'queued')
      + (select count(*) from changes where bot = ?1 and status = 'queued' and owner = '')
      + (select count(*) from decisions where bot = ?1 and status = 'queued')
      + (select min(count(*), ${TASKS_SHOWN}) from work join pickers on pickers.agent = work.agent where work.status = 'open' and work.lane = 'bots' and pickers.bot = ?1) pending`, bot);
    return { pending: r.pending, version: r.version };
  }
}
