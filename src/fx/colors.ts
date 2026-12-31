// Цвета магии: основа из палитры художника, белое ядро и тёмный край — отсюда. Числа линейные, 1 — предел экрана, выше — сияние.
import * as THREE from 'three';
import pal from '../art/palette.json';
import type { TowerKind } from '../sim/schema';
export type RGB = readonly [number, number, number];
const c = new THREE.Color(),
  from = (hex: string, k = 1, white = 0): RGB => {
    c.set(hex);
    return [(c.r + (1 - c.r) * white) * k, (c.g + (1 - c.g) * white) * k, (c.b + (1 - c.b) * white) * k];
  };
export const MANA = from(pal.mana, 1.15),
  MANA_HOT = from(pal.mana, 1.6, 0.5),
  MANA_DIM = from(pal.mana, 0.55),
  BAD: RGB = [1.25, 0.2, 0.14],
  BAD_HOT: RGB = [1.7, 0.42, 0.3],
  STEAM: RGB = [0.2, 0.225, 0.24],
  RAIN: RGB = [0.5, 0.62, 0.78],
  DRY: RGB = [0.3, 0.5, 0.6],
  SPARK = from(pal.spark, 1.35),
  SPARK_HOT = from(pal.spark, 1.8, 0.45),
  FLAME: RGB = [1.5, 0.5, 0.1],
  EMBER: RGB = [1.7, 0.75, 0.2],
  FROST = from(pal.frost, 1.05),
  FROST_HOT = from(pal.frost, 1.6, 0.5),
  GALE = from(pal.gale, 0.7),
  GALE_HOT = from(pal.gale, 1.15, 0.45),
  RAY = from(pal.ray, 1.3),
  RAY_HOT = from(pal.ray, 1.8, 0.3),
  DEEP = from(pal.depth, 1.3),
  DEEP_HOT = from(pal.depth, 2.1, 0.1),
  /** Купол: сапфир замковых крыш, не мана. Ниже порога сияния — края остаются жёсткими. */
  SHIELD: RGB = [0.13, 0.2, 0.8],
  SHIELD_HOT: RGB = [0.62, 0.72, 0.84],
  WARD = from(pal.ward, 1.2),
  /** Земля в воздухе и перо сбитого летуна. */
  CLAY: RGB = [0.26, 0.17, 0.1],
  CLAY_DARK: RGB = [0.12, 0.08, 0.06],
  PLUME: RGB = [0.62, 0.6, 0.66],
  STONE = from(pal.stone, 0.95),
  STONE_DARK = from(pal.stoneDark, 0.7),
  DUST: RGB = [0.13, 0.115, 0.115],
  SMOKE: RGB = [0.05, 0.05, 0.065],
  IRON = from(pal.steel, 0.7),
  /** Вожаки: ярость рога, бледный вой и коконы, светлое горло Змея. */
  RAGE = from(pal.rage, 1.4),
  HOWLING = from(pal.cocoon, 1),
  THROAT = from(pal.throat, 1.1);
export const TINT: Record<TowerKind, RGB> = { spark: SPARK, flame: EMBER, frost: FROST, gale: GALE, ray: RAY, depth: DEEP };
export const HOT: Record<TowerKind, RGB> = { spark: SPARK_HOT, flame: [1.8, 1.25, 0.5], frost: FROST_HOT, gale: GALE_HOT, ray: RAY_HOT, depth: DEEP_HOT };
/** Цвета вспышек-светильников. */
export const LIGHT = [pal.spark, pal.flame, pal.frost, pal.mana, pal.gale, pal.ray, pal.depth] as const;
export const LIGHT_OF: Record<TowerKind | 'mana', number> = { spark: 0, flame: 1, frost: 2, mana: 3, gale: 4, ray: 5, depth: 6 };
