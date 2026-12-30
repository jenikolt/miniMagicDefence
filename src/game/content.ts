// Тексты игры: башни, враги, обучение, итог обороны. Правила — src/sim, здесь только слова и выбор слов по состоянию.
import { mapStory } from './content-map';
export { MODIFIERS, mapName, mapNotes, type MapNote } from './content-map';
import { RELAY as MAST, sourceCost } from '../sim/numbers';
import { worthy } from '../sim/masts';
import type { EnemyKind, Level, Side, SpellKind, State, TowerKind } from '../sim/schema';
export const TOWERS: Record<TowerKind, { name: string; about: string; good: string; bad: string }> = {
  spark: { name: 'Искра', about: 'Молния прыгает с одного врага на другого', good: 'стая и мокрые враги', bad: 'латники' },
  flame: { name: 'Пламя', about: 'Поджигает землю под ногами', good: 'пехота и латники', bad: 'быстрые, болото и брод' },
  frost: { name: 'Стужа', about: 'Замедляет вдвое всех в круге', good: 'рядом с другой башней', bad: 'почти не ранит' },
  ray: { name: 'Луч', about: 'Жжёт одного врага, и чем дольше, тем сильнее', good: 'латники, осадные', bad: 'стаи: пока переведёт, добегут' },
  gale: { name: 'Вихрь', about: 'Сбивает летунов на землю и отбрасывает лёгких', good: 'летуны', bad: 'тяжёлые, урон мал' },
  depth: { name: 'Глубина', about: 'Бьёт под землёй всех, кто рядом', good: 'землекопы', bad: 'летуны, остальных едва тревожит' },
};
/** Ретранслятор: about — что делает, how — куда ставить. */
export const RELAY = {
  name: 'Призма',
  about: 'Обводит луч вокруг утёса. Наведите кристалл на неё саму — раздаст ману трём башням',
  how: 'Нужна клетка, куда доходит луч замка и откуда видно тень',
};
export const ENEMIES: Record<EnemyKind, { name: string; many: string; about: string; answer: string }> = {
  infantry: { name: 'Пехотинец', many: 'Пехота', about: 'Идёт к замку. Башню в поле по дороге не пропустит', answer: 'любая башня' },
  pack: { name: 'Зверь', many: 'Стая', about: 'Бежит вдвое быстрее пехоты, на башни не отвлекается', answer: 'Искра и Стужа' },
  armor: {
    name: 'Панцирник',
    many: 'Панцирники',
    about: 'Идёт медленно: торопиться в таких латах незачем',
    answer: 'Пламя, Луч или Искра с двумя лучами',
  },
  flyer: { name: 'Летун', many: 'Летуны', about: 'Летит прямо к замку: холмы ему не помеха, огонь на земле не достаёт', answer: 'Вихрь или Искра' },
  digger: { name: 'Землекоп', many: 'Землекопы', about: 'Идёт под холмами и выходит у башни или у стены. Бугор показывает, где он сейчас, трещины — где выйдет', answer: 'Глубина или Дрожь земли' },
  siege: { name: 'Осадный', many: 'Осадные', about: 'Встаёт поодаль и бьёт башни даже на холмах', answer: 'Луч или Метеор, а башню закроет Купол' },
  leech: { name: 'Пожиратель маны', many: 'Пожиратели маны', about: 'Идёт на луч и пьёт из него ману', answer: 'переведите луч или бейте Искрой' },
  shaman: { name: 'Шаман', many: 'Шаманы', about: 'Закрывает соседей щитом', answer: 'Луч или Метеор' },
};

/** Шаг обучения: goal виден всегда, hint — после паузы без действия. ready и done знают партию и карту; без карты шаги идут везде. */
export interface Lesson {
  id: string;
  goal: string;
  hint: string;
  point: 'slot' | 'tower' | 'crystal' | 'source' | 'wave' | 'relay' | null;
  ready(s: State, l?: Level): boolean;
  done(s: State, l?: Level): boolean;
}
const close = (s: State) => s.enemies.some(e => s.towers.some(t => Math.hypot(e.x - t.cell.x, e.z - t.cell.z) < 7)),
  first = (l?: Level) => !l || l.mission.lesson;
/** Первая волна — башни, вторая — луч, третья — источник: всё на учебной карте. Призма — на первой карте, где есть тень. */
export const LESSONS: Lesson[] = [
  {
    id: 'build',
    goal: 'Поставьте башню на холм',
    hint: 'Выберите карточку внизу, потом площадку на холме',
    point: 'slot',
    ready: (_, l) => first(l),
    done: s => s.towers.length > 0 || s.wave > 0,
  },
  {
    id: 'three',
    goal: 'Ещё два кристалла ждут башен',
    hint: 'Кристалл светит на башню и даёт ей ману. Без маны она молчит',
    point: 'slot',
    ready: (s, l) => first(l) && s.towers.length === 1,
    done: s => s.towers.length > 1 || s.wave > 0,
  },
  {
    id: 'last',
    goal: 'Последний кристалл ждёт башню',
    hint: 'Лучше с другой стороны: враги придут отовсюду',
    point: 'slot',
    ready: (s, l) => first(l) && s.towers.length > 1,
    done: s => s.towers.length > 2 || s.wave > 0,
  },
  {
    id: 'wave',
    goal: 'Всё готово. Начните волну',
    hint: 'До первой волны время не идёт, дальше затишье длится 20 секунд',
    point: 'wave',
    ready: (s, l) => first(l) && s.towers.length > 0,
    done: s => s.wave > 0,
  },
  {
    id: 'beam',
    goal: 'Сюда идут враги: нужен второй луч',
    hint: 'Коснитесь башни и нажмите «Дать луч»: урона будет вдвое больше',
    point: 'tower',
    ready: (s, l) => first(l) && s.phase === 'wave' && s.wave > 1 && s.towers.length > 0 && close(s),
    done: s => s.stats.aims > 0 || s.wave > 3,
  },
  {
    id: 'source',
    goal: 'Пора усилить источник',
    hint: 'Коснитесь замка. В бою лучи берут больше, чем он даёт',
    point: 'source',
    ready: (s, l) => first(l) && s.phase === 'calm' && s.wave > 1 && s.points >= sourceCost(1),
    done: s => s.source.level > 1 || s.wave > 4,
  },
  {
    id: 'prism',
    goal: 'За утёсом есть холм у дороги. Поставьте призму',
    hint: 'Луч сквозь утёс не проходит. Призма обведёт его, потом ставьте башню в тени',
    point: 'relay',
    ready: (s, l) => !!l && s.phase === 'calm' && s.wave > 1 && s.towers.length > 3 && s.points >= MAST.cost && worthy(l),
    done: s => s.stats.relays > 0 || s.wave > 7,
  },
];

/** Откуда, словами экрана: сторон света на карте нет. */
export const FROM: Record<Side, string> = { n: 'справа сверху', e: 'справа снизу', s: 'слева снизу', w: 'слева сверху' };
const count = (n: number, one: string, few: string, many: string) => {
  const d = n % 10,
    h = n % 100;
  return `${n} ${d === 1 && h !== 11 ? one : d > 1 && d < 5 && (h < 12 || h > 14) ? few : many}`;
};
/** Итог: заголовок, почему пал замок, строки летописи, совет на следующую партию. Всё — по следам этой партии; с картой — и о ней. */
export function epilogue(s: State, l?: Level): { title: string; why: string; lines: string[]; advice: string } {
  const { stats, towers, crystals } = s,
    { reports, breach } = stats,
    last = reports.at(-1),
    held = Math.max(0, s.wave - 1),
    sides = (Object.entries(breach) as [Side, number][]).sort((a, b) => b[1] - a[1]),
    [side, most] = sides[0],
    total = sides.reduce((n, q) => n + q[1], 0),
    beams = (id: number) => crystals.filter(c => c.tower === id).length,
    dry = towers.filter(t => t.hungry).length,
    idle = crystals.filter(c => c.tower === null || !towers.some(t => t.id === c.tower && t.mana < t.maxMana * 0.95)).length,
    left = s.enemies.length + s.queue.length,
    iron = s.enemies.filter(e => e.kind === 'armor').length,
    aims = stats.aims / Math.max(1, s.wave),
    story = l && !l.mission.lesson ? mapStory(l, s) : null;

  const where =
    total && most > total * 0.7
      ? `Стену проломили ${FROM[side]}.`
      : total
        ? `Били отовсюду, сильнее всего ${FROM[side]}.`
        : 'Стена не выдержала.';
  const cause = !towers.length
    ? 'Башен не было, и врагов это устроило.'
    : story && story.blind > 1
      ? `${count(story.blind, 'башня стояла', 'башни стояли', 'башен стояли')} в тени утёса: луч до них не доходил.`
      : dry && idle
        ? `${count(dry, 'башня молчала', 'башни молчали', 'башен молчали')} без маны, а ${count(idle, 'луч светил', 'луча светили', 'лучей светили')} туда, где тихо.`
        : dry
          ? `Маны не хватало: под конец без неё ${count(dry, 'башня', 'башни', 'башен')} из ${towers.length}.`
          : iron > s.enemies.length * 0.4
            ? 'Дошли панцирники: одному лучу их латы не по зубам.'
            : idle > crystals.length / 2
              ? 'Большая часть лучей светила туда, где врагов не было.'
              : `Башни стреляли до конца, но врагов ${left > 60 ? 'было слишком много' : 'оказалось больше, чем огня'}.`;

  const lines: string[] = [],
    first = reports.find(r => r.castleLost > 0),
    worst = reports
      .slice(0, -1)
      .reduce((a, r) => (r.castleLost > (a?.castleLost ?? 0) ? r : a), undefined as (typeof reports)[number] | undefined),
    hero = [...towers].sort((a, b) => b.kills - a.kills)[0],
    kills = stats.kills.infantry + stats.kills.pack + stats.kills.armor;
  if (first && first !== last) lines.push(`Волна ${first.n}: первый удар по стене`);
  if (worst && worst !== first && worst.castleLost >= 15) lines.push(`Волна ${worst.n}: самая тяжёлая из отбитых`);
  if (hero?.kills) lines.push(`Лучшая башня: ${TOWERS[hero.kind].name}, уровень ${hero.level}, на счету ${hero.kills}`);
  if (kills) lines.push(`Врагов рассыпалось: ${kills}${stats.kills.armor ? `, в латах ${stats.kills.armor}` : ''}`);
  if (story?.line) lines.push(story.line);
  if (stats.lost) lines.push(`Сломано башен в поле: ${stats.lost}`);
  if (stats.aims) lines.push(`Лучи переставлены ${count(stats.aims, 'раз', 'раза', 'раз')}`);

  const kinds = new Set(towers.map(t => t.kind)),
    level = towers.reduce((n, t) => n + t.level, 0) / (towers.length || 1);
  const advice =
    towers.length < 3
      ? 'Поставьте хотя бы три башни с разных сторон: у замка сразу три кристалла.'
      : aims < 1.5 || (aims < 4 && idle > 1 && idle > crystals.length / 2)
        ? 'Во время волны забирайте лучи у башен, где тихо. На паузе это тоже можно.'
        : story?.advice
          ? story.advice
          : crystals.length < 4 && s.wave > 5
            ? 'Купите четвёртый кристалл пораньше: лучей меньше, чем башен, хватает ненадолго.'
            : s.source.rate < crystals.length * 2.6
              ? 'Источник отставал от кристаллов. Усиливайте их по очереди.'
              : kinds.size === 1
                ? `Одной башней «${TOWERS[towers[0].kind].name}» всех не остановить. Смешайте хотя бы два вида.`
                : level < 1.7
                  ? 'Улучшайте башни: луч тот же, а урон с каждым уровнем почти вдвое больше.'
                  : !towers.some(t => t.kind === 'frost')
                    ? 'Поставьте Стужу рядом с Пламенем: замёрзшие дольше стоят в огне.'
                    : !towers.some(t => beams(t.id) > 1)
                      ? 'Сводите два луча там, где идут панцирники.'
                      : stats.lost > 2
                        ? 'В поле башни ломают. Ставьте их на холмы, а в поле чините в затишье.'
                        : dry
                          ? 'Башен больше, чем маны. Лучше усилить источник, чем ставить ещё одну.'
                          : 'Зовите волну раньше, когда замок цел: за смелость платят.';
  return {
    title: `Замок пал на ${s.wave}-й волне`,
    why: `${held ? `Отбито ${count(held, 'волна', 'волны', 'волн')}. ` : ''}${where} ${cause}`,
    lines,
    advice,
  };
}
export const SPELLS: Record<SpellKind, { name: string; about: string; good: string }> = {
  meteor: { name: 'Метеор', about: 'Падает с неба и бьёт всех в круге', good: 'толпа, осадные и шаманы' },
  quake: { name: 'Дрожь земли', about: 'Выбрасывает землекопов наружу и сбивает с ног идущих', good: 'землекопы' },
  dome: { name: 'Купол', about: 'Восемь секунд не пропускает удары по башне или стене', good: 'осадные и прорыв у стены' },
  tide: { name: 'Прилив', about: 'Шесть секунд все лучи несут вдвое больше маны', good: 'когда горячо везде' },
};
