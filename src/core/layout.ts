// Числа изометрии и общая геометрия карты. 1 = одна клетка. Камера не вращается: поворот 45°, наклон 30°, клетка на экране 2:1.
import type { Level } from '../sim/schema';

/** Ширина ромба клетки в игровых пикселях (высота вдвое меньше). */
export const CELL_PX = 40;
/** Игровых пикселей на единицу поперёк экрана. */
export const PPU = CELL_PX / Math.SQRT2;
/** Игровых пикселей на единицу высоты: вертикаль сжата в cos 30°. */
export const PPU_Y = PPU * Math.cos(Math.PI / 6);
/** Высота одной ступени холма. Вершина холма height 3 — 2.1. */
export const RISE = 0.7;

/** Оси экрана в мире: вправо, вверх, к камере. */
const c = Math.SQRT1_2,
  s30 = 0.5,
  c30 = Math.sqrt(3) / 2;
export const RIGHT = [c, 0, -c] as const;
export const UP = [-s30 * c, c30, -s30 * c] as const;
export const BACK = [c30 * c, s30, c30 * c] as const;

/** Точки на моделях, единицы от середины основания. */
export const TOWER_TOP = { spark: 1.95, flame: 1.7, frost: 1.9, gale: 1.9, ray: 2.05, depth: 1.45 } as const; // отсюда вылетает магия, сюда приходит луч
export const RELAY_TOP = 1.75; // сюда приходит луч у ретранслятора и отсюда расходится
/** Камни на утёсе (height 4, верх клетки 2.8) поднимаются до этой высоты: видно, что лучу не пройти. */
export const CRAG_TOP = 3.9;
/** Летуны держатся на этой высоте над землёй (над холмом — над его верхом, перепад сглажен). */
export const FLY_Y = 1.7;
export const CRYSTAL_RING = { r: 1.75, y: 2.7 } as const; // кристаллы стоят по кругу на стенах замка
export const SOURCE_TOP = 4.6; // верх источника в донжоне
export const MAX_CRYSTALS = 8;
/** Место кристалла i относительно середины замка: порядок «напротив друг друга», чтобы первые три смотрели в разные стороны. */
export function crystalSpot(i: number) {
  const a = ([0, 3, 5, 1, 6, 4, 2, 7][i % MAX_CRYSTALS] + 0.5) * (Math.PI / 4);
  return { x: Math.sin(a) * CRYSTAL_RING.r, y: CRYSTAL_RING.y, z: Math.cos(a) * CRYSTAL_RING.r };
}

export const at = (l: Level, layer: Uint8Array, x: number, z: number) =>
  x < 0 || z < 0 || x >= l.size || z >= l.size ? 0 : layer[Math.floor(z) * l.size + Math.floor(x)];
/** Высота земли в точке: верх клетки. Замок стоит на своей площадке. */
export const groundY = (l: Level, x: number, z: number) => at(l, l.layers.height, x, z) * RISE;
/** Стороны света на экране: север — вверх. В мире это диагонали не нужны: стороны карты совпадают с осями. */
export const SIDE_NAME = { n: 'с северо-востока', e: 'с юго-востока', s: 'с юго-запада', w: 'с северо-запада' } as const;
