/**
 * Scheduled Claude jobs. This app keeps the clock, the instructions and the choice of model, and starts Claude
 * when a job is due. Pausing is instant because nothing outside this app has to agree to it.
 *
 * How each bot is started lives in src/bots/. Runs count toward your plan. No paid API is used.
 */
export class UserError extends Error {}

export const MODELS = ["opus", "sonnet", "haiku"] as const;
export type Model = (typeof MODELS)[number];
/** days: 0 is Sunday. monthday above 0 wins over days. No days and no monthday means "only when I run it". */
export type When = { days: number[]; monthday: number; time: string; tz: string; /** Other times on the same days. */ more?: string[] };
/** model only matters when bot is claude. */
export type Job = { id: string; name: string; bot: string; model: Model; when: When; on: boolean; instructions: string; context: string; origin: string; /** The bot's own schedule this one took over from. */ replaces?: string };
export type Link = { url: string; key: string };
/** One thing the owner wants done to a schedule the bot keeps itself. */
export const ACTIONS = ["pause", "resume", "run", "adjust"] as const;
export type Action = (typeof ACTIONS)[number];
export type Problem = { what: string; state: string; fix?: string };

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function checkWhen(w: Partial<When>): When {
  const days = [...new Set((w.days ?? []).filter((d) => Number.isInteger(d) && d >= 0 && d < 7))].sort();
  const monthday = Number.isInteger(w.monthday) ? w.monthday! : 0, time = w.time ?? "", tz = w.tz || "America/Toronto";
  if (monthday < 0 || monthday > 28) throw new UserError("Pick a day of the month from 1 to 28, so it exists in every month.");
  const clock = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t), more = [...new Set((Array.isArray(w.more) ? w.more : []).map(String))].filter((t) => t !== time).sort();
  if ((days.length || monthday) && ![time, ...more].every(clock)) throw new UserError("Pick a time.");
  if (more.length > 11) throw new UserError("Pick at most 12 times a day.");
  try { new Intl.DateTimeFormat("en", { timeZone: tz }); } catch { throw new UserError(`"${tz}" isn't a time zone I know.`); }
  return { days: monthday ? [] : days, monthday, time, tz, ...(more.length && { more }) };
}

/** Reads the cron forms Claude uses for daily, weekly and monthly tasks. */
export function fromCron(cron: string): When {
  const m = cron.trim().match(/^(?:CRON_TZ=(\S+)\s+)?(\d+) (\d+) (\*|\d+) \* (\*|\d(?:[-,]\d)*)$/);
  if (!m) throw new UserError("I can only read daily, weekly and monthly schedules.");
  const [, tz, min, hour, date, dow] = m;
  const days = dow === "*" ? [0, 1, 2, 3, 4, 5, 6] : dow.split(",").flatMap((p) => { const [a, b = a] = p.split("-").map(Number); return Array.from({ length: b - a + 1 }, (_, i) => (a + i) % 7); });
  return checkWhen({ days, monthday: date === "*" ? 0 : +date, time: `${hour.padStart(2, "0")}:${min.padStart(2, "0")}`, tz: tz ?? "UTC" });
}

export function describe(w: When): string {
  if (!w.days.length && !w.monthday) return "Only when you run it";
  const at = [w.time, ...(w.more ?? [])].sort().map((t) => { const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; }).join(", ");
  const run = w.days.length > 2 && w.days.every((d, i) => !i || d === w.days[i - 1] + 1);
  const on = w.monthday ? `Monthly on day ${w.monthday}` : w.days.length === 7 ? "Daily" : run ? `${DAYS[w.days[0]]}-${DAYS[w.days.at(-1)!]}` : w.days.map((d) => DAYS[d]).join(", ");
  return `${on} ${at} ${w.tz.split("/").pop()!.replaceAll("_", " ")}`;
}

/** The next time a job is due after `after`, in the job's own time zone, or 0 when it has no schedule. */
export function nextRun(w: When, after: number): number {
  if (!w.days.length && !w.monthday) return 0;
  if (w.more?.length) return Math.min(...[w.time, ...w.more].map((time) => nextRun({ ...w, time, more: [] }, after)).filter(Boolean));
  const fmt = new Intl.DateTimeFormat("en-US", { timeZone: w.tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" });
  const local = (t: number) => { const p = Object.fromEntries(fmt.formatToParts(t).map((x) => [x.type, +x.value])); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute); };
  const [h, m] = w.time.split(":").map(Number), start = new Date(local(after));
  for (let i = 0; i < 64; i++) {
    const day = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate() + i, h, m));
    if (w.monthday ? day.getUTCDate() !== w.monthday : !w.days.includes(day.getUTCDay())) continue;
    // Turn that wall-clock time into a real one. Twice, because clocks may change in between.
    let t = day.getTime();
    for (let k = 0; k < 2; k++) t = day.getTime() - (local(t) - t);
    if (t > after) return t;
  }
  return 0;
}
