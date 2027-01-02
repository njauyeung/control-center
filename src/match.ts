/**
 * Which of the schedules a bot reports belong to an agent in the agents repo. That repo is the one list of what should
 * run, so anything else a bot has is left out.
 */
type Reported = { id: string; bot: string; name: string; owner?: string; enabled: boolean; lastRun: string };
type Known = { name: string; bot: string; runs: string };

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
/** "Job application sweeps (Mon/Wed/Fri)" has every word of "Job sweep". */
const words = (s: string) => plain(s).split("-").map((w) => w.replace(/s$/, "")).filter(Boolean);
const slots = (a: Known) => { const l = [...a.runs.matchAll(/"([^"]+)"/g)].map((m) => m[1]!); return l.length ? l : [a.name]; };

/** Each one that belongs to an agent, with that agent and the schedule it is. `all` keeps the rest too, for when no repo is connected. */
export function mine<T extends Reported>(reported: T[], agents: Known[], all = false): (T & { agent: string; slot: string })[] {
  return reported.flatMap((r) => {
    const name = plain(r.name), near = [...agents].sort((a, b) => Number(b.bot === r.bot) - Number(a.bot === r.bot));
    const exact = (a: Known) => slots(a).find((s) => plain(s) === name) ?? (plain(a.name) === name ? slots(a)[0] : undefined);
    const has = new Set(words(r.name)), loose = (a: Known) => a.bot !== r.bot ? undefined : slots(a).filter((s) => words(s).length > 1 && words(s).every((w) => has.has(w))).sort((x, y) => words(y).length - words(x).length)[0] ?? (r.owner && plain(r.owner) === plain(a.name) && slots(a).length === 1 ? slots(a)[0] : undefined);
    for (const find of [exact, loose]) for (const a of near) { const slot = find(a); if (slot) return [{ ...r, agent: a.name, slot }]; }
    return all ? [{ ...r, agent: "", slot: "" }] : [];
  });
}
