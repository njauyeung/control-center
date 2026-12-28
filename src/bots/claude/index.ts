import type { Adapter } from "../types.ts";

export const claude: Adapter = {
  id: "claude", name: "Claude", home: "https://claude.ai/code/routines", starts: "now", signsInFrom: ["claude.ai", "claude.com"],
  tools: ["save_job", "log_run", "report_problem", "save_routines", "list_agents", "get_agent", "get_health"],
  setup: {},
};
