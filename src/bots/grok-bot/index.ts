import { collect } from "../shared.ts";
import { QUEUE } from "../../tools.ts";
import type { Adapter } from "../types.ts";
import { check, wake } from "./start.ts";

export const grokBot: Adapter = {
  id: "grok-bot", name: "Grok Bot", home: "https://grok.com/bot", starts: "now", soon: "Wakes it now", runs: true, signsInFrom: ["cursor.com"],
  connect: { urlLabel: "Webhook address", keyLabel: "Key", check, wake },
  usage: { page: "https://grok.com/?_s=usage", find: "Read the weekly limit. Put each product's share in detail." },
  tools: ["get_work", ...QUEUE, "reply", "log_run", "save_report", "report_problem", "save_routines", "report_access", "list_agents", "get_agent", "get_health"],
  setup: {
    connect: "Add a custom MCP server called control-center at {url}",
    work: `Create a routine called Control Center work with a webhook trigger and no schedule, and these instructions: ${collect("grok-bot")} Don't show me its key in chat.`,
    report: 'Use the control-center server to call save_routines with bot "grok-bot", reporter set to your own name, and every routine you have, including paused ones. Then tell me how many you saved.',
  },
};
