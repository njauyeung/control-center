/**
 * Every tool on the shared connector, defined once. Each bot's folder lists the ones it sees.
 * No tool here may turn a job on or start one.
 */
import type { McpServer } from "@modelcontextprotocol/server";
import { declaresTasksExtension, type TasksExtension } from "@modelcontextprotocol/server/ext/tasks";
import { z } from "zod";
import type { Center } from "./center.ts";
import { POLL_MS, TTL_MS } from "./waits.ts";

type Context = { server: McpServer; center: DurableObjectStub<Center>; bot: string; waits: TasksExtension };
const text = (v: unknown) => ({ content: [{ type: "text" as const, text: typeof v === "string" ? v : JSON.stringify(v) }] });
const read = { readOnlyHint: true, openWorldHint: false }, write = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };

export type ToolName = "wait_for_work" | "get_work" | "save_job" | "log_run" | "save_report" | "report_problem" | "save_routines" | "list_agents" | "get_agent" | "get_health";
export const TOOLS: Record<ToolName, (c: Context) => unknown> = {
  wait_for_work: ({ server, center, waits }) => server.registerTool("wait_for_work", {
    title: "Wait for the owner", annotations: write,
    description: "Only for Claude Duet, in the channel the owner asked to listen. Stays open until the owner decides something for that channel in Control Center, then returns it. Sit idle while it waits. Open one at a time, and never call it in a loop.",
    inputSchema: z.object({ channel: z.string().describe('"everything" for the main channel, which passes work on, or one channel by name') }),
  }, async (a, ctx) => {
    const can = declaresTasksExtension(ctx), r = await center.listen(a.channel, can);
    return r || !can ? text(r) : waits.create(ctx, { context: { channel: a.channel }, ttlMs: TTL_MS, pollIntervalMs: POLL_MS });
  }),

  get_work: ({ server, center, bot }) => server.registerTool("get_work", {
    title: "Collect work", annotations: write,
    description: "Collect the jobs that are due and the schedule changes the owner asked for. Each item is handed over once, so do everything you get. Finish each one with log_run, using its id. Claude's own jobs don't come through here.",
    inputSchema: z.object({
      bot: z.string().describe('Which bot you are: "duet", "grok-bot" or "muse"'),
      reporter: z.string().default("").describe("Only for Grok Bot: your own bot's name, the same one you use in save_routines"),
    }),
  }, async (a) => text(await center.getWork(bot === "claude" ? a.bot : bot, a.reporter.trim()))),

  save_job: ({ server, center }) => server.registerTool("save_job", {
    title: "Suggest a job", annotations: write,
    description: "Add a scheduled Claude job to Control Center, for example to move a scheduled task there. It is saved switched off; only the owner can turn it on. Existing jobs can't be changed this way.",
    inputSchema: z.object({
      name: z.string(), model: z.enum(["opus", "sonnet", "haiku"]), instructions: z.string().describe("Everything the run needs to know. Each run starts fresh."), context: z.string().default(""),
      cron_expression: z.string().optional().describe("Daily, weekly or monthly, for example CRON_TZ=America/Toronto 47 6 * * 2-6"), origin: z.string().optional().describe("Id of the scheduled task it replaces"),
    }),
  }, async (a) => text(await center.proposeJob(a))),

  log_run: ({ server, center }) => server.registerTool("log_run", {
    title: "Log a run", annotations: write,
    description: "Record that a run finished. This is the last step of every job Control Center starts. Use ok when the work is done, failed when it isn't, and waiting when the owner has to approve something. Keep the summary short and plain, with no secrets or contact details.",
    inputSchema: z.object({ agent: z.string().describe("The run_id or item id if this work came from Control Center, otherwise the agent's name"), status: z.enum(["ok", "failed", "waiting"]), summary: z.string().default("") }),
  }, async (a) => text(await center.logRun(a.agent, a.status, a.summary))),

  save_report: ({ server, center, bot }) => server.registerTool("save_report", {
    title: "Save a report", annotations: write,
    description: "Put a briefing, digest or list of findings in the owner's Reports tab, to read in full later. Use it when a run produced something worth reading, not for routine runs that only need a line in log_run. Sending the same title again on the same day replaces the earlier one. Call it before log_run. No keys, passwords or contact details.",
    inputSchema: z.object({
      agent: z.string().describe("The run_id if this work came from Control Center, otherwise the agent's name"), title: z.string().describe("Short and specific, for example: Market outlook, week of January 4"),
      report: z.string().describe("The whole report in markdown, not a summary. Headings, lists, links, bold and tables show properly."),
    }),
  }, async (a) => text(await center.saveReport(bot, a.agent, a.title, a.report))),

  report_problem: ({ server, center }) => server.registerTool("report_problem", {
    title: "Report a problem", annotations: write,
    description: "Record something that broke, in one plain sentence. It notifies the owner.",
    inputSchema: z.object({ what: z.string().min(1), agent: z.string().default("") }),
  }, async (a) => { await center.addBreak(a.what, a.agent, true); return text("Recorded."); }),

  save_routines: ({ server, center, bot }) => server.registerTool("save_routines", {
    title: "Refresh the routine list", annotations: write,
    description: "Replace the saved list of scheduled routines. First list all your scheduled tasks or routines, then pass every one here, including paused ones.",
    inputSchema: z.object({
      reporter: z.string().default("").describe("Only for Grok Bot: the name of the bot reporting, so other bots' lists are kept"),
      partial: z.boolean().default(false).describe("True when this is only the schedules that just changed, so the rest are kept"),
      routines: z.array(z.object({
        id: z.string().optional(), name: z.string(), bot: z.string().describe('Who runs it: "grok-bot", "muse", "duet" (a Claude task with a hearth_channel_id) or "claude"'),
        cron_expression: z.string().optional(), schedule: z.string().optional().describe("In plain words, if there is no cron expression"), enabled: z.boolean(), next_run_at: z.string().optional(), last_run_at: z.string().optional(),
        last_status: z.string().optional(), apps: z.array(z.string()).optional().describe("Names of its connected apps"),
        prompt: z.string().optional().describe("The whole prompt, word for word, so the owner can move the task into the app"), model: z.string().optional(),
      })).min(1),
    }),
  }, async (a) => text(await center.saveRoutines(bot === "claude" ? a.routines : a.routines.map((r) => ({ ...r, bot })), a.reporter.trim(), a.partial))),

  list_agents: ({ server, center }) => server.registerTool("list_agents", { title: "List agents", annotations: read, description: "Every agent, which bot runs it, when, and how many items are waiting." },
    async () => text(await center.listAgents())),
  get_agent: ({ server, center }) => server.registerTool("get_agent", { title: "Get one agent", annotations: read, description: "What one agent reads, what is missing, and its open items.", inputSchema: { name: z.string() } },
    async (a) => text(await center.agent(a.name))),
  get_health: ({ server, center }) => server.registerTool("get_health", { title: "Get health", annotations: read, description: "What needs fixing, what is worth a look, and where tokens could be saved." },
    async () => text(await center.health())),
};
