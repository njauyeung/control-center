import { collect } from "../shared.ts";
import { chatgpt } from "../chatgpt/index.ts";
import type { Adapter } from "../types.ts";

const AT = "@Control Center Dots";
export const dots: Adapter = {
  id: "dots", name: "Dots", home: "https://chatgpt.com/plugins", starts: "check-in", soon: "Wakes it, at most twice an hour", runs: true, events: { perHour: 2 },
  // A dot uses ChatGPT's plugins and its sign-in, so its own address is what tells the two apart.
  signsInFrom: [], door: { path: "/mcp/dots", shares: chatgpt.id },
  // OpenAI says a dot's own work doesn't count toward the plan's limits for now. Tasks it starts in ChatGPT do.
  usage: "Not counted in your plan",
  tools: chatgpt.tools,
  setup: {
    hello: `${AT} You are "dots" in my Control Center. Always use the Control Center Dots plugin for it, never the one called Control Center, which is for regular ChatGPT. Call list_agents and tell me how many agents I have. Then call log_run with agent "dots", status ok and the summary "Dots is connected". If you can't see log_run or aren't allowed to use it, say so plainly.`,
    watch: `${AT} This plugin has an event called work.waiting. Subscribe to it with no end date, and keep the subscription renewed. Each time it arrives, do this: ${collect("dots").replace("my Control Center connector", "the Control Center Dots plugin")} Tell me whether the subscription was accepted. If you can't subscribe to events from this plugin, say so plainly and don't set up a schedule instead.`,
    work: `${AT} Set up a recurring check-in called Control Center Dots, every 3 hours from 7 AM to 10 PM Toronto time, with no end date. Its instructions: ${collect("dots").replace("my Control Center connector", "the Control Center Dots plugin")} Confirm the schedule, run it once now, and tell me what it returned and whether anything stopped to ask me.`,
  },
};
