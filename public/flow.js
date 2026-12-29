/**
 * Works out the workflow map: one picture with every job on it. It only does sums, so it can be tested without a page.
 *
 * Every job is a card of the same size, and branches left to right: what starts it and what it reads, the agent, your
 * approval, then where its work ends up. A long side ends in one "more" box, so no card outgrows the others. A job that
 * carries on from another sits beside or below it, joined by a line.
 */
export const SLOTS = 4;

/** Jobs that feed each other come first and sit together, in the order the work happens. */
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
  return [out, jobs.filter((j) => !linked.has(j.name))];
}
/** Keeps what fits. The last box stands for the rest. */
const fit = (list, room) => (list.length <= room ? list : [...list.slice(0, room - 1), { kind: list.at(-1).kind, more: list.length - room + 1, asks: list.slice(room - 1).every((x) => x.asks), rest: list.slice(room - 1) }]);

export function place(jobs, { width, across = 2, h = 48, gap = 28, y: gy = 8, pad = 12, side = 34, row = 24 }) {
  const at = new Map(jobs.map((j) => [j.name, j])), nodes = [], cards = [], lines = [], spot = new Map(), ends = new Map(), starts = new Map();
  const edge = across > 1 ? 14 : side, cw = (width - edge * 2 - side * (across - 1)) / across, ch = SLOTS * (h + gy) - gy + pad * 2, w = Math.floor((cw - pad * 2 - gap * 3) / 4);
  const [chain, alone] = inOrder(jobs), taken = new Set(), free = (c, r) => !taken.has(`${c},${r}`), put = (j, c, r) => { taken.add(`${c},${r}`); spot.set(j.name, [c, r]); };
  for (const j of chain) {
    // What comes next goes to the right of what it needs, or to the start of a lower line when there is no more room.
    const before = j.after.map((a) => spot.get(a)).filter(Boolean), c = before.length && across > 1 ? (Math.max(...before.map((b) => b[0])) + 1) % across : 0;
    let r = !before.length ? 0 : across > 1 && c > 0 ? Math.min(...before.map((b) => b[1])) : Math.max(...before.map((b) => b[1])) + 1;
    while (!free(c, r)) r++;
    put(j, c, r);
  }
  for (const j of alone) { let r = 0, c = 0; while (!free(c, r)) if (++c === across) { c = 0; r++; } put(j, c, r); }

  const left = (c) => edge + c * (cw + side), top = (r) => r * (ch + row) + 14;
  for (const j of jobs) {
    const [c, r] = spot.get(j.name), X = left(c), Y = top(r), next = jobs.filter((k) => k !== j && k.after.includes(j.name)), held = j.writes.filter((o) => o.asks), open = j.writes.filter((o) => !o.asks);
    // Passed-on work waits for you only when everything else this job makes does too.
    const to = next.map((k) => ({ kind: "to", title: k.name, to: k.name, asks: held.length > 0 && !open.length }));
    const ins = fit([{ kind: "start" }, ...j.after.map((a) => ({ kind: "from", title: a, from: a })), ...j.reads.map((x) => ({ kind: "read", title: x.name }))], SLOTS);
    const show = (l) => l.map((o) => ({ kind: "write", title: o.name, asks: !!o.asks }));
    // Handoffs are kept in view first. What needs your approval goes last, so its lines stay together.
    let outs = [...to, ...show(open), ...show(held)];
    if (outs.length > SLOTS) { const keep = held.length && open.length + to.length >= SLOTS - 1 ? [...to, ...show(open)].slice(0, SLOTS - 2).concat(show(held).slice(0, 1)) : outs.slice(0, SLOTS - 1), rest = outs.filter((o) => !keep.some((k) => k.title === o.title && k.kind === o.kind)); outs = [...keep, { kind: "write", more: rest.length, asks: rest.every((o) => o.asks), rest }]; }
    outs = [...outs.filter((o) => !o.asks), ...outs.filter((o) => o.asks)];
    const me = { kind: "agent" }, ask = j.asks && { kind: "ask" }, cols = [ins, [me], ask ? [ask] : [], outs];
    cards.push({ job: j, x: X, y: Y, w: cw, h: ch });
    cols.forEach((l, i) => l.forEach((n, k) => { Object.assign(n, { job: j, x: X + pad + i * (w + gap), y: Y + (ch - l.length * (h + gy) + gy) / 2 + k * (h + gy) }); nodes.push(n); }));
    const mine = outs.filter((o) => o.asks);
    // Your approval sits level with what it lets through, so other lines pass it by.
    if (ask && outs.length) ask.y = mine.length ? (mine[0].y + mine.at(-1).y) / 2 : outs.at(-1).y + (outs.length > 1 ? 0 : h + gy);
    if (ask) ask.y = Math.min(ask.y, Y + ch - pad - h);
    const join = (a, b) => { const x1 = a.x + w, y1 = a.y + h / 2, y2 = b.y + h / 2, m = Math.max(6, Math.min(gap, b.x - x1) / 2), far = b.x - gap; lines.push({ kind: a.kind === "ask" || b.kind === "ask" ? "asks" : "", d: far > x1 + 1 ? `M${x1} ${y1}C${x1 + m} ${y1} ${x1 + m} ${y2} ${x1 + gap} ${y2}H${b.x}` : `M${x1} ${y1}C${x1 + m} ${y1} ${b.x - m} ${y2} ${b.x} ${y2}` }); };
    for (const n of ins) join(n, me);
    if (ask) join(me, ask);
    for (const o of outs) join(o.asks && ask ? ask : me, o);
    for (const n of ins) for (const x of [n, ...(n.rest ?? [])]) if (x.from) starts.set(`${x.from}>${j.name}`, n);
    for (const o of outs) for (const x of [o, ...(o.rest ?? [])]) if (x.to) ends.set(`${j.name}>${x.to}`, o);
  }
  // Links keep to the space between cards, so they never cross a box.
  const lanes = [...new Set([...ends.keys()].map((k) => k.split(">")[0]))];
  for (const [k, o] of ends) {
    const s = starts.get(k);
    if (!s) continue;
    const [a, b] = k.split(">"), [c1, r1] = spot.get(a), [c2, r2] = spot.get(b), shift = ((lanes.indexOf(a) % 3) - 1) * Math.min(5, side / 6), y1 = o.y + h / 2, y2 = s.y + h / 2, out = left(c1) + cw + (c1 === across - 1 ? edge : side) / 2 + shift;
    if (c2 === c1 + 1) lines.push({ kind: "join", d: r1 === r2 && Math.abs(y1 - y2) < 1 ? `M${o.x + w} ${y1}H${s.x}` : turns([[o.x + w, y1], [out, y1], [out, y2], [s.x, y2]]) });
    else { const over = top(r2) - row / 2 + shift, into = left(c2) - (c2 ? side : edge) / 2 + shift; lines.push({ kind: "join", d: turns([[o.x + w, y1], [out, y1], [out, over], [into, over], [into, y2], [s.x, y2]]) }); }
  }
  const rows = Math.max(-1, ...[...spot.values()].map((s) => s[1])) + 1;
  return { nodes, cards, lines, w, h, width, height: rows ? top(rows) - row + 2 : 0 };
}
/** A line with square turns and slightly rounded corners. */
function turns(p) {
  let d = `M${p[0]}`;
  for (let i = 1; i < p.length - 1; i++) {
    const [a, b, c] = [p[i - 1], p[i], p[i + 1]], part = (m, n) => { const l = Math.hypot(n[0] - m[0], n[1] - m[1]) || 1, r = Math.min(5, l / 2); return [m[0] + ((n[0] - m[0]) * r) / l, m[1] + ((n[1] - m[1]) * r) / l]; };
    d += `L${part(b, a)}Q${b} ${part(b, c)}`;
  }
  return `${d}L${p.at(-1)}`;
}
