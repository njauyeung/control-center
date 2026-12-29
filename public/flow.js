/**
 * Works out the workflow map: which jobs belong to one tree, and where every box and line goes. It only does sums, so it
 * can be tested without a page.
 *
 * A job reads left to right: what starts it and what it reads, the agent, your approval, then where its work ends up.
 * A job that carries on from another sits to its right.
 */
export function trees(jobs) {
  const at = new Map(jobs.map((j) => [j.name, j])), up = new Map(jobs.map((j) => [j.name, j.name]));
  const top = (n) => { while (up.get(n) !== n) n = up.get(n); return n; };
  for (const j of jobs) for (const a of j.after) if (at.has(a)) up.set(top(a), top(j.name));
  const groups = new Map();
  for (const j of jobs) { const t = top(j.name); groups.set(t, [...(groups.get(t) ?? []), j]); }
  return [...groups.values()];
}

export function place(jobs, { w = 194, h = 56, x: gx = 42, y: gy = 10 } = {}) {
  const at = new Map(jobs.map((j) => [j.name, j])), nodes = [], edges = [], deep = new Map();
  const depth = (n, seen = new Set()) => {
    if (deep.has(n)) return deep.get(n);
    if (seen.has(n)) return 0;
    seen.add(n);
    const before = at.get(n).after.filter((a) => at.has(a) && a !== n), d = before.length ? 1 + Math.max(...before.map((a) => depth(a, seen))) : 0;
    deep.set(n, d); return d;
  };
  const blocks = jobs.map((j) => {
    const ins = [{ kind: "start", title: j.start.title, sub: j.start.sub }, ...j.after.map((a) => ({ kind: "from", title: a, sub: at.has(a) ? "" : "Not found", from: a })), ...j.reads.map((r) => ({ kind: "read", title: r.name, sub: r.use }))];
    const free = j.writes.filter((o) => !o.asks), held = j.writes.filter((o) => o.asks), next = jobs.filter((k) => k !== j && k.after.includes(j.name));
    // Passed-on work waits for you only when everything else this job makes does too.
    const wait = held.length > 0 && !free.length, to = next.map((k) => ({ kind: "to", title: k.name, sub: "", to: k.name, asks: wait }));
    const outs = [...free.map((o) => ({ kind: "write", title: o.name, sub: o.use })), ...to.filter((o) => !o.asks), ...held.map((o) => ({ kind: "write", title: o.name, sub: o.use, asks: true })), ...to.filter((o) => o.asks)];
    const cols = [ins, [{ kind: j.step ? "step" : "agent", title: j.name, sub: j.botName }], ...(j.asks ? [[{ kind: "ask", title: "You approve", sub: j.queue ? `${j.queue} waiting` : "Nothing waiting" }]] : []), ...(outs.length ? [outs] : [])];
    return { j, ins, outs, cols, d: depth(j.name), tall: Math.max(...cols.map((c) => c.length)) * (h + gy) - gy };
  });
  // Every depth starts to the right of the widest job before it.
  const last = Math.max(...blocks.map((b) => b.d)), left = [], size = [];
  for (let d = 0, x = 0; d <= last; d++) {
    const here = blocks.filter((b) => b.d === d), gap = 34;
    left[d] = x; size[d] = here.reduce((t, b) => t + b.tall + gap, -gap);
    x += Math.max(0, ...here.map((b) => b.cols.length)) * (w + gx);
  }
  const height = Math.max(...size), mid = (n) => n.y + h / 2, ends = new Map(), starts = new Map();
  for (let d = 0; d <= last; d++) {
    let y = 0;
    for (const b of blocks.filter((b) => b.d === d)) {
      b.cols.forEach((c, i) => { const tall = c.length * (h + gy) - gy; c.forEach((n, k) => { Object.assign(n, { job: b.j.name, x: left[d] + i * (w + gx), y: y + (b.tall - tall) / 2 + k * (h + gy) }); nodes.push(n); }); });
      const me = b.cols[1][0], ask = b.j.asks && b.cols[2][0], held = b.outs.filter((o) => o.asks);
      // Your approval sits level with what it lets through, so other lines pass it by.
      if (ask && held.length && held.length < b.outs.length) ask.y = (held[0].y + held.at(-1).y) / 2;
      for (const n of b.ins) edges.push([n, me]);
      if (ask) edges.push([me, ask]);
      for (const o of b.outs) edges.push([o.asks && ask ? ask : me, o]);
      for (const n of b.ins) if (n.from) starts.set(`${n.from}>${b.j.name}`, n);
      for (const o of b.outs) if (o.to) ends.set(`${b.j.name}>${o.to}`, o);
      y += b.tall + 34;
    }
  }
  for (const [k, o] of ends) if (starts.has(k)) edges.push([o, starts.get(k)]);
  return { nodes, w, h, width: Math.max(...nodes.map((n) => n.x)) + w, height,
    edges: edges.map(([a, b]) => { const x1 = a.x + w, y1 = mid(a), x2 = b.x, y2 = mid(b), c = Math.max(18, (x2 - x1) / 2); return { d: `M${x1} ${y1}C${x1 + c} ${y1} ${x2 - c} ${y2} ${x2} ${y2}`, asks: a.kind === "ask" || b.kind === "ask", join: a.kind === "to" }; }) };
}
