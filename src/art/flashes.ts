import * as THREE from 'three';
import type { Ctx, Flashes } from '../core/types';
import { FLASHES, shared } from './shade';
/** Запас вспышек. В сцене их нет: шейдер мира берёт горящие из shared (shade.ts), спрайты врагов — отсюда. */
export class Flash implements Flashes {
  lights: THREE.PointLight[] = [];
  private s: { left: number; life: number; power: number }[] = [];
  /** Сколько вспышек освещают мир разом: на телефоне — самые яркие. */
  private most: number;
  constructor(private ctx: Ctx) {
    this.most = [2, 4, FLASHES][ctx.quality.level];
    for (let i = 0; i < FLASHES; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 7, 1.6);
      this.lights.push(l);
      this.s.push({ left: 0, life: 1, power: 0 });
    }
  }
  pop(x: number, y: number, z: number, color: THREE.ColorRepresentation, power: number, life: number) {
    if (this.ctx.settings.calm) power *= 0.45;
    let b = 0;
    for (let i = 1; i < this.s.length; i++) if (this.now(i) < this.now(b)) b = i;
    if (this.now(b) > power) return;
    const l = this.lights[b],
      s = this.s[b];
    l.position.set(x, y, z);
    l.color.set(color);
    s.left = s.life = Math.max(0.05, life);
    s.power = Math.min(power, 4);
  }
  private now(i: number) {
    const s = this.s[i],
      k = s.left / s.life;
    return s.left > 0 ? s.power * k * k : 0;
  }
  clear() {
    for (const s of this.s) s.left = 0;
  }
  update(game: number) {
    for (let i = 0; i < this.s.length; i++) {
      const s = this.s[i];
      this.lights[i].intensity = this.now(i) * 9;
      s.left = Math.max(0, s.left - game);
    }
    let n = 0;
    for (const l of [...this.lights].sort((a, b) => b.intensity - a.intensity)) {
      if (n >= this.most || l.intensity < 0.01) break;
      shared.uFP.value[n]!.copy(l.position);
      shared.uFC.value[n++]!.set(l.color.r, l.color.g, l.color.b).multiplyScalar(l.intensity);
    }
    shared.uFN.value = n;
  }
}
