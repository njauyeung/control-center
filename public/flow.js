/**
 * Works out the workflow map: one picture with every job on it. It only does sums, so it can be tested without a page.
 *
 * Each job is one row of same-size boxes: what starts it, what it reads, the agent, your approval, its results. Jobs are
 * boxed by bot. A job that carries on from another gets a line from that job's results to what it reads.
 */
export const COLUMNS = ["start", "read", "agent", "ask", "write"];

/** Jobs that feed each other sit together, in the order the work happens. */
function inOrder(jobs) {
  const at = new Map(jobs.map((j) => [j.name, j])), done = new Set(), out = [], linked = new Set(jobs.flatMap((j) => j.after.filter((a) => at.has(a)).flatMap((a) => [a, j.name])));
  const add = (j) => {
    if (done.has(j.name)) return;
    done.add(j.name);
    for (const a of j.after) if (at.has(a)) add(at.get(a));
    out.push(j);
    for (const k of jobs) if (k.after.includes(j.name) && k.after.every((a) => !at.has(a) || done.has(a))) add(k);
  };
  for (const j of jobs) if (linked.has(j.name)) add(j);
  for (const j of jobs) add(j);
  return out;
}

export function place(jobs, bots, { width, h = 56, gap = 34, row = 20, pad = 14, top = 38 }) {
  const lane = 6, sources = [...new Set(jobs.flatMap((j) => j.after))].filter((a) => jobs.some((j) => j.name === a)), gutter = pad + Math.max(1, sources.length) * lane;
  const w = Math.floor((width - pad - gutter - gap * 4) / 5), x = (c) => pad + COLUMNS.indexOf(c) * (w + gap), nodes = [], boxes = [], lines = [], at = new Map();
  let y = 0;
  for (const bot of bots) {
    const mine = inOrder(jobs.filter((j) => j.bot === bot));
    if (!mine.length) continue;
    const from = y;
    y += top;
    for (const j of mine) {
      const has = { start: true, read: j.reads.length + j.after.length > 0, agent: true, ask: j.asks, write: j.writes.length > 0 }, here = COLUMNS.filter((c) => has[c]), m = y + h / 2;
      for (const c of here) nodes.push({ kind: c, job: j, x: x(c), y });
      // Results that don't need you go round your approval, not through it.
      const free = has.ask && has.write && j.writes.some((o) => !o.asks), held = j.writes.some((o) => o.asks);
      here.slice(1).forEach((c, i) => { const a = here[i]; if (!(a === "ask" && !held)) lines.push({ kind: a === "ask" || c === "ask" ? "asks" : "", d: `M${x(a) + w} ${m}H${x(c)}` }); });
      if (free) { const b = y + h + 6, x1 = x("agent") + w / 2, x2 = x("write") + w / 2; lines.push({ kind: "", d: `M${x1} ${y + h}V${b - 4}q0 4 4 4H${x2 - 4}q4 0 4 -4V${y + h}` }); }
      at.set(j.name, y);
      y += h + row;
    }
    boxes.push({ bot, count: mine.length, x: 0, y: from, w: width, h: y - row + pad - from });
    y += pad;
  }
  // Links run down the right-hand edge and along the space above the row they feed, so they never cross a box.
  for (const j of jobs) j.after.filter((a) => at.has(a)).forEach((a) => {
    const n = sources.indexOf(a), side = x("write") + w + 7 + n * lane, y1 = at.get(a) + h / 2, over = at.get(j.name) - 6, end = x("read") + w / 2, dir = over > y1 ? 1 : -1, last = jobs.find((k) => k.name === a).writes.length ? "write" : "agent";
    lines.push({ kind: "join", d: `M${x(last) + w} ${y1}H${side - 5}q5 0 5 ${5 * dir}V${over - 5 * dir}q0 ${5 * dir} -5 ${5 * dir}H${end + 4}q-4 0 -4 4V${at.get(j.name)}` });
  });
  return { nodes, boxes, lines, w, h, x, width, height: Math.max(0, y - pad) };
}
