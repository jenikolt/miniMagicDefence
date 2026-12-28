// Тексты игры. Черновик — владелец геймдизайнер.
import type { EnemyKind, State, TowerKind } from '../sim/schema';
export const TOWERS: Record<TowerKind, { name: string; about: string; good: string; bad: string }> = {
  spark: { name: 'Искра', about: 'Молния прыгает по целям', good: 'стаи', bad: 'броня' },
  flame: { name: 'Пламя', about: 'Поджигает участок земли', good: 'толпа', bad: 'быстрые' },
  frost: { name: 'Стужа', about: 'Замедляет всех рядом', good: 'быстрые', bad: 'слаба одна' },
};
export const ENEMIES: Record<EnemyKind, { name: string; many: string; about: string; answer: string }> = {
  infantry: { name: 'Пехотинец', many: 'Пехота', about: 'Идёт к замку, ломает башни на пути', answer: 'Любая башня' },
  pack: { name: 'Зверь', many: 'Стая', about: 'Быстрые и слабые', answer: 'Искра и Стужа' },
  armor: { name: 'Панцирник', many: 'Панцирники', about: 'Медленный, толстая броня', answer: 'Пламя' },
};
export interface Lesson {
  id: string;
  goal: string;
  hint: string;
  point: 'slot' | 'tower' | 'crystal' | 'source' | 'wave' | null;
  ready(s: State): boolean;
  done(s: State): boolean;
}
export const LESSONS: Lesson[] = [
  { id: 'build', goal: 'Поставьте башню на холм', hint: 'Выберите башню внизу и коснитесь светлой площадки', point: 'slot', ready: () => true, done: s => s.towers.length > 0 },
  { id: 'wave', goal: 'Начните волну', hint: 'Кнопка внизу справа', point: 'wave', ready: () => true, done: s => s.wave > 0 },
];
export function epilogue(s: State): { title: string; why: string; lines: string[]; advice: string } {
  return { title: 'Замок пал', why: `Он продержался ${s.wave} волн.`, lines: [], advice: '' };
}
