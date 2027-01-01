// Договор между модулями. Правила — src/sim/schema.ts, числа изометрии — src/core/layout.ts.
import type { GpuClock } from './gpu';
import type * as THREE from 'three';
import type { Cell, Level, Sim, SimEvent, TowerKind } from '../sim/schema';
import type { Emitter } from './events';

/** level 0–1 — телефон, 2 — компьютер. */
export interface Quality {
  mobile: boolean;
  level: 0 | 1 | 2;
  shadow: number;
  /** Предел живых частиц. */
  particles: number;
}

/** Материалы моделей и земли. Имя материала Blender = MatName. Цвет — src/art/palette.json. */
export type MatName =
  | 'stone' // кладка замка и башен
  | 'stoneDark'
  | 'stoneLight'
  | 'roof' // синяя черепица
  | 'wood'
  | 'woodDark'
  | 'brick' // красный кирпич Пламени
  | 'iron'
  | 'gold'
  | 'cloth' // знамёна
  | 'leaf'
  | 'leafDark'
  | 'bark'
  | 'rock'
  | 'moss'
  | 'window' // тёплый свет окна, светится
  | 'mana' // кристаллы маны, светится бирюзой
  | 'spark' // светится сиреневым
  | 'flame' // светится оранжевым
  | 'frost' // светится голубым
  | 'gale' // Вихрь, светится мятным
  | 'ray' // Луч, светится золотисто-белым
  | 'depth' // Глубина, светится охрой
  | 'grey'; // заглушка
export interface Mats {
  /** Один общий материал на имя. */
  get(n: MatName): THREE.Material;
  /** Свой экземпляр с управляемым свечением: материал с uniform glow (0 — погас, 1 — обычно, 2 — перегружен). */
  glowing(n: MatName): { material: THREE.Material; glow: { value: number } };
}
export interface Assets {
  has(n: string): boolean;
  /** Копия модели (группа); нет в наборах — серый кубик и предупреждение. */
  model(n: string): THREE.Group;
  texture(n: string): THREE.Texture | null;
  url(path: string): string;
}

export interface Events {
  /** Игрок что-то выбрал или отменил — для звука интерфейса. */
  ui: 'tap' | 'open' | 'close' | 'deny' | 'pick' | 'blocked'; // blocked — луч закрыт утёсом
  /** Партия началась (новая или продолженная), пауза, скорость, конец. */
  start: { resumed: boolean };
  pause: boolean;
  over: null;
}

/** Сцена, камера, перевод координат. Мир рисуется в низком разрешении и увеличивается в целое число раз. */
export interface Stage {
  scene: THREE.Scene;
  camera: THREE.OrthographicCamera;
  renderer: THREE.WebGLRenderer;
  /** Настоящих пикселей в игровом. */
  readonly pixel: number;
  /** Размер картинки в игровых пикселях. */
  readonly gw: number;
  readonly gh: number;
  /** Сцена сдвигов: движущееся рисует сюда, на какую долю игрового пикселя оно отстало от сетки (docs/ART.md). */
  readonly movers: THREE.Scene;
  /** Глубина готового кадра для материалов movers. */
  readonly depth: { value: THREE.Texture | null };
  /** Есть ли что сдвигать; ставит слой врагов каждый кадр. */
  moving: boolean;
  /** Мир → точка экрана в CSS-пикселях. */
  project(x: number, y: number, z: number): { x: number; y: number };
  /** Точка экрана → место на земле с учётом высоты холмов; null — мимо карты. */
  pick(px: number, py: number): { x: number; z: number; cell: Cell } | null;
  /** Видно ли место (с запасом pad клеток): невидимое не обновляем. */
  sees(x: number, z: number, pad?: number): boolean;
  /** Тряска 0..1; учитывает настройку «меньше вспышек и тряски». */
  shake(k: number): void;
  /** Перевести камеру на место карты. */
  look(x: number, z: number, y?: number, at?: number): void; // at — на какой высоте экрана, иначе посередине
}

/** Вспышки: запас постоянных точечных источников, занимают их по очереди. Свет получают земля, модели и спрайты. */
export interface Flashes {
  /** Вспышка гаснет сама за life секунд. power 1 — выстрел, 3 — взрыв. */
  pop(x: number, y: number, z: number, color: THREE.ColorRepresentation, power: number, life: number): void;
  /** Все вспышки, погасшие тоже: спрайты врагов светлеют рядом с ними. */
  readonly lights?: readonly THREE.PointLight[];
}
/** Следы боя на земле: текстура поверх карты, живёт до конца партии. */
export interface Marks {
  /** kind: гарь, иней, трещины; r — радиус в клетках, k — сила 0..1. */
  add(kind: 'scorch' | 'frost' | 'crack', x: number, z: number, r: number, k: number): void;
}

/** Часть игры. Любая функция может отсутствовать. */
export interface Part {
  /** Новая карта или продолжение: пересобрать всё по ctx.sim. */
  level?(level: Level): void;
  /** События правил в порядке возникновения; ctx.sim.state уже после них. stepped — прошёл шаг времени (false — команда на паузе). */
  on?(events: readonly SimEvent[], stepped: boolean): void;
  /** Кадр: dt и время сцены идут и на паузе; game — сколько прошло игрового времени (0 на паузе). */
  update?(dt: number, time: number, game: number): void;
}
export interface Art extends Part {
  mats: Mats;
  flashes: Flashes;
  marks: Marks;
  /** Материал земли: рисунок травы, камня и обрывов, следы боя. Геометрия мира несёт атрибуты normal, color (оттенок клетки) и kind:
   * 0 трава, 1 мостовая, 2 место для башни, 3 обрыв, 4 тропа, 5 вода, 6 болото, 7 брод. */
  ground: THREE.Material;
  /** Собран шейдер снимка земли; ждёт экран загрузки. */
  ready?: Promise<unknown>;
  /** 1 — земля читается со снимка, 0 — рисуется вживую; сравнивает qa/land.mjs. */
  base?: { value: number };
  baseMap?: { value: THREE.Texture };
  /** Чем выключить составляющие света: ?test меряет мир без каждой. */
  knobs?: Record<string, { value: number }>;
}
/** Существа и строения: где что стоит на экране сейчас. */
export interface Entities extends Part {
  /** Верх башни или ретранслятора (id общие) с учётом холма; null — такой нет. */
  muzzle(tower: number): THREE.Vector3 | null;
  crystal(id: number): THREE.Vector3 | null;
  /** Основание замка на экране: в полёте сглажено между шагами и поднято над землёй. */
  castle(): Readonly<THREE.Vector3>;
  /** Место врага, сглаженное между шагами; помнит погибших до следующей волны. h — высота фигуры. */
  enemy(id: number): { x: number; y: number; z: number; h: number } | null;
}
export interface Fx extends Part {
  /** Призрак луча до постройки или перенаправления: ломаная от кристалла через ретрансляторы к цели; null — убрать.
   * ok = false — луч упирается в утёс: показать красным и оборвать у последней точки. */
  ghostBeam(path: readonly THREE.Vector3[] | null, ok?: boolean): void;
  /** Призма примерена на темя утёса: столб с неба и раздача башням; null — убрать. */
  ghostCrest?(cell: { x: number; z: number } | null): void;
}
export interface Audio extends Part {
  unlock(): void;
  /** Все голоса игры для проверки на слух (страница ?test): группа и пары «имя, подпись по-русски». */
  voices?(): { group: string; items: [string, string][] }[];
  /** Сыграть голос по имени из voices() так, как он звучит в игре рядом с замком. */
  sample?(name: string): void;
  volume: { sound: number; music: number };
}
export interface UI {
  /** 0..1 — ход загрузки. */
  loading(k: number): void;
  ready(): void;
  update(dt: number): void;
}
export interface Settings {
  /** Меньше вспышек и тряски. */
  calm: boolean;
  sound: number;
  music: number;
  /** Seconds of battle between presses of «Лучи к врагам», 5–20. */
  rally: number;
  /** Temporary: keep game logs for balance tuning (game/record.ts). */
  log: boolean;
}
export interface Ctx {
  stage: Stage;
  quality: Quality;
  /** Сколько миллисекунд процессор потратил с начала сеанса: правила, части, отрисовка. */
  load: Readonly<{ sim: number; parts: number; draw: number }>;
  gpu: GpuClock;
  /** Цена каждого прохода кадра, мс; останавливает игру на секунду-две. */
  probe(): Record<string, number>;
  assets: Assets;
  events: Emitter<Events>;
  /** Текущая партия; на заставке — показательная. */
  sim: Sim;
  /** Ход времени: паузу и скорость меняет только игра. */
  run: { paused: boolean; speed: 1 | 2 };
  /** 0..1 — доля между двумя последними шагами правил. */
  alpha: number;
  art: Art;
  /** Короткие пути к art. */
  mats: Mats;
  flashes: Flashes;
  marks: Marks;
  world: Part;
  entities: Entities;
  fx: Fx;
  audio: Audio;
  ui: UI;
  settings: Settings;
  /** Постройки изменились: обновить карту теней. */
  shadowsDirty(): void;
  /** Начать на этой партии: пересобрать карту и всё на ней. */
  use(sim: Sim): void;
  /** Раздать события команд, пока время стоит. */
  flush(): void;
  qa: boolean;
}
export type { Cell, Level, Sim, SimEvent, TowerKind };
