/** The connector: how bots report to the app, and how Claude can suggest a job. */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import type { Center } from "./center.ts";

export async function mcp(request: Request, center: DurableObjectStub<Center>, only = ""): Promise<Response> {
  const server = new McpServer({ name: "control-center", version: "0.4.0" });
  const text = (v: unknown) => ({ content: [{ type: "text" as const, text: typeof v === "string" ? v : JSON.stringify(v) }] });
  const read = { readOnlyHint: true, openWorldHint: false }, write = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };

  server.registerTool("finish_run", {
    title: "Finish a job run", annotations: write,
    description: "The last step of every job Control Center starts. Reports the result to the owner's phone. Use ok when the work is done, failed when it isn't, and waiting when you need the owner's approval, saying exactly what for.",
    inputSchema: { run_id: z.string(), status: z.enum(["ok", "failed", "waiting"]), summary: z.string().min(1).describe("Short and plain, with no secrets") },
  }, async (a) => text(await center.finishRun(a.run_id, a.status, a.summary)));

  // A bot that signed in with its own key only reports. It can't suggest work for Claude.
  if (!only) server.registerTool("save_job", {
    title: "Suggest a job", annotations: write,
    description: "Add a scheduled Claude job to Control Center, for example to move a scheduled task there. It is saved switched off; only the owner can turn it on. Existing jobs can't be changed this way.",
    inputSchema: {
      name: z.string(), model: z.enum(["opus", "sonnet", "haiku"]), instructions: z.string().describe("Everything the run needs to know. Each run starts fresh."), context: z.string().default(""),
      cron_expression: z.string().optional().describe("Daily, weekly or monthly, for example CRON_TZ=America/Toronto 47 6 * * 2-6"), origin: z.string().optional().describe("Id of the scheduled task it replaces"),
    },
  }, async (a) => text(await center.proposeJob(a)));

  server.registerTool("log_run", {
    title: "Log a run", annotations: write,
    description: "Record that an agent finished a run. Use waiting when the owner has to approve something. Keep the summary to one line, with no secrets or contact details.",
    inputSchema: { agent: z.string(), status: z.enum(["ok", "failed", "waiting"]), summary: z.string().default("") },
  }, async (a) => { await center.logRun(a.agent, a.status, a.summary); return text("Logged."); });

  server.registerTool("report_problem", {
    title: "Report a problem", annotations: write,
    description: "Record something that broke, in one plain sentence. It notifies the owner.",
    inputSchema: { what: z.string().min(1), agent: z.string().default("") },
  }, async (a) => { await center.addBreak(a.what, a.agent, true); return text("Recorded."); });

  server.registerTool("save_routines", {
    title: "Refresh the routine list", annotations: write,
    description: "Replace the saved list of scheduled routines. First list all your scheduled tasks or routines, then pass every one here, including paused ones.",
    inputSchema: {
      reporter: z.string().default("").describe("Only for Grok Bot: the name of the bot reporting, so other bots' lists are kept"),
      routines: z.array(z.object({
        id: z.string().optional(), name: z.string(), bot: z.string().describe('Who runs it: "grok-bot", "muse", "duet" (a Claude task with a hearth_channel_id) or "claude"'),
        cron_expression: z.string().optional(), schedule: z.string().optional().describe("In plain words, if there is no cron expression"), enabled: z.boolean(), next_run_at: z.string().optional(), last_run_at: z.string().optional(),
        last_status: z.string().optional(), apps: z.array(z.string()).optional().describe("Names of its connected apps"),
        prompt: z.string().optional().describe("Its first 500 characters"),
      })).min(1),
    },
  }, async (a) => text(await center.saveRoutines(only ? a.routines.map((r) => ({ ...r, bot: only })) : a.routines, a.reporter.trim())));

  server.registerTool("list_agents", { title: "List agents", annotations: read, description: "Every agent, which bot runs it, when, and how many items are waiting." },
    async () => text(await center.listAgents()));
  server.registerTool("get_agent", { title: "Get one agent", annotations: read, description: "What one agent reads, what is missing, and its open items.", inputSchema: { name: z.string() } },
    async (a) => text(await center.agent(a.name)));
  server.registerTool("get_health", { title: "Get health", annotations: read, description: "What needs fixing, what is worth a look, and where tokens could be saved." },
    async () => text(await center.health()));

  const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
  await server.connect(transport);
  await center.bridged();
  return transport.handleRequest(request);
}
