/** The one connector every bot uses. Who is calling decides which tools it shows. */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { toolsFor } from "./bots/index.ts";
import type { Center } from "./center.ts";
import { TOOLS } from "./tools.ts";

export async function mcp(request: Request, center: DurableObjectStub<Center>, bot: string): Promise<Response> {
  const server = new McpServer({ name: "control-center", version: "0.6.0" });
  for (const name of toolsFor(bot)) TOOLS[name]({ server, center, bot });
  const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
  await server.connect(transport);
  await center.connected(bot);
  return transport.handleRequest(request);
}
