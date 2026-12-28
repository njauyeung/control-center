/** Waking a Grok bot through a routine's webhook. Written from its docs and not yet tried on a real bot. */
import { type Link, UserError } from "../../jobs.ts";

export function check(url: string, key: string): Link {
  url = url.trim();
  key = key.trim().replace(/^(Authorization:\s*)?Bearer\s+/i, "");
  if (!url || !key) throw new UserError("Paste both the webhook address and its key.");
  if (!/^https:\/\/api2\.cursor\.sh\/automations\/webhook\/[\w-]+$/.test(url)) throw new UserError("That isn't a Grok Bot webhook. It starts with https://api2.cursor.sh/automations/webhook/.");
  return { url, key };
}

export async function wake(link: Link, send: typeof fetch = fetch): Promise<void> {
  let res: Response;
  try {
    res = await send(link.url, {
      method: "POST", redirect: "manual", signal: AbortSignal.timeout(20_000), headers: { Authorization: `Bearer ${link.key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ message: "Control Center has work for you. Call get_work." }),
    });
  } catch { throw new UserError("Grok Bot didn't answer."); }
  if (res.ok) return;
  if (res.status === 401 || res.status === 403 || res.status === 404) throw new UserError("Grok Bot refused the webhook key. Paste a new one in Settings.");
  if (res.status === 429) throw new UserError("Grok Bot is at its limit right now.");
  throw new UserError(`Grok Bot couldn't be woken (${res.status}).`);
}
