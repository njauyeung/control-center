/** The one connector every bot uses. Who is calling decides which tools it shows. */
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { TasksExtension } from "@modelcontextprotocol/server/ext/tasks";
import { toolsFor } from "./bots/index.ts";
import type { Center } from "./center.ts";
import { TOOLS } from "./tools.ts";
import { waitStore } from "./waits.ts";

/** Speaks both the 2026 protocol, which open waits need, and the older one some bots still use. */
export async function mcp(request: Request, center: DurableObjectStub<Center>, bot: string): Promise<Response> {
  const handler = createMcpHandler(() => {
    const waits = new TasksExtension(waitStore(center)), server = new McpServer({ name: "control-center", version: "0.27.0" }, { extensions: [waits] });
    for (const name of toolsFor(bot)) TOOLS[name]({ server, center, bot, waits });
    return server;
  });
  await center.connected(bot);
  return handler.fetch(request);
}
