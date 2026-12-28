// Черновые правила, чтобы остальным было на что смотреть (владелец — геймдизайнер, заменит целиком).
import { STEP, type Command, type Enemy, type EnemyKind, type Level, type Sim, type SimEvent, type State, type TowerKind } from './schema';
export { makeLevel } from './level';
const NAMES: Record<TowerKind, string> = { spark: 'Искра', flame: 'Пламя', frost: 'Стужа' };
export function createSim(level: Level, saved?: State): Sim {
  const s: State = saved ?? {
    v: 1, tick: 0, time: 0, rng: level.seed, phase: 'calm', calm: null, wave: 0, points: 300, score: 0,
    castle: { hp: 100, maxHp: 100 }, source: { level: 1, rate: 10 }, store: { mana: 20, max: 40 },
    crystals: [0, 1, 2].map(id => ({ id, tower: null, turning: 0, flow: 0 })),
    towers: [], enemies: [], fires: [], queue: [],
    next: { n: 1, groups: [{ kind: 'infantry', count: 6, gate: 0, power: 1 }] },
    stats: { kills: { infantry: 0, pack: 0, armor: 0 }, built: 0, lost: 0, aims: 0, manaSpent: 0, breach: { n: 0, e: 0, s: 0, w: 0 }, reports: [] },
    nextId: 1,
  };
  let ev: SimEvent[] = [], pend: SimEvent[] = [];
  const c = level.castle;
  const sim: Sim = {
    level, state: s, beam: 4,
    step() {
      ev = pend; pend = [];
      s.tick++; s.time += STEP;
      for (const e of s.enemies) {
        const dx = c.x + 0.5 - e.x, dz = c.z + 0.5 - e.z, d = Math.hypot(dx, dz);
        e.dir = Math.atan2(dx, dz);
        if (d > 3.4) { e.x += (dx / d) * STEP * 0.8; e.z += (dz / d) * STEP * 0.8; e.act = 'walk'; }
        else { e.act = 'hit'; e.prey = 'castle'; }
      }
      for (const t of s.towers) {
        t.reload -= STEP;
        const e = s.enemies.find(e => Math.hypot(e.x - t.cell.x, e.z - t.cell.z) < 6);
        if (!e || t.reload > 0) continue;
        t.reload = 0.8;
        const near = s.enemies.filter(q => Math.hypot(q.x - e.x, q.z - e.z) < 2).slice(0, 4);
        ev.push({ e: 'shot', tower: t.id, kind: t.kind, level: t.level, boost: 0, hits: near.map(q => q.id), at: { x: e.x, z: e.z }, r: 1.4 });
        for (const q of near) {
          q.hp -= 0.4;
          if (t.kind === 'frost') q.chill = 2;
          if (q.hp <= 0) { s.enemies.splice(s.enemies.indexOf(q), 1); s.points += 5; s.score += 5; ev.push({ e: 'death', enemy: q.id, kind: q.kind, x: q.x, z: q.z, dir: q.dir, power: 1, by: t.kind, points: 5 }); }
        }
      }
      return ev;
    },
    act(k: Command) {
      const ok = sim.can(k);
      if (!ok.ok) return ok;
      if (k.do === 'build') {
        const id = s.nextId++, free = s.crystals.find(q => q.tower === null);
        s.points -= sim.price(k);
        s.towers.push({ id, kind: k.kind, cell: k.cell, hill: level.layers.build[k.cell.z * level.size + k.cell.x] === 2, level: 1, hp: 50, maxHp: 50, mana: 6, maxMana: 12, reload: 0, boost: 0, hungry: false, spent: 60, kills: 0 });
        pend.push({ e: 'built', tower: id });
        if (free) { free.tower = id; free.flow = 3; pend.push({ e: 'aimed', crystal: free.id, tower: id, auto: true }); }
        return { ok: true, id };
      }
      if (k.do === 'aim') { s.crystals[k.crystal].tower = k.tower; s.crystals[k.crystal].flow = 3; pend.push({ e: 'aimed', crystal: k.crystal, tower: k.tower, auto: false }); }
      if (k.do === 'wave') { s.phase = 'wave'; s.wave++; crowd(s, level, 30); pend.push({ e: 'wave', n: s.wave }); }
      return { ok: true };
    },
    drain() { const p = pend; pend = []; return p; },
    can(k) {
      if (k.do === 'build') {
        if (!level.layers.build[k.cell.z * level.size + k.cell.x]) return { ok: false, why: 'Здесь строить нельзя' };
        if (s.towers.some(t => t.cell.x === k.cell.x && t.cell.z === k.cell.z)) return { ok: false, why: 'Место занято' };
        if (s.points < 60) return { ok: false, why: 'Не хватает очков' };
      }
      return { ok: true };
    },
    price: () => 60,
    info: (kind, lv = 1, h = 0) => ({ name: NAMES[kind], about: '', good: '', bad: '', cost: 60, range: 5 + h * 0.6, damage: 1, rate: 1, drain: 3 }),
    sourceRate: l => 8 + 2 * l,
    snapshot: () => structuredClone(s),
  };
  return sim;
}
/** Толпа для проб и снимков: n врагов вокруг замка. */
export function crowd(s: State, level: Level, n: number, r0 = 6, r1 = 17) {
  const kinds: EnemyKind[] = ['infantry', 'pack', 'armor'];
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996, r = r0 + ((i * 0.618) % 1) * (r1 - r0),
      e: Enemy = { id: s.nextId++, kind: kinds[i % 3], x: level.castle.x + 0.5 + Math.cos(a) * r, z: level.castle.z + 0.5 + Math.sin(a) * r, dir: 0, hp: 1, maxHp: 1, power: 1, chill: 0, burn: 0, act: 'walk', prey: null, reload: 0 };
    if (!level.layers.height[Math.floor(e.z) * level.size + Math.floor(e.x)]) s.enemies.push(e);
  }
}
