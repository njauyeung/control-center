/** Reads the preferences repo: what bots have logged, and what they now follow. */
import { front } from "./scan.ts";

export type Entry = { id: string; name: string; description: string; bot: string; sub: string; task: string; status: string; parts: { title: string; text: string }[] };
export type Preferences = { entries: Entry[]; rules: { name: string; title: string; text: string }[] };
const KEEP = 200;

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
