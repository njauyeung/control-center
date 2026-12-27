/** The other bots. They keep their own schedules and report them here through the connector. */
export type Bot = { id: string; name: string; home: string };

export const DEFAULT_BOTS: Bot[] = [
  { id: "claude", name: "Claude", home: "https://claude.ai/code/routines" },
  { id: "duet", name: "Duet", home: "https://claude.ai/duet" },
  { id: "grok-bot", name: "Grok Bot", home: "https://grok.com/bot" },
  { id: "muse", name: "Muse", home: "https://muse.ai" },
];
export const FALLBACK_BOT = "duet";
/** Starts every key made in Settings, so the connector can tell it from a sign-in. */
export const KEY_PREFIX = "cck_";

/** What to paste into a bot's own chat, once, so its schedules show up here. */
export const SETUP: Record<string, Record<string, string>> = {
  "grok-bot": {
    connect: "Add a custom MCP server called control-center at {url}",
    report: 'Use the control-center server to call save_routines with bot "grok-bot", reporter set to your own name, and every routine you have, including paused ones. Then tell me how many you saved.',
  },
  muse: {
    connect: "Create a custom connector named Control Center for the remote MCP server at {url}. It uses Streamable HTTP, with my key in an Authorization: Bearer header. Ask me for the key only through your secure prompt, never in chat.",
    report: 'Create a daily task at 7 AM called Control Center report: use the Control Center connector to call save_routines with bot "muse" and every recurring task you have, including paused ones. Run it once now.',
  },
};
