// Советник: одна подсказка «что сейчас полезнее всего», когда обучение позади. Решает src/sim/hint.ts, здесь слова и место на экране.
import type { Ctx } from '../core/types';
import { COMBO_KINDS, type BossKind, type Cell, type Command, type Path, type Side, type SpellKind, type Tower, type TowerKind } from '../sim/schema';
import { bestKind, bestSlot, hint } from '../sim/hint';
import { bestPath } from '../sim/aid';
import { isBoss } from '../sim/bosses';
import { litSlot } from '../sim/masts';
import { BOSS, REACHES, TURN, lift, reach } from '../sim/numbers';
import { BOSSES, COMBOS, ENEMIES, FROM, LESSONS, PATHS, SPELLS, TOWERS, TOWER_ACC, bossAhead, foilOf, foilWhy, forked, missing } from './content';
/** Урок и совет о призме на утёсе — одни и те же слова, иначе второе выглядит новым заданием. */
const lesson = (id: string) => LESSONS.find(l => l.id === id)!,
  PRISM = lesson('prism');
export interface Advice {
  goal: string;
  hint: string;
  point: 'slot' | 'tower' | 'source' | 'gem' | 'upgrade' | 'wave' | 'relay' | 'spell' | null;
  kind?: TowerKind;
  tower?: number;
  /** Какой путь советуем: подсветить эту из двух кнопок. Есть только вместе с point 'upgrade'. */
  path?: Path;
  /** Готовое место: у осаждённой стены подходит не любое. */
  cell?: Cell;
  /** Заклинание и куда его. */
  spell?: SpellKind;
  spot?: { x: number; z: number };
  /** Продолжение начатого шага: важнее знакомства с новым врагом. */
  next?: boolean;
  /** Прорыв у стены: перебивает совет, который ещё не прочли. */
  urgent?: boolean;
  /** Что сделает игрок: пока это можно, совет остаётся в силе. */
  command?: Command | null;
}
export function advise(ctx: Ctx): Advice | null {
  const h = hint(ctx.sim),
    news = trouble(ctx, h) ?? prepare(ctx, h);
  if (news) return news;
  const a = word(ctx, h);
  return a && { ...a, urgent: h?.why === 'wall', command: a.next ? { do: 'build', kind: a.kind!, cell: a.cell! } : h?.command };
}
type Said = ReturnType<typeof hint>;
const far = (e: { x: number; z: number }, c: Cell) => Math.hypot(e.x - c.x - 0.5, e.z - c.z - 0.5),
  range = (ctx: Ctx, t: Tower) => {
    const l = ctx.sim.level;
    return reach(t.kind, t.level, lift(l, l.layers.height[t.cell.z * l.size + t.cell.x]), t.path);
  },
  /** Достаёт ли башня хоть кого-то сейчас. */
  busy = (ctx: Ctx, t: Tower) => ctx.sim.state.enemies.some(e => REACHES[t.kind].includes(e.layer) && far(e, t.cell) <= range(ctx, t)),
  pathWords = (kind: TowerKind, path: Path) => `Советуем «${PATHS[kind][path].name}»: ${PATHS[kind][path].about.toLowerCase()}`;
/** Вожак вывел башню из строя: сказать, что с ней и что делать сейчас. Прорыв у стены и заклинание важнее. */
function trouble(ctx: Ctx, h: Said): Advice | null {
  const { sim } = ctx,
    s = sim.state;
  if (s.phase !== 'wave' || h?.why === 'wall' || h?.why === 'cast') return null;
  // погашенный кристалл разгорается дольше обычного поворота
  const cold = (id: number) => s.crystals.filter(c => c.tower === id && c.turning > TURN),
    dark = s.towers.find(t => cold(t.id).length && s.crystals.every(c => c.tower !== t.id || c.turning > TURN) && busy(ctx, t));
  if (dark) {
    const spare = s.crystals
      .filter(c => c.tower !== dark.id && c.turning <= TURN)
      .find(c => {
        const t = s.towers.find(q => q.id === c.tower);
        return !t || !busy(ctx, t) || s.crystals.filter(q => q.tower === t.id).length > 1;
      });
    if (spare)
      return {
        goal: `Змей погасил башню «${TOWERS[dark.kind].name}»`,
        hint: 'Дайте ей луч другого кристалла: погасший разгорится не сразу',
        point: 'tower',
        tower: dark.id,
        urgent: true,
        command: { do: 'aim', crystal: spare.id, tower: dark.id },
      };
  }
  const sunk = s.towers.find(t => t.numb > 1);
  // сама башня очнётся без нас; если помочь соседям нечем, просто объясняем тишину
  if (sunk && !h?.command) return { goal: `Старый Крот провалил башню «${TOWERS[sunk.kind].name}»`, hint: 'Скоро она очнётся сама. Пока держитесь остальными', point: null, command: null };
  return null;
}
/** Затишье, когда пора готовиться: первая развилка и вожак через волну. Уроки говорят то же самое, поэтому и показываем одно и то же. */
function prepare(ctx: Ctx, h: Said): Advice | null {
  const { sim } = ctx,
    { state: s, level: l } = sim;
  if (s.phase !== 'calm' || h?.why === 'repair' || h?.why === 'free' || h?.why === 'dark') return null;
  const due = (id: string) => lesson(id).ready(s, l) && !lesson(id).done(s, l),
    t = forked(s);
  if (due('path') && t) {
    const path = bestPath(sim, t),
      command: Command = { do: 'upgrade', tower: t.id, path };
    if (sim.can(command).ok) return { goal: lesson('path').say!(s, l).goal, hint: pathWords(t.kind, path), point: 'upgrade', tower: t.id, path, command };
  }
  const boss = bossAhead(s, l);
  if (!boss || !boss.left) return due('boss') ? foil(ctx, boss!.kind) : null;
  // о хозяине долины напоминаем за волну каждый раз
  return foil(ctx, boss.kind);
}
/** Башня против вожака: поставить, а если есть — улучшить. */
function foil(ctx: Ctx, boss: BossKind): Advice | null {
  const { sim } = ctx,
    { state: s, level: l } = sim,
    need = missing(s, l, boss),
    back = s.stats.bosses.some(b => b.kind === boss),
    goal = `${s.next.n % BOSS.every ? (back ? 'Через волну вернётся' : 'Через волну придёт') : back ? 'Возвращается' : 'Следом идёт'} ${ENEMIES[boss].name}`;
  if (need) {
    const cell = bestSlot(sim, need),
      command: Command | null = cell && { do: 'build', kind: need, cell };
    return command && sim.can(command).ok ? { goal, hint: `Поставьте ${TOWER_ACC[need]}: ${foilWhy(boss, need)}`, point: 'slot', kind: need, cell: cell!, command } : null;
  }
  const by = foilOf(boss, l),
    t = s.towers.filter(q => by.includes(q.kind) && q.level < 3).sort((a, b) => by.indexOf(a.kind) - by.indexOf(b.kind) || b.level - a.level)[0];
  if (!t) return null;
  const path = t.level === 2 ? bestPath(sim, t) : undefined,
    command: Command = { do: 'upgrade', tower: t.id, ...(path ? { path } : {}) };
  if (!sim.can(command).ok) return null;
  return { goal, hint: path ? `Башне «${TOWERS[t.kind].name}» пора выбрать путь. ${pathWords(t.kind, path)}` : `Улучшите ${TOWER_ACC[t.kind]}: ${foilWhy(boss, t.kind)}`, point: 'upgrade', tower: t.id, path, command };
}
/** Сочетание, которое получится с новой башней: сосед уже стоит и достаёт туда же. */
function pair(ctx: Ctx, kind: TowerKind, cell: Cell) {
  const l = ctx.sim.level,
    r = reach(kind, 1, lift(l, l.layers.height[cell.z * l.size + cell.x])),
    k = COMBO_KINDS.find(c => {
      const { need } = COMBOS[c],
        mate = need.find(n => n !== kind);
      return need.includes(kind) && ctx.sim.state.towers.some(t => t.kind === mate && Math.hypot(t.cell.x - cell.x, t.cell.z - cell.z) < Math.max(r, range(ctx, t)));
    });
  if (!k) return '';
  const mate = COMBOS[k].need.find(n => n !== kind)!;
  return `Рядом стоит ${TOWERS[mate].name}. ${COMBOS[k].about}`;
}
function word(ctx: Ctx, h: ReturnType<typeof hint>): Advice | null {
  const { sim } = ctx,
    lit = sim.state.phase === 'calm' ? litSlot(sim) : null,
    kind = bestKind(sim);
  if (lit && sim.can({ do: 'build', kind, cell: lit }).ok) return { goal: 'Призма осветила холм за утёсом', hint: 'Поставьте туда башню: луч дойдёт', point: 'slot', kind, cell: lit, next: true };
  if (!h) return null;
  const c = h.command,
    name = (id: number) => `«${TOWERS[(ctx.sim.state.towers.find(t => t.id === id) as Tower).kind].name}»`;
  if (c?.do === 'cast') return { goal: `Поможет «${SPELLS[c.spell].name}»`, hint: SPELLS[c.spell].about, point: 'spell', spell: c.spell, spot: c.at };
  if (h.why === 'wall' && h.at) {
    const m = ctx.sim.level.castle,
      x = h.at.x - m.x - 0.5,
      z = h.at.z - m.z - 0.5,
      side: Side = Math.abs(x) > Math.abs(z) ? (x > 0 ? 'e' : 'w') : z > 0 ? 's' : 'n',
      aloft = sim.state.roam?.since != null,
      goal = `Враги ${aloft ? 'бьют замок' : 'у стены'} ${FROM[side]}`;
    if (c?.do === 'build') return { goal, hint: 'Поставьте рядом башню', point: 'slot', kind: c.kind, cell: c.cell };
    if (c?.do === 'aim' && c.tower !== null) return { goal, hint: `До них достаёт ${name(c.tower)}: дайте ей луч`, point: 'tower', tower: c.tower };
    return { goal, hint: aloft ? 'Отлетите туда, где врагов достают башни' : 'Все лучи заняты, а на башню не хватает очков', point: null };
  }
  if (h.why === 'dark')
    return {
      goal: h.broken ? 'Призму сломали: луч до башни не доходит' : 'Башня в тени утёса: луч не доходит',
      hint: c ? 'Поставьте призму на отмеченную клетку' : 'Копите на призму или продайте башню',
      point: c ? 'relay' : null,
      cell: c?.do === 'relay' ? c.cell : undefined,
    };
  if (!c) return { goal: 'Маны не хватает всем', hint: 'После волны усильте источник или купите кристалл', point: null };
  if (c.do === 'relay' && sim.relayAt(c.cell).crest) return { goal: PRISM.goal, hint: PRISM.hint, point: 'relay', cell: c.cell };
  if (c.do === 'relay') return { goal: 'За утёсом холм у дороги: его осветит призма', hint: 'Поставьте её на отмеченную клетку', point: 'relay', cell: c.cell };
  if (c.do === 'build')
    return h.why === 'free'
      ? { goal: sim.state.towers.length ? 'Кристалл свободен: поставьте ещё башню' : 'Поставьте первую башню', hint: pair(ctx, c.kind, c.cell), point: 'slot', kind: c.kind, cell: c.cell }
      : { goal: 'Одна сторона прикрыта слабо: нужна ещё башня', hint: pair(ctx, c.kind, c.cell) || 'Лучей на всех не хватит, их можно перебрасывать', point: 'slot', kind: c.kind, cell: c.cell };
  if (c.do === 'repair') {
    // чинят и призму: среди башен её нет
    const relay = sim.state.relays.some(r => r.id === c.tower);
    return { goal: relay ? 'Почините призму' : `Почините башню ${name(c.tower)}`, hint: relay ? 'Без неё ближние башни останутся без маны' : 'Ещё одной волны она может не выдержать', point: 'upgrade', tower: c.tower };
  }
  if (c.do === 'upgrade' && c.path) {
    const t = sim.state.towers.find(q => q.id === c.tower)!;
    return {
      goal: t.level > 2 ? `Башне ${name(t.id)} дарят путь` : `Башня ${name(t.id)} доросла до развилки: два пути`,
      hint: t.level > 2 ? `Она из прежней партии, поэтому даром. ${pathWords(t.kind, c.path)}` : pathWords(t.kind, c.path),
      point: 'upgrade',
      tower: t.id,
      path: c.path,
    };
  }
  if (c.do === 'upgrade') return { goal: 'Очков хватает на улучшение', hint: `Коснитесь башни ${name(c.tower)}`, point: 'upgrade', tower: c.tower };
  if (c.do === 'source') return { goal: 'Лучи просят больше, чем даёт источник', hint: 'Коснитесь замка и усильте источник', point: 'source' };
  if (c.do === 'crystal') return { goal: 'Пора купить ещё кристалл', hint: 'Коснитесь замка: новый кристалл — новый луч', point: 'gem' };
  if (c.do === 'aim' && c.tower !== null) {
    const t = sim.state.towers.find(q => q.id === c.tower)!,
      boss = sim.state.enemies.find(e => isBoss(e.kind) && REACHES[t.kind].includes(e.layer) && far(e, t.cell) <= range(ctx, t));
    if (boss)
      return {
        goal: `До ${BOSSES[boss.kind as BossKind].gen} достаёт башня ${name(t.id)}`,
        hint: h.why === 'hungry' ? 'Коснитесь её и дайте луч: без маны она молчит' : 'Коснитесь её и дайте второй луч: так она бьёт куда сильнее',
        point: 'tower',
        tower: t.id,
      };
    return h.why === 'hungry'
      ? { goal: `Башня ${name(c.tower)} без луча, а враги рядом`, hint: 'Коснитесь её и дайте луч оттуда, где тихо', point: 'tower', tower: c.tower }
      : { goal: `Помогите башне ${name(c.tower)} вторым лучом`, hint: 'Рядом светит луч, который никому не нужен', point: 'tower', tower: c.tower };
  }
  return null;
}
