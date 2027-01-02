/**
 * Waking Duet. It has no address of its own, but a scheduled task made in its main chat can have an API trigger, the
 * same kind the Claude runner uses. That task only posts one line in the main chat, which makes Duet collect its work.
 */
import { type Link, UserError } from "../../jobs.ts";
import { checkLink } from "../claude/start.ts";

export const check = checkLink;

/** Never retried here, because a retry could start it twice. The app rings again later if nobody came. */
export async function wake(link: Link, send: typeof fetch = fetch): Promise<void> {
  let res: Response;
  try {
    res = await send(link.url, {
      method: "POST", redirect: "manual", signal: AbortSignal.timeout(20_000), body: JSON.stringify({ text: "Control Center has work." }),
      headers: { Authorization: `Bearer ${link.key}`, "Content-Type": "application/json", "anthropic-version": "2023-06-01", "anthropic-beta": "experimental-cc-routine-2026-04-01" },
    });
  } catch { throw new UserError("Duet's doorbell didn't answer."); }
  if (res.ok) return;
  if (res.status === 400) throw new UserError("Duet's doorbell is paused. Turn its scheduled task back on.");
  if (res.status === 401 || res.status === 403 || res.status === 404) throw new UserError("Duet's doorbell refused the token. Paste a new one in Settings.");
  if (res.status === 429) throw new UserError("Duet's doorbell is at its limit right now.");
  throw new UserError(`Duet couldn't be woken (${res.status}).`);
}
