// Язык правил: уровень, состояние, команды, события. Без three.js и DOM. Единица длины — клетка, время — секунды, мана — единицы.
// Координаты: x вправо-вниз по экрану, z влево-вниз; клетка (cx, cz) занимает [cx, cx+1) × [cz, cz+1), её середина cx+.5, cz+.5.

/** Шаг правил, секунды. Картинка сама сглаживает движение между шагами. */
export const STEP = 1 / 30;

export type TowerKind = 'spark' | 'flame' | 'frost';
export type EnemyKind = 'infantry' | 'pack' | 'armor';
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
export const LEVEL_V = 2;
/** Версия состояния партии. */
export const STATE_V = 2;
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
}
/** Ретранслятор: кристалл на мачте. Две службы. Проводит луч мимо утёса: любой луч к закрытой башне сам идёт через него.
 * Делит луч: если навести кристалл на сам ретранслятор, мана расходится по видимым ему башням рядом. Хрупкий. */
export interface Relay {
  id: number;
  cell: Cell;
  hill: boolean;
  hp: number;
  maxHp: number;
  spent: number;
  /** Кому раздаёт сейчас и сколько маны в секунду уходит каждой (сглажено). Пусто, если на него не светят. */
  feeds: { tower: number; flow: number }[];
}
export interface Enemy {
  id: number;
  kind: EnemyKind;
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
  /** Кого бьёт: id башни или ретранслятора, 'castle' или null. */
  prey: number | 'castle' | null;
  /** Секунд до следующего удара. */
  reload: number;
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
  /** Урон замку по сторонам света: где прорвались. */
  breach: Record<Side, number>;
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
  | { do: 'wave' };
/** Отказ объясняет себя игроку: короткая фраза по-русски. */
export type Result = { ok: true; id?: number } | { ok: false; why: string };

// ——— события шага: их читают эффекты, звук, существа и интерфейс
export type SimEvent =
  /** spark: hits — цепь целей по порядку; flame: at — середина нового пожара; frost: at, r — круг холода. */
  | { e: 'shot'; tower: number; kind: TowerKind; level: number; boost: number; hits: number[]; at: { x: number; z: number }; r: number }
  | { e: 'hurt'; enemy: number; by: TowerKind; amount: number }
  | { e: 'death'; enemy: number; kind: EnemyKind; x: number; z: number; dir: number; power: number; by: TowerKind; points: number }
  | { e: 'spawn'; enemy: number; gate: number }
  | { e: 'strike'; enemy: number; prey: number | 'castle'; amount: number }
  | { e: 'built'; tower: number; kind: TowerKind | 'relay' }
  | { e: 'upgraded'; tower: number }
  | { e: 'repaired'; tower: number }
  | { e: 'gone'; tower: number; cell: Cell; kind: TowerKind | 'relay'; why: 'sold' | 'broken' }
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
  relayAt(cell: Cell): { feeds: number[]; lights: number };
  readonly relay: { reach: number; split: number; loss: number; draw: number };
  /** Источник: сейчас и после улучшения, мана в секунду. */
  sourceRate(level: number): number;
  /** Предельная мощность луча одного кристалла, мана в секунду. */
  readonly beam: number;
  /** Глубокая копия для сохранения. */
  snapshot(): State;
}
