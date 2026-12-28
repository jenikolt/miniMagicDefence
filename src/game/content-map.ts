// Слова о карте: имя долины, строки карточки, условия. Имя и строки выводятся из самой карты, хранить их не нужно.
import { rng } from '../core/anim';
import { traits, type Face } from '../sim/face';
import { shade, worthy } from '../sim/masts';
import { Sight } from '../sim/sight';
import type { Level, ModifierId, State, TowerKind } from '../sim/schema';

/** Условие карты: about — одной строкой, bad и good — чем грозит и чем помогает. */
export const MODIFIERS: Record<ModifierId, { name: string; about: string; bad: string; good: string }> = {
  drought: {
    name: 'Засуха',
    about: 'Источник слабее, зато очков на старте больше',
    bad: 'Источник даёт на пятую часть меньше маны',
    good: 'На старте на 120 очков больше',
  },
  storm: {
    name: 'Гроза',
    about: 'Искра бьёт сильнее, пожары гаснут быстрее',
    bad: 'Земля под Пламенем горит недолго',
    good: 'Искра бьёт в полтора раза сильнее',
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

export interface MapNote {
  icon: 'crag' | 'water' | 'swamp' | 'gates' | ModifierId;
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
    // площадки в тени, с которых видно дорогу: только их и стоило освещать
    dark = worthy(l) ? shade(l).sees.filter(Boolean).length : 0;
  sight.build(s.relays);
  const blind = s.towers.filter(q => !sight.route(q.cell)).length,
    line = s.stats.relays
      ? `Призм поставлено: ${s.stats.relays}${s.relays.length ? '' : ', ни одна не уцелела'}`
      : t.fords && s.wave > 3
        ? guards
          ? `У брода стояло башен: ${guards}`
          : 'Брод остался без башен'
        : dark && s.wave > 3
          ? 'Холм у дороги за утёсом пустовал: призму так и не поставили'
          : '',
    advice =
      dark > 1 && !s.stats.relays
        ? 'За утёсом остался холм у самой дороги. Поставьте призму, и башня там заработает.'
        : m.includes('storm') && part('spark') < 0.4
          ? 'В грозу Искра бьёт в полтора раза сильнее, а огонь гаснет. Здесь ей и место.'
          : m.includes('fog') && s.towers.filter(q => !q.hill).length < n / 3
            ? 'В тумане холм не прибавляет дальности, а башен в поле враги не замечают. Ставьте их у дорог.'
            : m.includes('swarm') && part('spark') < 0.35
              ? 'В год стай нужнее Искра: огонь звери проскакивают.'
              : t.face === 'lakes' && part('flame') < 0.3
                ? 'Между озёрами тесно: Пламя и Стужа у прохода достанут всех.'
                : '';
  return { line, advice, blind };
}
/** До четырёх строк карточки: что в карте особенного и что с этим делать. Сначала то, что сильнее меняет игру. */
export function mapNotes(l: Level): MapNote[] {
  const t = traits(l),
    out: MapNote[] = l.mission.modifiers.map(m => ({ icon: m, text: `${MODIFIERS[m].name}. ${MODIFIERS[m].about}` }));
  if (l.mission.lesson) return [{ icon: 'gates', text: 'Ровная земля, четыре входа. Игра подскажет каждый шаг' }];
  const crag: MapNote | null = t.crags
      ? {
          icon: 'crag',
          text:
            t.crags > 2 ? 'Утёсы кругом: луч не проходит сквозь них. Обведёт призма' : 'Утёс закрывает лучи. Место за ним осветит призма',
        }
      : null,
    water: MapNote | null = t.water
      ? {
          icon: 'water',
          text:
            t.fords > 1
              ? 'Реку перейдут только у бродов: ждите там'
              : t.fords
                ? 'Враги пойдут между озёрами и через брод'
                : 'Воду не перейти: враги пойдут вокруг',
        }
      : null,
    swamp: MapNote | null = t.swamp ? { icon: 'swamp', text: 'В болоте вязнут. Искра по мокрым сильнее, огонь слабее' } : null;
  for (const n of t.face === 'crags' ? [crag, water, swamp] : [water, swamp, crag]) if (n) out.push(n);
  if (l.gates.length < 4) out.push({ icon: 'gates', text: 'Входов только три: одна сторона спокойна' });
  if (!out.length) out.push({ icon: 'gates', text: 'Враги придут со всех сторон' });
  return out.slice(0, 4);
}
