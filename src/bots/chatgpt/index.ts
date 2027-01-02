import { collect } from "../shared.ts";
import { ONEDRIVE, QUEUE } from "../../tools.ts";
import type { Adapter } from "../types.ts";

export const chatgpt: Adapter = {
  id: "chatgpt", name: "ChatGPT", home: "https://chatgpt.com/plugins", starts: "check-in", soon: "When you ask ChatGPT to collect its work",
  signsInFrom: ["chatgpt.com", "openai.com"],
  usage: { page: "https://chatgpt.com/#settings/Usage", find: "Read the plan limits. It shows what is left, not what is used." },
  tools: ["get_work", ...QUEUE, "reply", "log_run", "save_report", "report_problem", "save_routines", "report_access", "list_agents", "get_agent", "get_health", ...ONEDRIVE],
  setup: {
    hello: "@Control Center Call list_agents and tell me how many agents I have. Then call log_run with agent \"chatgpt\", status ok and the summary \"ChatGPT is connected\". If you can't see log_run or aren't allowed to use it, say so plainly.",
    onedrive: "@Control Center Call onedrive_list with no folder, and tell me the folders at the top of my OneDrive. Change nothing.",
    work: `@Control Center ${collect("chatgpt")}`,
  },
};
