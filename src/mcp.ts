/** The one connector every bot uses. Who is calling decides which tools it shows. */
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { TasksExtension } from "@modelcontextprotocol/server/ext/tasks";
import { adapter, toolsFor } from "./bots/index.ts";
import type { Center } from "./center.ts";
import { events, named } from "./events.ts";
import { TOOLS } from "./tools.ts";
import { waitStore } from "./waits.ts";

/** Speaks both the 2026 protocol, which open waits need, and the older one some bots still use. */
export async function mcp(request: Request, center: DurableObjectStub<Center>, bot: string): Promise<Response> {
  const handler = createMcpHandler(() => {
    const waits = new TasksExtension(waitStore(center)), server = new McpServer({ name: "control-center", version: "0.35.1" }, { extensions: [waits, ...(adapter(bot)?.events ? [events(center, bot)] : [])] });
    for (const name of toolsFor(bot)) TOOLS[name]({ server, center, bot, waits, origin: new URL(request.url).origin });
    return server;
  });
  await center.connected(bot);
  return handler.fetch(adapter(bot)?.events ? await named(request) : request);
}
