// Кто кому страшен и какое заклинание сейчас к месту. Чистая логика: ею пользуются подсказки, итог и боты.
import * as N from './numbers';
import { traits } from './face';
import { climateOf } from './waves';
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
  spark: { infantry: 0.45, pack: 0.65, armor: 0.35, flyer: 0.35, digger: 0.15, siege: 0.33, leech: 0.5, shaman: 0.75, warlord: 0.5, brood: 0.6, wyrm: 0.45, mole: 0.3 },
  flame: { infantry: 0.95, pack: 0.35, armor: 0.35, flyer: 0, digger: 0.15, siege: 0.25, leech: 0.75, shaman: 1.05, warlord: 0.3, brood: 0.4, wyrm: 0, mole: 0.2 },
  frost: { infantry: 0.7, pack: 1, armor: 0.5, flyer: 0.4, digger: 0.12, siege: 0.3, leech: 0.4, shaman: 0.4, warlord: 0.4, brood: 0.4, wyrm: 0.3, mole: 0.15 },
  ray: { infantry: 0.15, pack: 0.08, armor: 1, flyer: 0.1, digger: 0.17, siege: 0.8, leech: 0.5, shaman: 0.6, warlord: 1.2, brood: 1, wyrm: 1.1, mole: 0.6 },
  gale: { infantry: 0.1, pack: 0.15, armor: 0.25, flyer: 0.9, digger: 0.13, siege: 0.4, leech: 0.2, shaman: 0.35, warlord: 0.2, brood: 0.2, wyrm: 0.7, mole: 0.13 },
  depth: { infantry: 0.2, pack: 0.3, armor: 0.17, flyer: 0, digger: 1.6, siege: 0.14, leech: 0.14, shaman: 0.24, warlord: 0.15, brood: 0.15, wyrm: 0, mole: 1.2 },
};
/** Во сколько раз путь сильнее башни того же уровня без пути против каждого. Снято стендом node qa/paths.mjs. */
export const FIT_PATH: Record<TowerKind, Record<Path, Record<EnemyKind, number>>> = {
  spark: {
    a: { infantry: 1.25, pack: 1.45, armor: 1.25, flyer: 1.1, digger: 1.05, siege: 1.15, leech: 1.2, shaman: 1.45, warlord: 1.05, brood: 1.1, wyrm: 1, mole: 1 },
    b: { infantry: 1.05, pack: 0.9, armor: 1.75, flyer: 1, digger: 1.1, siege: 1.6, leech: 1.05, shaman: 1.2, warlord: 1.65, brood: 1.2, wyrm: 1.2, mole: 1.05 },
  },
  flame: {
    a: { infantry: 1.55, pack: 1.3, armor: 1.25, flyer: 1, digger: 1, siege: 1, leech: 1.3, shaman: 1.5, warlord: 1, brood: 1, wyrm: 1, mole: 1 },
    b: { infantry: 1.25, pack: 1.6, armor: 1.65, flyer: 1, digger: 1, siege: 1.45, leech: 1.15, shaman: 1.35, warlord: 1.05, brood: 1, wyrm: 1, mole: 1.05 },
  },
  frost: {
    a: { infantry: 1.25, pack: 1.4, armor: 1.3, flyer: 1.3, digger: 1, siege: 1.1, leech: 1.1, shaman: 1.05, warlord: 1.05, brood: 1.05, wyrm: 1.05, mole: 1 },
    b: { infantry: 1.4, pack: 1.45, armor: 1.4, flyer: 1.05, digger: 1, siege: 1.1, leech: 1.45, shaman: 1.55, warlord: 1, brood: 1, wyrm: 1, mole: 1.1 },
  },
  ray: {
    a: { infantry: 1.05, pack: 1, armor: 1.5, flyer: 1.05, digger: 1, siege: 1.3, leech: 1.2, shaman: 1.55, warlord: 1.2, brood: 1.65, wyrm: 0.85, mole: 1.1 },
    b: { infantry: 1, pack: 1, armor: 1.5, flyer: 1, digger: 1, siege: 1.55, leech: 1.15, shaman: 1.2, warlord: 1.2, brood: 1.25, wyrm: 1.3, mole: 1.25 },
  },
  gale: {
    a: { infantry: 1.15, pack: 1.25, armor: 1.25, flyer: 4.55, digger: 1, siege: 1.3, leech: 1.25, shaman: 1.35, warlord: 1, brood: 1, wyrm: 1, mole: 1 },
    b: { infantry: 1.25, pack: 1.2, armor: 1.15, flyer: 2.7, digger: 1, siege: 1.75, leech: 1.1, shaman: 1.15, warlord: 1, brood: 1, wyrm: 1.45, mole: 1 },
  },
  depth: {
    a: { infantry: 1.65, pack: 2.35, armor: 1.65, flyer: 1, digger: 1.25, siege: 1.2, leech: 1.2, shaman: 1.6, warlord: 1, brood: 1, wyrm: 1, mole: 1.15 },
    b: { infantry: 1.55, pack: 1.95, armor: 1.6, flyer: 1, digger: 1.8, siege: 1.2, leech: 1.15, shaman: 1.6, warlord: 1, brood: 1, wyrm: 1, mole: 1.7 },
  },
};
/** Какой путь дать башне: против тех, кто идёт, и тех, кто на этой карте ходит чаще. */
export function bestPath(sim: Sim, t: Pick<Tower, 'kind'>): Path {
  const w = threat(sim),
    sum = (p: Path) => ALL_KINDS.reduce((n, e) => n + w[e] * FIT[t.kind][e] * FIT_PATH[t.kind][p][e], 0);
  return sum('b') > sum('a') ? 'b' : 'a';
}
/** Насколько эта башня, со своим путём, хороша против врага. */
export const fitOf = (t: Pick<Tower, 'kind' | 'path'>, e: EnemyKind) => FIT[t.kind][e] * (t.path ? FIT_PATH[t.kind][t.path][e] : 1);
/** Забота о тех, кого в объявленной волне нет: all — доля, rare — редкого гостя считаем хотя бы таким. Один отряд без ответа роняет замок. */
export const CARE = { all: 0.25, rare: 1.2, home: 0.4 };
/** Кого ждём: объявленная волна и, вполсилы, все, кто на этой карте уже ходит или вот-вот появится. */
export function threat(sim: Sim): Record<EnemyKind, number> {
  const { next } = sim.state,
    want = sim.level.mission.enemyWeights,
    all = next.groups.reduce((n, g) => n + g.count * g.power * N.FOE[g.kind].cost, 0) || 1,
    w = Object.fromEntries(ALL_KINDS.map(k => [k, 0])) as Record<EnemyKind, number>;
  for (const k of ENEMY_KINDS) if (next.n + 2 >= N.SINCE[k]) w[k] = CARE.all * Math.max(CARE.rare, want[k]);
  // к вожаку готовятся за две волны
  for (const n of [next.n + 1, next.n + 2]) for (const k of sim.bosses(n)) w[k] += 0.4;
  for (const g of next.groups) w[g.kind] += (2 * g.count * g.power * N.FOE[g.kind].cost) / all;
  return w;
}
/** Цена вида на этой карте: стихия земли, погода и болото. */
function weigh(sim: Sim) {
  const air = climateOf(sim.level, sim.state),
    bog = traits(sim.level).face === 'swamp';
  return (t: TowerKind) => Math.pow(air.power[t], CARE.home) * (t === 'spark' ? Math.sqrt(air.spark) * (bog ? 1.2 : 1) : t === 'flame' ? air.fire * (bog ? 0.8 : 1) : 1);
}
/** Кто сейчас хуже всего прикрыт: угроза каждого, делённая на то, что против него уже стоит. */
function gaps(sim: Sim): number[] {
  const w = threat(sim),
    k = weigh(sim);
  return ALL_KINDS.map(e => w[e] / (0.7 + sim.state.towers.reduce((n, t) => n + ((1 + t.level) / 2) * fitOf(t, e) * k(t.kind), 0)));
}
/** Насколько полезно улучшить каждую башню: сильнее всего та, что закрывает прорехи. 0.5 — обычная польза. */
export function useOf(sim: Sim): (t: Pick<Tower, 'kind' | 'path'>) => number {
  const need = gaps(sim),
    all = need.reduce((a, b) => a + b, 0) || 1,
    k = weigh(sim);
  return t => (k(t.kind) * ALL_KINDS.reduce((n, e, i) => n + need[i] * fitOf(t, e), 0)) / all;
}
/** Какой башни не хватает: каждая закрывает то, с чем справляется, следующая такая же нужна меньше. taste — вкус игрока, 0 — не строит. */
export function lackKind(sim: Sim, taste?: Partial<Record<TowerKind, number>>): TowerKind {
  const { towers } = sim.state,
    k = weigh(sim),
    need = gaps(sim);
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
      sum += (Math.min(q.e.hp + q.e.ward, deal) / full) * (q.e.kind === 'siege' || q.e.trick > 0 ? 2 : q.e.kind === 'shaman' ? 1.5 : 1);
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
    wall = s.enemies.filter(e => e.prey === 'castle' && e.layer === 'ground' && e.act === 'hit'),
    lords = s.enemies.filter(e => e.omen > 0.3 && e.layer !== 'air' && e.hp > 0);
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
    // вожак в замахе: сбить с ног — сорвать приём
    for (const e of lords) if (gap(e, at.x, at.z) <= r) worth += 1.4;
    if (!best || worth > best.worth) best = { at: { x: at.x, z: at.z }, worth };
  };
  for (const e of [...dig, ...lords]) look(e);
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
  // Змей и Крот метят в башню: купол над ней примет приём на себя
  for (const e of s.enemies) {
    if (!e.mark || e.omen <= 0.1 || e.omen > 3 || (e.kind !== 'wyrm' && e.kind !== 'mole')) continue;
    const { x, z } = e.mark,
      t = s.towers.find(q => gap(q.cell, x - 0.5, z - 0.5) < 0.5),
      worth = t ? (t.level > 2 ? 1.4 : 0.8) : 0;
    if (!best || worth > best.worth) best = { at: { x, z }, worth };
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
