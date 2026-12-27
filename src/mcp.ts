/** The connector: how bots pick up messages from the app and report back to it. */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import type { Center } from "./center.ts";

export async function mcp(request: Request, center: DurableObjectStub<Center>, only = ""): Promise<Response> {
  const server = new McpServer({ name: "control-center", version: "0.3.0" });
  const text = (v: unknown) => ({ content: [{ type: "text" as const, text: typeof v === "string" ? v : JSON.stringify(v) }] });
  const read = { readOnlyHint: true, openWorldHint: false }, write = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };

  server.registerTool("reply", {
    title: "Reply to the owner", annotations: write,
    description: "Answer a message the owner sent from Control Center. It appears in the app and notifies their phone. Use needs_you when you need approval before doing something, and say exactly what you would do.",
    inputSchema: { command_id: z.string(), text: z.string().min(1), status: z.enum(["done", "needs_you", "failed"]).default("done") },
  }, async (a) => text(await center.reply(a.command_id, a.text, a.status)));

  server.registerTool("get_messages", {
    title: "Pick up waiting messages", annotations: write,
    description: "Get messages the owner left for a bot: duet, grok-bot, muse or another bot in the app, or schedules for changes to scheduled tasks. Each one is handed over once. Answer each with reply.",
    inputSchema: { bot: z.string() },
  }, async (a) => text(await center.takeCommands(only || a.bot)));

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
