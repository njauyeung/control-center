import { QUEUE } from "../../tools.ts";
import type { Adapter } from "../types.ts";
import { checkLink } from "./start.ts";

export const claude: Adapter = {
  id: "claude", name: "Claude", home: "https://claude.ai/code/routines", starts: "now", soon: "Starts a run now", signsInFrom: ["claude.ai", "claude.com"],
  connect: { urlLabel: "Fire URL", keyLabel: "Token", check: checkLink },
  // A cloud run can't see the plan's limits: Claude Code isn't signed in to the account there. Duet is asked instead, and
  // said it has no tool that shows them either. Both seen 2027-01-02. Only Claude Code on the owner's computer, or the usage page, has them.
  planOf: "duet",
  // wait_for_work is here for Duet, which shares this sign-in.
  tools: ["save_job", "wait_for_work", ...QUEUE, "reply", "log_run", "save_report", "report_problem", "save_routines", "report_access", "report_usage", "list_agents", "get_agent", "get_health"],
  setup: {},
};
