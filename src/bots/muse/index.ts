import { checkIn } from "../shared.ts";
import { QUEUE } from "../../tools.ts";
import type { Adapter } from "../types.ts";

export const muse: Adapter = {
  id: "muse", name: "Muse", home: "https://muse.ai", starts: "check-in", soon: "When its ping picks it up, usually within minutes", runs: true,
  // It connects with its own key from Settings, which already says who it is.
  signsInFrom: [],
  // Its own app shows it, but nothing outside can read it. `muse usage` is for Muse Code, which is a separate plan.
  usage: "See Muse’s settings",
  tools: ["get_work", ...QUEUE, "reply", "log_run", "save_report", "report_problem", "save_routines", "report_access", "list_agents", "get_agent", "get_health"],
  setup: {
    connect: "Create a custom connector named Control Center for the remote MCP server at {url}. It uses Streamable HTTP, with my key in an Authorization: Bearer header. Ask me for the key only through your secure prompt, never in chat.",
    report: 'Use the Control Center connector to call save_routines with bot "muse" and every recurring task you have, including paused ones. Then tell me how many you saved.',
    work: checkIn("muse"),
  },
};
