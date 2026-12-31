// Все голоса игры по одному — для проверки на слух, страница ?test. Звучит так же, как рядом с замком, но мимо паузы и лимитов боя.
import type { Bank } from './bank';
import { CENTER, Loop, type Bus, type Engine } from './engine';
import { Music } from './music';
import { CLIPS, type RecordName } from './records';
import { Fan, HEAT } from './ways';
import { Pair, type RATES } from './weather';
/** Сколько звучат петля и отрывок музыки, с. */
const LOOP = 3,
  TUNE = 9;
/** Ждём запись не дольше: дальше решаем, что не скачалась. */
const WAIT = 25;
type Say = { n: RecordName; bus: Exclude<Bus, 'solo'>; gain?: number; rate?: number } | { loop: string; bus: 'mob' | 'amb'; gain?: number; way?: 'a' | 'b' } | { music: number; wave: number; lord?: boolean };
const mob = (n: RecordName, gain = 0.8): Say => ({ n, bus: 'mob', gain }),
  /** Выстрел на переднем плане боя. */
  hit = (n: RecordName): Say => mob(n, 1.3),
  main = (n: RecordName, gain = 1, rate = 1): Say => ({ n, bus: 'main', gain, rate }),
  amb = (n: RecordName, gain = 1): Say => ({ n, bus: 'amb', gain }),
  bed = (loop: string, bus: 'mob' | 'amb' = 'amb', gain = 1): Extract<Say, { loop: string }> => ({ loop, bus, gain }),
  ui = (n: RecordName): Say => ({ n, bus: 'ui' });
const LIST: [group: string, items: [name: string, label: string, say: Say][]][] = [
  [
    'Башни',
    [
      ['spark', 'Искра', hit('spark')],
      ['flame', 'Пламя', hit('flame')],
      ['frost', 'Стужа', hit('frost')],
      ['ray', 'Луч', bed('ray', 'mob', 0.73)],
      ['gale', 'Вихрь', hit('gale')],
      ['depth', 'Глубина', hit('depth')],
      ['burn', 'Огонь', bed('burn', 'mob', 0.6)],
      ['built', 'Построена', main('built')],
      ['built_ray', 'Новый Луч', main('built_ray')],
      ['built_gale', 'Новый Вихрь', main('built_gale')],
      ['built_depth', 'Новая Глубина', main('built_depth')],
      ['upgraded', 'Улучшена', main('upgraded')],
      ['repaired', 'Починена', main('repaired')],
      ['sold', 'Продана', main('sold')],
    ],
  ],
  [
    'Вожаки',
    [
      ['lord_warlord', 'Воевода: выход', main('lord_warlord')],
      ['omen_warlord', 'Воевода: замах', main('omen_warlord')],
      ['trick_warlord', 'Воевода: приём', main('trick_warlord')],
      ['balk_warlord', 'Воевода: срыв', main('balk_warlord')],
      ['die_warlord', 'Воевода: конец', main('die_warlord')],
      ['lord_brood', 'Праматерь: выход', main('lord_brood')],
      ['omen_brood', 'Праматерь: замах', main('omen_brood')],
      ['trick_brood', 'Праматерь: приём', main('trick_brood')],
      ['balk_brood', 'Праматерь: срыв', main('balk_brood')],
      ['die_brood', 'Праматерь: конец', main('die_brood')],
      ['lord_wyrm', 'Змей: выход', main('lord_wyrm')],
      ['omen_wyrm', 'Змей: замах', main('omen_wyrm')],
      ['trick_wyrm', 'Змей: приём', main('trick_wyrm')],
      ['balk_wyrm', 'Змей: срыв', main('balk_wyrm')],
      ['die_wyrm', 'Змей: конец', main('die_wyrm')],
      ['lord_mole', 'Крот: выход', main('lord_mole')],
      ['omen_mole', 'Крот: замах', main('omen_mole')],
      ['trick_mole', 'Крот: приём', main('trick_mole')],
      ['balk_mole', 'Крот: срыв', main('balk_mole')],
      ['die_mole', 'Крот: конец', main('die_mole')],
    ],
  ],
  [
    'Пути башен',
    [
      ['spark_a', 'Гроза', hit('spark_a')],
      ['spark_b', 'Разряд', hit('spark_b')],
      ['flame_a', 'Огненная река', hit('flame_a')],
      ['flame_b', 'Жерло', hit('flame_b')],
      ['frost_a', 'Вьюга', hit('frost_a')],
      ['frost_b', 'Оковы', hit('frost_b')],
      ['ray_a', 'Веер', { ...bed('ray', 'mob', 0.73), way: 'a' }],
      ['ray_b', 'Игла', { ...bed('ray', 'mob', 0.73), way: 'b' }],
      ['gale_a', 'Смерч', hit('gale_a')],
      ['gale_b', 'Шквал', hit('gale_b')],
      ['depth_a', 'Разлом', hit('depth_a')],
      ['depth_b', 'Гул', hit('depth_b')],
      ['upgraded_way', 'Путь выбран', main('upgraded_way')],
    ],
  ],
  [
    'Сочетания',
    [
      ['combo_shatter', 'Лёд расколот', mob('combo_shatter', 1.1)],
      ['combo_spread', 'Огонь раздут', mob('combo_spread', 1.1)],
      ['combo_crack', 'Латы треснули', mob('combo_crack', 1.1)],
    ],
  ],
  [
    'Заклинания',
    [
      ['cast_meteor', 'Метеор летит', main('cast_meteor')],
      ['impact', 'Метеор упал', main('impact')],
      ['cast_quake', 'Дрожь земли', main('cast_quake')],
      ['cast_dome', 'Купол', main('cast_dome')],
      ['dome_hit', 'Удар в купол', { n: 'dome_hit', bus: 'hurt' }],
      ['cast_tide', 'Прилив', main('cast_tide')],
    ],
  ],
  [
    'Предупреждения',
    [
      ['rise', 'Роет вверх', main('rise')],
      ['surface', 'Вышел', main('surface')],
      ['boulder', 'Упала глыба', main('boulder')],
      ['hungry', 'Нет маны', main('hungry')],
      ['broken', 'Сломана', main('broken')],
      ['cut', 'Луч порван', main('cut')],
      ['bell', 'Набат', main('bell')],
    ],
  ],
  [
    'Враги',
    [
      ['horde', 'Топот', bed('horde', 'mob', 0.9)],
      ['wings', 'Крылья', bed('wings', 'mob', 0.8)],
      ['dig', 'Под землёй', bed('dig', 'mob', 0.7)],
      ['hit', 'Бьёт башню', hit('hit')],
      ['lob', 'Бросок глыбы', mob('lob')],
      ['shield', 'Щит шамана', mob('shield')],
      ['ward', 'Щит лопнул', mob('ward')],
      ['drink', 'Пьёт ману', main('drink')],
      ['sated', 'Напился', mob('sated')],
      ['down', 'Летун сбит', mob('down')],
      ['takeoff', 'Летун взлетел', mob('takeoff')],
      ['burrow', 'Закопался', mob('burrow')],
      ['die_infantry', 'Пал пехотинец', mob('die_infantry')],
      ['die_pack', 'Пал зверь', mob('die_pack')],
      ['die_armor', 'Пал панцирник', hit('die_armor')],
      ['die_flyer', 'Пал летун', mob('die_flyer')],
      ['die_digger', 'Пал землекоп', mob('die_digger')],
      ['die_siege', 'Пал осадный', hit('die_siege')],
      ['die_leech', 'Пал пожиратель', mob('die_leech')],
      ['die_shaman', 'Пал шаман', hit('die_shaman')],
    ],
  ],
  [
    'Мана и призма',
    [
      ['turn', 'Луч повернул', main('turn')],
      ['lock', 'Луч дошёл', main('lock', 1.2)],
      ['lock2', 'Второй луч', main('lock', 1.2, 1.3348)],
      ['relay_up', 'Призма', main('relay_up')],
      ['crest', 'На утёсе', main('crest')],
      ['ring', 'Призма поёт', main('ring')],
      ['relay_down', 'Призма бита', main('relay_down')],
      ['relay_off', 'Призма снята', main('relay_off')],
      ['crystal', 'Кристалл', main('crystal')],
      ['source', 'Источник', main('source')],
    ],
  ],
  [
    'Замок и волна',
    [
      ['castle', 'Удар в замок', { n: 'castle', bus: 'hurt' }],
      ['wave', 'Рог волны', main('wave')],
      ['calm', 'Волна отбита', main('calm')],
      ['fall', 'Замок пал', main('fall')],
      ['hum', 'Гул маны', bed('hum')],
    ],
  ],
  [
    'Долина и погода',
    [
      ['wind', 'Ветер', bed('wind')],
      ['crickets', 'Сверчки', bed('crickets')],
      ['owl', 'Сова', amb('owl')],
      ['bird', 'Птица', amb('bird')],
      ['water', 'Вода', bed('water')],
      ['rain', 'Дождь', bed('rain')],
      ['thunder', 'Гром', amb('thunder')],
      ['reeds', 'Тростник', bed('reeds', 'amb', 0.9)],
      ['bubble', 'Болото', amb('bubble')],
      ['frog', 'Лягушка', amb('frog')],
    ],
  ],
  [
    'Интерфейс',
    [
      ['tap', 'Касание', ui('tap')],
      ['pick', 'Выбор', ui('pick')],
      ['open', 'Открыть', ui('open')],
      ['close', 'Закрыть', ui('close')],
      ['deny', 'Нельзя', ui('deny')],
      ['blocked', 'Луч упёрся', ui('blocked')],
    ],
  ],
  [
    'Музыка',
    [
      ['music_calm', 'Затишье', { music: 0, wave: 4 }],
      ['music_wave', 'Волна', { music: 0.35, wave: 8 }],
      ['music_siege', 'Осада', { music: 0.9, wave: 20 }],
      ['music_lord', 'Вожак рядом', { music: 0.6, wave: 10, lord: true }],
    ],
  ],
];
const SAY = new Map(LIST.flatMap(([, l]) => l.map(([n, , s]) => [n, s] as const)));
export const voices = () => LIST.map(([group, l]) => ({ group, items: l.map(([n, label]) => [n, label] as [string, string]) }));
/** Прослушивание: один голос за раз, новый обрывает прежний. */
export class Solo {
  private want: Say | null = null;
  private left = 0;
  private wait = 0;
  private bed: Loop | Pair | Fan | null = null;
  private bedK = 0;
  private hot = 0;
  private tune: Music | null = null;
  private say: Extract<Say, { music: number }> | null = null;
  constructor(
    private e: Engine,
    private bank: Bank,
  ) {}
  /** Ждёт записи или звучит. */
  get busy() {
    return !!this.want || this.left > 0;
  }
  play(name: string) {
    const s = SAY.get(name);
    if (!s) return;
    this.stop();
    this.want = s;
    this.wait = WAIT;
    if (!('music' in s)) this.bank.records.hurry('n' in s ? s.n : s.loop);
    this.start();
  }
  stop() {
    this.want = null;
    this.left = 0;
    this.e.quiet('solo');
    this.bed?.set(0, 0, 0.05);
    if (this.say) this.tune?.hush(0);
    this.say = null;
  }
  private start() {
    const s = this.want!,
      { e } = this;
    if ('n' in s) {
      e.audition(s.bus);
      if (!e.shot(s.n, 'solo', (s.gain ?? 1) * e.bus[s.bus].gain.value, s.rate ?? 1)) return;
      this.left = Math.max(...CLIPS[s.n].takes.map(t => t[1])) / (s.rate ?? 1);
    } else if ('loop' in s) {
      if (!this.bank.has(s.loop)) return;
      e.audition(s.bus);
      const pair = s.loop === 'rain' || s.loop === 'water' || s.loop === 'reeds';
      // прежняя петля гаснет сама в tick
      if (this.bed) this.fading.push(this.bed);
      this.bed = pair ? new Pair(e, this.bank, s.loop as keyof typeof RATES, 'solo') : s.way === 'a' ? new Fan(e, this.bank, 'solo') : new Loop(e, this.bank, s.loop, 'solo');
      this.bedK = (s.gain ?? 1) * e.bus[s.bus].gain.value;
      this.hot = s.loop !== 'ray' ? 0 : s.way === 'b' ? HEAT.needle : HEAT.up;
      this.bed.set(this.bedK, 0, 0.12);
      this.left = LOOP;
    } else {
      if (!this.bank.has('harp50')) return;
      this.tune ??= new Music(e, this.bank, e.soloMusic);
      this.tune.hush(0);
      this.say = s;
      this.left = TUNE;
    }
    this.want = null;
    // долина и музыка на это время почти смолкают
    e.duck(this.left + 0.2, 0.15);
  }
  private fading: (Loop | Pair | Fan)[] = [];
  update(dt: number) {
    this.fading = this.fading.length ? this.fading.filter(l => (l.set(0, 0, 0.05), l.on)) : this.fading;
    if (this.want) {
      if ((this.wait -= dt) < 0) this.want = null;
      else this.start();
      return;
    }
    if (this.left > 0) this.left -= dt;
    const on = this.left > 0;
    if (this.bed) {
      // накал Луча растёт, как на одной цели
      const h = this.hot ? 1 - this.left / LOOP : 0;
      if (on) this.bed.set(this.bedK * (this.hot ? HEAT.low + HEAT.grow * h : 1), 0, 0.12, this.hot ? 2 ** (this.hot * h) : undefined);
      else {
        this.bed.set(0, 0, 0.2);
        if (!this.bed.on) this.bed = null;
      }
    }
    if (this.say) {
      if (on) this.tune!.update(this.say.music, this.say.wave, this.say.lord);
      else {
        this.tune!.hush(0);
        this.say = null;
      }
    }
  }
}
