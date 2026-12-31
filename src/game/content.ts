// Тексты игры: башни, враги, обучение, итог обороны. Правила — src/sim, здесь только слова и выбор слов по состоянию.
import { homeOf } from './content-map';
export { MODIFIERS, homeNote, homeOf, mapName, mapNotes, type MapNote } from './content-map';
export { epilogue } from './content-end';
import { BOSS, RELAY as MAST, buildCost, sourceCost, upgradeCost } from '../sim/numbers';
import { bestCast } from '../sim/aid';
import { bossesOf } from '../sim/bosses';
import { promising } from '../sim/masts';
import type { BossKind, ComboKind, EnemyKind, Level, Path, Side, SpellKind, State, TowerKind } from '../sim/schema';
export const TOWERS: Record<TowerKind, { name: string; about: string; good: string; bad: string }> = {
  spark: { name: 'Искра', about: 'Молния прыгает с одного врага на другого', good: 'стая и мокрые враги', bad: 'панцирники' },
  flame: {
    name: 'Пламя',
    about: 'Поджигает землю под ногами',
    good: 'пехота, пожиратели, шаманы',
    bad: 'быстрые, летуны и латы; болото и брод',
  },
  frost: { name: 'Стужа', about: 'Замедляет вдвое всех в круге', good: 'стая, рядом с другой башней', bad: 'сама ранит слабо' },
  ray: {
    name: 'Луч',
    about: 'Жжёт одного врага, и чем дольше, тем сильнее',
    good: 'панцирники, осадные',
    bad: 'стая: пока переведёт, добегут',
  },
  gale: { name: 'Вихрь', about: 'Роняет летунов на землю и отбрасывает лёгких', good: 'летуны', bad: 'тяжёлых не сдвинет, ранит слабо' },
  depth: { name: 'Глубина', about: 'Бьёт под землёй всех, кто рядом', good: 'землекопы', bad: 'летуны; остальных едва тревожит' },
};
/** «Поставьте …»: имена башен в винительном падеже. */
export const TOWER_ACC: Record<TowerKind, string> = { spark: 'Искру', flame: 'Пламя', frost: 'Стужу', ray: 'Луч', gale: 'Вихрь', depth: 'Глубину' };
/** Два пути третьего уровня: name — имя, about — что меняется и чем платишь (до 45 знаков, интерфейс пишет его и со строчной), good — против кого (до 25). Чисел здесь нет: их ставит интерфейс. */
export const PATHS: Record<TowerKind, Record<Path, { name: string; about: string; good: string }>> = {
  spark: {
    a: { name: 'Гроза', about: 'Цепь длиннее, и молния почти не слабеет', good: 'стаи и толпы' },
    b: { name: 'Разряд', about: 'Цепь короче, зато пробивает латы', good: 'панцирники и Воевода' },
  },
  flame: {
    a: { name: 'Огненная река', about: 'Поджигает полосу дороги, горит дольше', good: 'длинные колонны' },
    b: { name: 'Жерло', about: 'Стреляет реже, но взрывом и сквозь латы', good: 'быстрые и панцирники' },
  },
  frost: {
    a: { name: 'Вьюга', about: 'Морозит чаще, дальше и шире', good: 'летуны издалека' },
    b: { name: 'Оковы', about: 'Круг уже, но враг застывает на месте', good: 'пехота и пожиратели маны' },
  },
  ray: {
    a: { name: 'Веер', about: 'Жжёт нескольких разом, но каждого слабее', good: 'шаманы и Праматерь' },
    b: { name: 'Игла', about: 'Дальше и горячее, целит в самого крепкого', good: 'осадные, Воевода и Змей' },
  },
  gale: {
    a: { name: 'Смерч', about: 'Стягивает врагов в кучу под огонь', good: 'летуны и плотные толпы' },
    b: { name: 'Шквал', about: 'Отбрасывает дальше, даже тяжёлых', good: 'осадные и Змей' },
  },
  depth: {
    a: { name: 'Разлом', about: 'Бьёт и сбивает с ног тех, кто наверху', good: 'стаи у самой башни' },
    b: { name: 'Гул', about: 'Слышит дальше, выбрасывает землекопов', good: 'землекопы, Старый Крот' },
  },
};
/** Сочетания стихий: need — какие две башни нужны рядом, about — что выходит (без имён: интерфейс пишет его и со строчной), how — как поставить. */
export const COMBOS: Record<ComboKind, { name: string; need: [TowerKind, TowerKind]; about: string; how: string }> = {
  shatter: { name: 'Стужа и Искра', need: ['frost', 'spark'], about: 'Молния бьёт замёрзших сильнее и не слабеет на них', how: 'Искра должна доставать туда, где морозит Стужа' },
  spread: { name: 'Пламя и Вихрь', need: ['flame', 'gale'], about: 'Ветер раздувает пожар: он шире и горит дольше', how: 'Порыв Вихря должен долетать до горящей земли' },
  crack: { name: 'Стужа и Луч', need: ['frost', 'ray'], about: 'Замёрзшие латы трескаются от луча, и их берут молния и огонь', how: 'Луч и Стужа должны бить одну дорогу' },
};
/** Призма: about — что делает, how — куда ставить. */
export const RELAY = {
  name: 'Призма',
  about: 'На утёсе ловит ману неба и сама кормит до четырёх башен. Внизу обводит луч вокруг скалы',
  how: 'Лучшее место — плита на утёсе. Внизу нужна клетка, куда доходит луч замка',
};
export const ENEMIES: Record<EnemyKind, { name: string; many: string; about: string; answer: string }> = {
  infantry: { name: 'Пехотинец', many: 'Пехота', about: 'Идёт к замку. Башню в поле по дороге не пропустит', answer: 'Пламя, Искра или Стужа' },
  pack: { name: 'Зверь', many: 'Стая', about: 'Бежит вдвое быстрее пехоты, на башни не отвлекается', answer: 'Искра и Стужа' },
  armor: {
    name: 'Панцирник',
    many: 'Панцирники',
    about: 'Идёт медленно: торопиться в таких латах незачем',
    answer: 'Луч, Искре нужен второй луч маны',
  },
  flyer: {
    name: 'Летун',
    many: 'Летуны',
    about: 'Летит напрямик к замку, по пути клюёт башни даже на холмах. Огонь на земле его не достаёт',
    answer: 'Вихрь или Искра',
  },
  digger: {
    name: 'Землекоп',
    many: 'Землекопы',
    about: 'Роет под холмами к башне или стене. Бугор — где он сейчас, трещины — где выйдет',
    answer: 'Глубина или Дрожь земли',
  },
  siege: {
    name: 'Осадный',
    many: 'Осадные',
    about: 'Встаёт поодаль и бьёт башни даже на холмах',
    answer: 'Луч или Искра, а башню закроет Купол',
  },
  leech: {
    name: 'Пожиратель маны',
    many: 'Пожиратели маны',
    about: 'Идёт на луч и пьёт из него ману',
    answer: 'Пламя или Искра, а луч можно увести',
  },
  shaman: { name: 'Шаман', many: 'Шаманы', about: 'Закрывает соседей щитом: пока щит цел, им не больно', answer: 'Пламя или Искра' },
  warlord: { name: 'Воевода', many: 'Воевода', about: 'Трубит в рог, и войско вокруг идёт и бьёт быстрее', answer: 'Луч. Стужа гасит ярость войска, Дрожь земли срывает замах' },
  brood: { name: 'Праматерь стаи', many: 'Праматерь стаи', about: 'Останавливается, воет и рожает зверей. И так, пока жива', answer: 'Луч по ней, Искра по зверятам' },
  wyrm: { name: 'Змей', many: 'Змей', about: 'Летит к башне, выпивает её запас и гасит лучи', answer: 'Вихрь роняет его на землю. Погасшей башне дайте другой кристалл' },
  mole: { name: 'Старый Крот', many: 'Старый Крот', about: 'Копает под сильную башню: земля проседает, и башня молчит', answer: 'Глубина. Дрожь земли выбросит его наружу, Купол убережёт башню' },
};
/** Вожаки в падежах и делах: gen — «до кого», he — местоимение, did — «сделал столько раз», towers — чем встречать, лучшее первым, why — почему именно этим. */
export const BOSSES: Record<BossKind, { short: string; gen: string; he: 'Он' | 'Она'; did: string; towers: TowerKind[]; why: string }> = {
  warlord: { short: 'Воевода', gen: 'Воеводы', he: 'Он', did: 'трубил', towers: ['ray', 'frost'], why: 'он идёт медленно, луч успеет раскалиться' },
  brood: { short: 'Праматерь', gen: 'Праматери', he: 'Она', did: 'выла', towers: ['ray', 'spark'], why: 'чем скорее она падёт, тем меньше зверей' },
  wyrm: { short: 'Змей', gen: 'Змея', he: 'Он', did: 'вдыхал ману', towers: ['gale', 'ray'], why: 'ветер роняет его на землю' },
  mole: { short: 'Старый Крот', gen: 'Старого Крота', he: 'Он', did: 'проваливал землю', towers: ['depth'], why: 'под землёй бьёт только она' },
};
/** Чем встречать вожака на этой земле: башни, которым она мешает, — в последнюю очередь. */
export const foilOf = (k: BossKind, l: Level): TowerKind[] => {
  const { weak } = homeOf(l),
    good = BOSSES[k].towers.filter(t => !weak.includes(t));
  return good.length ? good : BOSSES[k].towers;
};
/** Почему ставим именно эту башню: у первой в списке своя причина, у остальных — их дело. */
export const foilWhy = (k: BossKind, t: TowerKind) => (t === BOSSES[k].towers[0] ? BOSSES[k].why : t === 'frost' ? 'холод гасит ярость войска' : t === 'spark' ? 'молния достаёт сразу нескольких зверей' : 'он достаёт и в воздухе');

/** Шаг обучения: goal виден всегда, hint — после паузы без действия. ready и done знают партию и карту; без карты шаги идут везде.
 * say — те же слова точнее, по этой партии. once — новое в игре: «Пропустить обучение» его не гасит, а пройденное помнят и в других партиях. */
export interface Lesson {
  id: string;
  goal: string;
  hint: string;
  point: 'slot' | 'tower' | 'crystal' | 'source' | 'wave' | 'relay' | 'spell' | 'upgrade' | null;
  once?: boolean;
  ready(s: State, l?: Level): boolean;
  done(s: State, l?: Level): boolean;
  say?(s: State, l: Level): { goal: string; hint: string };
}
const close = (s: State) => s.enemies.some(e => s.towers.some(t => Math.hypot(e.x - t.cell.x, e.z - t.cell.z) < 7)),
  first = (l?: Level) => !l || l.mission.lesson,
  hurt = (s: State) => [...s.towers, ...s.relays].some(t => t.hp < t.maxHp * 0.6);
/** Башня у развилки, на которую хватает очков: из двух — та, что больше навоевала. */
export const forked = (s: State) => s.towers.filter(t => t.level === 2 && s.points >= upgradeCost(t.kind, 2)).sort((a, b) => b.dealt - a.dealt || b.kills - a.kills)[0];
/** Вожак через волну или в этой: kind и сколько волн до него. */
export function bossAhead(s: State, l: Level): { kind: BossKind; left: number } | null {
  for (const left of [0, 1]) {
    const kind = bossesOf(l, s.next.n + left)[0];
    if (kind) return { kind, left };
  }
  return null;
}
/** Какой башни против вожака ещё нет: null — хоть одна подходящая уже стоит. */
export const missing = (s: State, l: Level, k: BossKind): TowerKind | null => {
  const by = foilOf(k, l);
  return s.towers.some(t => by.includes(t.kind)) ? null : by[0];
};
/** Первая волна — башни, вторая — луч, третья — источник: всё на учебной карте. Призма и заклинание — на первой же карте, где они помогут. */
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
    once: true,
    goal: 'На утёсе есть ровная плита. Поставьте туда призму',
    hint: 'Она ловит ману неба и сама кормит до четырёх ближних башен. Лучи останутся другим',
    point: 'relay',
    ready: (s, l) => !!l && s.phase === 'calm' && s.wave > 1 && s.towers.length > 3 && s.points >= MAST.cost && promising(s, l),
    done: s => s.stats.relays > 0 || s.wave > 7,
  },
  {
    // первая волна, где заклинание и правда выручит; что и куда, говорит hint()
    id: 'spell',
    goal: 'Самое время колдовать',
    hint: 'Заклинание тратит ману хранилища. Она же поддерживает лучи, когда источника мало',
    point: 'spell',
    ready: (s, l) => !!l && s.phase === 'wave' && s.wave > 3 && !!bestCast({ state: s, level: l }),
    done: s => Object.values(s.stats.casts).some(n => n > 0),
  },
  {
    // впервые хватает на третий уровень; кого вести и какой путь лучше, говорит advise()
    id: 'path',
    once: true,
    goal: 'Башня доросла до развилки: два пути',
    hint: 'Коснитесь её и выберите путь. Выбор навсегда, но плохого среди них нет',
    point: 'upgrade',
    ready: s => s.phase === 'calm' && s.wave > 2 && !hurt(s) && !!forked(s),
    done: s => s.towers.some(t => t.path) || s.stats.fallen.some(t => t.path) || s.wave > 14,
    say: s => ({ goal: `Башня «${TOWERS[(forked(s) ?? s.towers[0]).kind].name}» доросла до развилки: два пути`, hint: 'Коснитесь её и выберите путь. Выбор навсегда, но плохого среди них нет' }),
  },
  {
    // за волну до первого вожака, если встретить его нечем
    id: 'boss',
    once: true,
    goal: 'Скоро придёт вожак, а встретить его нечем',
    hint: 'Поставьте башню, которая его остановит',
    point: 'slot',
    ready: (s, l) => {
      const b = !!l && s.phase === 'calm' && s.wave > BOSS.every - 3 && s.wave < BOSS.every && bossAhead(s, l),
        t = b && missing(s, l, b.kind);
      return !!t && s.points >= buildCost(t, s.towers.length);
    },
    done: (s, l) => s.wave >= BOSS.every || (!!l && !missing(s, l, bossesOf(l, BOSS.every)[0])),
    say(s, l) {
      const { kind, left } = bossAhead(s, l) ?? { kind: bossesOf(l, BOSS.every)[0], left: 0 },
        t = missing(s, l, kind) ?? foilOf(kind, l)[0];
      return { goal: `${left ? 'Через волну придёт' : 'Следом идёт'} ${ENEMIES[kind].name}`, hint: `Поставьте ${TOWER_ACC[t]}: ${foilWhy(kind, t)}` };
    },
  },
  {
    // несколько секунд затишья после первой потери: дальше напоминать незачем
    id: 'wreck',
    goal: 'Башню сломали. Обломки на холме — тоже очки',
    hint: 'С холма возвращается больше половины вложенного, из поля ничего. Чинить можно в затишье',
    point: null,
    ready: s => s.phase === 'calm' && s.wave > 3 && (s.calm ?? 0) > 11 && s.stats.reports.find(r => r.towersLost)?.n === s.wave,
    done: () => false,
  },
];

/** Откуда, словами экрана: сторон света на карте нет. */
export const FROM: Record<Side, string> = { n: 'справа сверху', e: 'справа снизу', s: 'слева снизу', w: 'слева сверху' };
/** «1 волна, 2 волны, 5 волн». */
export const count = (n: number, one: string, few: string, many: string) => {
  const d = n % 10,
    h = n % 100;
  return `${n} ${d === 1 && h !== 11 ? one : d > 1 && d < 5 && (h < 12 || h > 14) ? few : many}`;
};
/** «Искра, Луч и Глубина». */
export const list = (a: string[]) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} и ${a.at(-1)}` : (a[0] ?? ''));
export const SPELLS: Record<SpellKind, { name: string; about: string; good: string }> = {
  meteor: { name: 'Метеор', about: 'Падает с неба и бьёт всех в круге', good: 'толпа, осадные и шаманы' },
  quake: { name: 'Дрожь земли', about: 'Выбрасывает землекопов наружу и сбивает с ног идущих', good: 'землекопы' },
  dome: { name: 'Купол', about: 'Пять секунд не пропускает удары по башне или стене', good: 'осадные и прорыв у стены' },
  tide: { name: 'Прилив', about: 'Шесть секунд все лучи несут вдвое больше маны', good: 'когда горячо везде' },
};
