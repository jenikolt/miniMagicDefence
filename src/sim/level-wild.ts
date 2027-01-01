// Valley for the wandering castle: hills, crags, water and swamp are spread evenly, because the castle may stop anywhere.
import { Field } from './field';
import { traits, type Face } from './face';
import { dryGates, gatesOf, WILD, type Plan } from './level-plan';
import { hides } from './level-carve';
import { FOE } from './numbers';
import { wade } from './roads';
import { Sight } from './sight';
import { CRAG, type Level, type Mission } from './schema';
/** How far from a tower place the castle still makes use of it. */
export const SERVE = 9;
/** Closer to the edge than this the castle does not fly (RIM in roam.ts). */
const RIM = 4;

/** n points, each as far from the others as chance allows; clear — free circle around the start. */
function scatter(R: () => number, n: number, S: number, clear: number, edge: number) {
  const out: { x: number; z: number }[] = [];
  for (let k = 0; k < n; k++) {
    let best = { x: edge, z: edge },
      top = -1;
    for (let t = 0; t < 12; t++) {
      const p = { x: edge + R() * (S - edge * 2), z: edge + R() * (S - edge * 2) },
        home = Math.hypot(p.x - S / 2, p.z - S / 2);
      if (home < clear) continue;
      const gap = Math.min(home, ...out.map(q => Math.hypot(p.x - q.x, p.z - q.z)));
      if (gap > top) [top, best] = [gap, p];
    }
    out.push(best);
  }
  return out;
}

export function wildPlan(R: () => number, face: Face, mission: Mission, S = WILD): Plan {
  const M = S / 2,
    area = (S / 48) ** 2,
    p: Plan = {
      size: S,
      even: Math.round(15 * area),
      face,
      gates: gatesOf(R, false, S),
      mission,
      soil: () => 0,
      crags: face === 'crags' ? 6 + Math.floor(R() * 2) : 2 + Math.floor(R() * 2),
      cragAt: [0, 0],
      near: [7.2, 9.2],
      far: 0,
      tall: face === 'open' ? 0.2 : face === 'crags' ? 0.55 : 0.4,
    },
    ph = R() * 6.28,
    ph2 = R() * 6.28,
    blobs = (n: number, r0: number, r1: number, clear: number) =>
      scatter(R, n, S, clear, 8).map(q => ({ ...q, r: r0 + R() * (r1 - r0), long: 1 + R() * 0.7, turn: R() * 3.14 })),
    /** Inside one of the blobs: 0 at the middle, 1 at the shore. */
    into = (q: ReturnType<typeof blobs>[number], x: number, z: number) => {
      const dx = x + 0.5 - q.x,
        dz = z + 0.5 - q.z,
        c = Math.cos(q.turn),
        s = Math.sin(q.turn),
        u = (dx * c + dz * s) / q.long,
        v = dz * c - dx * s,
        a = Math.atan2(v, u);
      return Math.hypot(u, v) / (q.r * (1 + 0.16 * Math.sin(a * 3 + ph) + 0.08 * Math.sin(a * 7 + ph2)));
    };
  if (face === 'river') {
    const turn = R() * 6.28,
      off = 9 + R() * (M * 0.35),
      bend = 2 + R() * 2,
      c = Math.cos(turn),
      s = Math.sin(turn),
      ford = [-(11 + R() * 7), -3 + R() * 6, 11 + R() * 7];
    p.soil = (x, z) => {
      const dx = x + 0.5 - M,
        dz = z + 0.5 - M,
        u = dz * c - dx * s,
        v = dx * c + dz * s - off - bend * Math.sin(u * 0.17 + ph);
      if (Math.abs(v) > 1.6 + 0.3 * Math.sin(u * 0.8 + ph2)) return 0;
      return ford.some(f => Math.abs(u - f) < 1.8) ? 4 : 2;
    };
  } else if (face === 'lakes') {
    const all = blobs(Math.round(3.4 * area), 2.6, 3.7, 9);
    p.soil = (x, z) => (all.some(q => into(q, x, z) < 1) ? 2 : 0);
  } else if (face === 'swamp') {
    const all = blobs(Math.round(4 * area), 3.2, 4.6, 8);
    p.soil = (x, z) => (all.some(q => into(q, x, z) < 1) ? 3 : 0);
  }
  dryGates(p, R);
  return p;
}

/** Share of the sky with no tower place in reach and with a proper cluster of them; whole — can the castle get everywhere. */
export function spreadOf(l: Level) {
  const S = l.size,
    slots = l.hills.flatMap(h => h.slots),
    { height } = l.layers,
    sky = new Uint8Array(S * S),
    line: number[] = [];
  let all = 0,
    empty = 0,
    rich = 0;
  for (let z = RIM; z < S - RIM; z++)
    for (let x = RIM; x < S - RIM; x++) {
      let ok = true;
      for (let b = -2; ok && b <= 2; b++) for (let a = -2; a <= 2; a++) if (height[(z + b) * S + x + a] >= CRAG && Math.hypot(a, b) < 2.7) ok = false;
      if (!ok) continue;
      sky[z * S + x] = 1;
      all++;
      const n = slots.reduce((k, c) => k + +(Math.hypot(c.x - x, c.z - z) <= SERVE), 0);
      empty += +(n < 1);
      rich += +(n >= 3);
    }
  line.push(l.castle.z * S + l.castle.x);
  sky[line[0]] = 2;
  for (let k = 0; k < line.length; k++)
    for (const d of [1, -1, S, -S])
      if (sky[line[k] + d] === 1) {
        sky[line[k] + d] = 2;
        line.push(line[k] + d);
      }
  return { empty: empty / all, rich: rich / all, whole: line.length / all };
}

export function wildFaults(l: Level, want?: Face): string[] {
  const bad: string[] = [],
    S = l.size,
    { height, build, ground } = l.layers,
    c = l.castle,
    h = (x: number, z: number) => (x < 0 || z < 0 || x >= S || z >= S ? 0 : height[z * S + x]),
    slots = l.hills.flatMap(q => q.slots),
    sight = new Sight(l),
    near = slots.filter(q => Math.hypot(q.x - c.x, q.z - c.z) <= 10.5 && sight.route(q)),
    t = traits(l),
    flat = spreadOf(l);
  if (want && t.face !== want) bad.push(`лицо ${t.face} вместо ${want}`);
  if (flat.empty > 0.05) bad.push('пустые углы');
  if (flat.rich < 0.5) bad.push('места разбросаны редко');
  if (flat.whole < 0.97) bad.push('утёсы запирают небо');
  // until it rises the castle is defended like an ordinary one
  if (near.length < 6) bad.push('мало мест у старта');
  if (new Set(near.map(q => Math.floor((Math.atan2(q.z - c.z, q.x - c.x) / Math.PI + 1) * 1.999))).size < 3) bad.push('места у старта с одной стороны');
  const hidden = (x: number, z: number, own: number, spare: number) => {
    for (let a = 0; a <= 5; a++)
      for (let b = 0; b <= 5; b++) {
        if (Math.abs(a - b) > 1) continue;
        const top = h(x + a, z + b),
          d = (a + b) / 2;
        if (top >= CRAG ? d < hides(3.9, own * 0.7) - 0.3 : top > own && d <= Math.min(4, hides(top * 0.7, own * 0.7) + spare)) return true;
      }
    return false;
  };
  for (const q of slots) {
    const own = h(q.x, q.z);
    if (build[q.z * S + q.x] !== 2 || !own) bad.push('место не на вершине');
    if (hidden(q.x, q.z, own, 1)) bad.push('место закрыто холмом');
  }
  for (const q of l.hills) if (!q.slots.length && !q.crag) bad.push('холм без места');
  const f = new Field(l);
  f.build([], false);
  for (const [i, g] of l.gates.entries()) {
    if (hidden(g.cell.x, g.cell.z, 0, 0)) bad.push('вход закрыт холмом');
    const side = g.side === 'n' || g.side === 's';
    for (let k = -2; k <= 2; k++) {
      const n = (g.cell.z + (side ? 0 : k)) * S + g.cell.x + (side ? k : 0);
      if (ground[n] !== 0 || height[n]) bad.push('вход не на сухом');
    }
    for (const b of l.gates.slice(i + 1)) if (Math.hypot(g.cell.x - b.cell.x, g.cell.z - b.cell.z) < 16) bad.push('входы рядом');
    let time = 0,
      k = g.cell.z * S + g.cell.x;
    if (!isFinite(f.dist[k])) {
      bad.push('нет пути');
      continue;
    }
    for (let n = f.next[k]; n >= 0; k = n, n = f.next[n])
      time += (n % S !== k % S && ((n / S) | 0) !== ((k / S) | 0) ? 1.414 : 1) / FOE.infantry.speed / wade(ground[n]);
    if (time < 20 || time > 62) bad.push('путь не 20–62 секунды');
  }
  for (let k = 0; k < S * S; k++) if (f.open[k] && !isFinite(f.dist[k])) return [...bad, 'впадина'];
  return bad;
}
