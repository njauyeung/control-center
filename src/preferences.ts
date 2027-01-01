/** Reads the preferences repo: what bots have logged, and what they now follow. */
import { front, type Item, readQueues } from "./scan.ts";
import { PREFS } from "./work.ts";

export type Entry = { id: string; name: string; description: string; bot: string; sub: string; task: string; status: string; parts: { title: string; text: string }[] };
export type Preferences = { entries: Entry[]; rules: { name: string; title: string; text: string }[] };
const KEEP = 200;
/** Where undecided preferences sit in the queue. */
export { PREFS } from "./work.ts";

/** Entries still to decide that nobody has put in the queue repo yet, as queue items, so none is missed. */
export function undecided(p: Preferences | null, queue: Item[]): Item[] {
  const have = new Set(queue.filter((i) => i.agent === PREFS).map((i) => i.id)), files = new Map<string, string>();
  for (const e of p?.entries ?? []) {
    const draft = e.parts.find((x) => /^proposed/i.test(x.title))?.text ?? "", bot = e.bot.toLowerCase();
    if (e.status !== "pending" || have.has(e.id) || !draft || /^none\b/i.test(draft)) continue;
    files.set(`queues/${PREFS}/${e.id}.json`, JSON.stringify({ id: e.id, title: e.name, draft, rag: "green", added: e.id.slice(0, 10), sent_by: bot.includes("duet") ? "duet" : bot.includes("grok") ? "grok-bot" : bot.includes("muse") ? "muse" : "claude" }));
  }
  return readQueues(files).items;
}

export function readPreferences(files: Map<string, string>): Preferences {
  const entries: Entry[] = [], rules: Preferences["rules"] = [];
  for (const path of [...files.keys()].sort()) {
    const text = files.get(path)!.replace(/^\uFEFF/, "").replaceAll("\r\n", "\n"), id = path.match(/^logs\/(\d{4}-\d{2}-\d{2}-\d{2,})\.md$/)?.[1], rule = path.match(/^preferences\/([\w-]+)\.md$/)?.[1];
    if (id) {
      const [m, body] = front(text), v = (k: string) => (m[k] ?? "").replace(/^(["'])(.*)\1$/, "$2");
      const parts = body.split(/^## +/m).slice(1).map((p) => ({ title: p.split("\n", 1)[0].trim(), text: p.slice(p.indexOf("\n") + 1).trim() })).filter((p) => p.text && p.text !== p.title);
      entries.push({ id, name: v("name") || id, description: v("description"), bot: v("bot"), sub: v("sub_agent") === "none" ? "" : v("sub_agent"), task: v("task"), status: v("status").toLowerCase() || "pending", parts });
    } else if (rule && rule.toLowerCase() !== "readme") rules.push({ name: `${rule}.md`, title: text.match(/^# +(.+)$/m)?.[1] ?? rule, text: text.replace(/^# +.+\n+/, "").trim() });
  }
  const key = (e: Entry) => `${e.id.slice(0, 10)}-${e.id.slice(11).padStart(4, "0")}`;
  return { entries: entries.sort((a, b) => key(b).localeCompare(key(a))).slice(0, KEEP), rules };
}
