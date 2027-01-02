/**
 * Works out the workflow map: which jobs belong to one picture, and where every box and line goes. It only does sums, so
 * it can be tested without a page.
 *
 * A job reads left to right: what starts it and everything it reads, the agent, your approval, then where its work ends
 * up. Every box is the same size and nothing is left out. A job that carries on from another sits to its right.
 */
export function trees(jobs) {
  const up = new Map(jobs.map((j) => [j.name, j.name]));
  const top = (n) => { while (up.get(n) !== n) n = up.get(n); return n; };
  for (const j of jobs) for (const a of j.after) if (up.has(a)) up.set(top(a), top(j.name));
  const groups = new Map();
  for (const j of jobs) { const t = top(j.name); groups.set(t, [...(groups.get(t) ?? []), j]); }
  return [...groups.values()].sort((a, b) => b.length - a.length);
}

/** More sources than this go in two columns, set half a box apart so each line runs between two boxes. */
export const TALL = 9;

export function place(jobs, { w = 192, h = 56, x: gx = 40, y: gy = 10, below = 40, all = jobs } = {}) {
  const at = new Map(jobs.map((j) => [j.name, j])), nodes = [], edges = [], deep = new Map(), step = h + gy;
  const depth = (n, seen = new Set()) => {
    if (deep.has(n)) return deep.get(n);
    if (seen.has(n)) return 0;
    seen.add(n);
    const before = at.get(n).after.filter((a) => at.has(a) && a !== n), d = before.length ? 1 + Math.max(...before.map((a) => depth(a, seen))) : 0;
    deep.set(n, d); return d;
  };
  const blocks = jobs.map((j) => {
    const ins = [{ kind: "start", title: j.start.title }, ...j.after.map((a) => ({ kind: "from", title: a })), ...j.reads.map((r) => ({ kind: "read", title: r.name, sub: r.use })), ...(j.files ?? []).map((f) => ({ kind: "file", title: f.name, path: f.path, sub: f.use, lost: f.lost }))];
    const free = j.writes.filter((o) => !o.asks), held = j.writes.filter((o) => o.asks), next = all.filter((k) => k !== j && k.after.includes(j.name));
    // Passed-on work waits for you only when everything else this job makes does too.
    const wait = held.length > 0 && !free.length, to = next.map((k) => ({ kind: "to", title: k.name, asks: wait }));
    const outs = [...free.map((o) => ({ kind: "write", title: o.name, sub: o.use })), ...to.filter((o) => !o.asks), ...held.map((o) => ({ kind: "write", title: o.name, sub: o.use, asks: true })), ...to.filter((o) => o.asks)];
    const half = ins.length > TALL ? Math.ceil(ins.length / 2) : 0, me = { kind: "agent", title: j.name }, ask = j.asks && { kind: "ask", title: "You approve" };
    const cols = [...(half ? [ins.slice(0, half), ins.slice(half)] : [ins]), [me], ...(ask ? [[ask]] : []), ...(outs.length ? [outs] : [])];
    return { j, ins, outs, cols, half, me, ask, d: depth(j.name), tall: Math.max(...cols.map((c) => c.length)) * step - gy + (half ? step / 2 : 0) };
  });
  // Every depth starts to the right of the widest job before it.
  const last = Math.max(...blocks.map((b) => b.d)), left = [], size = [];
  for (let d = 0, x = 0; d <= last; d++) {
    const here = blocks.filter((b) => b.d === d);
    left[d] = x; size[d] = here.reduce((t, b) => t + b.tall + below, -below);
    x += Math.max(0, ...here.map((b) => b.cols.length)) * (w + gx) + gx / 2;
  }
  const height = Math.max(...size), ends = new Map(), starts = new Map();
  for (let d = 0; d <= last; d++) {
    // From the top, so the first job is in view however tall the ones after it are.
    let y = 0;
    for (const b of blocks.filter((b) => b.d === d)) {
      b.cols.forEach((c, i) => {
        const from = b.half && i < 2 ? y + (i ? step / 2 : 0) : y + (b.tall - (c.length * step - gy)) / 2;
        c.forEach((n, k) => { Object.assign(n, { job: b.j, x: left[d] + i * (w + gx), y: from + k * step }); nodes.push(n); });
      });
      const held = b.outs.filter((o) => o.asks);
      // Your approval sits level with what it lets through, so other lines pass it by.
      if (b.ask && held.length && held.length < b.outs.length) b.ask.y = (held[0].y + held.at(-1).y) / 2;
      // A line from the outer column runs straight through the gap beside it before it turns.
      b.ins.forEach((n, i) => edges.push([n, b.me, i < b.half ? w + gx : 0]));
      if (b.ask) edges.push([b.me, b.ask]);
      for (const o of b.outs) edges.push([o.asks && b.ask ? b.ask : b.me, o]);
      for (const n of b.ins) if (n.kind === "from") starts.set(`${n.title}>${b.j.name}`, n);
      for (const o of b.outs) if (o.kind === "to") ends.set(`${b.j.name}>${o.title}`, o);
      y += b.tall + below;
    }
  }
  for (const [k, o] of ends) if (starts.has(k)) { const n = starts.get(k); edges.push([o, n, Math.max(0, n.x - o.x - w - gx * 1.5)]); }
  const curve = ([a, b, run = 0]) => {
    const x0 = a.x + w, y1 = a.y + h / 2, x1 = x0 + run, x2 = b.x, y2 = b.y + h / 2, c = Math.max(18, (x2 - x1) / 2);
    return { d: `M${x0} ${y1}${run ? `H${x1}` : ""}C${x1 + c} ${y1} ${x2 - c} ${y2} ${x2} ${y2}`, kind: a.kind === "to" ? "join" : a.kind === "ask" || b.kind === "ask" ? "asks" : "" };
  };
  return { nodes, w, h, width: Math.max(...nodes.map((n) => n.x)) + w, height, lines: edges.map(curve) };
}
