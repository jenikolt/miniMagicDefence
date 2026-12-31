// Тексты игры: башни, враги, обучение, итог обороны. Правила — src/sim, здесь только слова и выбор слов по состоянию.
import { mapStory } from './content-map';
export { MODIFIERS, mapName, mapNotes, type MapNote } from './content-map';
import { RELAY as MAST, sourceCost } from '../sim/numbers';
import { bestCast } from '../sim/aid';
import { promising } from '../sim/masts';
import type { ComboKind, EnemyKind, Level, Path, Side, SpellKind, State, TowerKind } from '../sim/schema';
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
/** Два пути третьего уровня: name — имя, about — что меняется, good — против кого. */
export const PATHS: Record<TowerKind, Record<Path, { name: string; about: string; good: string }>> = {
  spark: {
    a: { name: 'Гроза', about: 'Молния проходит через девятерых и почти не слабеет', good: 'стаи и толпы' },
    b: { name: 'Разряд', about: 'Два удара вместо цепи, зато латы их не держат', good: 'панцирники, осадные, вожаки' },
  },
  flame: {
    a: { name: 'Огненная река', about: 'Поджигает целую полосу дороги, и горит она дольше', good: 'длинные колонны' },
    b: { name: 'Жерло', about: 'Стреляет реже, но взрывом: бьёт сразу и всех в круге', good: 'быстрые и латы' },
  },
  frost: {
    a: { name: 'Вьюга', about: 'Круг холода шире и держится дольше', good: 'толпы, рядом с другими башнями' },
    b: { name: 'Оковы', about: 'Круг меньше, но враг застывает на месте', good: 'прорыв, латы' },
  },
  ray: {
    a: { name: 'Веер', about: 'Жжёт троих сразу, каждого слабее', good: 'отряды' },
    b: { name: 'Игла', about: 'Бьёт дальше и раскаляется вдвое сильнее, но дольше переводит взгляд', good: 'вожаки, осадные' },
  },
  gale: {
    a: { name: 'Смерч', about: 'Стягивает врагов в кучу под огонь других башен', good: 'толпы, рядом с Пламенем' },
    b: { name: 'Шквал', about: 'Отбрасывает вдвое дальше, даже тяжёлых', good: 'летуны, прорыв' },
  },
  depth: {
    a: { name: 'Разлом', about: 'Бьёт и тех, кто наверху, и сбивает их с ног', good: 'пехота рядом с башней' },
    b: { name: 'Гул', about: 'Слышит дальше и выбрасывает землекопов наружу', good: 'землекопы' },
  },
};
/** Сочетания стихий: need — какие две башни нужны рядом, about — что выходит. */
export const COMBOS: Record<ComboKind, { name: string; need: [TowerKind, TowerKind]; about: string }> = {
  shatter: { name: 'Стужа и Искра', need: ['frost', 'spark'], about: 'Молния бьёт замёрзших в полтора раза сильнее' },
  spread: { name: 'Пламя и Вихрь', need: ['flame', 'gale'], about: 'Ветер раздувает пожар: он шире и горит дольше' },
  crack: { name: 'Стужа и Луч', need: ['frost', 'ray'], about: 'Замёрзшие латы трескаются, и их берёт любой огонь' },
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
  warlord: { name: 'Воевода', many: 'Воевода', about: 'Трубит в рог, и войско вокруг бежит и бьёт быстрее', answer: 'Луч, а Стужа гасит ярость войска' },
  brood: { name: 'Праматерь стаи', many: 'Праматерь стаи', about: 'На ходу рожает зверей, пока жива', answer: 'Луч по ней, Искра по зверятам' },
  wyrm: { name: 'Змей', many: 'Змей', about: 'Летит от башни к башне, выпивает запас и гасит её лучи', answer: 'Вихрь роняет его, Луч жжёт. Погасший луч заменит другой кристалл' },
  mole: { name: 'Старый Крот', many: 'Старый Крот', about: 'Роет под башнями: земля проседает, и башня молчит', answer: 'Глубина, а Дрожь земли срывает подкоп' },
};

/** Шаг обучения: goal виден всегда, hint — после паузы без действия. ready и done знают партию и карту; без карты шаги идут везде. */
export interface Lesson {
  id: string;
  goal: string;
  hint: string;
  point: 'slot' | 'tower' | 'crystal' | 'source' | 'wave' | 'relay' | 'spell' | null;
  ready(s: State, l?: Level): boolean;
  done(s: State, l?: Level): boolean;
}
const close = (s: State) => s.enemies.some(e => s.towers.some(t => Math.hypot(e.x - t.cell.x, e.z - t.cell.z) < 7)),
  first = (l?: Level) => !l || l.mission.lesson;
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
const count = (n: number, one: string, few: string, many: string) => {
  const d = n % 10,
    h = n % 100;
  return `${n} ${d === 1 && h !== 11 ? one : d > 1 && d < 5 && (h < 12 || h > 14) ? few : many}`;
};
/** Главный виновник: кто проломил стену, чем его встречать, если такой башни не было, и что делать, если была. */
const CULPRIT: Record<EnemyKind, { broke: string; ruined: string; towers: TowerKind[]; none: string; few: string }> = {
  infantry: {
    broke: 'Стену проломила пехота',
    ruined: 'ломала пехота',
    towers: ['flame', 'spark'],
    none: 'Пехоту останавливают Пламя и Искра: поставьте их у дороги.',
    few: 'Пехоту встречайте дальше от замка: вторым рядом башен у той же дороги.',
  },
  pack: {
    broke: 'Стену прогрызла стая',
    ruined: 'ломала стая',
    towers: ['spark', 'frost'],
    none: 'Стаю держат Искра и Стужа: первая бьёт сразу нескольких, вторая не даёт добежать.',
    few: 'Стая бежит быстрее всех: ставьте Стужу перед Искрой, чтобы звери вязли под огнём.',
  },
  armor: {
    broke: 'Стену проломили панцирники',
    ruined: 'ломали панцирники',
    towers: ['ray'],
    none: 'Латы прожигает Луч: чем дольше светит в одного, тем сильнее. Искре нужен второй луч маны.',
    few: 'Панцирники идут долго: сводите на них два луча ещё у края долины.',
  },
  flyer: {
    broke: 'Стену разобрали летуны',
    ruined: 'ломали летуны',
    towers: ['gale', 'spark'],
    none: 'Против летунов поставьте Вихрь: он роняет их на землю, а там достанет любая башня.',
    few: 'Вихрь роняет летунов на землю. Ставьте его на прямой от входа к замку, а не у дороги.',
  },
  digger: {
    broke: 'Стену подкопали землекопы',
    ruined: 'ломали землекопы',
    towers: ['depth'],
    none: 'Под землёй бьёт только Глубина. Нет её — Дрожь земли выбросит землекопов наружу.',
    few: 'Трещины показывают, где выйдет землекоп: дайте луч Глубине рядом или держите Дрожь наготове.',
  },
  siege: {
    broke: 'Стену разбили осадные',
    ruined: 'ломали осадные',
    towers: ['ray'],
    none: 'Осадных быстрее всех жжёт Луч: ставьте его ближе к дороге, а не за спиной у других.',
    few: 'Осадный встаёт поодаль и бьёт одну башню. Закройте её Куполом, пока другие его жгут.',
  },
  leech: {
    broke: 'Стену обрушили пожиратели маны',
    ruined: 'ломали пожиратели маны',
    towers: ['flame', 'spark'],
    none: 'Пожирателей быстрее всего берут Пламя и Искра: они идут туда, где светит луч.',
    few: 'Пожиратель идёт на луч. Уведите луч к другой башне, и он повернёт под огонь.',
  },
  shaman: {
    broke: 'Стену добили шаманы',
    ruined: 'ломали шаманы',
    towers: ['flame', 'spark'],
    none: 'Щит шамана первым снимают Пламя и Искра: они бьют сразу многих.',
    few: 'Метеор в середину отряда бьёт и щиты, и самого шамана.',
  },
  warlord: {
    broke: 'Стену проломил Воевода',
    ruined: 'ломал Воевода',
    towers: ['ray'],
    none: 'Воеводу прожигает Луч: он один долго стоит под лучом, и накал растёт.',
    few: 'Рог Воеводы гонит войско вперёд. Стужа гасит ярость, а Дрожь земли срывает замах.',
  },
  brood: {
    broke: 'Стену прогрызла Праматерь стаи',
    ruined: 'ломала Праматерь стаи',
    towers: ['ray', 'spark'],
    none: 'Праматерь надо убить раньше, чем она наплодит стаю: Луч по ней, Искра по зверятам.',
    few: 'Чем дольше живёт Праматерь, тем больше зверей. Встречайте её у края долины.',
  },
  wyrm: {
    broke: 'Стену разбил Змей',
    ruined: 'ломал Змей',
    towers: ['gale', 'ray'],
    none: 'Змея роняет на землю Вихрь, а дальше его жгут все.',
    few: 'Змей гасит лучи той башни, что светит ярче. Сразу дайте ей другой кристалл.',
  },
  mole: {
    broke: 'Стену подкопал Старый Крот',
    ruined: 'ломал Старый Крот',
    towers: ['depth'],
    none: 'Крота под землёй достаёт только Глубина, а Дрожь земли выбросит его наружу.',
    few: 'Крот целит в самую сильную башню. Закройте её Куполом, когда земля пойдёт трещинами.',
  },
};
const chief = (o: Record<EnemyKind, number>) => (Object.entries(o) as [EnemyKind, number][]).sort((a, b) => b[1] - a[1])[0];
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
    harm = Object.values(stats.harm).reduce((n, v) => n + v, 0),
    [foe, hurt] = chief(stats.harm),
    // виновник назван, только если он и правда выделяется
    guilty = harm && hurt > harm * 0.35 ? CULPRIT[foe] : null,
    ready = guilty && towers.some(t => guilty.towers.includes(t.kind)),
    aims = stats.aims / Math.max(1, s.wave),
    story = l && !l.mission.lesson ? mapStory(l, s) : null;

  const where =
    total && most > total * 0.7
      ? `${guilty?.broke ?? 'Стену проломили'} ${FROM[side]}.`
      : total
        ? guilty
          ? `${guilty.broke}: шли отовсюду, больше всего ${FROM[side]}.`
          : `Били отовсюду, сильнее всего ${FROM[side]}.`
        : `${guilty?.broke ?? 'Стена не выдержала'}.`;
  const cause = !towers.length
    ? 'Башен не было, и врагов это устроило.'
    : guilty && !ready
      ? 'Подходящей башни против них не нашлось.'
      : story && story.blind > 1
        ? `${count(story.blind, 'башня стояла', 'башни стояли', 'башен стояли')} в тени утёса: луч до них не доходил.`
        : dry && idle
          ? `${count(dry, 'башня молчала', 'башни молчали', 'башен молчали')} без маны, а ${count(idle, 'луч светил', 'луча светили', 'лучей светили')} туда, где тихо.`
          : dry
            ? `Маны не хватало: под конец без неё ${count(dry, 'башня', 'башни', 'башен')} из ${towers.length}.`
            : idle > crystals.length / 2
              ? 'Большая часть лучей светила туда, где врагов не было.'
              : `Башни стреляли до конца, но врагов ${left > 60 ? 'было слишком много' : 'оказалось больше, чем огня'}.`;

  const lines: string[] = [],
    first = reports.find(r => r.castleLost > 0),
    worst = reports
      .slice(0, -1)
      .reduce((a, r) => (r.castleLost > (a?.castleLost ?? 0) ? r : a), undefined as (typeof reports)[number] | undefined),
    hero = [...towers].sort((a, b) => b.kills - a.kills)[0],
    kills = Object.values(stats.kills).reduce((n, v) => n + v, 0),
    casts = Object.values(stats.casts).reduce((n, v) => n + v, 0),
    loved = (Object.entries(stats.casts) as [SpellKind, number][]).sort((a, b) => b[1] - a[1])[0],
    [wrecker, broken] = chief(stats.broke);
  if (first && first !== last) lines.push(`Волна ${first.n}: первый удар по стене`);
  if (worst && worst !== first && worst.castleLost >= 15) lines.push(`Волна ${worst.n}: самая тяжёлая из отбитых`);
  if (hero?.kills) lines.push(`Лучшая башня: ${TOWERS[hero.kind].name}, уровень ${hero.level}, на счету ${hero.kills}`);
  if (kills)
    lines.push(
      `Врагов рассыпалось: ${kills}${stats.kills.digger ? `, из них землекопов ${stats.kills.digger}` : stats.kills.flyer ? `, из них летунов ${stats.kills.flyer}` : ''}`,
    );
  if (story?.line) lines.push(story.line);
  if (stats.lost)
    lines.push(
      `Построек сломано: ${stats.lost}${stats.lost > 2 && broken > stats.lost * 0.4 ? `, чаще всего ${CULPRIT[wrecker].ruined}` : ''}`,
    );
  if (casts) lines.push(`Заклинаний сотворено: ${casts}${casts > 3 ? `, любимое — ${SPELLS[loved[0]].name}` : ''}`);
  if (stats.aims) lines.push(`Лучи переставлены ${count(stats.aims, 'раз', 'раза', 'раз')}`);

  const kinds = new Set(towers.map(t => t.kind)),
    level = towers.reduce((n, t) => n + t.level, 0) / (towers.length || 1);
  const advice =
    towers.length < 3
      ? 'Поставьте хотя бы три башни с разных сторон: у замка сразу три кристалла.'
      : guilty && !ready
        ? guilty.none
        : guilty && foe !== 'infantry' && hurt > harm / 2
          ? guilty.few
          : aims < 1.5 || (aims < 4 && idle > 1 && idle > crystals.length / 2)
            ? 'Во время волны забирайте лучи у башен, где тихо. На паузе это тоже можно.'
            : story?.advice
              ? story.advice
              : !casts && s.wave > 5
                ? 'Мана в хранилище копится не только для лучей. Метеор или Купол спасают волну, когда лучи не успевают.'
                : crystals.length < 4 && s.wave > 5
                  ? 'Купите четвёртый кристалл пораньше: лучей меньше, чем башен, хватает ненадолго.'
                  : s.source.rate < crystals.length * 2.6
                    ? 'Источник отставал от кристаллов. Усиливайте их по очереди.'
                    : kinds.size === 1
                      ? `Одной башней «${TOWERS[towers[0].kind].name}» всех не остановить. Смешайте хотя бы два вида.`
                      : level < 1.7
                        ? 'Улучшайте башни: луч тот же, а урон с каждым уровнем больше чем вдвое.'
                        : !towers.some(t => t.kind === 'frost')
                          ? 'Поставьте Стужу рядом с Пламенем: замёрзшие дольше стоят в огне.'
                          : !towers.some(t => beams(t.id) > 1)
                            ? 'Сводите два луча там, где идут панцирники.'
                            : guilty && harm > 60
                              ? guilty.few
                              : stats.lost > 2 && broken > stats.lost * 0.4
                                ? CULPRIT[wrecker].few
                                : dry
                                  ? 'Башен больше, чем маны. Лучше усилить источник, чем ставить ещё одну.'
                                  : 'Зовите волну раньше, когда замок цел: за смелость платят.';
  return {
    title: `Замок пал на ${s.wave}-й волне`,
    why: `${held ? `${held % 10 === 1 && held % 100 !== 11 ? 'Отбита' : 'Отбито'} ${count(held, 'волна', 'волны', 'волн')}. ` : ''}${where} ${cause}`,
    lines,
    advice,
  };
}
export const SPELLS: Record<SpellKind, { name: string; about: string; good: string }> = {
  meteor: { name: 'Метеор', about: 'Падает с неба и бьёт всех в круге', good: 'толпа, осадные и шаманы' },
  quake: { name: 'Дрожь земли', about: 'Выбрасывает землекопов наружу и сбивает с ног идущих', good: 'землекопы' },
  dome: { name: 'Купол', about: 'Пять секунд не пропускает удары по башне или стене', good: 'осадные и прорыв у стены' },
  tide: { name: 'Прилив', about: 'Шесть секунд все лучи несут вдвое больше маны', good: 'когда горячо везде' },
};
