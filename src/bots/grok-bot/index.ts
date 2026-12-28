import type { Adapter } from "../types.ts";

export const grokBot: Adapter = {
  id: "grok-bot", name: "Grok Bot", home: "https://grok.com/bot", starts: "now", signsInFrom: ["cursor.com"],
  tools: ["log_run", "report_problem", "save_routines", "list_agents", "get_agent", "get_health"],
  setup: {
    connect: "Add a custom MCP server called control-center at {url}",
    report: 'Use the control-center server to call save_routines with bot "grok-bot", reporter set to your own name, and every routine you have, including paused ones. Then tell me how many you saved.',
  },
};
