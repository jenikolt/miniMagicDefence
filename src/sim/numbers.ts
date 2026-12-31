// Все числа баланса и формулы цен. Проверяются ботами: node qa/bots.mjs, выводы — docs/GAME.md.
import { SPELLS, TOWERS } from '../game/content';
import type { EnemyKind, Layer, Level, SpellInfo, SpellKind, State, Tower, TowerInfo, TowerKind } from './schema';

/** Мана в секунду через один кристалл. */
export const BEAM = 4;
/** Поворот кристалла, секунды. */
export const TURN = 0.6;
export const CALM = 20;
export const MAX_FOES = 250;
export const SELL_BACK = 0.7;
/** Обломки сломанной постройки возвращают такую долю вложенного: одна неудача не рушит всю оборону. */
export const WRECK = { back: 0.6, field: 0 };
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
  flame: { cost: 70, range: 4.2, damage: 6.6, rate: 0.5, shot: 6 }, // damage — урон огня в секунду
  frost: { cost: 50, range: 4.1, damage: 5, rate: 0.7, shot: 4 },
  gale: { cost: 60, range: 4.8, damage: 2.6, rate: 0.6, shot: 4.5 },
  ray: { cost: 75, range: 5.2, damage: 8.5, rate: 5, shot: 0.65 }, // непрерывный: пять ударов в секунду
  depth: { cost: 65, range: 4.6, damage: 16, rate: 0.5, shot: 5.5 },
};
/** Дальность: step — за ступень холма, level — за уровень, low — на сколько ступеней поле ниже подножия: с земли видно хуже. */
export const RANGE = { step: 0.9, level: 0.25, low: 0.65 };
export const DAMAGE = [1, 2.4, 5.4];
const DRAIN = [1, 1.15, 1.35];
const over = (level: number) => Math.max(0, level - 3);
export const damageK = (level: number) => DAMAGE[Math.min(level, 3) - 1] * (1 + 0.12 * over(level));
export const drainK = (level: number) => DRAIN[Math.min(level, 3) - 1] * (1 + 0.02 * over(level));
/** Стужа с уровнем растёт вширь и вглубь холода, а не в уроне. */
export const frostK = (level: number) => 1 + 0.15 * (level - 1);
export const chain = (level: number) => 2 + Math.min(level, 3);
/** Каждая следующая цель цепи получает меньше. */
export const CHAIN = { fade: 0.75 };
export const CHAIN_JUMP = 2.2;
export const FIRE = { r: 1.15, rStep: 0.12, left: 3.2, rest: 0.3 }; // rest — доля урона от второго и следующих пожаров
export const FROST = { r: 1.9, rStep: 0.3, chill: 2, chillStep: 0.7, slow: 0.5 };
/** Вихрь: r — порыв, push — на сколько клеток отбрасывает лёгкого, down — сколько секунд сбитый летун лежит, air — во столько раз больнее летунам, brace — секунд после порыва враг упирается. */
export const GALE = { r: 1.5, rStep: 0.2, push: 1, brace: 5, down: 3.2, downStep: 0.6, air: 3.2 };
/** Луч: warm — за сколько секунд разогревается до hot-кратного урона; turn — пауза при смене цели. */
export const RAY = { warm: 2.5, hot: 4, turn: 0.6 };
/** Глубина: ground — доля урона по тем, кто на поверхности. */
export const DEPTH = { ground: 0.13 };
/** Кого башня вообще достаёт. */
export const REACHES: Record<TowerKind, readonly Layer[]> = {
  spark: ['ground', 'air'],
  flame: ['ground'],
  frost: ['ground', 'air'],
  gale: ['ground', 'air'],
  ray: ['ground', 'air'],
  depth: ['ground', 'under'],
};
/** Два луча: чаще, сильнее, но мана тратится быстрее, чем растёт урон. pierce — какую долю брони пробивает тогда Искра. */
export const BOOST = { rate: 0.35, damage: 0.5, shot: 0.9, need: 1.2, pierce: 0.4 };

/** Высота, которая идёт в счёт дальности. В тумане все видят одинаково: ни холм не помогает, ни поле не мешает. */
export const lift = (l: Level, height: number) => (l.mission.modifiers.includes('fog') ? 0 : height || -RANGE.low);
export const reach = (kind: TowerKind, level: number, height: number) =>
  KIND[kind].range + height * RANGE.step + (Math.min(level, 3) - 1) * RANGE.level;
export const shotCost = (t: Tower) => KIND[t.kind].shot * drainK(t.level) * (1 + BOOST.shot * t.boost);
export const drain = (kind: TowerKind, level: number) => KIND[kind].shot * drainK(level) * KIND[kind].rate;
/** Запас башни: на столько секунд стрельбы. */
export const TANK = { time: 9 };
export const maxMana = (kind: TowerKind, level: number) => Math.round(drain(kind, level) * TANK.time + KIND[kind].shot * 0.5);
/** Ретранслятор: reach — докуда светит, split — на сколько башен делит, loss — доля маны, теряемая на каждом,
 * draw — во сколько раз больше обычного берёт у источника луч, наведённый на саму призму: кристаллы бережёт, источник нет. */
export const RELAY = { cost: 30, grow: 1.4, reach: 8, split: 3, loss: 0.15, draw: 2, hp: 14 };
/** Призма на темени утёса ловит ману неба: светит сама (gift маны в секунду), дальше и на большее число башен, ничего не теряя. */
export const CREST = { reach: 14, split: 4, gift: 10, hp: 80 };
/** Здоровье башни: на холме камень держит крепче, чем в поле. */
export const TOWER_HP = { hill: 38, field: 20, step: 20 };
export const maxHp = (level: number, hill: boolean) => (hill ? TOWER_HP.hill : TOWER_HP.field) + TOWER_HP.step * (level - 1);

// ——— цены
const near5 = (v: number) => Math.round(v / 5) * 5;
/** Каждая стоящая башня после третьей удорожает следующую на столько. */
export const PRICE = { crowd: 0.36, source: 1.32, crystal: 1.52, second: 0.85, third: 2, forge: 2.8, temper: 1.3, well: 100, gem: 125 };
export const buildCost = (kind: TowerKind, standing: number) => near5(KIND[kind].cost * (1 + PRICE.crowd * Math.max(0, standing - 3)));
export const relayCost = (standing: number) => near5(RELAY.cost * Math.pow(RELAY.grow, standing));
export const upgradeCost = (kind: TowerKind, level: number) =>
  near5(KIND[kind].cost * (level === 1 ? PRICE.second : level === 2 ? PRICE.third : PRICE.forge * Math.pow(PRICE.temper, level - 3)));
export const sourceCost = (level: number) => near5(PRICE.well * Math.pow(PRICE.source, level - 1));
export const crystalCost = (have: number) => near5(PRICE.gem * Math.pow(PRICE.crystal, have - START.crystals));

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
  /** Доля урона от огня: быстрые проскакивают, железо греется медленно. */
  flame: number;
  size: number;
  layer: Layer;
  /** 0 — Вихрь отбрасывает как пушинку, 1 — не сдвинуть. */
  weight: number;
}
export const FOE: Record<EnemyKind, Foe> = {
  infantry: { hp: 40, speed: 0.95, hit: 1.5, every: 1.2, points: 5, cost: 1, spark: 1, flame: 1, size: 0.5, layer: 'ground', weight: 0.2 },
  pack: {
    hp: 15,
    speed: 1.75,
    hit: 0.8,
    every: 0.8,
    points: 2,
    cost: 0.5,
    spark: 1.3,
    flame: 0.35,
    size: 0.45,
    layer: 'ground',
    weight: 0,
  },
  armor: {
    hp: 110,
    speed: 0.68,
    hit: 5,
    every: 1.8,
    points: 20,
    cost: 5.8,
    spark: 0.2,
    flame: 0.3,
    size: 0.7,
    layer: 'ground',
    weight: 0.8,
  },
  flyer: { hp: 30, speed: 1.25, hit: 0.8, every: 1.1, points: 7, cost: 1.05, spark: 1, flame: 1, size: 0.5, layer: 'air', weight: 0 },
  digger: { hp: 46, speed: 0.8, hit: 2.4, every: 1.3, points: 10, cost: 1.8, spark: 0.6, flame: 1, size: 0.5, layer: 'under', weight: 0.4 },
  siege: {
    hp: 130,
    speed: 0.55,
    hit: 2.3,
    every: 5,
    points: 40,
    cost: 10,
    spark: 0.2,
    flame: 0.3,
    size: 0.8,
    layer: 'ground',
    weight: 0.9,
  },
  leech: { hp: 60, speed: 1, hit: 1.5, every: 1.2, points: 10, cost: 1.5, spark: 1, flame: 1, size: 0.55, layer: 'ground', weight: 0.3 },
  shaman: { hp: 55, speed: 0.85, hit: 1, every: 1.5, points: 28, cost: 7, spark: 1, flame: 1, size: 0.5, layer: 'ground', weight: 0.3 },
};
/** С какой волны приходит. */
export const SINCE: Record<EnemyKind, number> = { infantry: 1, pack: 3, armor: 5, flyer: 7, digger: 9, siege: 12, leech: 14, shaman: 16 };
/** Летун: hunts — доля тех, кто сворачивает к башням рядом (ближе near клеток), остальные летят к замку. */
export const FLYER = { hunts: 0.35, near: 3 };
/** Землекоп: rise — секунд роет вверх на месте выхода. За это время выход видно. */
export const DIGGER = { rise: 3 };
/** Осадный: с какого расстояния бьёт, сколько летит снаряд и на какой секунде волны перестаёт отвлекаться на башни. */
export const SIEGE = { range: 5.6, fly: 1.3, patience: 150 };
/** Пожиратель: senses — с какого расстояния чует луч, drink — маны в секунду, full — насытился и пошёл дальше. */
export const LEECH = { senses: 3.5, drink: 2.5, full: 28 };
/** Шаман: раз в every секунд даёт щит (доля здоровья) соседям не дальше r, не больше many. */
export const SHAMAN = { every: 5, r: 2.4, part: 0.35, many: 6 };

// ——— заклинания
export const SPELL: Record<SpellKind, { cost: number; cool: number; r: number }> = {
  meteor: { cost: 34, cool: 22, r: 2.1 },
  quake: { cost: 24, cool: 18, r: 4.5 },
  dome: { cost: 26, cool: 24, r: 2.4 },
  tide: { cost: 30, cool: 30, r: 0 },
};
export const METEOR = { damage: 26, step: 0.3, fly: 0.9 }; // step — прибавка за уровень источника
export const meteorDamage = (source: number) => METEOR.damage * (1 + METEOR.step * (source - 1));
/** Дрожь: по тем, кто под землёй, больнее в under раз. */
export const quakeDamage = (source: number, under: boolean) => QUAKE.damage * (1 + QUAKE.step * (source - 1)) * (under ? QUAKE.under : 1);
/** Самое дешёвое заклинание. */
export const CHEAP = Math.min(...Object.values(SPELL).map(q => q.cost));
export const QUAKE = { damage: 10, step: 0.3, under: 2, down: 1.6, stun: 0.9 };
export const DOME = { left: 5 };
export const TIDE = { left: 6, k: 2 };
export const spell = (kind: SpellKind): SpellInfo => ({ ...SPELLS[kind], ...SPELL[kind] });

/** Во сколько раз медленнее идут по болоту и броду. */
export const WADE = { swamp: 0.55, ford: 0.75 };
/** Мокрые (в болоте и на броде): Искра бьёт сильнее, земля под Пламенем горит вдвое меньше, холод держится дольше. */
export const WET = { spark: 1.7, fire: 0.4, chill: 1.4 };

// ——— условия карты: что меняется в бою. Источник, очки и состав врагов — в Mission (level-plan.ts)
export const STORM = { spark: 1.7, fire: 0.5 };
export const DROUGHT = { source: 0.8, points: 120, fire: 1.4 };
export interface Climate {
  spark: number;
  fire: number;
  /** Замечают ли враги башни в поле, проходя мимо. */
  alert: boolean;
}
export function climate(l: Level): Climate {
  const m = l.mission.modifiers,
    storm = m.includes('storm'),
    fog = m.includes('fog');
  return { spark: storm ? STORM.spark : 1, fire: storm ? STORM.fire : m.includes('drought') ? DROUGHT.fire : 1, alert: !fog };
}

/** Стены огрызаются: каждый, кто их бьёт, получает разряд — столько урона в секунду. Один заблудший отряд замок не решит. */
export const WALL_BITE = 4.5;
/** Стена толще башни: доля удара, которая ей достаётся. Прорыв должен оставлять время ответить. */
export const WALL = { k: 0.2 };

/** Очки за сильного врага: чем он сильнее, тем дороже, но медленнее, чем растёт сила. */
export const BOUNTY = { grow: 0.7 };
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
