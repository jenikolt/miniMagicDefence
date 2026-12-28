// Советник: одна подсказка «что сейчас полезнее всего», когда обучение позади. Решает src/sim/hint.ts, здесь слова и место на экране.
import type { Ctx } from '../core/types';
import type { Tower, TowerKind } from '../sim/schema';
import { hint } from '../sim/hint';
import { TOWERS } from './content';
export interface Advice {
  goal: string;
  hint: string;
  point: 'slot' | 'tower' | 'source' | 'gem' | 'upgrade' | 'wave' | null;
  kind?: TowerKind;
  tower?: number;
}
export function advise(ctx: Ctx): Advice | null {
  const h = hint(ctx.sim);
  if (!h) return null;
  const c = h.command,
    name = (id: number) => `«${TOWERS[(ctx.sim.state.towers.find(t => t.id === id) as Tower).kind].name}»`;
  if (!c) return { goal: 'Маны не хватает всем', hint: 'После волны усильте источник или купите кристалл', point: null };
  if (c.do === 'build')
    return h.why === 'free'
      ? { goal: 'Кристалл свободен: поставьте ещё башню', hint: '', point: 'slot', kind: c.kind }
      : { goal: 'Одна сторона прикрыта слабо: нужна ещё башня', hint: 'Лучей на всех не хватит, их можно перебрасывать', point: 'slot', kind: c.kind };
  if (c.do === 'repair') return { goal: `Почините башню ${name(c.tower)}`, hint: 'Она в поле, и враги до неё достают', point: 'upgrade', tower: c.tower };
  if (c.do === 'upgrade') return { goal: 'Очков хватает на улучшение', hint: `Коснитесь башни ${name(c.tower)}`, point: 'upgrade', tower: c.tower };
  if (c.do === 'source') return { goal: 'Лучи просят больше, чем даёт источник', hint: 'Коснитесь замка и усильте источник', point: 'source' };
  if (c.do === 'crystal') return { goal: 'Пора купить ещё кристалл', hint: 'Коснитесь замка: новый кристалл — новый луч', point: 'gem' };
  if (c.do === 'aim' && c.tower !== null)
    return h.why === 'hungry'
      ? { goal: `Башня ${name(c.tower)} без луча, а враги рядом`, hint: 'Коснитесь её и дайте луч оттуда, где тихо', point: 'tower', tower: c.tower }
      : { goal: `Помогите башне ${name(c.tower)} вторым лучом`, hint: 'Рядом светит луч, который никому не нужен', point: 'tower', tower: c.tower };
  return null;
}
