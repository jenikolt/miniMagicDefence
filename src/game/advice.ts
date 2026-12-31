// Советник: одна подсказка «что сейчас полезнее всего», когда обучение позади. Решает src/sim/hint.ts, здесь слова и место на экране.
import type { Ctx } from '../core/types';
import type { Cell, Command, Side, SpellKind, Tower, TowerKind } from '../sim/schema';
import { bestKind, hint } from '../sim/hint';
import { litSlot } from '../sim/masts';
import { FROM, LESSONS, SPELLS, TOWERS } from './content';
/** Урок и совет о призме на утёсе — одни и те же слова, иначе второе выглядит новым заданием. */
const PRISM = LESSONS.find(l => l.id === 'prism')!;
export interface Advice {
  goal: string;
  hint: string;
  point: 'slot' | 'tower' | 'source' | 'gem' | 'upgrade' | 'wave' | 'relay' | 'spell' | null;
  kind?: TowerKind;
  tower?: number;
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
    a = word(ctx, h);
  return a && { ...a, urgent: h?.why === 'wall', command: a.next ? { do: 'build', kind: a.kind!, cell: a.cell! } : h?.command };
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
      goal = `Враги у стены ${FROM[side]}`;
    if (c?.do === 'build') return { goal, hint: 'Поставьте рядом башню', point: 'slot', kind: c.kind, cell: c.cell };
    if (c?.do === 'aim' && c.tower !== null) return { goal, hint: `До них достаёт ${name(c.tower)}: дайте ей луч`, point: 'tower', tower: c.tower };
    return { goal, hint: 'Все лучи заняты, а на башню не хватает очков', point: null };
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
      ? { goal: sim.state.towers.length ? 'Кристалл свободен: поставьте ещё башню' : 'Поставьте первую башню', hint: '', point: 'slot', kind: c.kind, cell: c.cell }
      : { goal: 'Одна сторона прикрыта слабо: нужна ещё башня', hint: 'Лучей на всех не хватит, их можно перебрасывать', point: 'slot', kind: c.kind, cell: c.cell };
  if (c.do === 'repair') {
    // чинят и призму: среди башен её нет
    const relay = sim.state.relays.some(r => r.id === c.tower);
    return { goal: relay ? 'Почините призму' : `Почините башню ${name(c.tower)}`, hint: relay ? 'Без неё ближние башни останутся без маны' : 'Ещё одной волны она может не выдержать', point: 'upgrade', tower: c.tower };
  }
  if (c.do === 'upgrade') return { goal: 'Очков хватает на улучшение', hint: `Коснитесь башни ${name(c.tower)}`, point: 'upgrade', tower: c.tower };
  if (c.do === 'source') return { goal: 'Лучи просят больше, чем даёт источник', hint: 'Коснитесь замка и усильте источник', point: 'source' };
  if (c.do === 'crystal') return { goal: 'Пора купить ещё кристалл', hint: 'Коснитесь замка: новый кристалл — новый луч', point: 'gem' };
  if (c.do === 'aim' && c.tower !== null)
    return h.why === 'hungry'
      ? { goal: `Башня ${name(c.tower)} без луча, а враги рядом`, hint: 'Коснитесь её и дайте луч оттуда, где тихо', point: 'tower', tower: c.tower }
      : { goal: `Помогите башне ${name(c.tower)} вторым лучом`, hint: 'Рядом светит луч, который никому не нужен', point: 'tower', tower: c.tower };
  return null;
}
