// Летопись обороны: что показать после падения замка. Чистая функция по State, без DOM; рисует её src/ui/ending.ts. Каждая фраза — правда о партии, сверяет qa/story.test.mjs.
import type { BossKind, BossTale, Cell, Level, Path, SpellKind, State, TowerKind } from '../sim/schema';
import { BOSS_KINDS } from '../sim/schema';
import { BOSSES, ENEMIES, PATHS, SPELLS, TOWERS, count } from './content';
import { partial } from './content-end';
/** Столбик волны: здоровье замка в конце (−1 — не записано, партия из старой версии), потери, вожаки. towers — все постройки, и призмы тоже. */
export interface Bar {
  n: number;
  hp: number;
  lost: number;
  towers: number;
  bosses: BossKind[];
  /** Первый удар по стене, самая тяжёлая из отбитых, последняя. */
  note: 'first' | 'worst' | 'last' | null;
}
/** За что названа: force — больше всех урона, slayer — добила вожака, hold — больше всех задержала, lost — сломана, а успела много, kills — больше всех побед, first — стояла с первой волны. */
export type Fame = 'force' | 'slayer' | 'hold' | 'lost' | 'kills' | 'first';
/** Отличившаяся башня: за что названа и её дела. cell — место на мини-карте. */
export interface Hero {
  id: number;
  kind: TowerKind;
  path: Path | null;
  level: number;
  cell: Cell;
  title: string;
  deed: string;
  /** Стоит до конца, сломана или снесена. */
  end: 'stands' | 'broken' | 'sold';
  fame: Fame;
}
export interface Lord {
  kind: BossKind;
  wave: number;
  text: string;
  slain: boolean;
}
export interface Chronicle {
  bars: Bar[];
  /** Ход обороны двумя-четырьмя фразами: когда тронули стену, что далось тяжелее всего, чем кончилось. */
  story: string[];
  /** До трёх, каждая за своё. */
  heroes: Hero[];
  lords: Lord[];
}
type Entry = Omit<Hero, 'title' | 'deed' | 'fame'> & { since: number; until: number; kills: number; dealt: number; aided: number; bosses: number };
/** Чем башня задерживает врагов. */
const HELD: Record<TowerKind, string> = { frost: 'сковала холодом', gale: 'сбила порывом', depth: 'сбила с ног', spark: 'задержала', flame: 'задержала', ray: 'задержала' };
const times = (n: number) => count(n, 'раз', 'раза', 'раз');

export function chronicle(s: State, _l?: Level): Chronicle {
  const { reports, fallen, bosses } = s.stats,
    last = reports.at(-1),
    worst = reports.slice(0, -1).reduce((a, r) => (r.castleLost > (a?.castleLost ?? 0) ? r : a), undefined as (typeof reports)[number] | undefined),
    first = reports.find(r => r.castleLost > 0);
  return {
    bars: reports.map(r => ({
      n: r.n,
      hp: r.hp,
      lost: r.castleLost,
      towers: r.towersLost,
      bosses: bosses.filter(b => b.wave === r.n).map(b => b.kind),
      note: r === last ? 'last' : r === first ? 'first' : r === worst ? 'worst' : null,
    })),
    story: course(s, first, worst),
    heroes: heroes(s, [...s.towers.map(t => ({ ...t, until: s.wave, end: 'stands' as const })), ...fallen]),
    lords: bosses.map((b, i) => ({ kind: b.kind, wave: b.wave, slain: b.by !== null, text: fate(s, b, bosses.slice(0, i)) })),
  };
}

type Report = State['stats']['reports'][number];
function course(s: State, first?: Report, worst?: Report): string[] {
  const { reports } = s.stats,
    last = reports.at(-1),
    out: string[] = [];
  if (!last) return out;
  if (!first) out.push('Стену так и не тронули');
  else if (first !== last) out.push(first.n > 2 && reports[0].n === 1 ? `До ${first.n}-й волны стену никто не тронул` : `Первый удар по стене — волна ${first.n}`);
  // мелкую царапину тяжёлой не зовём
  if (worst && worst !== first && worst.castleLost >= s.castle.maxHp * 0.1) out.push(`Тяжелее всего далась ${worst.n}-я: снято ${Math.round(worst.castleLost)}, но замок устоял`);
  const ruin = reports.reduce((a, r) => (r.towersLost > a.towersLost ? r : a));
  if (ruin.towersLost > 2) out.push(`Больше всего построек сломали на ${ruin.n}-й: ${ruin.towersLost}`);
  if (s.phase === 'over') {
    const left = s.enemies.length + s.queue.length;
    out.push(`${last.n}-я стала последней${left ? `: в долине ещё ${count(left, 'враг', 'врага', 'врагов')}` : ''}`);
  }
  return out;
}

/** Кто отличился. Звание «больше всех» получает только настоящий первый: если он уже назван за другое, звание пропускаем. */
function heroes(s: State, all: Entry[]): Hero[] {
  const out: Hero[] = [],
    old = partial(s),
    sum = (f: (t: Entry) => number) => all.reduce((n, t) => n + f(t), 0),
    dealt = sum(t => t.dealt),
    kills = sum(t => t.kills),
    share = (t: Entry) => (dealt ? Math.round((100 * t.dealt) / dealt) : 0),
    top = (f: (t: Entry) => number, a = all) => a.reduce((x, t) => (f(t) > (x ? f(x) : 0) ? t : x), undefined as Entry | undefined),
    free = (t: Entry) => !out.some(h => h.id === t.id),
    add = (fame: Fame, t: Entry | undefined, title: string, deed: string) => {
      if (!t || out.length > 2 || !free(t)) return;
      const { id, kind, path, level, cell, end } = t;
      out.push({ id, kind, path, level, cell, end, fame, title: `${title}: ${path ? PATHS[kind][path].name : TOWERS[kind].name}`, deed });
    },
    prey = (t: Entry) => s.stats.bosses.filter(b => b.tower === t.id && b.by !== null),
    trophies = (t: Entry) => {
      const p = prey(t).map(b => `${BOSSES[b.kind].short}, волна ${b.wave}`);
      return p.length > 2 ? `${p.slice(0, 2).join('; ')} и ещё ${p.length - 2}` : p.join('; ');
    },
    score = (n: number) => `врагов на счету: ${n}`,
    slayer = () => {
      const t = top(q => (free(q) ? prey(q).length + q.dealt * 1e-9 : 0));
      if (t && prey(t).length) add('slayer', t, prey(t).length > 1 ? 'Гроза вожаков' : 'Добила вожака', trophies(t));
    };
  if (old) {
    // дела прежней версии не записаны: сравнить можно только победы и только у тех, кто стоит
    const t = top(q => q.kills, all.filter(q => q.end === 'stands'));
    if (t) add('kills', t, 'Лучшая из уцелевших', score(t.kills));
    slayer();
    return out;
  }
  const force = top(t => t.dealt);
  if (force) add('force', force, 'Главная сила', `${share(force)} % урона всех башен, ${prey(force).length ? `вожаков добито: ${prey(force).length}` : score(force.kills)}`);
  slayer();
  const hold = top(t => t.aided);
  if (hold && hold.aided >= 15) add('hold', hold, 'Удержала больше всех', `${HELD[hold.kind]} ${times(hold.aided)}`);
  const lost = top(t => t.dealt, all.filter(t => t.end === 'broken'));
  if (lost && share(lost) >= 8) add('lost', lost, 'Дорогая потеря', `стояла до ${lost.until}-й волны, ${share(lost)} % урона всех башен`);
  const most = top(t => t.kills);
  if (most && most.kills >= Math.max(5, kills * 0.1)) add('kills', most, 'Больше всех побед', score(most.kills));
  const elder = top(t => t.kills, all.filter(t => t.since === 1 && t.end === 'stands' && free(t)));
  if (elder && s.wave > 7 && elder.kills >= Math.max(5, kills * 0.03)) add('first', elder, 'С первой волны до последней', score(elder.kills));
  return out;
}

/** Судьба вожака: чем кончил и что успел. */
function fate(s: State, b: BossTale, before: BossTale[]): string {
  const he = BOSSES[b.kind].he === 'Он',
    t = b.tower === null ? undefined : [...s.towers, ...s.stats.fallen].find(q => q.id === b.tower),
    again = before.some(q => q.kind === b.kind && q.by === b.by) ? 'снова ' : '',
    end =
      b.by === null
        ? s.phase === 'over'
          ? he ? 'дожил до падения замка' : 'дожила до падения замка'
          : 'ещё в долине'
        : b.by === 'wall'
          ? he ? 'добит у самой стены замком' : 'добита у самой стены замком'
          : b.by in SPELLS
            ? `${he ? 'погиб' : 'погибла'} от заклинания «${SPELLS[b.by as SpellKind].name}»`
            : b.tower === null
              ? `${he ? 'сгорел' : 'сгорела'} в пожаре, который пережил свою башню`
              : `${he ? 'пал' : 'пала'} от башни «${t?.path ? PATHS[t.kind][t.path].name : TOWERS[b.by as TowerKind].name}»`,
    did = [
      b.broke && `сломано построек: ${b.broke}`,
      b.harm >= 1 && `снято со стены: ${Math.round(b.harm)}`,
      b.tricks && `${BOSSES[b.kind].did} ${times(b.tricks)}`,
    ].filter(Boolean);
  return `${again}${end}${did.length ? `; ${did.join(', ')}` : b.by !== null ? ', ничего не успев' : ''}`;
}
/** Имена вожаков для подписи. */
export const lordName = (k: BossKind) => ENEMIES[k].name;
export const LORDS = BOSS_KINDS;
