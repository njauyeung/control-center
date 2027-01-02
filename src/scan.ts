/** Works out what each agent is, when it runs and what it reads, from the files in the agents repo. */
import type { Bot } from "./bots/index.ts";
import { type Need, needsOf } from "./switch.ts";

export type Read = { category: string; name: string; words: number };
export type Agent = {
  name: string; bot: string; description: string; runs: string; draft: boolean; words: number;
  reads: Read[]; missing: string[]; queue: number; flow: Flow;
  /** Its instructions file, or "" for a task that is only a prompt. */ home: string;
  /** Its instructions tell it to pick up work other agents leave for it. */ picks?: boolean;
  /** Logins it can't work without. */ needs?: Need[];
  /** Bots that have a file of their own in its folder. */ botFiles?: string[];
};
/** One job from start to finish, for the workflow map. `asks` means the owner has to say yes first. */
export type Flow = { after: string[]; reads: { name: string; use: string }[]; writes: { name: string; use: string; asks: boolean }[]; asks: boolean };
export type Item = {
  id: string; agent: string; title: string; rag: string; reason: string; action: string; added: string; expires?: string; link: string; draft: string; subject: string; check: string; bot: string; sentBy: string; /** Why it can't move, if it can't. */ blocked: string; about: About;
  /** Kept in this app's own database, not in the queue repo. */ here?: boolean;
  /** Only for a rule or an agent fix a bot proposes. */ suggestion?: Suggestion;
};
/** `applies_to` is what a rule helps. `agent` and `changes` are what a fix edits. `said` is the owner's own words. */
export type Suggestion = { kind: "rule" | "agent_fix"; applies_to: string[]; why: string; said: string; topic?: string; agent?: string; /** The bot that has to make the change, when it isn't the one running the agent. */ by?: string; changes?: { file: string; before: string; after: string }[] };
/** The person, post or role an item is about, so it can be judged without opening anything else. */
export type About = {
  person: string; role: string; company: string; profile: string; url: string;
  post?: { text: string; date: string; handle: string; stats: Partial<Record<"likes" | "reactions" | "replies" | "comments", number>> };
  recent: { date: string; kind: string; text: string; url: string }[];
  facts: [string, string][]; folder: string;
  /** GTM, VC, Startup… */ kind: string; /** "new" or "follow-up", for an email. */ thread: string;
};
export type Scan = { agents: Agent[]; queue: Item[] };

const APPS: [string, RegExp][] = [
  ["Attio", /\bAttio\b/], ["Gmail", /\bGmail\b/], ["OneDrive", /\bOneDrive\b|Microsoft 365/],
  ["Google Calendar", /Google Calendar/], ["Google Drive", /Google Drive/], ["Slack", /\bSlack\b/],
  ["Calendly", /\bCalendly\b/], ["Firecrawl", /\bFirecrawl\b/], ["Notion", /\bNotion\b/],
  ["LinkedIn", /linkedin\.com/], ["X", /(?<![\w.])x\.com/], ["Luma", /\bLuma\b/], ["Web search", /\bweb search\b/i],
];
// Where a file sits says what it is for.
const CATEGORY: Record<string, string> = {
  hooks: "Rules and gates", skills: "How-to", tools: "Scripts", plugins: "Scripts", data: "Live state",
};
const FILE_REF = /`(?:\$A\/)?((?:[\w.-]+\/)+[\w.-]+\.(?:md|json|csv|py|html|tsx|yaml|yml|toml))`/g;
const REPO_REF = /github\.com\/([\w-]+\/[\w.-]+?)(?:\.git)?(?=[`/)\s,])/g;

const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
const plain = (s: string) => s.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replaceAll("`", "").trim();
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function front(text: string): [Record<string, string>, string] {
  const m = text.match(/^---\n([\s\S]*?)\n---\n/);
  if (!m) return [{}, text];
  const rows = m[1].split("\n").flatMap((l) => { const p = l.match(/^([\w-]+):(.*)$/); return p ? [[p[1], p[2].trim()]] : []; });
  return [Object.fromEntries(rows), text.slice(m[0].length)];
}

/** The README's agent table, keyed by folder name. */
function table(readme: string): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {};
  let head: string[] | null = null;
  for (const line of readme.split("\n")) {
    if (!line.startsWith("|")) { head = null; continue; }
    const cells = line.trim().replace(/^\||\|$/g, "").split("|").map(plain);
    if (!head) head = cells.map((c) => c.toLowerCase());
    else if (head.includes("folder") && cells.length === head.length && !/^[-: ]*$/.test(cells[0])) {
      const row = Object.fromEntries(head.map((h, i) => [h, cells[i]]));
      out[row.folder.replace(/\/$/, "").split("/").pop()!] = row;
    }
  }
  return out;
}

function whichBot(bots: Bot[], fallback: string, ...texts: string[]): string {
  const longest = bots.filter((b) => b.id !== fallback).sort((a, b) => b.name.length - a.name.length);
  for (const t of texts) for (const b of longest) if (new RegExp(`\\b${escape(b.name)}\\b`, "i").test(t)) return b.id;
  return fallback;
}

function reads(folder: string, files: Map<string, string>, text: string, own: string): [Read[], string[]] {
  const found = new Map<string, Read>(), missing = new Set<string>();
  for (const [, ref] of text.matchAll(FILE_REF)) {
    const parts = ref.split("/"), top = parts[0] === "agents" && parts.length > 3 ? parts[2] : parts[0];
    const hit = [`${folder}/${ref}`, ref].find((p) => files.has(p));
    if (hit) found.set(hit, { category: CATEGORY[top] ?? "Notes", name: hit, words: hit.endsWith(".md") ? words(files.get(hit)!) : 0 });
    else if (CATEGORY[top]) missing.add(ref);
  }
  for (const [, r] of text.matchAll(REPO_REF)) if (r.toLowerCase() !== own.toLowerCase()) found.set(r, { category: "Other repos", name: r, words: 0 });
  for (const [app, re] of APPS) if (re.test(text)) found.set(app, { category: "Apps and web", name: app, words: 0 });
  return [[...found.values()].sort((a, b) => (a.category + a.name).localeCompare(b.category + b.name)), [...missing].sort()];
}

const REPORTS = "Reports tab", PICKS = /\bbot-queues\/|\bbot_queue\.py\b|\bclaim_task\b/;
/** What to call the thing in the first column of a Connections table. */
function called(cell: string): string[] {
  const repo = cell.match(/`[\w-]+\/([\w.-]+)`/)?.[1], page = cell.match(/^Claude artifact.*\(([^)]+)\)/)?.[1];
  if (/^(GitHub|Plugin)\b/i.test(cell)) return [repo ?? plain(cell).replace(/^\w+:?\s*/, "").replace(/ in this repo.*/, "").replace(/\/$/, "").split("/").pop()!];
  if (page) return [page];
  if (/^artifact/i.test(cell)) return ["Claude artifact"];
  if (/^(built-in )?x\b/i.test(cell)) return ["X"];
  const apps = APPS.filter(([app, re]) => re.test(cell) || (app === "LinkedIn" && /\bLinkedIn\b/.test(cell))).map(([app]) => app);
  return apps.length ? apps : [plain(cell).replace(/\s*[(:].*$/, "")];
}
/** Turns an agent's Connections table into what it reads, what it writes and what waits for the owner. */
function flow(meta: Record<string, string>, body: string, own: string): Flow {
  const after = (meta.after ?? "").split(",").map((x) => x.trim()).filter(Boolean), reads = new Map<string, string>(), writes = new Map<string, { use: string; asks: boolean }>();
  const rows = (body.match(/^## Connections\s*\n([\s\S]*?)(?=^## |(?![\s\S]))/m)?.[1] ?? "").split("\n").filter((l) => l.startsWith("|")).slice(2).map((l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim()));
  let asks = false;
  for (const [app = "", used = "", access = ""] of rows) {
    const use = plain(used);
    if (/control center/i.test(app)) { asks ||= /\badd_to_queue\b/.test(used + access); if (/save_report/.test(used)) writes.set(REPORTS, { use: "The full report", asks: false }); continue; }
    if (/my-queue\b/.test(app)) { asks ||= !/^[^.]*\bbot(-| )queue/i.test(used); continue; }
    if (/approval surface/i.test(used)) { asks = true; continue; }
    // Every agent reads these two, so drawing them each time would only add noise.
    if (/my-preferences\b/.test(app) || app.includes(`\`${own}\``)) continue;
    for (const name of called(app)) for (const part of access.replace(/never \w+/gi, "").split(";")) {
      if (/\bread\b/i.test(part)) reads.set(name, reads.get(name) ?? use);
      if (/^plugin/i.test(app) || !/\b(writes?|written|sends?|push|commit|create|post|drafts?)\b/i.test(part)) continue;
      const wait = /\b(approv\w*|sign-?off|finalize|nate\w*|owner|build)\b/i.test(part), had = writes.get(name);
      writes.set(name, { use: had?.use ?? use, asks: wait || !!had?.asks });
    }
  }
  const out = [...writes].map(([name, w]) => ({ name, ...w }));
  return { after, reads: [...reads].map(([name, use]) => ({ name, use })), writes: out, asks: asks || out.some((w) => w.asks) };
}
/** The same for a task that is only a prompt. It can only show what the prompt says outright. */
function promptFlow(prompt: string, apps: string[]): Flow {
  const repo = prompt.match(/\brepo ([\w-]+\/[\w.-]+\w)/)?.[1].split("/")[1], out: string[] = [], edits = /\b(create|update)_event\b/.test(prompt);
  if (repo && /\b(commit and push|then push|and push)\b/i.test(prompt)) out.push(repo);
  if (edits) out.push("Google Calendar");
  if (/save_report/.test(prompt)) out.push(REPORTS);
  if (/SendUserMessage/.test(prompt)) out.push("Message to you");
  return { after: [], reads: [...new Set([...(repo ? [repo] : []), ...apps])].map((name) => ({ name, use: "" })), writes: out.map((name) => ({ name, use: "", asks: false })), asks: false };
}

/** A scheduled task with no folder in the agents repo, described from its own prompt. */
export function fromPrompt(name: string, bot: string, runs: string, prompt: string): Agent {
  const [found] = reads("", new Map(), prompt, ""), files = [...new Set([...prompt.matchAll(FILE_REF)].map((m) => m[1]))];
  return { name, bot, description: prompt.trim().match(/^[\s\S]*?[.!?](?=\s|$)/)?.[0] ?? prompt.trim().slice(0, 200), runs, draft: false, words: words(prompt), missing: [], queue: 0, home: "", flow: promptFlow(prompt, found.filter((r) => r.category === "Apps and web").map((r) => r.name)),
    reads: [...files.map((f) => ({ category: "How-to", name: f, words: 0 })), ...found] };
}

const str = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
const LINKEDIN = /^https:\/\/([a-z]+\.)?linkedin\.com\/in\//;
const KIND: Record<string, string> = { gtm: "GTM", vc: "VC", startup: "Startup", finance: "Finance" };
function about(d: Record<string, unknown>): About {
  const x = (d.details && typeof d.details === "object" ? d.details : {}) as Record<string, any>, handle = str(x.handle).replace(/^@/, "");
  const stats = Object.fromEntries(["likes", "reactions", "replies", "comments"].filter((k) => typeof x[k] === "number").map((k) => [k, x[k]]));
  const facts = ([["Stage", x.stage], ["Location", x.location], ["Resume", x.resume], ["Found on", x.source_site], ["About", x.description], ["Notes", x.notes]] as const).flatMap(([k, v]) => (str(v) ? [[k, str(v)] as [string, string]] : []));
  return {
    person: str(d.person), role: str(d.role), company: str(d.company), url: str(d.link), folder: str(x.application_folder_link), facts, kind: KIND[str(x.cat)] ?? str(x.type), thread: str(x.kind),
    profile: str(x.profile_url) || (handle ? `https://x.com/${handle}` : LINKEDIN.test(str(d.link)) ? str(d.link) : str(x.account) && str(d.link).startsWith("https://www.instagram.com/") ? `https://www.instagram.com/${encodeURIComponent(str(x.account))}/` : ""),
    ...(str(x.text) && { post: { text: str(x.text), date: str(x.date_display) || str(x.date_et), handle, stats } }),
    recent: (Array.isArray(x.recent_posts) ? x.recent_posts : []).filter(Array.isArray).slice(0, 3).map((r: unknown[]) => ({ date: str(r[0]), kind: str(r[1]), text: str(r[2]), url: str(r[3]) })),
  };
}

/** A job's notes aren't shown, so the one thing in them that changes your answer becomes a warning. */
const CLOSED = /\bposting (?:is |was |has )?(?:been )?(?:closed|unavailable|expired|removed|taken down)\b/i;
const date = (s: string) => (/^\d{4}-\d\d-\d\d$/.test(s) ? s : "");
function items(folder: string, agent: string, files: Map<string, string>): Item[] {
  return [...files].filter(([p]) => p.startsWith(`${folder}/`) && p.endsWith(".json")).flatMap(([p, raw]) => {
    let d: Record<string, unknown>;
    try { d = JSON.parse(raw); } catch { return []; }
    if (!d || typeof d !== "object" || Array.isArray(d)) return [];
    return [toItem(d, agent, p.split("/").pop()!.replace(/\.json$/, ""))];
  });
}
/** One item as the page shows it, from the fields a bot wrote. */
export function toItem(d: Record<string, unknown>, agent: string, file: string): Item {
  const s = (k: string) => (typeof d[k] === "string" ? (d[k] as string) : "");
  return { id: s("id") || file, agent, title: s("title") || file, rag: s("rag").toLowerCase(), reason: s("rag_reason"),
      action: s("action"), added: s("added"), expires: date(s("expires")), link: s("action_link") || s("link"), draft: s("draft"), check: [CLOSED.test(str((d.details as any)?.notes)) && "Posting may be closed", s("blocked") || s("check")].filter(Boolean).join(" · "), subject: typeof (d.details as any)?.subject === "string" ? (d.details as any).subject : "", bot: s("bot"), sentBy: s("sent_by") || s("bot"), blocked: s("blocked"), about: about(d) };
}

export function scan(files: Map<string, string>, bots: Bot[], fallback: string, repo: string): Scan {
  const rows = table(files.get("README.md") ?? "");
  const agents: Agent[] = [], queue: Item[] = [];
  for (const path of [...files.keys()].sort()) {
    const name = path.match(/^agents\/([^/_.][^/]*)\/instructions\.md$/)?.[1];
    if (!name) continue;
    const folder = `agents/${name}`, row = rows[name] ?? {}, [meta, body] = front(files.get(path)!);
    const more = [...files].filter(([p]) => new RegExp(`^${escape(folder)}/(hooks|skills)/[^/]+\\.md$`).test(p)).map(([, t]) => t);
    const [r, missing] = reads(folder, files, [body, ...more].join("\n"), repo);
    const open = items(`${folder}/data/queue`, name, files);
    queue.push(...open);
    agents.push({
      // instructions.md is enough on its own. Its bot: and schedule: lines win, and the README table fills in what it leaves out.
      name, bot: bots.find((b) => [b.id, b.name.toLowerCase()].includes((meta.bot ?? "").toLowerCase()))?.id ?? whichBot(bots, fallback, row.channel ?? "", meta.status ?? ""), description: row["what it does"] || meta.description || "",
      runs: meta.schedule || row.runs || "", draft: /^draft/i.test(meta.status ?? ""), words: words(body), reads: r, missing, queue: open.length, home: path, flow: flow(meta, body, repo), needs: needsOf(body), botFiles: [...files.keys()].flatMap((p) => p.match(new RegExp(`^${escape(folder)}/bots/([\\w-]+)\\.md$`))?.[1] ?? []), picks: PICKS.test([body, ...more].join("\n")),
    });
  }
  return { agents, queue: urgentFirst(queue) };
}

export function urgentFirst(queue: Item[]): Item[] {
  const rank: Record<string, number> = { red: 0, amber: 1, green: 2 };
  return queue.sort((a, b) => (rank[a.rag] ?? 3) - (rank[b.rag] ?? 3) || a.added.localeCompare(b.added));
}

/** A repo that holds only open items, in one folder per agent: queues/<agent>/*.json. A folder can be empty. */
export type Queues = { folders: string[]; items: Item[]; tasks?: Task[]; decided?: Closed[]; done?: Closed[] };
/** Work one agent leaves for another, in bot-queues/<receiving agent>/. It never waits for the owner. */
export type Task = { id: string; from: string; to: string; sentBy: string; title: string; action: string; notes: string; link: string; added: string; expires: string; started: string; startedBy: string; here?: boolean };
/** One finished line, from either log. `to` and `by` are only there for work between bots. */
export type Closed = { day: string; title: string; outcome: string; from: string; sentBy: string; to: string; by: string; result: string; file: string };
export function readQueues(files: Map<string, string>): Queues {
  const folders = [...new Set([...files.keys()].flatMap((p) => p.match(/^queues\/([^/]+)\//)?.[1] ?? []))].sort();
  return { folders, items: folders.flatMap((f) => items(`queues/${f}`, f, files)), tasks: tasks(files), decided: log(files, "history"), done: log(files, "bot-history") };
}
function tasks(files: Map<string, string>): Task[] {
  return [...files].flatMap(([p, raw]) => {
    const [, to, id] = p.match(/^bot-queues\/([^/]+)\/([^/]+)\.json$/) ?? [];
    let d: Record<string, unknown>;
    try { d = id && JSON.parse(raw); } catch { return []; }
    if (!d || typeof d !== "object" || Array.isArray(d)) return [];
    const s = (k: string) => str(d[k]), on = s("status") === "started";
    return [{ id, to, from: s("from"), sentBy: s("sent_by"), title: s("title") || id, action: s("action"), notes: s("notes"), link: s("link"), added: s("added"), expires: date(s("expires")), started: on ? s("started") : "", startedBy: on ? s("started_by") : "" }];
  }).sort((a, b) => a.added.localeCompare(b.added) || a.id.localeCompare(b.id));
}
/** The newest lines of a queue's log.csv, newest first as GitHub writes them. */
function log(files: Map<string, string>, folder: string): Closed[] {
  const [head = [], ...rows] = csv(files.get(`${folder}/log.csv`) ?? "");
  return rows.slice(0, 100).map((r) => {
    const s = (k: string) => r[head.indexOf(k)] ?? "";
    return { day: s("closed"), title: s("title"), outcome: s("outcome"), from: s("from") || s("agent"), sentBy: s("sent_by"), to: s("to"), by: s("done_by"), result: s("result"), file: `${folder}/${s("file")}` };
  });
}
function csv(text: string): string[][] {
  const rows: string[][] = [[""]];
  for (const [t] of text.matchAll(/"(?:[^"]|"")*"|,|\r?\n|[^",\r\n]+/g)) {
    const row = rows.at(-1)!;
    if (t === ",") row.push("");
    else if (/^\r?\n$/.test(t)) rows.push([""]);
    else row[row.length - 1] += t[0] === '"' ? t.slice(1, -1).replaceAll('""', '"') : t;
  }
  return rows.filter((r) => r.length > 1);
}
/** Work between bots that has stopped moving: never picked up, or started and left. */
export function stuck(list: Task[], now = Date.now()): Finding[] {
  const old = (t: string, days: number) => now - Date.parse(t) > days * 864e5, out: Finding[] = [];
  for (const to of new Set(list.map((t) => t.to))) {
    const mine = list.filter((t) => t.to === to), left = mine.filter((t) => t.started && old(t.started, 1)), waiting = mine.filter((t) => !t.started && old(t.added, 3));
    if (left.length) out.push({ level: "look", title: `${to} started ${n(left.length, "task")} for another bot and hasn't finished`, detail: left.map((t) => t.title).join(", ") });
    if (waiting.length) out.push({ level: "look", title: `${to} hasn't picked up ${n(waiting.length, "task")} from another bot`, detail: "Its instructions in your agents repo may not tell it to work its bot queue." });
  }
  return out;
}
/** An agent with a folder in the queue repo is read only from there, so finished items in an old copy don't come back. */
export function withQueues(s: Scan, q: Queues): Scan {
  const queue = urgentFirst([...s.queue.filter((i) => !q.folders.includes(i.agent)), ...q.items]);
  return { agents: s.agents.map((a) => ({ ...a, queue: queue.filter((i) => i.agent === a.name).length, flow: { ...a.flow, asks: a.flow.asks || q.folders.includes(a.name) } })), queue };
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** "CRON_TZ=America/Toronto 47 6 * * 2-6" -> "Tue-Sat 6:47 AM Toronto". Anything unusual stays as it is. */
export function schedule(cron: string): string {
  const m = cron.trim().match(/^(?:CRON_TZ=(\S+)\s+)?(\d+) (\d+(?:,\d+)*) (\*|\d+) \* (\*|\d(?:[-,]\d)*)$/);
  if (!m) return cron;
  const [, zone, minute, hours, date, days] = m;
  const at = hours.split(",").map((h) => `${+h % 12 || 12}:${minute.padStart(2, "0")} ${+h < 12 ? "AM" : "PM"}`).join(", ");
  const when = date !== "*" ? `Monthly on day ${date}` : days === "*" ? "Daily" : days.replace(/\d/g, (d) => DAYS[+d % 7]);
  return `${when} ${at} ${zone ? zone.split("/").pop()!.replaceAll("_", " ") : "UTC"}`;
}

export type Routine = {
  id: string; bot: string; owner?: string; name: string; schedule: string; enabled: boolean; nextRun: string; lastRun: string; lastStatus: string; apps: string[]; prompt: string; cron?: string; model?: string;
};
export type Finding = { level: "fix" | "look" | "save"; title: string; detail: string };
const n = (c: number, w: string) => `${c} ${w}${c === 1 ? "" : "s"}`;

/** What is wrong, worth a look, or wasting tokens. Pure, so it is easy to test. */
export function findings(s: Scan, routines: Routine[], routinesSeen: string, now = Date.now()): Finding[] {
  const out: Finding[] = [], known = new Set(routines.map((r) => r.name.toLowerCase())), synced = new Set(routines.map((r) => r.bot));
  // Duet's routines come back in the same list as Claude's, so either one counts for both.
  if (synced.has("claude") || synced.has("duet")) synced.add("claude").add("duet");
  // Grok Bot's list arrives one bot at a time, so a missing name there may only mean "not reported yet".
  for (const r of routines) if (r.owner) synced.delete(r.bot);
  if (routinesSeen && now - Date.parse(routinesSeen) > 3 * 864e5)
    out.push({ level: "look", title: "The routine list is getting old", detail: "Refresh it from Overview so missed runs show up." });
  for (const r of routines) {
    if (r.lastStatus && !["succeeded", "ok", "running"].includes(r.lastStatus))
      out.push({ level: "fix", title: `${r.name} did not finish its last run`, detail: `Its last status was ${r.lastStatus}.` });
    if (!r.enabled) out.push({ level: "look", title: `${r.name} is paused`, detail: "Nothing will run until you turn it back on." });
    const named = r.apps.filter((a) => new RegExp(`(?<!@)\\b${escape(a)}\\b`, "i").test(r.prompt)).length;
    if (r.apps.length >= 4 && named < r.apps.length / 2)
      out.push({ level: "look", title: `${r.name} can reach ${r.apps.length} apps`, detail: `Its prompt names ${named} of them. Check its instructions, then disconnect any it never uses: ${r.apps.join(", ")}.` });
  }
  const cutoff = new Date(now - 7 * 864e5).toISOString().slice(0, 10);
  for (const a of s.agents) {
    if (synced.has(a.bot)) for (const [, name] of a.runs.matchAll(/"([^"]+)"/g)) if (!known.has(name.toLowerCase())) {
      const detail = `Your agents repo says it runs as "${name}", but its bot hasn't reported a schedule with that name. Check that it is switched on there.`;
      out.push({ level: "look", title: a.draft ? `${a.name} is a draft with no schedule yet` : `The schedule for ${a.name} isn't confirmed`, detail });
    }
    if (a.missing.length) out.push({ level: "look", title: `${a.name} points to ${n(a.missing.length, "file")} I can't find`, detail: a.missing.join(", ") });
    if (a.words > 2500) out.push({ level: "save", title: `${a.name} has long instructions`, detail: `${a.words.toLocaleString("en")} words are read on every run. Moving rarely used parts to their own files saves tokens each time.` });
    const old = s.queue.filter((i) => i.agent === a.name && i.added && i.added.slice(0, 10) < cutoff).map((i) => i.added.slice(0, 10)).sort();
    if (old.length) out.push({ level: "look", title: `${a.name} has ${n(old.length, "item")} waiting over a week`, detail: `The oldest is from ${old[0]}.` });
  }
  const order = { fix: 0, look: 1, save: 2 };
  return out.sort((a, b) => order[a.level] - order[b.level]);
}
