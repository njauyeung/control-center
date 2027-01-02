import { QUEUE } from "../../tools.ts";
import type { Adapter } from "../types.ts";

export const duet: Adapter = {
  id: "duet", name: "Duet", home: "https://claude.ai/duet", starts: "listens", soon: "Everything gets it within a minute", runs: true,
  // It uses the Claude account's connector, so the connector can't tell the two apart. It sees Claude's tools.
  signsInFrom: [],
  tools: ["wait_for_work", ...QUEUE, "reply", "log_run", "save_report", "report_problem", "save_routines", "report_access", "list_agents", "get_agent", "get_health"],
  // Each channel has its own message. See channels.ts.
  setup: {},
};
