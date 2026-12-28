/** What every bot's folder has to provide. Read README.md next to this file before changing it. */
import type { ToolName } from "../tools.ts";

export type Bot = { id: string; name: string; home: string };
export type Adapter = Bot & {
  /** How work reaches it: "now" when this app can start it, "check-in" when it has to come and ask. */
  starts: "now" | "check-in";
  /** The tools it sees on the one shared connector. Leave out anything it doesn't need. */
  tools: ToolName[];
  /** Web addresses its sign-in returns to, so the connector knows who is calling. Empty when it uses a key or shares a sign-in. */
  signsInFrom: string[];
  /** Messages the owner pastes into the bot's own chat. {url} becomes the connector's address. */
  setup: Record<string, string>;
};
