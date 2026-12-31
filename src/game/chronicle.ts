// Летопись обороны: что показать после падения замка. Чистая функция по State, без DOM; рисует её src/ui/ending.ts. Каждая фраза — правда о партии.
import type { BossKind, Cell, Level, Path, SpellKind, State, TowerKind } from '../sim/schema';
import { BOSS_KINDS } from '../sim/schema';
import { ENEMIES, PATHS, SPELLS, TOWERS } from './content';
/** Столбик волны: здоровье замка в конце (−1 — не записано, партия из старой версии), потери, вожаки. */
export interface Bar {
  n: number;
  hp: number;
  lost: number;
  towers: number;
  bosses: BossKind[];
  /** Первый удар по стене, самая тяжёлая из отбитых, последняя. */
  note: 'first' | 'worst' | 'last' | null;
}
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
}
export interface Lord {
  kind: BossKind;
  wave: number;
  text: string;
  slain: boolean;
}
export interface Chronicle {
  bars: Bar[];
  /** До трёх, каждая за своё. */
  heroes: Hero[];
  lords: Lord[];
}
type Entry = Omit<Hero, 'title' | 'deed'> & { kills: number; dealt: number; aided: number; bosses: number };
export function chronicle(s: State, _l: Level): Chronicle {
  const { reports, fallen, bosses } = s.stats,
    all: Entry[] = [...s.towers.map(t => ({ ...t, end: 'stands' as const })), ...fallen],
    worst = reports.slice(0, -1).reduce((a, r) => (r.castleLost > (a?.castleLost ?? 0) ? r : a), undefined as (typeof reports)[number] | undefined),
    first = reports.find(r => r.castleLost > 0),
    heroes: Hero[] = [],
    name = (t: { kind: TowerKind; path: Path | null }) => (t.path ? PATHS[t.kind][t.path].name : TOWERS[t.kind].name),
    pick = (by: (t: Entry) => number, title: string, deed: (t: Entry) => string) => {
      const t = all.filter(q => !heroes.some(h => h.id === q.id)).sort((a, b) => by(b) - by(a))[0];
      if (t && by(t) > 0) heroes.push({ id: t.id, kind: t.kind, path: t.path, level: t.level, cell: t.cell, end: t.end, title: `${title}: ${name(t)}`, deed: deed(t) });
    };
  pick(t => t.dealt, 'Главная сила', t => `врагов на счету: ${t.kills}`);
  pick(t => t.bosses, 'Гроза вожаков', t => `добито вожаков: ${t.bosses}`);
  pick(t => t.aided, 'Удержала больше всех', t => `врагов задержано: ${t.aided}`);
  return {
    bars: reports.map(r => ({
      n: r.n,
      hp: r.hp,
      lost: r.castleLost,
      towers: r.towersLost,
      bosses: bosses.filter(b => b.wave === r.n).map(b => b.kind),
      note: r === reports.at(-1) ? 'last' : r === first ? 'first' : r === worst ? 'worst' : null,
    })),
    heroes,
    lords: bosses.map(b => ({
      kind: b.kind,
      wave: b.wave,
      slain: b.by !== null,
      text: b.by === null ? 'дожил до конца' : b.by === 'wall' ? 'разбился о стену' : (SPELL(b.by) ?? `пал от башни «${TOWERS[b.by as TowerKind].name}»`),
    })),
  };
}
const SPELL = (k: string) => (k in SPELLS ? `погиб от заклинания «${SPELLS[k as SpellKind].name}»` : null);
/** Имена вожаков для подписи. */
export const lordName = (k: BossKind) => ENEMIES[k].name;
export const LORDS = BOSS_KINDS;
