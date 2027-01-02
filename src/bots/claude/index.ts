import { QUEUE } from "../../tools.ts";
import type { Adapter } from "../types.ts";
import { checkLink } from "./start.ts";

export const claude: Adapter = {
  id: "claude", name: "Claude", home: "https://claude.ai/code/routines", starts: "now", soon: "Starts a run now", signsInFrom: ["claude.ai", "claude.com"],
  connect: { urlLabel: "Fire URL", keyLabel: "Token", check: checkLink },
  usage: { page: "https://claude.ai/settings/usage", find: "Read Current session and This week. Leave the Claude Duet credit to duet." },
  // wait_for_work is here for Duet, which shares this sign-in.
  tools: ["save_job", "wait_for_work", ...QUEUE, "reply", "log_run", "save_report", "report_problem", "save_routines", "report_access", "report_usage", "list_agents", "get_agent", "get_health"],
  setup: {},
};
