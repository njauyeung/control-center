import { QUEUE } from "../../tools.ts";
import type { Adapter } from "../types.ts";
import { DOORBELL } from "./channels.ts";
import { check, wake } from "./start.ts";

export const duet: Adapter = {
  id: "duet", name: "Duet", home: "https://claude.ai/duet", starts: "listens", soon: "Everything gets it within a minute", runs: true,
  // It uses the Claude account's connector, so the connector can't tell the two apart. It sees Claude's tools.
  signsInFrom: [],
  // The doorbell, for when its call isn't open.
  connect: { urlLabel: "Fire URL", keyLabel: "Token", check, wake },
  plan: "the owner's Claude plan (its session and weekly limits, not the separate Duet credit)",
  tools: ["wait_for_work", ...QUEUE, "reply", "log_run", "save_report", "report_problem", "save_routines", "report_access", "report_usage", "list_agents", "get_agent", "get_health"],
  // The message that makes Everything listen is in channels.ts, with the rest of the wording.
  setup: { doorbell: DOORBELL },
};
