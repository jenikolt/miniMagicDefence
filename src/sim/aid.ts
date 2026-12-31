// Кто кому страшен и какое заклинание сейчас к месту. Чистая логика: ею пользуются подсказки, итог и боты.
import * as N from './numbers';
import { traits } from './face';
import {
  ALL_KINDS,
  ENEMY_KINDS,
  SPELL_KINDS,
  TOWER_KINDS,
  type Command,
  type Enemy,
  type EnemyKind,
  type Path,
  type Sim,
  type Tower,
  type SpellKind,
  type TowerKind,
} from './schema';

/** Насколько башня хороша против врага: 1 — обычная работа. Снято замером node qa/answers.mjs --matrix; Искре чуть меньше: её и без того строят с запасом. */
export const FIT: Record<TowerKind, Record<EnemyKind, number>> = {
  spark: { infantry: 0.55, pack: 0.85, armor: 0.36, flyer: 0.5, digger: 0.15, siege: 0.32, leech: 0.55, shaman: 0.85, warlord: 0.4, brood: 0.7, wyrm: 0.5, mole: 0.2 },
  flame: { infantry: 1.25, pack: 0.45, armor: 0.32, flyer: 0, digger: 0.18, siege: 0.2, leech: 1.1, shaman: 1.5, warlord: 0.4, brood: 0.8, wyrm: 0, mole: 0.2 },
  frost: { infantry: 0.7, pack: 0.9, armor: 0.5, flyer: 0.4, digger: 0.12, siege: 0.3, leech: 0.4, shaman: 0.4, warlord: 0.7, brood: 0.6, wyrm: 0.4, mole: 0.15 },
  ray: { infantry: 0.38, pack: 0.25, armor: 1.15, flyer: 0.37, digger: 0.17, siege: 0.93, leech: 0.55, shaman: 0.7, warlord: 1.3, brood: 1, wyrm: 1, mole: 0.4 },
  gale: { infantry: 0.3, pack: 0.36, armor: 0.25, flyer: 1, digger: 0.13, siege: 0.45, leech: 0.2, shaman: 0.37, warlord: 0.2, brood: 0.3, wyrm: 1.2, mole: 0.13 },
  depth: { infantry: 0.2, pack: 0.3, armor: 0.17, flyer: 0, digger: 1.6, siege: 0.14, leech: 0.14, shaman: 0.24, warlord: 0.15, brood: 0.2, wyrm: 0, mole: 1.4 },
};
/** Во сколько раз путь лучше или хуже обычной башни третьего уровня против каждого. Прикидка, снимается замером пар. */
const like = (all: number, o: Partial<Record<EnemyKind, number>>) => Object.fromEntries(ALL_KINDS.map(k => [k, o[k] ?? all])) as Record<EnemyKind, number>;
export const FIT_PATH: Record<TowerKind, Record<Path, Record<EnemyKind, number>>> = {
  spark: { a: like(1.35, { armor: 1, siege: 1, warlord: 1 }), b: like(1, { pack: 0.6, infantry: 0.7, flyer: 0.8, armor: 3, siege: 3, warlord: 2.4, brood: 1.6, wyrm: 1.6, mole: 1.8 }) },
  flame: { a: like(1.4, {}), b: like(1.1, { armor: 2.2, siege: 2.2, warlord: 2, pack: 1.5, brood: 1.5 }) },
  frost: { a: like(1.3, {}), b: like(1.2, { armor: 1.5, siege: 1.4, warlord: 1.4 }) },
  ray: { a: like(1.5, { armor: 1.2, siege: 1, warlord: 0.8, brood: 0.9, wyrm: 0.8, mole: 0.8 }), b: like(0.8, { armor: 1.5, siege: 1.8, warlord: 2, brood: 1.8, wyrm: 1.8, mole: 1.8 }) },
  gale: { a: like(1.6, {}), b: like(1.2, { flyer: 1.6, wyrm: 1.5, armor: 1.5 }) },
  depth: { a: like(2.6, { digger: 1, mole: 1 }), b: like(1, { digger: 1.5, mole: 1.4 }) },
};
/** Какой путь дать башне: против тех, кто идёт, и тех, кто на этой карте ходит чаще. */
export function bestPath(sim: Sim, t: Pick<Tower, 'kind'>): Path {
  const w = threat(sim),
    sum = (p: Path) => ALL_KINDS.reduce((n, e) => n + w[e] * FIT[t.kind][e] * FIT_PATH[t.kind][p][e], 0);
  return sum('b') > sum('a') ? 'b' : 'a';
}
/** Насколько эта башня, со своим путём, хороша против врага. */
export const fitOf = (t: Pick<Tower, 'kind' | 'path'>, e: EnemyKind) => FIT[t.kind][e] * (t.path ? FIT_PATH[t.kind][t.path][e] : 1);
/** Кого ждём: объявленная волна и, вполсилы, все, кто на этой карте уже ходит или вот-вот появится. */
export function threat(sim: Sim): Record<EnemyKind, number> {
  const { next } = sim.state,
    want = sim.level.mission.enemyWeights,
    all = next.groups.reduce((n, g) => n + g.count * g.power * N.FOE[g.kind].cost, 0) || 1,
    w = Object.fromEntries(ALL_KINDS.map(k => [k, 0])) as Record<EnemyKind, number>;
  for (const k of ENEMY_KINDS) if (next.n + 2 >= N.SINCE[k]) w[k] = 0.25 * want[k];
  // к вожаку готовятся за две волны
  for (const n of [next.n + 1, next.n + 2]) for (const k of sim.bosses(n)) w[k] += 0.4;
  for (const g of next.groups) w[g.kind] += (2 * g.count * g.power * N.FOE[g.kind].cost) / all;
  return w;
}
/** Какой башни не хватает: каждая закрывает то, с чем справляется, следующая такая же нужна меньше. taste — вкус игрока, 0 — не строит. */
export function lackKind(sim: Sim, taste?: Partial<Record<TowerKind, number>>): TowerKind {
  const w = threat(sim),
    { towers } = sim.state,
    air = N.climate(sim.level),
    bog = traits(sim.level).face === 'swamp',
    // погода и болото меняют цену Искры и Пламени
    k = (t: TowerKind) => air.power[t] * (t === 'spark' ? Math.sqrt(air.spark) * (bog ? 1.2 : 1) : t === 'flame' ? air.fire * (bog ? 0.8 : 1) : 1),
    have = (e: EnemyKind) => 0.7 + towers.reduce((n, t) => n + ((1 + t.level) / 2) * fitOf(t, e) * k(t.kind), 0),
    need = ALL_KINDS.map(e => w[e] / have(e));
  let best: TowerKind = 'spark',
    top = -1;
  for (const kind of TOWER_KINDS) {
    const like = taste ? (taste[kind] ?? 0) : 1;
    if (!like) continue;
    const mine = towers.filter(t => t.kind === kind).length,
      v =
        (like * k(kind) * ALL_KINDS.reduce((n, e, i) => n + need[i] * FIT[kind][e], 0)) /
        (1 + (0.9 * mine) / (towers.length + 2)) /
        Math.sqrt(N.KIND[kind].cost / 60);
    if (v > top) {
      top = v;
      best = kind;
    }
  }
  return best;
}
/** Летят и роют напрямик, остальные идут дорогой. */
export const STRAIGHT: Record<TowerKind, boolean> = { spark: false, flame: false, frost: false, ray: false, gale: true, depth: true };

/** Заклинанию нужны только партия и карта: урок зовёт его без правил. */
type View = Pick<Sim, 'state' | 'level'>;
export interface Aid {
  spell: SpellKind;
  command: Command;
  at: { x: number; z: number };
  /** 1 — мана потрачена с толком, 2 — спасение. */
  worth: number;
}
const gap = (e: { x: number; z: number }, x: number, z: number) => Math.hypot(e.x - x, e.z - z);

function meteor(sim: View): Omit<Aid, 'spell' | 'command'> | null {
  const { state: s, level: l } = sim,
    { r } = N.SPELL.meteor,
    full = N.meteorDamage(s.source.level),
    foes = s.enemies.filter(e => e.hp > 0 && e.layer !== 'under'),
    // где будет враг, когда метеор упадёт
    ahead = (e: Enemy) => {
      const d = e.act === 'walk' && e.down <= 0 ? N.FOE[e.kind].speed * (e.chill > 0 ? N.FROST.slow : 1) * N.METEOR.fly * 0.9 : 0;
      return { e, x: e.x + Math.sin(e.dir) * d, z: e.z + Math.cos(e.dir) * d };
    },
    spots = foes.map(ahead),
    every = Math.max(1, Math.floor(spots.length / 24));
  let best: Omit<Aid, 'spell' | 'command'> | null = null;
  for (let i = 0; i < spots.length; i += every) {
    const at = spots[i],
      close = Math.max(0, 1 - Math.max(0, gap(at, l.castle.x + 0.5, l.castle.z + 0.5) - 5) / 14);
    let sum = 0;
    for (const q of spots) {
      const d = gap(q, at.x, at.z);
      if (d > r) continue;
      const deal = full * (1 - (0.4 * d) / r);
      sum += (Math.min(q.e.hp + q.e.ward, deal) / full) * (q.e.kind === 'siege' ? 2 : q.e.kind === 'shaman' ? 1.5 : 1);
    }
    const worth = (sum / 4) * (0.6 + 0.6 * close);
    if (!best || worth > best.worth) best = { at: { x: at.x, z: at.z }, worth };
  }
  return best;
}
function quake(sim: View): Omit<Aid, 'spell' | 'command'> | null {
  const { state: s } = sim,
    { r } = N.SPELL.quake,
    dig = s.enemies.filter(e => e.layer === 'under'),
    wall = s.enemies.filter(e => e.prey === 'castle' && e.layer === 'ground' && e.act === 'hit');
  let best: Omit<Aid, 'spell' | 'command'> | null = null;
  const look = (at: { x: number; z: number }) => {
    let worth = 0;
    for (const e of dig)
      if (gap(e, at.x, at.z) <= r) {
        // выбросить туда, где башни достанут
        const seen = s.towers.some(t => t.kind !== 'depth' && gap(e, t.cell.x + 0.5, t.cell.z + 0.5) < N.reach(t.kind, t.level, 1, t.path));
        worth += seen ? 0.36 : 0.12;
      }
    for (const e of wall) if (gap(e, at.x, at.z) <= r) worth += 0.06;
    if (!best || worth > best.worth) best = { at: { x: at.x, z: at.z }, worth };
  };
  for (const e of dig) look(e);
  if (wall.length > 5) look(wall[wall.length >> 1]);
  return best;
}
function dome(sim: View): Omit<Aid, 'spell' | 'command'> | null {
  const { state: s, level: l } = sim,
    { r } = N.SPELL.dome,
    hits = s.enemies.filter(e => e.act === 'hit' && e.prey !== null && e.prey !== 'beam'),
    dps = (e: Enemy) => (N.FOE[e.kind].hit * Math.pow(e.power, e.prey === 'castle' ? 0.5 : 0.9)) / N.FOE[e.kind].every;
  let best: Omit<Aid, 'spell' | 'command'> | null = null;
  const by = new Map<number, number>();
  for (const e of hits) if (typeof e.prey === 'number') by.set(e.prey, (by.get(e.prey) ?? 0) + dps(e));
  for (const [id, d] of by) {
    const p = s.towers.find(t => t.id === id) ?? s.relays.find(t => t.id === id);
    if (!p || p.hp > d * N.DOME.left * 1.2) continue;
    // башню стоит спасать тем больше, чем больше в неё вложено
    const worth = p.spent / 160;
    if (!best || worth > best.worth) best = { at: { x: p.cell.x + 0.5, z: p.cell.z + 0.5 }, worth };
  }
  const wall = hits.filter(e => e.prey === 'castle');
  for (let i = 0; i < wall.length; i += Math.max(1, wall.length >> 3)) {
    // у осадного купол нужен там, куда падает снаряд
    const spot = (e: Enemy) =>
        e.kind === 'siege' ? { x: l.castle.x + 0.5 + (e.x - l.castle.x) * 0.25, z: l.castle.z + 0.5 + (e.z - l.castle.z) * 0.25 } : e,
      at = spot(wall[i]);
    let d = 0;
    for (const e of wall) if (gap(spot(e), at.x, at.z) <= r) d += dps(e);
    const worth = (d * N.DOME.left) / Math.max(12, s.castle.hp * 0.45);
    if (!best || worth > best.worth) best = { at: { x: at.x, z: at.z }, worth };
  }
  return best;
}
function tide(sim: View): Omit<Aid, 'spell' | 'command'> | null {
  const { state: s, level: l } = sim;
  let busy = 0;
  for (const c of s.crystals) {
    const t = c.tower !== null && c.turning <= 0 ? s.towers.find(q => q.id === c.tower) : null;
    if (!t || t.mana > t.maxMana * 0.7) continue;
    const r = N.reach(t.kind, t.level, 1, t.path);
    let n = 0;
    for (const e of s.enemies)
      if (N.REACHES[t.kind].includes(e.layer) && gap(e, t.cell.x + 0.5, t.cell.z + 0.5) < r) n += N.FOE[e.kind].cost;
    if (n > 3) busy++;
  }
  return { at: { x: l.castle.x + 0.5, z: l.castle.z + 0.5 }, worth: (busy / s.crystals.length) * 1.7 };
}
const LOOK = { meteor, quake, dome, tide };
/** Самое полезное заклинание, на которое сейчас хватает маны; null — берегите хранилище. only — из каких выбирать. */
export function bestCast(sim: View, least = 1, only: readonly SpellKind[] = SPELL_KINDS): Aid | null {
  if (sim.state.phase !== 'wave' || sim.state.store.mana < N.CHEAP) return null;
  let best: Aid | null = null;
  for (const spell of only) {
    if (sim.state.cool[spell] > 0 || sim.state.store.mana < N.SPELL[spell].cost) continue;
    const a = LOOK[spell](sim);
    if (!a || a.worth < (best?.worth ?? least)) continue;
    best = { ...a, spell, command: spell === 'tide' ? { do: 'cast', spell } : { do: 'cast', spell, at: a.at } };
  }
  return best;
}
