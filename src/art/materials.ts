import * as THREE from 'three';
import pal from './palette.json';
import type { MatName, Mats } from '../core/types';
const GLOW: Partial<Record<MatName, number>> = { window: 0.9, mana: 1.3, spark: 1.2, flame: 1.4, frost: 1.1 };
export const color = (n: keyof typeof pal) => new THREE.Color(pal[n]);
export function createMats(): Mats {
  const map = new Map<MatName, THREE.Material>(),
    make = (n: MatName, k = 1) => {
      const c = color(n in pal ? n : 'grey'),
        g = GLOW[n];
      return new THREE.MeshLambertMaterial({ name: n, color: g ? c.clone().multiplyScalar(0.35) : c, emissive: g ? c : 0, emissiveIntensity: (g ?? 0) * k, flatShading: false });
    };
  return {
    get(n) {
      let m = map.get(n);
      if (!m) map.set(n, (m = make(n)));
      return m;
    },
    glowing(n) {
      const material = make(n),
        base = GLOW[n] ?? 1;
      let v = 1;
      return { material, glow: { get value() { return v; }, set value(k: number) { v = k; material.emissiveIntensity = base * (0.12 + 0.88 * k); } } };
    },
  };
}
