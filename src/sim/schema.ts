// Язык правил: уровень, состояние, команды, события. Без three.js и DOM. Единица длины — клетка, время — секунды, мана — единицы.
// Координаты: x вправо-вниз по экрану, z влево-вниз; клетка (cx, cz) занимает [cx, cx+1) × [cz, cz+1), её середина cx+.5, cz+.5.

/** Шаг правил, секунды. Картинка сама сглаживает движение между шагами. */
export const STEP = 1 / 30;

/** gale — Вихрь, ray — Луч (башня; луч маны из замка — beam), depth — Глубина. */
export type TowerKind = 'spark' | 'flame' | 'frost' | 'gale' | 'ray' | 'depth';
export const TOWER_KINDS: readonly TowerKind[] = ['spark', 'flame', 'frost', 'ray', 'gale', 'depth'];
/** flyer — летун, digger — землекоп, siege — осадный, leech — пожиратель маны, shaman — шаман. */
export type EnemyKind = 'infantry' | 'pack' | 'armor' | 'flyer' | 'digger' | 'siege' | 'leech' | 'shaman';
export const ENEMY_KINDS: readonly EnemyKind[] = ['infantry', 'pack', 'armor', 'flyer', 'digger', 'siege', 'leech', 'shaman'];
/** Заклинания замка тратят ману хранилища: метеор, дрожь земли, купол, прилив. */
export type SpellKind = 'meteor' | 'quake' | 'dome' | 'tide';
export const SPELL_KINDS: readonly SpellKind[] = ['meteor', 'quake', 'dome', 'tide'];
/** Где враг сейчас. Летун — 'air', сбитый Вихрем — 'ground', пока e.down > 0. Землекоп — 'under', пока не вышел. */
export type Layer = 'ground' | 'air' | 'under';
/** 0 трава, 1 камень, 2 вода (не пройти и не построить), 3 болото (идут медленно, не построить), 4 брод (идут чуть медленнее, не построить). */
export type Ground = 0 | 1 | 2 | 3 | 4;
export type Side = 'n' | 'e' | 's' | 'w';
export interface Cell {
  x: number;
  z: number;
}

// ——— уровень
export type LayerName = 'height' | 'ground' | 'moveCost' | 'rock' | 'build' | 'decor';
export interface Hill {
  cells: Cell[];
  /** Места для башен: ровные клетки на вершине. */
  slots: Cell[];
  /** 1..3 — высота вершины в ступенях; у утёса CRAG. */
  height: number;
  /** Утёс: вершина закрывает лучи маны, мест для башен на ней нет (slots могут быть на уступе ниже). */
  crag: boolean;
  /** Темя утёса: ровная клетка наверху, куда встаёт только призма. Луч к ней и от неё утёсы не закрывают. У холмов null. */
  crest: Cell | null;
}
/** Высота утёса. Правило одно и простое: луч не проходит над клеткой такой высоты. Остальные холмы лучу не мешают. */
export const CRAG = 4;
export interface Gate {
  cell: Cell;
  side: Side;
}
/** Условие карты: меняет правила на всю партию. Слова — MODIFIERS в game/content.ts. */
export type ModifierId =
  | 'drought' // засуха: источник слабее, зато на старте больше очков
  | 'storm' // гроза: Искра бьёт сильнее, огонь на земле гаснет быстрее
  | 'fog' // туман: высота холма не прибавляет дальности
  | 'swarm' // год стай: больше быстрых
  | 'iron'; // железный поход: больше панцирников и раньше
/** Условия партии на этой карте. */
export interface Mission {
  /** Учебная карта: ровная, без утёсов и условий, ведёт за руку три первые волны. */
  lesson: boolean;
  startPoints: number;
  startCrystals: number;
  /** Множитель источника. */
  source: number;
  /** Множитель бюджета волн. */
  waves: number;
  enemyWeights: Record<EnemyKind, number>;
  /** Не больше двух. */
  modifiers: ModifierId[];
}
export interface Level {
  /** Версия генератора: LEVEL_V. Карта хранится матрицами, поэтому старая остаётся собой. */
  version: number;
  seed: number;
  size: number;
  /** Матрицы size×size, индекс z*size+x.
   * height 0..4; ground — Ground; moveCost 1..254, 255 — непроходимо; rock 0/1;
   * build: 0 нельзя, 1 поле, 2 место на холме; decor: 0 пусто, 1 дерево, 2 валун, 3 куст, 4 руины (на правила не влияет). */
  layers: Record<LayerName, Uint8Array>;
  /** Средняя клетка замка; замок занимает CASTLE×CASTLE клеток. */
  castle: Cell;
  hills: Hill[];
  /** 3 или 4 входа с разных сторон, на стороне — где угодно, не только в середине. */
  gates: Gate[];
  mission: Mission;
  /** Запасная карта: генератор не справился с зерном. */
  fallback: boolean;
}
export const LEVEL_V = 3;
/** Версия состояния партии. */
export const STATE_V = 3;
/** Сторона квадрата замка в клетках (нечётная). */
export const CASTLE = 5;

// ——— состояние: простой объект, целиком пишется в JSON
export interface Crystal {
  id: number;
  /** Башня или ретранслятор (id), к которым идёт луч; null — свободен. */
  tower: number | null;
  /** Через какие ретрансляторы луч идёт к цели, по порядку от замка (сама цель не входит). Пусто — напрямую. Путь выбирают правила. */
  via: number[];
  /** Секунд до включения после поворота; 0 — светит. */
  turning: number;
  /** Мана в секунду, прошедшая за последний шаг (сглаженная) — толщина луча. */
  flow: number;
}
export interface Tower {
  id: number;
  kind: TowerKind;
  cell: Cell;
  hill: boolean;
  /** 1..3, дальше закалка: 4, 5, … */
  level: number;
  hp: number;
  maxHp: number;
  /** Малый запас маны. */
  mana: number;
  maxMana: number;
  /** Секунд до следующего выстрела. */
  reload: number;
  /** 0..1 — насколько башня сверх обычного питания (два луча). */
  boost: number;
  /** Нет маны на выстрел, а цель есть. */
  hungry: boolean;
  spent: number;
  kills: number;
  /** Только Луч: кого жжёт (id) и как разогрелся, 0..1. Смена цели остужает. */
  target: number | null;
  heat: number;
}
/** Ретранслятор: кристалл на мачте. Две службы. Проводит луч мимо утёса: любой луч к закрытой башне сам идёт через него.
 * Делит луч: если навести кристалл на сам ретранслятор, мана расходится по видимым ему башням рядом. Хрупкий. */
export interface Relay {
  id: number;
  cell: Cell;
  hill: boolean;
  /** Стоит на темени утёса: светит сама, без луча замка, дальше и на большее число башен. */
  crest: boolean;
  hp: number;
  maxHp: number;
  spent: number;
  /** Кому раздаёт сейчас и сколько маны в секунду уходит каждой (сглажено). Пусто, если на него не светят. */
  feeds: { tower: number; flow: number }[];
}
export interface Enemy {
  id: number;
  kind: EnemyKind;
  layer: Layer;
  x: number;
  z: number;
  /** Направление движения или удара, радианы: atan2(dx, dz). */
  dir: number;
  hp: number;
  maxHp: number;
  /** Множитель силы поздних волн: 1 — обычный. */
  power: number;
  /** Секунд до конца замедления и горения. */
  chill: number;
  burn: number;
  act: 'walk' | 'hit';
  /** Кого бьёт: id башни или ретранслятора, 'castle', 'beam' — пожиратель пьёт луч кристалла beam, или null. */
  prey: number | 'castle' | 'beam' | null;
  /** Секунд до следующего удара. */
  reload: number;
  /** Щит шамана: столько урона примет вместо врага. */
  ward: number;
  /** Секунд лежит оглушённый: летун сбит на землю, землекоп выброшен дрожью. */
  down: number;
  /** Секунд, пока порыв Вихря его не сдвинет: после толчка враг упирается. */
  wind: number;
  /** Только землекоп: клетка, где он выйдет, и секунд до выхода, когда уже дошёл и роет вверх (0 — ещё идёт). */
  goal: Cell | null;
  rise: number;
  /** Только пожиратель: чей луч пьёт (номер кристалла) и сколько маны уже выпил. */
  beam: number | null;
  fed: number;
}
/** Горящий участок земли. */
export interface Fire {
  id: number;
  x: number;
  z: number;
  r: number;
  left: number;
  dps: number;
  tower: number;
}
/** Купол: удары по постройкам и стене под ним не доходят. */
export interface Dome {
  id: number;
  x: number;
  z: number;
  r: number;
  left: number;
}
/** Метеор в полёте: ударит через left секунд. */
export interface Meteor {
  id: number;
  x: number;
  z: number;
  r: number;
  left: number;
  damage: number;
}
/** Снаряд осадного: летит из (x0, z0) в (x, z), всего time секунд, осталось left. */
export interface Lob {
  id: number;
  x0: number;
  z0: number;
  x: number;
  z: number;
  time: number;
  left: number;
  prey: number | 'castle';
  amount: number;
  /** Кто бросил: вид важен для летописи. */
  enemy: number;
}
export interface WavePlan {
  n: number;
  /** Кто, сколько и откуда. Видно игроку в затишье. */
  groups: { kind: EnemyKind; count: number; gate: number; power: number }[];
}
export interface WaveReport {
  n: number;
  kills: number;
  points: number;
  castleLost: number;
  towersLost: number;
  early: number;
  seconds: number;
}
export interface Stats {
  kills: Record<EnemyKind, number>;
  built: number;
  /** Поставлено ретрансляторов. */
  relays: number;
  lost: number;
  /** Сколько раз игрок переставил луч сам. */
  aims: number;
  manaSpent: number;
  /** Урон замку по сторонам света и по видам врагов: где прорвались и кто. */
  breach: Record<Side, number>;
  harm: Record<EnemyKind, number>;
  /** Кто сломал постройки. */
  broke: Record<EnemyKind, number>;
  /** Сколько раз сотворено каждое заклинание. */
  casts: Record<SpellKind, number>;
  reports: WaveReport[];
}
export interface State {
  v: number;
  tick: number;
  /** Секунд обороны (затишья входят, пауза нет). */
  time: number;
  rng: number;
  phase: 'calm' | 'wave' | 'over';
  /** Осталось затишья; null — без ограничения (первое). */
  calm: number | null;
  /** Идущая или последняя прошедшая волна; 0 — ещё не было. */
  wave: number;
  /** Кошелёк и рекорд: траты уменьшают только кошелёк. */
  points: number;
  score: number;
  castle: { hp: number; maxHp: number };
  source: { level: number; rate: number };
  /** Хранилище: неистраченная мана, первой покрывает нехватку источника. */
  store: { mana: number; max: number };
  crystals: Crystal[];
  towers: Tower[];
  /** Номера общие с башнями. */
  relays: Relay[];
  enemies: Enemy[];
  fires: Fire[];
  domes: Dome[];
  meteors: Meteor[];
  lobs: Lob[];
  /** Сколько секунд ещё действует прилив; 0 — нет. */
  tide: number;
  /** Секунд до готовности каждого заклинания; 0 — готово. */
  cool: Record<SpellKind, number>;
  /** Ещё не вышедшие враги идущей волны. */
  queue: { at: number; kind: EnemyKind; gate: number; power: number }[];
  next: WavePlan;
  stats: Stats;
  nextId: number;
}

// ——— команды
export type Command =
  | { do: 'build'; kind: TowerKind; cell: Cell }
  | { do: 'relay'; cell: Cell }
  /** sell, repair, aim: tower — и башня, и ретранслятор. */
  | { do: 'sell'; tower: number }
  | { do: 'upgrade'; tower: number }
  | { do: 'repair'; tower: number }
  | { do: 'aim'; crystal: number; tower: number | null }
  | { do: 'source' }
  | { do: 'crystal' }
  /** at — точка карты; приливу не нужна. Купол сам притягивается к ближней постройке или стене. */
  | { do: 'cast'; spell: SpellKind; at?: { x: number; z: number } }
  | { do: 'wave' };
/** Отказ объясняет себя игроку: короткая фраза по-русски. */
export type Result = { ok: true; id?: number } | { ok: false; why: string };

// ——— события шага: их читают эффекты, звук, существа и интерфейс
export type SimEvent =
  /** spark: hits — цепь целей по порядку; flame: at — середина нового пожара; frost: at, r — круг холода;
   * gale: at, r — порыв, hits — кого задел (сбитым летунам придёт down); ray: hits — одна цель, пять раз в секунду, накал — tower.heat;
   * depth: at — сама башня, r — волна по земле, hits — кого достала. */
  | { e: 'shot'; tower: number; kind: TowerKind; level: number; boost: number; hits: number[]; at: { x: number; z: number }; r: number }
  | { e: 'hurt'; enemy: number; by: TowerKind | SpellKind; amount: number }
  /** Щит шамана принял удар; broken — лопнул. */
  | { e: 'ward'; enemy: number; broken: boolean }
  | { e: 'death'; enemy: number; kind: EnemyKind; x: number; z: number; dir: number; power: number; by: TowerKind | SpellKind; points: number; layer: Layer }
  | { e: 'spawn'; enemy: number; gate: number }
  /** Удар дошёл; у осадного — снаряд упал. */
  | { e: 'strike'; enemy: number; prey: number | 'castle'; amount: number }
  /** Удар принял купол. */
  | { e: 'blocked'; dome: number; x: number; z: number }
  /** Осадный бросил снаряд (State.lobs). */
  | { e: 'lob'; enemy: number; lob: number }
  /** Землекоп вышел на поверхность: сам или его выбросили. */
  | { e: 'surface'; enemy: number; x: number; z: number; forced: boolean }
  /** Землекоп снова ушёл под землю. */
  | { e: 'burrow'; enemy: number; x: number; z: number }
  /** Летун сбит на землю или поднялся. */
  | { e: 'down'; enemy: number }
  | { e: 'takeoff'; enemy: number }
  /** Шаман закрыл щитом соседей. */
  | { e: 'shield'; enemy: number; hits: number[] }
  /** Пожиратель присосался к лучу кристалла; насытился и пошёл дальше. */
  | { e: 'drink'; enemy: number; crystal: number }
  | { e: 'sated'; enemy: number }
  /** Заклинание сотворено; метеор ещё летит, его удар — impact. */
  | { e: 'cast'; spell: SpellKind; at: { x: number; z: number }; r: number }
  | { e: 'impact'; at: { x: number; z: number }; r: number; hits: number[] }
  | { e: 'built'; tower: number; kind: TowerKind | 'relay' }
  | { e: 'upgraded'; tower: number }
  | { e: 'repaired'; tower: number }
  /** points — сколько очков вернулось в кошелёк. */
  | { e: 'gone'; tower: number; cell: Cell; kind: TowerKind | 'relay'; why: 'sold' | 'broken'; points: number }
  | { e: 'aimed'; crystal: number; tower: number | null; auto: boolean }
  /** Путь луча пропал (сломан ретранслятор), кристалл освободился; следом может прийти aimed с auto. */
  | { e: 'cut'; crystal: number; tower: number }
  | { e: 'source' }
  | { e: 'crystal'; crystal: number }
  | { e: 'wave'; n: number }
  | { e: 'calm'; report: WaveReport }
  | { e: 'fall' };

// ——— то, что интерфейс показывает до решения
export interface TowerInfo {
  /** Имя, действие одной фразой. */
  name: string;
  about: string;
  /** Сильна / слаба. */
  good: string;
  bad: string;
  cost: number;
  range: number;
  damage: number;
  /** Выстрелов в секунду и мана в секунду при непрерывной стрельбе. */
  rate: number;
  drain: number;
}
export interface SpellInfo {
  name: string;
  about: string;
  /** Маны из хранилища, секунд до следующего раза, радиус (0 — действует везде). */
  cost: number;
  cool: number;
  r: number;
}
export interface Sim {
  readonly level: Level;
  readonly state: State;
  /** Один шаг STEP. Массив событий живёт до следующего вызова. */
  step(): SimEvent[];
  /** Команда игрока; события команды придут в начале следующего step(), а если правила на паузе — в drain(). */
  act(c: Command): Result;
  /** Забрать события команд, не двигая время (пауза, первое затишье). */
  drain(): SimEvent[];
  /** Можно ли выполнить, ничего не меняя. */
  can(c: Command): Result;
  /** Цена команды сейчас; для продажи — сколько вернётся. */
  price(c: Command): number;
  /** Свойства башни вида kind уровня level на холме высотой height (0 — в поле). */
  info(kind: TowerKind, level?: number, height?: number): TowerInfo;
  /** Дорога маны из замка к клетке: [] — напрямую, [id…] — через ретрансляторы, null — закрыто утёсом. */
  route(cell: Cell): number[] | null;
  /** Матрица size×size: 0 — луч доходит, 1 — тень утёса. Готовые ретрансляторы её уменьшают. Один и тот же массив, пока сеть не изменилась. */
  shadow(): Uint8Array;
  /** Каким башням раздал бы ману ретранслятор на этой клетке (id, не больше RELAY.split) и какие клетки он осветит в тени. */
  relayAt(cell: Cell): { feeds: number[]; lights: number; crest: boolean };
  readonly relay: { reach: number; split: number; loss: number; draw: number };
  /** Призма на темени утёса: докуда светит, на сколько башен делит, сколько маны в секунду даёт сама. */
  readonly crest: { reach: number; split: number; gift: number };
  /** Цена в мане, перезарядка, радиус. Готовность — state.cool, можно ли сейчас — can({ do: 'cast' }). */
  spell(kind: SpellKind): SpellInfo;
  /** Куда ляжет заклинание: купол притягивается к ближней постройке. */
  settle(kind: SpellKind, at: { x: number; z: number }): { x: number; z: number };
  /** Источник: сейчас и после улучшения, мана в секунду. */
  sourceRate(level: number): number;
  /** Предельная мощность луча одного кристалла, мана в секунду. */
  readonly beam: number;
  /** Глубокая копия для сохранения. */
  snapshot(): State;
}
