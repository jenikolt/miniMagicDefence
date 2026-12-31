// Вожаки: один сильный враг со своим приёмом на каждой десятой волне. Приём всегда виден заранее: omen — замах, mark — место.
import * as N from './numbers';
import { traits } from './face';
import { plainFoe } from './migrate';
import { BOSS_KINDS, STEP, type BossKind, type Enemy, type EnemyKind, type Level, type SimEvent, type Tower } from './schema';
import type { Battle } from './battle';

export const isBoss = (k: EnemyKind): k is BossKind => (BOSS_KINDS as readonly string[]).includes(k);
/** Кто хозяин долины: решают земля и нрав карты, поэтому и у сохранённых карт он есть. */
export function host(l: Level): BossKind {
  const m = l.mission.modifiers,
    face = traits(l).face;
  if (m.includes('iron')) return 'warlord';
  if (m.includes('swarm')) return 'brood';
  return face === 'crags' || face === 'lakes' ? 'wyrm' : face === 'river' ? 'mole' : face === 'swamp' ? 'brood' : BOSS_KINDS[l.seed % 4];
}
/** Вожаки волны n: на 10-й и 20-й — хозяин долины, с 30-й он приводит второго, каждый раз другого. */
export function bossesOf(l: Level, n: number): BossKind[] {
  if (n < N.BOSS.every || n % N.BOSS.every) return [];
  const turn = n / N.BOSS.every - 1,
    first = BOSS_KINDS.indexOf(host(l)),
    step = l.seed & 1 ? 1 : 3,
    at = (i: number) => BOSS_KINDS[(first + i * step) % 4];
  if (N.BOSS.stay) return turn < N.BOSS.pair ? [at(0)] : [at(0), at(1 + ((turn - N.BOSS.pair) % 3))];
  return turn < N.BOSS.pair ? [at(turn)] : [at(turn), at(turn + 1)];
}
const gap = (a: { x: number; z: number }, x: number, z: number) => Math.hypot(a.x - x, a.z - z);

/** Ход приёма. true — вожак стоит в замахе, вести его дальше не надо. */
export function trick(b: Battle, e: Enemy, ev: SimEvent[]): boolean {
  const T = N.TRICK[e.kind as BossKind];
  if (e.omen > 0) {
    if ((e.omen = Math.max(0, e.omen - STEP)) > 0) return T.stands;
    strikeTrick(b, e, ev);
    e.trick = T.every;
    e.mark = null;
    return false;
  }
  if ((e.trick = Math.max(0, e.trick - STEP * (e.chill > 0 ? N.TRICK.cold : 1))) > 0) return false;
  const at = aim(b, e);
  if (!at) {
    e.trick = 1;
    return false;
  }
  e.mark = { x: at.x, z: at.z, r: T.r };
  e.omen = T.omen;
  ev.push({ e: 'trick', enemy: e.id, kind: e.kind as BossKind, stage: 'omen', at: { x: at.x, z: at.z }, r: T.r, hits: [], tower: at.tower });
  return T.stands;
}
/** Сбили с ног: замах сорван, готовится заново, но быстрее. */
export function balk(e: Enemy, ev: SimEvent[]) {
  const kind = e.kind as BossKind,
    at = e.mark ?? { x: e.x, z: e.z, r: 0 };
  ev.push({ e: 'trick', enemy: e.id, kind, stage: 'broken', at: { x: at.x, z: at.z }, r: at.r, hits: [], tower: null });
  e.omen = 0;
  e.mark = null;
  e.trick = N.TRICK[kind].every * 0.6;
}
/** Куда придётся приём; null — пока незачем. */
function aim(b: Battle, e: Enemy): { x: number; z: number; tower: number | null } | null {
  const { s } = b,
    T = N.TRICK[e.kind as BossKind],
    here = { x: e.x, z: e.z, tower: null };
  switch (e.kind) {
    case 'warlord':
      return s.enemies.filter(q => q !== e && q.hp > 0 && q.layer === 'ground' && q.rage <= 0 && gap(q, e.x, e.z) < T.r).length > 2 ? here : null;
    case 'brood':
      return s.enemies.length < N.MAX_FOES - 20 && b.field.stand(e.x, e.z) ? here : null;
    default: {
      // Змей гасит самую сытую башню рядом, Крот проваливает самую сильную
      let best: Tower | null = null,
        top = 0;
      for (const t of s.towers) {
        if (t.numb > 0 || gap(e, t.cell.x + 0.5, t.cell.z + 0.5) > T.reach) continue;
        const v = e.kind === 'wyrm' ? 1 + t.mana / t.maxMana + s.crystals.reduce((n, c) => n + (c.tower === t.id && c.turning <= 0 ? 1 + c.flow : 0), 0) : t.level + t.dealt * 1e-4;
        if (v > top) {
          top = v;
          best = t;
        }
      }
      return best && { x: best.cell.x + 0.5, z: best.cell.z + 0.5, tower: best.id };
    }
  }
}
function strikeTrick(b: Battle, e: Enemy, ev: SimEvent[]) {
  const { s } = b,
    k = e.kind as BossKind,
    T = N.TRICK[k],
    at = e.mark ?? { x: e.x, z: e.z, r: T.r },
    hits: number[] = [];
  let tower: number | null = null;
  // купол над местом удара принимает приём на себя
  const dome = (k === 'wyrm' || k === 'mole') && s.domes.find(d => gap(d, at.x, at.z) <= d.r);
  if (dome) {
    ev.push({ e: 'blocked', dome: dome.id, x: at.x, z: at.z });
    return;
  }
  const tale = s.stats.bosses.find(q => q.id === e.id);
  if (tale) tale.tricks++;
  if (k === 'warlord') {
    for (const q of s.enemies)
      // замёрзшего рог не разгорячит
      if (q !== e && q.hp > 0 && q.chill <= 0 && q.layer !== 'under' && gap(q, e.x, e.z) < T.r) {
        q.rage = T.left;
        hits.push(q.id);
      }
  } else if (k === 'brood') {
    for (let i = 0; i < T.many; i++) {
      const a = (i / T.many) * Math.PI * 2 + N.own(e.id),
        x = e.x + Math.cos(a) * 0.9,
        z = e.z + Math.sin(a) * 0.9,
        ok = b.field.stand(x, z),
        power = Math.max(1, e.power * T.kin),
        hp = N.FOE.pack.hp * power,
        id = s.nextId++;
      s.enemies.push({ id, kind: 'pack', ...plainFoe(), from: e.from, x: ok ? x : e.x, z: ok ? z : e.z, dir: e.dir, hp, maxHp: hp, power, chill: 0, burn: 0, act: 'walk', prey: null, reload: 0, born: true });
      hits.push(id);
    }
  } else
    for (const t of s.towers)
      if (gap(at, t.cell.x + 0.5, t.cell.z + 0.5) <= T.r) {
        if (k === 'mole') {
          t.numb = T.left;
          t.hungry = false;
        } else {
          // Змей выпивает запас и гасит лучи: ману надо вести с другого кристалла
          t.mana = 0;
          for (const c of s.crystals) if (c.tower === t.id) c.turning = T.left;
        }
        tower ??= t.id;
        hits.push(t.id);
      }
  ev.push({ e: 'trick', enemy: e.id, kind: k, stage: 'strike', at: { x: at.x, z: at.z }, r: T.r, hits, tower });
}
