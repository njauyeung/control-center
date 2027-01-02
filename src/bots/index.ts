/** Every bot this app knows. To add one, copy a folder, then list it here. */
import { chatgpt } from "./chatgpt/index.ts";
import { claude } from "./claude/index.ts";
import { dots } from "./dots/index.ts";
import { duet } from "./duet/index.ts";
import { grokBot } from "./grok-bot/index.ts";
import { muse } from "./muse/index.ts";
import type { Adapter } from "./types.ts";
import { QUEUE, type ToolName } from "../tools.ts";

export type { Bot } from "./types.ts";
export const BOTS: Adapter[] = [claude, duet, grokBot, muse, dots, chatgpt];
/** Who runs an agent when the agents repo doesn't say. */
export const FALLBACK_BOT = duet.id;
/** Starts every key made in Settings, so the connector can tell it from a sign-in. */
export const KEY_PREFIX = "cck_";
/** What a bot added in Settings gets, since it has no folder. */
const BASIC: ToolName[] = ["get_work", ...QUEUE, "reply", "log_run", "report_problem", "save_routines", "report_access", "report_usage", "list_agents", "get_agent", "get_health"];

export const adapter = (id: string): Adapter | undefined => BOTS.find((b) => b.id === id);
export const toolsFor = (bot: string): ToolName[] => adapter(bot)?.tools ?? BASIC;
/** Who is calling, for two bots that share a sign-in and use different addresses. */
export const botAt = (path: string, bot: string): string => BOTS.find((b) => b.door?.shares === bot && b.door.path === path.replace(/\/$/, ""))?.id ?? bot;
/** Duet uses Claude's sign-in, so both arrive as Claude. An address nobody claims does too, as it did before bots were told apart. */
export const botFrom = (host: string): string => BOTS.find((b) => b.signsInFrom.some((h) => host === h || host.endsWith(`.${h}`)))?.id ?? claude.id;
