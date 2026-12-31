// Итог обороны: почему пал замок и что сделать иначе. Всё — по следам этой партии; ход по волнам и отличившихся рассказывает chronicle.ts.
import { BOSSES, COMBOS, ENEMIES, FROM, PATHS, SPELLS, TOWERS, TOWER_ACC, count, list } from './content';
import { homeOf, mapStory } from './content-map';
import { isBoss } from '../sim/bosses';
import { reach } from '../sim/numbers';
import type { ComboKind, EnemyKind, Level, Path, Side, SpellKind, State, Tower, TowerKind } from '../sim/schema';

/** Чем отвечать: use — башня (null — заклинание или приём), path — только на этом пути. Совет не назовёт башню, которой мешает земля. */
interface Reply {
  use: TowerKind | null;
  path?: Path;
  text: string;
}
/** Виновник: кто проломил стену, чем его встречать, если нечем было (replies), и что ещё сделать, если было: первое из few, чего у игрока нет; последнее годится всегда. */
export const CULPRIT: Record<EnemyKind, { broke: string; ruined: string; replies: Reply[]; few: Reply[] }> = {
  infantry: {
    broke: 'Стену проломила пехота',
    ruined: 'ломала пехота',
    replies: [
      { use: 'flame', text: 'Пехоту останавливает Пламя: поставьте его у дороги.' },
      { use: 'spark', text: 'Искра бьёт пехоту цепью, пока та идёт строем.' },
      { use: 'frost', text: 'Стужа придержит пехоту, и остальные башни успеют.' },
    ],
    few: [
      { use: 'flame', path: 'a', text: 'Пламя на пути «Огненная река» поджигает целую полосу дороги: горит вся колонна.' },
      { use: null, text: 'Пехоту встречайте дальше от замка: вторым рядом башен у той же дороги.' },
    ],
  },
  pack: {
    broke: 'Стену прогрызла стая',
    ruined: 'ломала стая',
    replies: [
      { use: 'spark', text: 'Искра бьёт сразу нескольких зверей.' },
      { use: 'frost', text: 'Стужа не даёт стае добежать.' },
    ],
    few: [
      { use: 'frost', text: 'Стая бежит быстрее всех: поставьте у дороги Стужу, чтобы звери вязли под огнём.' },
      { use: 'spark', path: 'a', text: 'Искра на пути «Гроза» проходит стаю насквозь и почти не слабеет.' },
      { use: 'frost', path: 'a', text: 'Стужа на пути «Вьюга» накрывает стаю широким кругом.' },
      { use: null, text: 'Стая не отвлекается на башни и бежит прямо к стене. Последний ряд обороны держите у самого замка.' },
    ],
  },
  armor: {
    broke: 'Стену проломили панцирники',
    ruined: 'ломали панцирники',
    replies: [
      { use: 'ray', text: 'Латы прожигает Луч: чем дольше светит в одного, тем сильнее.' },
      { use: 'flame', path: 'b', text: 'Пламя на пути «Жерло» бьёт сквозь латы.' },
      { use: 'spark', path: 'b', text: 'Искра на пути «Разряд» бьёт сквозь латы.' },
    ],
    few: [
      { use: 'frost', text: 'Рядом со Стужей латы трескаются под лучом, и тогда их берут молния и огонь.' },
      { use: 'ray', path: 'b', text: 'Луч на пути «Игла» раскаляется сильнее, и начинает он издали.' },
      { use: null, text: 'Панцирники идут долго: сводите на них два луча ещё у края долины.' },
    ],
  },
  flyer: {
    broke: 'Стену разобрали летуны',
    ruined: 'ломали летуны',
    replies: [
      { use: 'gale', text: 'Вихрь роняет летунов на землю, а там их достанет любая башня.' },
      { use: 'spark', text: 'Искра достаёт летунов и в воздухе.' },
      { use: 'ray', text: 'Луч достаёт летунов и в воздухе.' },
    ],
    few: [
      { use: 'gale', text: 'Вихрь роняет летунов на землю. Ставьте его на прямой от входа к замку, а не у дороги.' },
      { use: 'gale', path: 'b', text: 'Вихрь на пути «Шквал» дольше держит летунов на земле.' },
      { use: null, text: 'Летуны летят от входа к замку напрямик. Башни против них ставьте на этой прямой, а не у дороги.' },
    ],
  },
  digger: {
    broke: 'Стену подкопали землекопы',
    ruined: 'ломали землекопы',
    replies: [
      { use: 'depth', text: 'Под землёй из башен бьёт только Глубина.' },
      { use: null, text: 'Дрожь земли выбрасывает землекопов наружу, под огонь остальных.' },
    ],
    few: [
      { use: 'depth', text: 'Трещины показывают, где выйдет землекоп: дайте луч Глубине рядом.' },
      { use: 'depth', path: 'b', text: 'Глубина на пути «Гул» слышит дальше и сама выбрасывает землекопов наружу.' },
      { use: null, text: 'Трещины показывают, где выйдет землекоп: держите Дрожь земли наготове.' },
    ],
  },
  siege: {
    broke: 'Стену разбили осадные',
    ruined: 'ломали осадные',
    replies: [
      { use: 'ray', text: 'Осадных быстрее всех жжёт Луч: ставьте его ближе к дороге.' },
      { use: 'flame', path: 'b', text: 'Пламя на пути «Жерло» бьёт сквозь латы осадных.' },
      { use: null, text: 'Осадный бьёт одну башню: закройте её Куполом.' },
    ],
    few: [
      { use: 'ray', path: 'b', text: 'Луч на пути «Игла» достаёт осадных издали и жжёт сильнее.' },
      { use: null, text: 'Осадный встаёт поодаль и бьёт одну башню. Закройте её Куполом, пока другие его жгут.' },
    ],
  },
  leech: {
    broke: 'Стену обрушили пожиратели маны',
    ruined: 'ломали пожиратели маны',
    replies: [
      { use: 'flame', text: 'Пожирателей сжигает Пламя: они идут туда, где светит луч.' },
      { use: 'spark', text: 'Искра бьёт пожирателей, пока те пьют луч.' },
      { use: null, text: 'Пожирателя можно увести: он идёт за лучом.' },
    ],
    few: [
      { use: null, text: 'Пожиратель идёт на луч. Уведите луч к другой башне, и он повернёт под огонь.' },
    ],
  },
  shaman: {
    broke: 'Стену добили шаманы',
    ruined: 'ломали шаманы',
    replies: [
      { use: 'flame', text: 'Пламя жжёт весь отряд: щитов шамана на всех не хватит.' },
      { use: 'spark', text: 'Искра сбивает щиты сразу у нескольких.' },
      { use: null, text: 'Метеор в середину отряда бьёт и щиты, и самого шамана.' },
    ],
    few: [
      { use: null, text: 'Метеор в середину отряда бьёт и щиты, и самого шамана.' },
    ],
  },
  warlord: {
    broke: 'Стену проломил Воевода',
    ruined: 'ломал Воевода',
    replies: [
      { use: 'ray', text: 'Воеводу прожигает Луч: идёт тот медленно, и луч успевает раскалиться.' },
      { use: 'frost', text: 'Стужа гасит ярость, которую поднимает его рог.' },
    ],
    few: [
      { use: 'frost', text: 'Рог Воеводы гонит войско вперёд, а Стужа гасит эту ярость.' },
      { use: 'ray', path: 'b', text: 'Луч на пути «Игла» создан для одного врага, и Воевода как раз один.' },
      { use: null, text: 'Рог Воеводы гонит войско вперёд. Замах срывает Дрожь земли: ударьте, когда он остановится.' },
    ],
  },
  brood: {
    broke: 'Стену прогрызла Праматерь стаи',
    ruined: 'ломала Праматерь стаи',
    replies: [
      { use: 'ray', text: 'Праматерь прожигает Луч: чем скорее она падёт, тем меньше зверей.' },
      { use: 'spark', text: 'Зверят собирает Искра.' },
      { use: 'flame', text: 'Праматерь останавливается выть: тут её и жжёт Пламя.' },
    ],
    few: [
      { use: 'ray', path: 'b', text: 'Чем дольше живёт Праматерь, тем больше зверей. Луч на пути «Игла» справится скорее.' },
      { use: null, text: 'Чем дольше живёт Праматерь, тем больше зверей. Встречайте её у края долины двумя лучами.' },
    ],
  },
  wyrm: {
    broke: 'Стену разбил Змей',
    ruined: 'ломал Змей',
    replies: [
      { use: 'gale', text: 'Змея роняет на землю Вихрь, а там его жгут все.' },
      { use: 'ray', text: 'Луч достаёт Змея и в воздухе.' },
    ],
    few: [
      { use: 'gale', text: 'Вихрь роняет Змея на землю и срывает ему вдох.' },
      { use: null, text: 'Змей гасит ту башню, что светит ярче. Сразу дайте ей другой кристалл.' },
    ],
  },
  mole: {
    broke: 'Стену подкопал Старый Крот',
    ruined: 'ломал Старый Крот',
    replies: [
      { use: 'depth', text: 'Старого Крота под землёй достаёт только Глубина.' },
      { use: null, text: 'Дрожь земли выбросит Старого Крота наружу.' },
    ],
    few: [
      { use: 'depth', path: 'b', text: 'Глубина на пути «Гул» слышит Старого Крота раньше, чем он подроет башню.' },
      { use: null, text: 'Крот целит в самую сильную башню. Закройте её Куполом, когда он остановится под ней.' },
    ],
  },
};
const chief = (o: Record<EnemyKind, number>) => (Object.entries(o) as [EnemyKind, number][]).sort((a, b) => b[1] - a[1])[0];
/** Башни сочетания стояли обе, а сработать ему так и не довелось. */
const APART: Record<ComboKind, string> = {
  shatter: 'Стужа и Искра ни разу не сошлись на одной цели. Поставьте их рядом: молния крепче бьёт замёрзших.',
  spread: 'Пламя и Вихрь ни разу не сошлись. Поставьте их рядом: ветер раздувает пожар.',
  crack: 'Стужа и Луч ни разу не сошлись на одной цели. Рядом они сильнее: замёрзшие латы под лучом трескаются.',
};
/** С кем подружить Стужу, если её не было. */
const MATE: Partial<Record<TowerKind, string>> = {
  spark: 'Поставьте Стужу рядом с Искрой: молния крепче бьёт замёрзших.',
  flame: 'Поставьте Стужу рядом с Пламенем: замёрзшие дольше стоят в огне.',
  ray: 'Поставьте Стужу рядом с Лучом: замёрзшие латы под ним трескаются.',
};
/** Кем заменить башню, которой мешает земля. */
const SWAP: Record<TowerKind, TowerKind[]> = {
  spark: ['flame', 'frost'],
  flame: ['spark', 'frost'],
  frost: ['spark', 'flame'],
  ray: ['flame', 'spark', 'frost'],
  gale: ['spark', 'ray', 'frost'],
  depth: ['spark', 'flame', 'frost'],
};
/** Партия из старой версии: урон, пути и вожаков тогда не записывали. */
export const partial = (s: State) => s.stats.reports.some(r => r.hp < 0) || s.towers.some(t => !t.since);

/** Заголовок, почему пал замок, строки о партии, совет на следующую. С картой — и о ней. */
export function epilogue(s: State, l?: Level): { title: string; why: string; lines: string[]; advice: string } {
  const { stats, towers, crystals } = s,
    { reports } = stats,
    sum = (o: Record<string, number>) => Object.values(o).reduce((n, v) => n + v, 0),
    // замок добила последняя волна: судим по ней, а не по всей партии; в партии из старой версии по волнам не записано
    { harm: blows, breach } = sum(stats.last.harm) ? stats.last : stats,
    held = Math.max(0, s.wave - 1),
    beams = (id: number) => crystals.filter(c => c.tower === id).length,
    dry = towers.filter(t => t.hungry).length,
    // луч без дела: башня сыта и врагов рядом нет; луч призмы судим по тем, кого она кормит
    bored = (t: Tower) => t.mana > t.maxMana * 0.95 && !s.enemies.some(e => Math.hypot(e.x - t.cell.x - 0.5, e.z - t.cell.z - 0.5) < reach(t.kind, t.level, 1, t.path) + 1),
    idle = crystals.filter(c => {
      const fed = s.relays.find(r => r.id === c.tower)?.feeds.map(f => f.tower) ?? [c.tower];
      return towers.filter(t => fed.includes(t.id)).every(bored);
    }).length,
    left = s.enemies.length + s.queue.length,
    harm = sum(blows),
    [foe, hurt] = chief(blows),
    { place, weak } = l ? homeOf(l) : { place: '', weak: [] as TowerKind[] },
    fits = (k: TowerKind | null) => !k || !weak.includes(k),
    // виновник назван, только если он и правда выделяется
    guilty = harm && hurt > harm * 0.35 ? CULPRIT[foe] : null,
    // виновнику — сторона, откуда он пришёл: обойдя замок, он бьёт стену и с другой. Без виновника — место пролома
    sides = (Object.entries(guilty ? (stats.last.came[foe] ?? {}) : breach) as [Side, number][]).sort((a, b) => b[1] - a[1]),
    [side, most] = sides[0] ?? ['n', 0],
    total = sides.reduce((n, q) => n + q[1], 0),
    /** Было ли чем ответить: обещанный путь считается, только если его выбрали. */
    suits = (k: EnemyKind, t: { kind: TowerKind; path: Path | null }) => CULPRIT[k].replies.some(r => r.use === t.kind && (!r.path || r.path === t.path)),
    armed = (k: EnemyKind) => towers.some(t => suits(k, t)),
    /** Подходящая башня была, но её сломали в этой волне или в прошлой: последняя из таких. */
    gone = (k: EnemyKind) => (armed(k) ? undefined : stats.fallen.filter(t => t.end === 'broken' && t.until >= s.wave - 1 && suits(k, t)).at(-1)),
    /** Лучшие ответы, которым земля не мешает: два коротких или один. */
    reply = (k: EnemyKind) => {
      const good = CULPRIT[k].replies.filter(r => fits(r.use)),
        [a, b] = good.length ? good : CULPRIT[k].replies,
        // карточка врага зовёт башню, которой мешает земля: говорим об этом прямо, иначе совет спорит с карточкой
        main = CULPRIT[k].replies[0].use,
        but = main && !fits(main) && good.length ? `${TOWERS[main].name} здесь слабее обычного. ` : '',
        both = b ? `${but}${a.text} ${b.text}` : '';
      return both && both.length <= 165 ? both : but + a.text;
    },
    /** Что ещё не пробовали; всё есть — общий совет. */
    few = (k: EnemyKind) => (CULPRIT[k].few.find(r => r.use && fits(r.use) && !towers.some(t => t.kind === r.use && (!r.path || t.path === r.path))) ?? CULPRIT[k].few.at(-1)!).text,
    ready = guilty && armed(foe),
    ruin = guilty ? gone(foe) : undefined,
    them = isBoss(foe) ? (BOSSES[foe].he === 'Он' ? 'него' : 'неё') : 'них',
    aims = stats.aims / Math.max(1, s.wave),
    story = l && !l.mission.lesson ? mapStory(l, s) : null,
    old = partial(s),
    // вожак, который пережил замок
    lord = stats.bosses.find(b => b.by === null),
    aliens = towers.filter(t => weak.includes(t.kind)),
    alien = aliens.length > towers.length / 2 ? weak.reduce((a, k) => (towers.filter(t => t.kind === k).length > towers.filter(t => t.kind === a).length ? k : a)) : null;

  const where =
    total && most > total * 0.7
      ? `${guilty?.broke ?? 'Стену проломили'} ${FROM[side]}.`
      : total
        ? guilty
          ? `${guilty.broke}: шли с разных сторон, больше всего ${FROM[side]}.`
          : `Били отовсюду, сильнее всего ${FROM[side]}.`
        : `${guilty?.broke ?? 'Стена не выдержала'}.`;
  const cause = !towers.length
    ? 'Башен не было, и врагов это устроило.'
    : guilty && !ready
      ? ruin
        ? `Башню против ${them} («${TOWERS[ruin.kind].name}») сломали на ${ruin.until}-й волне.`
        : `Подходящей башни против ${them} не нашлось.`
      : lord
        ? `${foe === lord.kind && guilty ? BOSSES[lord.kind].he : ENEMIES[lord.kind].name} ${BOSSES[lord.kind].he === 'Он' ? 'дожил' : 'дожила'} до конца${lord.tricks ? ` и ${BOSSES[lord.kind].did} ${count(lord.tricks, 'раз', 'раза', 'раз')}` : ''}.`
        : story && story.blind > 1
          ? `${count(story.blind, 'башня стояла', 'башни стояли', 'башен стояли')} в тени утёса: луч до них не доходил.`
          : dry && idle
            ? `${count(dry, 'башня молчала', 'башни молчали', 'башен молчали')} без маны, а ${count(idle, 'луч светил', 'луча светили', 'лучей светили')} туда, где тихо.`
            : alien
              ? `Земля была против: ${place.toLowerCase()} ${TOWERS[alien].name} бьёт слабее обычного, а таких башен стояло ${towers.filter(t => t.kind === alien).length} из ${towers.length}.`
              : dry
                ? `Маны не хватало: под конец без неё ${count(dry, 'башня', 'башни', 'башен')} из ${towers.length}.`
                : idle > crystals.length / 2
                  ? 'Большая часть лучей светила туда, где врагов не было.'
                  : `Башни стреляли до конца, но врагов ${left > 60 ? 'было слишком много' : 'оказалось больше, чем огня'}.`;

  const lines: string[] = [],
    kills = Object.values(stats.kills).reduce((n, v) => n + v, 0),
    casts = Object.values(stats.casts).reduce((n, v) => n + v, 0),
    loved = (Object.entries(stats.casts) as [SpellKind, number][]).sort((a, b) => b[1] - a[1])[0],
    [wrecker, broken] = chief(stats.broke),
    ways = [...new Set([...towers, ...stats.fallen].flatMap(t => (t.path ? [`«${PATHS[t.kind][t.path].name}»`] : [])))],
    pairs = (Object.entries(stats.combos) as [ComboKind, number][]).sort((a, b) => b[1] - a[1]),
    met = pairs.reduce((n, q) => n + q[1], 0),
    MIX: Record<ComboKind, string> = { shatter: 'молния по замёрзшим', spread: 'ветер в огонь', crack: 'луч по замёрзшим латам' };
  if (kills)
    lines.push(
      `Врагов рассыпалось: ${kills}${stats.kills.digger ? `, из них землекопов ${stats.kills.digger}` : stats.kills.flyer ? `, из них летунов ${stats.kills.flyer}` : ''}`,
    );
  if (ways.length) lines.push(`${ways.length > 1 ? 'Выбранные пути' : 'Выбранный путь'}: ${ways.length > 4 ? `${ways.slice(0, 4).join(', ')} и ещё ${ways.length - 4}` : list(ways)}`);
  if (met) lines.push(`Стихии сошлись ${count(met, 'раз', 'раза', 'раз')}${met > 3 ? `, чаще всего ${MIX[pairs[0][0]]}` : ''}`);
  if (story?.line) lines.push(story.line);
  if (stats.lost)
    lines.push(
      `Построек сломано: ${stats.lost}${stats.lost > 2 && broken > stats.lost * 0.4 ? `, чаще всего ${CULPRIT[wrecker].ruined}` : ''}`,
    );
  if (casts) lines.push(`Заклинаний сотворено: ${casts}${casts > 3 ? `, любимое — ${SPELLS[loved[0]].name}` : ''}`);
  if (stats.aims) lines.push(`Лучи переставлены ${count(stats.aims, 'раз', 'раза', 'раз')}`);

  const has = (k: TowerKind) => towers.some(t => t.kind === k),
    kinds = new Set(towers.map(t => t.kind)),
    level = towers.reduce((n, t) => n + t.level, 0) / (towers.length || 1),
    // обе башни сочетания стояли, а вместе ни разу не сработали
    apart = !old && s.wave > 8 ? pairs.map(q => q[0]).find(k => !stats.combos[k] && COMBOS[k].need.every(q => has(q) && fits(q))) : undefined,
    // Стужа усиливает соседа: берём того, кто у игрока был и кому земля не мешает
    mate = fits('frost') && !has('frost') ? (['spark', 'flame', 'ray'] as const).find(k => has(k) && fits(k)) : undefined;
  const advice =
    towers.length < 3
      ? 'Поставьте хотя бы три башни с разных сторон: у замка сразу три кристалла.'
      : guilty && !ready
        ? ruin
          ? `Башня «${TOWERS[ruin.kind].name}» против ${them} годилась, но не устояла. Раненую башню чините сразу, а в опасную минуту закройте её Куполом.`
          : reply(foe)
        : lord && !armed(lord.kind)
          ? reply(lord.kind)
          : guilty && foe !== 'infantry' && hurt > harm / 2
            ? few(foe)
            : aims < 1.5 || (aims < 4 && idle > 1 && idle > crystals.length / 2)
              ? 'Во время волны забирайте лучи у башен, где тихо. На паузе это тоже можно.'
              : alien
                ? `${place} ${TOWERS[alien].name} слабее обычного. Часть таких башен замените: поставьте ${TOWER_ACC[SWAP[alien].find(fits) ?? 'frost']}.`
                : story?.advice
                  ? story.advice
                  : lord
                    ? few(lord.kind)
                    : s.wave > 11 && !ways.length && !towers.some(t => t.level > 2)
                      ? 'Доведите хотя бы одну башню до третьего уровня: там она выбирает путь и бьёт намного сильнее.'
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
                                : apart
                                  ? APART[apart]
                                  : mate
                                    ? MATE[mate]!
                                    : !towers.some(t => beams(t.id) > 1)
                                      ? 'Сводите два луча там, где идут панцирники.'
                                      : guilty && harm > 60
                                        ? few(foe)
                                        : stats.lost > 2 && broken > stats.lost * 0.4
                                          ? few(wrecker)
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
