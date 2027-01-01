// One press: every beam goes where it is needed most. Pure: returns the turns, the caller issues them as `aim` commands.
import { fitOf, STRAIGHT } from './aid';
import { damageK, FOE, lift, REACHES, reach, TURN } from './numbers';
import { lines, roads, straight } from './roads';
import type { Sim, Tower } from './schema';
/** Cells beyond the range where a coming enemy already counts: the beam needs time to turn. */
const AHEAD = 1.8;
/** Worth of the second beam on one tower against the first. */
const SECOND = 0.5;
/** A beam already in place wins a near tie: turning costs TURN seconds of light. */
const STAY = 1.2;

export function rally(sim: Sim): { crystal: number; tower: number }[] {
  const { state: s, level: l } = sim,
    rangeOf = (t: Tower) => reach(t.kind, t.level, lift(l, l.layers.height[t.cell.z * l.size + t.cell.x]), t.path),
    gap = (t: Tower, p: { x: number; z: number }) => Math.hypot(p.x - t.cell.x - 0.5, p.z - t.cell.z - 0.5),
    now = s.roam?.since != null ? straight(l) : null,
    fight = (t: Tower) => {
      const r = rangeOf(t);
      let n = 0;
      for (const e of s.enemies) {
        const d = gap(t, e);
        if (e.hp <= 0 || d > r + AHEAD || !REACHES[t.kind].includes(e.layer)) continue;
        n += (d <= r ? 1 : 0.5) * Math.sqrt(e.hp + e.ward) * (e.layer === 'under' ? 1.5 : fitOf(t, e.kind));
      }
      return Math.min(n, 60);
    },
    wait = (t: Tower) => {
      const r = rangeOf(t);
      return s.next.groups.reduce((n, g) => {
        const way = now ? now[g.gate] : STRAIGHT[t.kind] ? lines(l)[g.gate] : roads(l)[g.gate].way;
        return n + way.reduce((a, p) => a + +(gap(t, p) <= r), 0) * g.count * FOE[g.kind].cost * g.power * fitOf(t, g.kind);
      }, 0);
    },
    heat = s.phase === 'wave' ? fight : wait,
    hot = s.towers
      .filter(t => t.numb <= 0 && sim.route(t.cell))
      .map(t => ({ id: t.id, v: heat(t) * damageK(t.level) * (1.25 - (0.25 * t.mana) / t.maxMana), has: 0, got: 0, want: 0 }))
      .filter(q => q.v > 0),
    at = new Map(hot.map(q => [q.id, q])),
    // a prism that feeds a fighting tower keeps its beam
    busy = new Set(s.relays.filter(r => r.feeds.some(f => at.has(f.tower))).map(r => r.id)),
    pool = s.crystals.filter(c => c.turning <= TURN && !(c.tower !== null && busy.has(c.tower)));
  for (const r of s.relays) if (busy.has(r.id)) for (const f of r.feeds) at.get(f.tower) && (at.get(f.tower)!.got = 1);
  for (const c of pool) if (c.tower !== null && at.has(c.tower)) at.get(c.tower)!.has++;
  for (let k = pool.length; k > 0; k--) {
    let best: (typeof hot)[number] | null = null,
      top = 0;
    for (const q of hot) {
      const n = q.got + q.want;
      if (n > 1) continue;
      const v = q.v * (n ? SECOND : 1) * (q.want < q.has ? STAY : 1);
      if (v > top) [top, best] = [v, q];
    }
    if (!best) break;
    best.want++;
  }
  const spare = pool
      .filter(c => {
        const q = c.tower === null ? undefined : at.get(c.tower);
        if (!q || q.want <= 0) return true;
        q.want--;
        return false;
      })
      .sort((a, b) => +(a.tower !== null) - +(b.tower !== null)),
    out: { crystal: number; tower: number }[] = [];
  for (const q of hot.sort((a, b) => b.v - a.v)) for (; q.want > 0 && spare.length; q.want--) out.push({ crystal: spare.shift()!.id, tower: q.id });
  return out;
}
