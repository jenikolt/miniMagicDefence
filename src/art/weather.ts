// Погода карты: множители света, перекраска земли и листвы, дымка кадра, зарницы. Только числа, шейдеры те же.
import * as THREE from 'three';
import type { Ctx, Level, MatName } from '../core/types';
import type { ModifierId } from '../sim/schema';
import pal from './palette.json';
import { shared } from './shade';
type Name = keyof typeof pal;
interface Air {
  sun: number;
  k: number;
  sky: number;
  h: number;
  /** Дымка кадра: цвет и сила. */
  haze: number;
  dense: number;
  /** Во что и насколько уходит цвет: трава, земля, вода, листва. */
  dye: Partial<Record<Name, [string, number]>>;
}
const same = (names: Name[], c: string, k: number) => Object.fromEntries(names.map(n => [n, [c, k]])) as Air['dye'];
const AIR: Partial<Record<ModifierId, Air>> = {
  storm: {
    sun: 0xccd8f4, k: 1.12, sky: 0xd0dcfa, h: 1.32, haze: 0x26344a, dense: 0.05,
    dye: { ...same(['grassDark', 'grass', 'grassMid', 'grassLight', 'leaf', 'leafDark', 'moss'], '#405658', 0.28), ...same(['dirt', 'dirtLight', 'dirtDark'], '#414845', 0.36), ...same(['crag', 'cragLight', 'rock'], '#4c5a62', 0.3) },
  },
  drought: {
    sun: 0xfff0d6, k: 1.06, sky: 0xeee6e0, h: 0.98, haze: 0x5a4a34, dense: 0.05,
    dye: {
      grassDark: ['#444833', 0.8], grass: ['#53573c', 0.8], grassMid: ['#5f6242', 0.8], grassLight: ['#736f4a', 0.8],
      leaf: ['#6f6a40', 0.6], leafDark: ['#4a4731', 0.55], moss: ['#66603c', 0.7],
      ...same(['mud', 'mudDark'], '#463b2c', 0.3), sedge: ['#8a7d4a', 0.6], ...same(['cragDark', 'crag', 'cragLight', 'rock'], '#665f55', 0.4), water: ['#33505a', 0.3], waterLight: ['#54685f', 0.4],
    },
  },
  fog: {
    sun: 0xe8e8f0, k: 0.98, sky: 0xe4e9f2, h: 1.22, haze: 0x4a5a6a, dense: 0.1,
    dye: { ...same(['grassDark', 'grass', 'grassMid', 'grassLight', 'leaf', 'leafDark', 'moss'], '#54625f', 0.34), ...same(['dirt', 'dirtLight', 'dirtDark', 'cliff', 'cliffDark', 'cliffLight', 'crag', 'cragLight', 'rock'], '#5c5e62', 0.25) },
  },
};
/** Дымка читается последним проходом (post.ts): rgb и сила. */
export const haze = { value: new THREE.Vector4(0, 0, 0, 0) };
export class Weather {
  sun = new THREE.Color(1, 1, 1);
  sky = new THREE.Color(1, 1, 1);
  k = 1;
  h = 1;
  /** Зарница сейчас, 0..1. */
  flash = 0;
  private storm = false;
  private wait = 6;
  private left = 0;
  private c = new THREE.Color();
  constructor(private ctx: Ctx) {}
  level(l: Level, names: readonly Name[]) {
    const { c } = this;
    this.sun.set(1, 1, 1);
    this.sky.set(1, 1, 1);
    this.k = this.h = 1;
    this.flash = this.left = 0;
    this.wait = 5;
    haze.value.set(0, 0, 0, 0);
    names.forEach((n, i) => shared.uG.value[i].set(pal[n]));
    const leaves: MatName[] = ['leaf', 'leafDark', 'moss', 'rock'],
      paint = (n: MatName) => (this.ctx.mats?.get(n) as THREE.MeshLambertMaterial | undefined)?.color;
    for (const n of leaves) paint(n)?.set(pal[n as Name]);
    const mods = l.mission?.modifiers ?? [];
    this.storm = mods.includes('storm');
    for (const m of mods) {
      const a = AIR[m];
      if (!a) continue;
      this.sun.multiply(c.set(a.sun));
      this.sky.multiply(c.set(a.sky));
      this.k *= a.k;
      this.h *= a.h;
      c.set(a.haze);
      const v = haze.value,
        w = v.w + a.dense;
      v.set((v.x * v.w + c.r * a.dense) / w, (v.y * v.w + c.g * a.dense) / w, (v.z * v.w + c.b * a.dense) / w, w);
      for (const n in a.dye) {
        const [to, k] = a.dye[n as Name]!,
          i = names.indexOf(n as Name);
        if (i >= 0) shared.uG.value[i].lerp(c.set(to), k);
        if (leaves.includes(n as MatName)) paint(n as MatName)?.lerp(c.set(to), k);
      }
    }
  }
  /** Зарницы: двойной отсвет неба раз в 7–16 секунд. */
  update(dt: number, time: number) {
    this.flash = 0;
    if (!this.storm || this.ctx.settings.calm) return;
    if ((this.wait -= dt) <= 0) {
      this.left = 0.55;
      this.wait = 7 + 9 * Math.abs(Math.sin(time * 91.7));
    }
    if (this.left <= 0) return;
    const t = 0.55 - this.left;
    this.left -= dt;
    this.flash = Math.floor((t < 0.1 ? 1 : t < 0.17 ? 0.15 : Math.max(0, 0.75 * (1 - (t - 0.17) / 0.38))) * 5 + 0.5) / 5;
  }
}
