/**
 * How a Duet channel hears from this app. Nothing outside can call Duet, so the channel calls us and we keep that call
 * open: it gets a task at once, checks on it every few seconds without using the model, and wakes when it completes.
 * This follows the MCP tasks extension. The open calls live in the database, so a restart doesn't drop them.
 */
import type { TaskStore } from "@modelcontextprotocol/server/ext/tasks";
import type { Center } from "./center.ts";

const DAY = 864e5, LINE = "Control Center has work";
/** Claude follows a task for at most seven days, so each one ends a little early and asks to be opened again. */
export const RENEW_MS = 5 * DAY;
export const TTL_MS = 6 * DAY;
export const POLL_MS = 15_000;

export function waitStore(center: DurableObjectStub<Center>): TaskStore {
  const task = (w: { id: string; made: string; polled: string }) => ({ taskId: w.id, createdAt: w.made, lastUpdatedAt: w.polled, ttlMs: TTL_MS, pollIntervalMs: POLL_MS });
  return {
    async create(p) { return { ...task(await center.openWait(String(p.context?.channel ?? ""))), status: "working", statusMessage: "Waiting for the owner" }; },
    async get(id) {
      const w = await center.pollWait(id);
      if (!w) return undefined;
      if (w.status === "completed") return { ...task(w), status: "completed", result: { content: [{ type: "text", text: w.result }] } };
      if (w.status === "ended") return { ...task(w), status: "cancelled", statusMessage: `Control Center ended this call itself, to test its doorbell. No other session holds it. Once the line "${LINE}" is in the main chat, call wait_for_work again with the same channel.` };
      if (w.status === "cancelled") return { ...task(w), status: "cancelled", statusMessage: "A newer wait for this channel replaced this one. Stop here, and don't open another until the line \"Control Center has work\" appears in the main chat." };
      return { ...task(w), status: "working", statusMessage: "Waiting for the owner" };
    },
    async update() { return false; },
    async cancel(id) { return center.closeWait(id); },
  };
}
