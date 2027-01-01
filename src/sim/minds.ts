// Нравы особых врагов: летун, землекоп, осадный, пожиратель маны, шаман. Пехоту, стаю и латников ведёт Battle.foes.
import * as N from './numbers';
import { CASTLE, STEP, type Cell, type Enemy, type Relay, type SimEvent, type Tower } from './schema';
import type { Battle } from './battle';
import { under } from './roam';
const WALL = CASTLE / 2;
type Post = Tower | Relay;
const near = (e: Enemy, c: Cell) => Math.hypot(c.x + 0.5 - e.x, c.z + 0.5 - e.z);
/** Ближайшая постройка не дальше r. */
function closest(b: Battle, e: Enemy, r: number, ok: (p: Post) => boolean = () => true): Post | null {
  let best: Post | null = null;
  for (const p of b.posts.values()) {
    const d = near(e, p.cell);
    if (d < r && ok(p)) {
      r = d;
      best = p;
    }
  }
  return best;
}

/** Летун: прямо к замку поверх всего; часть сворачивает к башням по дороге. */
export function fly(b: Battle, e: Enemy, ev: SimEvent[]) {
  const c = b.mid,
    f = N.FOE[e.kind],
    wyrm = e.kind === 'wyrm';
  if (typeof e.prey === 'number' && !b.posts.has(e.prey)) e.prey = null;
  if (e.prey === null && (wyrm || N.own(e.id * 5) < N.FLYER.hunts)) e.prey = closest(b, e, N.FLYER.near)?.id ?? null;
  const post = typeof e.prey === 'number' ? b.posts.get(e.prey)! : null,
    // у каждого своё место в воздухе вокруг цели
    a = N.own(e.id) * Math.PI * 2,
    ring = post ? 0.5 : 1.4,
    x = (post ? post.cell.x + 0.5 : c.x) + Math.cos(a) * ring,
    z = (post ? post.cell.z + 0.5 : c.z) + Math.sin(a) * ring,
    dx = x - e.x,
    dz = z - e.z,
    d = Math.hypot(dx, dz),
    v = f.speed * (e.chill > 0 ? N.FROST.slow : e.rage > 0 ? N.RAGE.speed : 1) * STEP;
  // за летящим замком летун идёт следом и не прекращает бить
  const hangs = b.up && !post && e.act === 'hit' && d < 1.6;
  if (hangs) {
    e.x += (dx / (d || 1)) * Math.min(v, d);
    e.z += (dz / (d || 1)) * Math.min(v, d);
  } else if (d > 0.25) {
    e.act = 'walk';
    b.turn(e, dx, dz);
    e.x += (dx / d) * Math.min(v, d);
    e.z += (dz / d) * Math.min(v, d);
    return;
  }
  if (!post) e.prey = 'castle';
  b.strike(e, ev);
}

/** Куда выходит землекоп: к башне у своей дороги, прежде всего на холме, иначе к стене. */
function target(b: Battle, e: Enemy): Cell {
  const { level, burrow } = b,
    c = level.castle,
    straight = Math.hypot(c.x - e.x, c.z - e.z);
  let best: Cell | null = null,
    // к летящему замку землекоп не достаёт: его дело — башни, хоть на другом краю
    low = b.up ? Infinity : 7;
  for (const p of b.posts.values()) {
    // крюк до башни против прямой дороги к замку
    const extra = near(e, p.cell) + Math.hypot(p.cell.x - c.x, p.cell.z - c.z) - straight - (p.hill ? 3 : 0) + N.own(e.id * 11) * 4;
    if (extra >= low) continue;
    for (const [dx, dz] of [
      [0, 1],
      [1, 0],
      [0, -1],
      [-1, 0],
      [1, 1],
      [-1, -1],
      [1, -1],
      [-1, 1],
    ]) {
      const q = { x: p.cell.x + dx, z: p.cell.z + dz };
      if (!burrow.leads(q, e.x, e.z) || level.layers.ground[q.z * level.size + q.x] === 2) continue;
      low = extra;
      best = q;
      break;
    }
  }
  if (best) return best;
  if (b.up) return under(b);
  // место у стены с той стороны, откуда идёт
  const R = (CASTLE >> 1) + 1,
    a = Math.atan2(e.z - c.z, e.x - c.x) + (N.own(e.id * 3) - 0.5) * 0.7,
    k = R / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
  return { x: c.x + Math.round(Math.cos(a) * k), z: c.z + Math.round(Math.sin(a) * k) };
}
export function surface(b: Battle, e: Enemy, forced: boolean, ev: SimEvent[]) {
  e.layer = 'ground';
  e.goal = null;
  e.rise = 0;
  e.prey = null;
  e.act = 'walk';
  // вышел у башни — её и бьёт
  if (!forced) e.prey = closest(b, e, 2.2)?.id ?? null;
  ev.push({ e: 'surface', enemy: e.id, x: e.x, z: e.z, forced });
}
export function dig(b: Battle, e: Enemy, ev: SimEvent[]) {
  const S = b.level.size;
  if (!e.goal) e.goal = target(b, e);
  if (e.rise > 0) {
    if ((e.rise -= STEP) <= 0) surface(b, e, false, ev);
    return;
  }
  const n = b.burrow.next(e.goal, e.x, e.z),
    to = n < 0 ? e.goal : { x: n % S, z: (n / S) | 0 },
    dx = to.x + 0.5 - e.x,
    dz = to.z + 0.5 - e.z,
    d = Math.hypot(dx, dz);
  if (n < 0 && d < 0.35) {
    e.rise = N.DIGGER.rise;
    return;
  }
  const v = Math.min(d, N.FOE[e.kind].speed * STEP);
  b.turn(e, dx, dz);
  e.x += (dx / (d || 1)) * v;
  e.z += (dz / (d || 1)) * v;
}
/** Землекоп на поверхности, которому некого бить и некуда идти: с холма — снова под землю. */
export function sink(b: Battle, e: Enemy, ev: SimEvent[]) {
  if (e.prey !== null || (b.field.stand(e.x, e.z) && !(b.up && b.posts.size))) return false;
  e.layer = 'under';
  e.goal = null;
  ev.push({ e: 'burrow', enemy: e.id, x: e.x, z: e.z });
  return true;
}

/** Осадный: встаёт поодаль и бьёт башни, до которых пехоте не добраться; нет башен рядом — стену. */
export function aimSiege(b: Battle, e: Enemy) {
  const c = b.mid,
    r = N.SIEGE.range;
  if (typeof e.prey === 'number' && (!b.posts.has(e.prey) || near(e, b.posts.get(e.prey)!.cell) > r + 1)) e.prey = null;
  // затянувшаяся осада кончается: через две с половиной минуты боя башни его больше не держат
  const late = (b.s.stats.reports.at(-1)?.seconds ?? 0) > N.SIEGE.patience;
  if (late && e.prey !== 'castle') e.prey = null;
  if (e.prey === null && !late) e.prey = (closest(b, e, r, p => p.hill) ?? closest(b, e, r))?.id ?? null;
  const d = Math.hypot(c.x - e.x, c.z - e.z);
  // замок улетел из радиуса — идёт за ним
  if (b.up && e.prey === 'castle' && d > r) e.prey = null;
  // у каждого своё место в кольце вокруг летящего замка
  if (e.prey === null && d < (b.up ? r - 0.3 - N.own(e.id * 5) * N.SPEAR.stand : r - 1)) e.prey = 'castle';
}
export function lob(b: Battle, e: Enemy, amount: number, ev: SimEvent[]) {
  const { s, mid } = b,
    p = typeof e.prey === 'number' ? b.posts.get(e.prey) : null,
    time = e.kind === 'siege' ? N.SIEGE.fly : N.SPEAR.fly,
    // в летящий замок целят по самому замку, в стоящий — по ближней стене
    near = b.up ? 0.1 : 0.25,
    id = s.nextId++;
  s.lobs.push({
    id,
    x0: e.x,
    z0: e.z,
    x: p ? p.cell.x + 0.5 : mid.x + (e.x - (mid.x - 0.5)) * near,
    z: p ? p.cell.z + 0.5 : mid.z + (e.z - (mid.z - 0.5)) * near,
    time,
    left: time,
    thrown: e.kind,
    prey: e.prey as number | 'castle',
    amount,
    enemy: e.id,
  });
  ev.push({ e: 'lob', enemy: e.id, lob: id });
}

/** Ближайшая точка луча не дальше r: ломаная от замка через призмы к цели. */
function beamNear(b: Battle, e: Enemy, r: number) {
  const m = b.level.castle;
  let best: { crystal: number; x: number; z: number; d: number } | null = null;
  for (const k of b.s.crystals) {
    // присосавшийся держится своего луча, даже если выпил его почти досуха
    if (k.tower === null || k.turning > 0 || (k.flow < 0.3 && !(e.prey === 'beam' && e.beam === k.id))) continue;
    let a: Cell = m;
    for (const id of [...k.via, k.tower]) {
      const p = b.posts.get(id);
      if (!p) break;
      const dx = p.cell.x - a.x,
        dz = p.cell.z - a.z,
        t = Math.max(0, Math.min(1, ((e.x - 0.5 - a.x) * dx + (e.z - 0.5 - a.z) * dz) / (dx * dx + dz * dz || 1))),
        x = a.x + 0.5 + dx * t,
        z = a.z + 0.5 + dz * t,
        d = Math.hypot(x - e.x, z - e.z);
      if (d < r) {
        r = d;
        best = { crystal: k.id, x, z, d };
      }
      a = p.cell;
    }
  }
  return best;
}
/** Пожиратель: чует луч, подходит и пьёт, пока не насытится. true — занят лучом, дальше его вести не надо. */
export function leech(b: Battle, e: Enemy, ev: SimEvent[]) {
  if (e.fed >= N.LEECH.full) return false;
  const q = beamNear(b, e, e.prey === 'beam' ? 1.1 : N.LEECH.senses);
  if (!q) {
    if (e.prey === 'beam') e.prey = e.beam = null;
    return false;
  }
  if (q.d < 0.8) {
    if (e.prey !== 'beam' || e.beam !== q.crystal) ev.push({ e: 'drink', enemy: e.id, crystal: q.crystal });
    e.prey = 'beam';
    e.beam = q.crystal;
    e.act = 'hit';
    b.turn(e, q.x - e.x, q.z - e.z);
    // сколько выпито, считает Battle.mana
    if ((e.fed += N.LEECH.drink * STEP) >= N.LEECH.full) {
      e.prey = e.beam = null;
      ev.push({ e: 'sated', enemy: e.id });
    }
    return true;
  }
  const v = (b.speed(e) * STEP) / q.d,
    x = e.x + (q.x - e.x) * v,
    z = e.z + (q.z - e.z) * v;
  if (!b.field.stand(x, z)) return false;
  e.act = 'walk';
  b.turn(e, q.x - e.x, q.z - e.z);
  e.x = x;
  e.z = z;
  return true;
}

/** Шаман: раз в несколько секунд закрывает щитом соседей. Часы — его собственный id, лишнего состояния не нужно. */
export function ward(b: Battle, e: Enemy, ev: SimEvent[]) {
  const every = Math.round(N.SHAMAN.every / STEP);
  if ((b.s.tick + e.id * 37) % every) return;
  const hits: number[] = [];
  for (const q of b.s.enemies) {
    if (q === e || q.hp <= 0 || q.layer === 'under' || q.ward > 0 || Math.hypot(q.x - e.x, q.z - e.z) > N.SHAMAN.r) continue;
    q.ward = q.maxHp * N.SHAMAN.part;
    hits.push(q.id);
    if (hits.length >= N.SHAMAN.many) break;
  }
  if (hits.length) ev.push({ e: 'shield', enemy: e.id, hits });
}
/** Дошёл ли до стены. */
export const atWall = (b: Battle, e: Enemy) => {
  const c = b.level.castle;
  return Math.max(Math.abs(e.x - c.x - 0.5), Math.abs(e.z - c.z - 0.5)) <= WALL + 0.5 + N.own(e.id) * 0.8;
};
