// Слова о карте: имя долины, строки карточки, условия. Имя и строки выводятся из самой карты, хранить их не нужно.
import { rng } from '../core/anim';
import { BOSSES, ENEMIES, TOWERS, foilOf, list } from './content';
import { traits, type Face } from '../sim/face';
import { bossesOf } from '../sim/bosses';
import { Sight } from '../sim/sight';
import { BOSS, SINCE, climate } from '../sim/numbers';
import { TOWER_KINDS, type EnemyKind, type Level, type ModifierId, type State, type TowerKind, type TroopKind } from '../sim/schema';

/** Условие карты: about — одной строкой, bad и good — чем грозит и чем помогает. */
export const MODIFIERS: Record<ModifierId, { name: string; about: string; bad: string; good: string }> = {
  drought: {
    name: 'Засуха',
    about: 'Источник слабее, зато очков больше, а сухая трава горит дольше',
    bad: 'Источник даёт на пятую часть меньше маны',
    good: 'На старте на 120 очков больше, земля под Пламенем горит дольше',
  },
  storm: {
    name: 'Гроза',
    about: 'Искра бьёт сильнее, пожары гаснут быстрее',
    bad: 'Земля под Пламенем горит недолго',
    good: 'Искра бьёт на две трети сильнее',
  },
  fog: {
    name: 'Туман',
    about: 'С холма не видно дальше. Башен в поле враги не замечают',
    bad: 'Высота холма не прибавляет дальности',
    good: 'Башню в поле враг бьёт, только если упёрся в неё',
  },
  swarm: {
    name: 'Год стай',
    about: 'Больше зверей: огонь они проскакивают, башен не трогают',
    bad: 'Быстрые проскакивают огонь',
    good: 'Звери не трогают башен в поле',
  },
  iron: {
    name: 'Железный поход',
    about: 'Панцирников больше, и придут они раньше',
    bad: 'Панцирники уже с третьей волны',
    good: 'Идут медленно, и за каждого платят втрое',
  },
};

type Gender = 0 | 1 | 2 | 3; // он, она, оно, они
const NOUNS: Record<Face, [string, Gender][]> = {
  open: [
    ['поле', 2],
    ['раздолье', 2],
    ['луг', 0],
    ['долина', 1],
    ['пустошь', 1],
    ['равнина', 1],
    ['выгон', 0],
  ],
  river: [
    ['излучина', 1],
    ['брод', 0],
    ['берег', 0],
    ['плёс', 0],
    ['перекаты', 3],
    ['переправа', 1],
    ['речка', 1],
  ],
  lakes: [
    ['озёра', 3],
    ['заводь', 1],
    ['берега', 3],
    ['перешеек', 0],
    ['омуты', 3],
    ['старица', 1],
  ],
  swamp: [
    ['топь', 1],
    ['болото', 2],
    ['трясина', 1],
    ['кочки', 3],
    ['низина', 1],
    ['гать', 1],
    ['мочажина', 1],
  ],
  crags: [
    ['скалы', 3],
    ['утёсы', 3],
    ['теснина', 1],
    ['камни', 3],
    ['ущелье', 2],
    ['зубцы', 3],
    ['гряда', 1],
  ],
};
// основа и вид склонения: без пометки — старый, ий — тихий, ой — кривой, нь — дальний, чь — волчий
const adj = (s: string): string[] => {
  const [stem, kind] = s.split('|'),
    many = /[гкхжшчщ]$/.test(stem) ? 'ие' : 'ые',
    ends = {
      ий: ['ий', 'ая', 'ое', many],
      ой: ['ой', 'ая', 'ое', many],
      нь: ['ий', 'яя', 'ее', 'ие'],
      чь: ['ий', 'ья', 'ье', 'ьи'],
    }[kind] ?? ['ый', 'ая', 'ое', many];
  return ends.map(e => stem + e);
};
const COMMON =
    'Стар Тих|ий Дальн|нь Крив|ой Забыт Ворон|чь Горьк|ий Поздн|нь Чёрн Долг|ий Совин Медвеж|чь Пуст|ой Сонн Гончарн Мельничн Глух|ой Полынн Ржав Барсуч|чь Королевск|ий'.split(
      ' ',
    ),
  OWN: Record<Face, string[]> = {
    open: ['Широк|ий', 'Ветрен', 'Ровн', 'Гол'],
    river: ['Быстр', 'Рыбн', 'Ледян|ой', 'Холодн'],
    lakes: ['Син|нь', 'Лебедин', 'Зеркальн', 'Рыбн'],
    swamp: ['Гнил|ой', 'Комарин', 'Клюквенн', 'Лягушач|чь', 'Бур'],
    crags: ['Щербат', 'Сер', 'Остр', 'Соколин'],
  },
  SKY: Partial<Record<ModifierId, string[]>> = {
    drought: ['Сух|ой', 'Пыльн', 'Жёлт'],
    storm: ['Грозов|ой', 'Громов|ой'],
    fog: ['Туманн', 'Слеп|ой', 'Молочн'],
    swarm: ['Волч|чь', 'Зверин'],
    iron: ['Железн', 'Кован'],
  };
/** Имя долины, до 24 знаков. */
export function mapName(l: Level): string {
  if (l.mission.lesson) return 'Учебная долина';
  const { face } = traits(l),
    R = rng((l.seed * 40503 + 11) >>> 0),
    pick = <T>(a: readonly T[]) => a[Math.floor(R() * a.length)],
    sky = l.mission.modifiers.flatMap(m => SKY[m] ?? []),
    r = R(),
    [noun, g] = pick(NOUNS[face]),
    a = adj(pick(sky.length && r < 0.45 ? sky : r < 0.65 ? OWN[face] : COMMON));
  return `${a[g]} ${noun}`;
}

const PLACE: Record<Face, string> = { river: 'У реки', lakes: 'Среди озёр', swamp: 'На болоте', crags: 'Среди скал', open: 'На открытой земле' };
/** Кому земля помогает и кому мешает, самые заметные первыми. Гроза и засуха учтены: спорить с ними карточка не станет. */
export function homeOf(l: Level): { place: string; strong: TowerKind[]; weak: TowerKind[] } {
  const c = climate(l),
    net = (k: TowerKind) => c.power[k] * (k === 'spark' ? c.spark : k === 'flame' ? c.fire : 1),
    by = (up: number) => TOWER_KINDS.filter(k => c.power[k] * up > up + 0.05 && net(k) * up > up + 0.05).sort((a, b) => up * (net(b) - net(a)));
  return { place: PLACE[traits(l).face], strong: by(1), weak: by(-1) };
}
/** Одной строкой: «У реки сильнее Глубина, слабее Вихрь и Искра». Пусто — земля никому не мешает. */
export function homeNote(l: Level): string {
  const { place, strong, weak } = homeOf(l),
    names = (a: TowerKind[]) => list(a.map(k => TOWERS[k].name)),
    text = (n: number) => `${place} ${[strong.length && `сильнее ${names(strong.slice(0, n))}`, weak.length && `слабее ${names(weak.slice(0, n))}`].filter(Boolean).join(', ')}`;
  return strong.length || weak.length ? ([6, 3, 2, 1].map(text).find(t => t.length <= 70) ?? '') : '';
}

export interface MapNote {
  icon: 'crag' | 'water' | 'swamp' | 'gates' | ModifierId | EnemyKind | TowerKind;
  text: string;
}
/** Что эта карта просит: число башен по местам и видам, призмы, тень. Для строк итога. */
export function mapStory(l: Level, s: State): { line: string; advice: string; blind: number } {
  const t = traits(l),
    m = l.mission.modifiers,
    n = s.towers.length || 1,
    part = (k: TowerKind) => s.towers.filter(q => q.kind === k).length / n,
    sight = new Sight(l),
    { size: S, layers } = l,
    // башня у брода: до него не дальше пяти клеток
    fords = [...layers.ground.keys()].filter(i => layers.ground[i] === 4),
    guards = s.towers.filter(q => fords.some(i => Math.hypot((i % S) - q.cell.x, ((i / S) | 0) - q.cell.z) <= 5)).length,
    // плиты на утёсах, где призма светила бы сама
    peaks = l.hills.filter(h => h.crest).length;
  sight.build(s.relays);
  const blind = s.towers.filter(q => !sight.route(q.cell)).length,
    line = s.stats.relays
      ? `Призм поставлено: ${s.stats.relays}${s.relays.length ? '' : ', ни одна не уцелела'}`
      : t.fords && s.wave > 3
        ? guards
          ? `У брода стояло башен: ${guards}`
          : 'Брод остался без башен'
        : peaks && s.wave > 3
          ? 'Плита на утёсе пустовала: призму туда так и не поставили'
          : '',
    { place, strong, weak } = homeOf(l),
    // земля помогает башне, а игрок её почти не ставил
    gift = strong.find(k => part(k) < 0.2),
    had = s.towers.filter(q => q.kind === gift).length,
    advice =
      gift && s.wave > 3
        ? `${place} ${TOWERS[gift].name} бьёт сильнее обычного, а в обороне ${had ? 'таких башен было мало' : `${gift === 'spark' || gift === 'frost' || gift === 'depth' ? 'её' : 'его'} не было`}. Поставьте хотя бы две.`
        : peaks && !s.stats.relays && s.wave > 3
          ? 'На утёсе осталась пустая плита. Призма там светит сама и кормит до четырёх башен.'
          : m.includes('storm') && !weak.includes('spark') && part('spark') < 0.4
            ? 'В грозу Искра бьёт на две трети сильнее, а огонь гаснет вдвое быстрее. Здесь ей и место.'
            : m.includes('fog') && s.towers.filter(q => !q.hill).length < n / 3
              ? 'В тумане холм не прибавляет дальности, а башен в поле враги не замечают. Ставьте их у дорог.'
              : m.includes('swarm') && part(weak.includes('spark') ? 'frost' : 'spark') < 0.35
                ? weak.includes('spark')
                  ? 'В год стай нужнее Стужа: огонь звери проскакивают, а в холоде вязнут.'
                  : 'В год стай нужнее Искра: огонь звери проскакивают.'
                : t.face === 'lakes' && part('frost') < 0.2
                  ? 'Между озёрами тесно: Стужа у прохода накроет всех.'
                  : '';
  return { line, advice, blind };
}
/** Кто из новых врагов ходит сюда чаще других: по весам самой карты, на прежних картах строки нет. */
const GUESTS: Partial<Record<TroopKind, { many: string; need: TowerKind | null; tail: string }>> = {
  flyer: { many: 'летуны', need: 'gale', tail: 'понадобится Вихрь' },
  digger: { many: 'землекопы', need: 'depth', tail: 'понадобится Глубина' },
  leech: { many: 'пожиратели', need: null, tail: 'уводите от них луч' },
};
/** До четырёх строк карточки, каждая до 70 знаков: что в карте особенного и что с этим делать. Сначала то, что сильнее меняет игру. */
export function mapNotes(l: Level): MapNote[] {
  if (l.mission.lesson) return [{ icon: 'gates', text: 'Ровная земля, четыре входа. Игра подскажет каждый шаг' }];
  const t = traits(l),
    mods: MapNote[] = l.mission.modifiers.map(m => ({ icon: m, text: `${MODIFIERS[m].name}. ${MODIFIERS[m].about}` })),
    { strong, weak } = homeOf(l),
    home = homeNote(l),
    lands: (MapNote | null)[] = [
      home ? { icon: strong[0] ?? weak[0], text: home } : null,
      ...(t.face === 'crags' ? (['crag', 'water', 'swamp'] as const) : (['water', 'swamp', 'crag'] as const)).map((icon): MapNote | null =>
        icon === 'crag'
          ? t.crags
            ? { icon, text: t.crags > 2 ? 'Утёсы закрывают лучи, но призмы на их вершинах светят сами' : 'Утёс закрывает лучи, но призма на его вершине светит сама' }
            : null
          : icon === 'water'
            ? t.water
              ? {
                  icon,
                  text: t.fords > 1 ? 'Реку перейдут только у бродов: ждите там' : t.fords ? 'Враги пойдут между озёрами и через брод' : 'Воду не перейти: враги пойдут вокруг',
                }
              : null
            : t.swamp
              ? { icon, text: 'В болоте вязнут. Искра по мокрым сильнее, огонь слабее' }
              : null,
      ),
      l.gates.length < 4 ? { icon: 'gates', text: 'Входов только три: одна сторона спокойна' } : null,
    ],
    rest = lands.filter((n): n is MapNote => !!n),
    lord = bossesOf(l, BOSS.every)[0],
    often = (Object.keys(GUESTS) as (keyof typeof GUESTS)[]).find(k => l.mission.enemyWeights[k] >= 2),
    guest = often && GUESTS[often]!,
    come = guest ? `С ${SINCE[often]}-й волны зачастят ${guest.many}` : '',
    // башню, которой земля мешает, карточка не советует
    tip = guest && !(guest.need && weak.includes(guest.need)) ? `: ${guest.tail}` : '',
    foe: MapNote[] = [];
  if (lord) {
    const boss = BOSSES[lord],
      long = `На ${BOSS.every}-й волне придёт хозяин долины — ${ENEMIES[lord].name}: поможет ${TOWERS[foilOf(lord, l)[0]].name}`,
      both = [`Вожак — ${boss.short}. ${come}${tip}`, `Вожак — ${boss.short}. ${come}`].find(q => q.length < 70)!;
    // есть место — вожаку и гостям по строке, нет — одна на двоих
    if (come && mods.length + rest.length > 2) foe.push({ icon: lord, text: both });
    else foe.push({ icon: lord, text: long });
  }
  if (often && foe.every(n => !n.text.includes(come))) foe.push({ icon: often, text: come + tip });
  return [...mods, ...foe, ...rest].slice(0, 4);
}
