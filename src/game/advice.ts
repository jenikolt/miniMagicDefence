// Советник: одна подсказка «что сейчас полезнее всего», когда обучение позади. Советует, но не запрещает остальное.
import type { Ctx } from '../core/types';
import type { TowerKind } from '../sim/schema';
import type { Play } from './play';
import { TOWERS } from './content';
export interface Advice {
  goal: string;
  hint: string;
  point: 'slot' | 'tower' | 'source' | 'gem' | 'upgrade' | 'wave' | null;
  kind?: TowerKind;
  tower?: number;
}
export function advise(ctx: Ctx, play: Play): Advice | null {
  const { sim } = ctx,
    s = sim.state,
    can = (c: Parameters<typeof sim.can>[0]) => sim.can(c).ok;
  if (s.phase === 'over') return null;
  if (s.phase === 'wave') {
    const dry = s.towers.filter(t => t.hungry).sort((a, b) => play.need(b) - play.need(a)),
      t = dry[0];
    if (!t) return null;
    const from = play.spare(t.id),
      // перебрасывать есть смысл, только если у другой башни тише
      calm = from && (from.tower === null || play.need(play.tower(from.tower)!) < play.need(t) - 0.8);
    return calm
      ? { goal: `${TOWERS[t.kind].name} без маны`, hint: 'Коснитесь башни и дайте ей луч оттуда, где тихо', point: 'tower', tower: t.id }
      : { goal: 'Маны не хватает всем', hint: 'После волны усильте источник или купите кристалл', point: null };
  }
  // затишье
  const m = sim.level.castle,
    free = s.crystals.filter(c => c.tower === null).length,
    slot = play.freeSlot(),
    count = (k: TowerKind) => s.towers.filter(t => t.kind === k).length,
    big = s.next.groups.some(g => g.kind === 'armor'),
    // чего меньше относительно нужной доли
    want = (['spark', 'flame', 'frost'] as TowerKind[]).sort((a, b) => count(a) / { spark: 1.2, flame: big ? 1.6 : 1.2, frost: 0.6 }[a] - count(b) / { spark: 1.2, flame: big ? 1.6 : 1.2, frost: 0.6 }[b])[0],
    hurt = s.towers.find(t => !t.hill && t.hp < t.maxHp * 0.6 && can({ do: 'repair', tower: t.id })),
    drain = s.crystals.reduce((n, c) => {
      const t = play.tower(c.tower);
      return n + (t ? Math.min(sim.beam, sim.info(t.kind, t.level, play.height(t.cell)).drain) : 0);
    }, 0);
  if (free && slot && can({ do: 'build', kind: want, cell: slot })) return { goal: 'Кристалл свободен: поставьте ещё башню', hint: '', point: 'slot', kind: want };
  if (hurt) return { goal: `Почините башню «${TOWERS[hurt.kind].name}»`, hint: 'Она в поле, и враги до неё достают', point: 'upgrade', tower: hurt.id };
  if (drain > s.source.rate && can({ do: 'source' })) return { goal: 'Лучи просят больше, чем даёт источник', hint: 'Коснитесь замка и усильте источник', point: 'source' };
  const near = [...s.towers].sort((a, b) => a.level - b.level || Math.hypot(a.cell.x - m.x, a.cell.z - m.z) - Math.hypot(b.cell.x - m.x, b.cell.z - m.z)).filter(t => t.level < 3 && can({ do: 'upgrade', tower: t.id }))[0];
  if (near && near.level < 2) return { goal: 'Очков хватает на улучшение', hint: `Коснитесь башни «${TOWERS[near.kind].name}»`, point: 'upgrade', tower: near.id };
  if (!free && can({ do: 'crystal' }) && slot) return { goal: 'Все кристаллы заняты', hint: 'Коснитесь замка: ещё кристалл — ещё один луч', point: 'gem' };
  if (near) return { goal: 'Очков хватает на улучшение', hint: `Коснитесь башни «${TOWERS[near.kind].name}»`, point: 'upgrade', tower: near.id };
  return null;
}
