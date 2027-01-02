/** What every bot's folder has to provide. Read README.md next to this file before changing it. */
import type { Link } from "../jobs.ts";
import type { ToolName } from "../tools.ts";

export type Bot = { id: string; name: string; home: string };
export type Adapter = Bot & {
  /** How work reaches it: "now" when this app can start it, "check-in" when it has to come and ask, "listens" when it keeps a call open. */
  starts: "now" | "check-in" | "listens";
  /** How soon it gets something the owner sends, in a few words. Shown in Chat and when adding a task. */
  soon: string;
  /** True for an always-on agent, which schedules can be given to. The others stay connected, but are for building and chat. */
  runs?: true;
  /** Set when it can sign up over the connector to be told that work is waiting, with the most wake-ups an hour it acts on. See events.ts. */
  events?: { perHour: number };
  /** Its own address, for a bot that shares another one's sign-in. Only calls signed in as that bot count as this one there. */
  door?: { path: string; shares: string };
  /**
   * How this app reaches a bot that starts "now". `check` turns what the owner pasted into a link, or throws a
   * UserError that says what is wrong. `wake` tells the bot to call get_work. It carries no instructions, so the work
   * arrives the same way for every bot. It throws a UserError when the bot could not be woken.
   * Claude has no `wake`: its task is sent the job itself.
   */
  connect?: { urlLabel: string; keyLabel: string; check(url: string, key: string): Link; wake?(link: Link, send?: typeof fetch): Promise<void> };
  /** Whose usage it shows, when it shares another bot's plan. Only that bot is asked. */
  planOf?: string;
  /** What its plan is called when it is asked for its usage. Left out, it is "your plan". */
  plan?: string;
  /** The tools it sees on the one shared connector. Leave out anything it doesn't need. */
  tools: ToolName[];
  /** Web addresses its sign-in returns to, so the connector knows who is calling. Empty when it uses a key or shares a sign-in. */
  signsInFrom: string[];
  /** Messages the owner pastes into the bot's own chat. {url} becomes the connector's address. */
  setup: Record<string, string>;
};
