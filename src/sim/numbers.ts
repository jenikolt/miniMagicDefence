// Все числа баланса и формулы цен. Проверяются ботами: node qa/bots.mjs, выводы — docs/GAME.md.
import { TOWERS } from '../game/content';
import type { EnemyKind, Level, State, Tower, TowerInfo, TowerKind } from './schema';

/** Мана в секунду через один кристалл. */
export const BEAM = 4;
/** Поворот кристалла, секунды. */
export const TURN = 0.6;
export const CALM = 20;
export const MAX_FOES = 250;
export const SELL_BACK = 0.7;
export const START = { points: 240, castle: 100, crystals: 3 };

export const sourceRate = (level: number) => 10 + 2.5 * (level - 1);
export const storeMax = (level: number) => 40 + 15 * (level - 1);
/** Мана, которой некуда деться, чинит стены: здоровья за единицу. */
export const MEND = 0.05;
/** В затишье источник понемногу кормит и башни без лучей: до этой доли запаса, за столько секунд. */
export const CALM_FILL = { part: 0.5, time: 5 };

// ——— башни
interface Kind {
  cost: number;
  range: number;
  damage: number;
  rate: number;
  /** Мана на выстрел. */
  shot: number;
}
export const KIND: Record<TowerKind, Kind> = {
  spark: { cost: 60, range: 4.5, damage: 9.5, rate: 1, shot: 3 },
  flame: { cost: 70, range: 4.2, damage: 6, rate: 0.5, shot: 6 }, // damage — урон огня в секунду
  frost: { cost: 50, range: 4.1, damage: 3, rate: 0.7, shot: 4 },
};
/** Дальность за ступень холма и за уровень. */
export const RANGE_STEP = 0.7;
export const RANGE_LEVEL = 0.25;
const DAMAGE = [1, 1.75, 3];
const DRAIN = [1, 1.15, 1.35];
const over = (level: number) => Math.max(0, level - 3);
export const damageK = (level: number) => DAMAGE[Math.min(level, 3) - 1] * (1 + 0.12 * over(level));
export const drainK = (level: number) => DRAIN[Math.min(level, 3) - 1] * (1 + 0.02 * over(level));
/** Стужа с уровнем растёт вширь и вглубь холода, а не в уроне. */
export const frostK = (level: number) => 1 + 0.15 * (level - 1);
export const chain = (level: number) => 2 + Math.min(level, 3);
/** Каждая следующая цель цепи получает меньше. */
export const CHAIN_FADE = 0.85;
export const CHAIN_JUMP = 2.2;
export const FIRE = { r: 1.15, rStep: 0.12, left: 3.2, rest: 0.3 }; // rest — доля урона от второго и следующих пожаров
export const FROST = { r: 1.5, rStep: 0.3, chill: 1.9, chillStep: 0.45, slow: 0.5 };
/** Два луча: чаще, сильнее, но мана тратится быстрее, чем растёт урон. */
export const BOOST = { rate: 0.35, damage: 0.5, shot: 0.9, need: 1.2 };

/** Высота, которая идёт в счёт дальности: в тумане холм не помогает. */
export const lift = (l: Level, height: number) => (l.mission.modifiers.includes('fog') ? 0 : height);
export const reach = (kind: TowerKind, level: number, height: number) =>
  KIND[kind].range + height * RANGE_STEP + (Math.min(level, 3) - 1) * RANGE_LEVEL;
export const shotCost = (t: Tower) => KIND[t.kind].shot * drainK(t.level) * (1 + BOOST.shot * t.boost);
export const drain = (kind: TowerKind, level: number) => KIND[kind].shot * drainK(level) * KIND[kind].rate;
export const maxMana = (kind: TowerKind, level: number) => Math.round(drain(kind, level) * 4 + KIND[kind].shot * 0.5);
/** Ретранслятор: reach — докуда светит, split — на сколько башен делит, loss — доля маны, теряемая на каждом,
 * draw — во сколько раз больше обычного берёт у источника луч, наведённый на саму призму: кристаллы бережёт, источник нет. */
export const RELAY = { cost: 30, grow: 1.4, reach: 8, split: 3, loss: 0.15, draw: 2, hp: 14 };
export const maxHp = (level: number) => 30 + 14 * (level - 1);

// ——— цены
const near5 = (v: number) => Math.round(v / 5) * 5;
/** Каждая стоящая башня удорожает следующую. */
export const buildCost = (kind: TowerKind, standing: number) => near5(KIND[kind].cost * (1 + 0.22 * Math.max(0, standing - 3)));
export const relayCost = (standing: number) => near5(RELAY.cost * Math.pow(RELAY.grow, standing));
export const upgradeCost = (kind: TowerKind, level: number) =>
  near5(KIND[kind].cost * (level === 1 ? 1.3 : level === 2 ? 2.6 : 3 * Math.pow(1.3, level - 3)));
export const sourceCost = (level: number) => near5(100 * Math.pow(1.32, level - 1));
export const crystalCost = (have: number) => near5(125 * Math.pow(1.52, have - START.crystals));

// ——— враги
export interface Foe {
  hp: number;
  speed: number;
  hit: number;
  every: number;
  points: number;
  /** Сколько бюджета волны стоит один. */
  cost: number;
  /** Доля урона, которую пропускает броня; два луча пробивают её. */
  spark: number;
  /** Доля урона от огня: быстрые проскакивают. */
  flame: number;
  size: number;
}
export const FOE: Record<EnemyKind, Foe> = {
  infantry: { hp: 34, speed: 0.95, hit: 1.5, every: 1.2, points: 5, cost: 1, spark: 1, flame: 1, size: 0.5 },
  pack: { hp: 15, speed: 1.75, hit: 0.8, every: 0.8, points: 2, cost: 0.5, spark: 1, flame: 0.35, size: 0.45 },
  armor: { hp: 110, speed: 0.68, hit: 5, every: 1.8, points: 15, cost: 3, spark: 0.3, flame: 1, size: 0.7 },
};

/** Во сколько раз медленнее идут по болоту и броду. */
export const WADE = { swamp: 0.55, ford: 0.75 };
/** Мокрые (в болоте и на броде): Искра бьёт сильнее, земля под Пламенем горит вдвое меньше, холод держится дольше. */
export const WET = { spark: 1.5, fire: 0.5, chill: 1.4 };

// ——— условия карты: что меняется в бою. Источник, очки и состав врагов — в Mission (level-plan.ts)
export const STORM = { spark: 1.5, fire: 0.6 };
export const DROUGHT = { source: 0.8, points: 120 };
export interface Climate {
  spark: number;
  fire: number;
  /** Прибавляет ли высота холма дальности. */
  high: boolean;
  /** Замечают ли враги башни в поле, проходя мимо. */
  alert: boolean;
}
export function climate(l: Level): Climate {
  const m = l.mission.modifiers,
    storm = m.includes('storm'),
    fog = m.includes('fog');
  return { spark: storm ? STORM.spark : 1, fire: storm ? STORM.fire : 1, high: !fog, alert: !fog };
}

/** Стены огрызаются: каждый, кто их бьёт, получает разряд — столько урона в секунду. Один заблудший отряд замок не решит. */
export const WALL_BITE = 4.5;

export const wavePoints = (n: number) => 25 + 6 * n;
export const earlyPoints = (n: number, calm: number) => Math.round(calm * (1 + n * 0.15));

export function info(l: Level, kind: TowerKind, level = 1, height = 0, standing = 0): TowerInfo {
  const k = KIND[kind],
    c = climate(l),
    d =
      k.damage *
      (kind === 'frost' ? frostK(level) : damageK(level)) *
      (kind === 'flame' ? FIRE.left * c.fire : kind === 'spark' ? c.spark : 1);
  return {
    ...TOWERS[kind],
    cost: level === 1 ? buildCost(kind, standing) : upgradeCost(kind, level - 1),
    range: reach(kind, level, lift(l, height)),
    damage: Math.round(d),
    rate: k.rate,
    drain: drain(kind, level),
  };
}

/** Случайное число 0..1; состояние генератора лежит в партии. */
export function roll(s: State) {
  s.rng = (s.rng + 0x6d2b79f5) >>> 0;
  let t = Math.imul(s.rng ^ (s.rng >>> 15), 1 | s.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
/** Постоянное для врага число 0..1: своя полоса на тропе, своё место у стены. */
export const own = (id: number) => (id * 0.61803399) % 1;
