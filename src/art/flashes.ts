import * as THREE from 'three';
import type { Flashes, Quality } from '../core/types';
/** Постоянный запас точечных источников: добавлять на ходу нельзя, пересоберутся шейдеры. */
export class Flash implements Flashes {
  lights: THREE.PointLight[] = [];
  private s: { left: number; life: number; power: number }[] = [];
  constructor(scene: THREE.Scene, q: Quality) {
    for (let i = 0; i < (q.level ? 6 : 4); i++) {
      const l = new THREE.PointLight(0xffffff, 0, 7, 1.6);
      scene.add(l);
      this.lights.push(l);
      this.s.push({ left: 0, life: 1, power: 0 });
    }
  }
  pop(x: number, y: number, z: number, color: THREE.ColorRepresentation, power: number, life: number) {
    let b = 0;
    for (let i = 1; i < this.s.length; i++) if (this.now(i) < this.now(b)) b = i;
    if (this.now(b) > power) return;
    this.lights[b].position.set(x, y, z);
    this.lights[b].color.set(color);
    this.s[b] = { left: life, life, power };
  }
  private now(i: number) {
    const s = this.s[i];
    return s.left > 0 ? (s.power * s.left) / s.life : 0;
  }
  update(dt: number) {
    this.s.forEach((s, i) => {
      s.left = Math.max(0, s.left - dt);
      this.lights[i].intensity = this.now(i) * 9;
    });
  }
}
