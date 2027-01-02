/**
 * Moving an agent from one bot to another. Nothing here touches the database: this is what an agent needs, what a bot
 * can reach, and the short messages that tell one bot to stop and another to get ready.
 */
import { checkWhen, type When } from "./jobs.ts";

/** Something an agent can't work without, and whether it has to write there. */
export type Need = { app: string; write: boolean };
export type Login = { app: string; can: "read" | "write" };
/** One of an agent's schedules. `when` is null when its words can't be read as days and times. */
export type Slot = { name: string; when: When | null };
export type Move = { id: string; agent: string; from: string; to: string; slots: { name: string; when: When }[]; on: boolean; status: "checking" | "notes" | "stopping" | "done" | "blocked" | "cancelled"; note: string; at: string; made: string; change: string; item: string; stopped: string[]; forced: boolean };

/** One name per login, however a bot or an instructions file words it. */
const LOGINS: [string, RegExp][] = [
  ["GitHub", /\bgithub\b/i], ["Attio", /\battio\b/i], ["Gmail", /\bgmail\b/i], ["OneDrive", /\bonedrive\b|microsoft 365/i], ["Google Calendar", /google calendar/i], ["Google Drive", /google drive/i],
  ["Granola", /\bgranola\b/i], ["Instagram", /\binstagram\b/i], ["X", /\bx\.com\b|^(built-in )?x\b|\btwitter\b/i], ["Slack", /\bslack\b/i], ["Calendly", /\bcalendly\b/i], ["Notion", /\bnotion\b/i], ["Firecrawl", /\bfirecrawl\b/i], ["Browser", /\b(cloud )?browser\b/i],
];
export const loginName = (s: string) => LOGINS.find(([, re]) => re.test(s.trim()))?.[0] ?? s.trim().slice(0, 60);

/** Reads an agent's Connections table. Public pages, and a web search any bot can do, need no login. */
export function needsOf(body: string): Need[] {
  const rows = (body.match(/^## Connections\s*\n([\s\S]*?)(?=^## |(?![\s\S]))/m)?.[1] ?? "").split("\n").filter((l) => l.startsWith("|")).slice(2).map((l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim()));
  const out = new Map<string, boolean>();
  for (const [app = "", , access = ""] of rows) {
    if (/control center|grok bot|^(claude )?artifact|^plugin/i.test(app) || /^(none|never)\b|no sign-in|anonymous/i.test(access) || /\bweb (search|fetch)\b/i.test(app)) continue;
    // A table may say "CRM: Attio" or "Luma site, cloud browser", so every login named in the cell counts.
    for (const [name, re] of LOGINS) if (re.test(app.replace(/`/g, "")) && !(name === "GitHub" && /cloudagent/i.test(app))) out.set(name, !!out.get(name) || /\b(writ\w+|push|commit|sends?|post|drafts?)\b/i.test(access.replace(/never \w+/gi, "")));
  }
  return [...out].map(([app, write]) => ({ app, write })).sort((a, b) => a.app.localeCompare(b.app));
}

const DAY = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"], DAY_RE = "(sun|mon|tue|wed|thu|fri|sat)[a-z]*";
/** "Tuesday to Saturday 7:24 AM" as days and times, or null when it says something else, such as "hourly". */
export function fromWords(text: string): When | null {
  const t = text.toLowerCase(), times = [...t.matchAll(/\b(\d{1,2})(?::(\d\d))?\s*([ap])\.?m\b/g)].map((m) => `${String((+m[1] % 12) + (m[3] === "p" ? 12 : 0)).padStart(2, "0")}:${m[2] ?? "00"}`);
  const date = t.match(/\bmonthly\b[^;]*?\b(\d{1,2})(?:st|nd|rd|th)\b/);
  if (date && times.length) try { return checkWhen({ days: [], monthday: +date[1], time: times[0], tz: /new york/.test(t) ? "America/New_York" : "America/Toronto" }); } catch { return null; }
  if (!times.length || /\b(month|hourly|every \d)/.test(t)) return null;
  const span = t.match(new RegExp(`\\b${DAY_RE}\\s*(?:-|–|to|through)\\s*${DAY_RE}`)), one = [...t.matchAll(new RegExp(`\\b${DAY_RE}\\b`, "g"))].map((m) => DAY.indexOf(m[1]));
  const a = span ? DAY.indexOf(span[1]) : 0, b = span ? DAY.indexOf(span[2]) : 0;
  const days = span ? Array.from({ length: ((b - a + 7) % 7) + 1 }, (_, i) => (a + i) % 7) : /weekday/.test(t) ? [1, 2, 3, 4, 5] : one.length ? one : /daily|every day/.test(t) ? [0, 1, 2, 3, 4, 5, 6] : [];
  if (!days.length) return null;
  try { return checkWhen({ days, time: times[0], more: times.slice(1), tz: /new york/.test(t) ? "America/New_York" : "America/Toronto" }); } catch { return null; }
}
/** An agent's `schedule:` line, which can name several: `"Scan", daily 6:00 AM; "Sweep", daily 6:30 AM`. */
export function slotsOf(runs: string): Slot[] {
  if (!runs.trim() || /^on demand/i.test(runs.trim())) return [];
  const named = [...runs.matchAll(/"([^"]+)"([^"]*)/g)].map((m) => ({ name: m[1], when: fromWords(m[2]) }));
  return named.length ? named : [{ name: "", when: fromWords(runs) }];
}

/** Used when the agents repo has no file of its own in switching/. Words in {braces} are filled in. */
export const MESSAGES = {
  stop: `You no longer start {agent} yourself. {why}

1. Switch these schedules off. Don't delete them: {schedules}
2. If any other schedule of yours starts {agent}, switch that off too.
3. If a run is going on right now, let it finish and report it as usual. Start nothing new for it.
4. Keep the channel or bot, and its sign-ins, so the work can come back to you.

Then call save_routines with partial set to true and only the schedules you switched off, and call log_run with agent "{id}". Use ok only once they are off.`,
  ready: `Get ready to run {agent}. {from} still runs it, so this is only a check. Do no part of the job: send, post, save and change nothing.

1. In {repo}, read agents/{agent}/instructions.md, then agents/{agent}/bots/{bot}.md if it is there.
2. Check that you can open each of these with the owner's own sign-in: {logins}. One harmless read each is enough. Where it says write, check that you have the tool, and don't use it.
3. Only if the instructions have steps you can't follow as written, because they name another bot's tools, and agents/{agent}/bots/{bot}.md isn't there: write that file. It holds just the steps you do differently and how you do them with your own tools. Keep it under 60 lines and repeat nothing the instructions already say.
4. Make no schedule. Control Center keeps it ({schedule}) and starts you each time.

Then call report_access with id "{id}": what you can reach, whether you are ready, what is missing, and the new file's text as bot_file if you wrote one. The owner approves that file before anything moves. If you don't have report_access, call log_run with agent "{id}" instead: ok if you are ready, failed if not, and say exactly what is missing.`,
  logins: `Tell Control Center what you can reach, so it only offers you work you can do. Change nothing.

Check each of these with the owner's own sign-in, with one harmless read at most: {logins}. Then call report_access with id "{id}" and the ones that work. Say write only when you could also change things there. Leave out any that don't work.`,
};
export type Messages = typeof MESSAGES;
export const fill = (text: string, v: Record<string, string>) => text.replace(/\{(\w+)\}/g, (all, k) => v[k] ?? all);
export const list = (needs: Need[]) => needs.map((n) => `${n.app} (${n.write ? "read and write" : "read"})`).join(", ") || "nothing beyond the repo";

/** What a bot is sent each time a job for an agent is due. Short, because the agent's own files say the rest. */
export const brief = (agent: string, bot: string, slot: string, repo: string) =>
  `Run ${agent}${slot && slot !== agent ? `, for its "${slot}" schedule` : ""}. Read agents/${agent}/instructions.md in ${repo} and follow it. If agents/${agent}/bots/${bot}.md is there, read it next: it says how you do some steps, and it wins where the two differ. Leave files for other bots alone.

Control Center keeps the schedule and has just started this run. So make no schedule, and skip anything those files say about setting up, checking or ending a routine of your own.`;
