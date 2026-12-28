import { checkIn } from "../shared.ts";
import type { Adapter } from "../types.ts";

export const duet: Adapter = {
  id: "duet", name: "Duet", home: "https://claude.ai/duet", starts: "check-in",
  // It uses the Claude account's connector, so the connector can't tell the two apart. It sees Claude's tools.
  signsInFrom: [],
  tools: ["get_work", "log_run", "report_problem", "save_routines", "list_agents", "get_agent", "get_health"],
  setup: { work: checkIn("duet") },
};
