import type { Adapter } from "../types.ts";
import { checkLink } from "./start.ts";

export const claude: Adapter = {
  id: "claude", name: "Claude", home: "https://claude.ai/code/routines", starts: "now", signsInFrom: ["claude.ai", "claude.com"],
  connect: { urlLabel: "Fire URL", keyLabel: "Token", check: checkLink },
  // get_work is here for Duet, which shares this sign-in.
  tools: ["save_job", "get_work", "log_run", "report_problem", "save_routines", "list_agents", "get_agent", "get_health"],
  setup: {},
};
