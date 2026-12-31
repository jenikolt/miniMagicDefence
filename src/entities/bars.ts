// Полоски здоровья раненых врагов и башен, запас маны у башен. Один вызов, прямоугольники по сетке игровых пикселей.
// Враги: в толпе полоски сливались в стену, а решать по ним нечего. Поэтому в одиночку видна у всякого раненого, в толпе — только у панцирника и
// осадного, когда они ранены наполовину, и короткая; у раненого вожака — всегда и длинная. Появляется и гаснет плавно, доля видимости живёт во враге (tell).
import * as THREE from 'three';
import type { Ctx } from '../core/types';
import type { Foes } from './foes';
import { RELAY_TOP, TOWER_TOP } from '../core/layout';
const MAX = 160,
  /** Соседей рядом (loose.ts): до стольких враг одиночка, от стольких — в толпе; между ними остаётся как было. */
  ALONE = 1.6,
  THICK = 2.6;
const V = `attribute vec3 iPos;attribute vec4 iBar;uniform vec2 res;varying vec2 p,o;varying vec4 b;
void main(){vec4 c=projectionMatrix*viewMatrix*vec4(iPos,1.);vec2 s=vec2(iBar.x+2.,iBar.z>1.5?5.:4.);b=iBar;
  vec2 e=(c.xy*.5+.5)*res,g=floor(e+.5);o=e-g;p=position.xy*s;gl_Position=vec4((g+vec2(-floor(s.x*.5),0.)+p)/res*2.-1.,-1.,1.);}`;
const F = `varying vec2 p;varying vec4 b;
void main(){vec2 q=floor(p);float h=b.z>1.5?4.:3.;vec3 c=vec3(.05,.05,.09);
  if(q.x>=1.&&q.x<=b.x&&q.y>=1.&&q.y<h){bool on=q.x-1.<floor(b.y*b.x+.5);
    c=b.z<.5?(on?mix(vec3(1.,.25,.2),vec3(.55,.9,.3),b.y):vec3(.2,.1,.12)):b.z<1.5?(on?vec3(1.,.75,.3):vec3(.25,.12,.1)):(on?vec3(.3,1.,.92)*(b.w>.5?.45:1.):vec3(.08,.18,.22));}
  gl_FragColor=vec4(c,b.z>.5&&b.z<1.5?b.w:1.);}`;
/** Полоска едет вместе с врагом: пишет свой сдвиг поверх всех. */
const MOVE = `varying vec2 o;void main(){gl_FragColor=vec4(o,0.,1.);}`;
export class Bars {
  private geo = new THREE.InstancedBufferGeometry();
  private pos = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
  private bar = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  private res = { value: new THREE.Vector2() };
  constructor(
    private ctx: Ctx,
    /** Сколько над точкой магии свободно: у путей с высоким верхом полоска выше. */
    private room: (tower: number) => number,
  ) {
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], 3));
    this.geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.geo.setAttribute('iPos', this.pos.setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('iBar', this.bar.setUsage(THREE.DynamicDrawUsage));
    for (const [fragmentShader, to] of [
      [F, ctx.stage.scene],
      [MOVE, ctx.stage.movers],
    ] as const) {
      const m = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({ vertexShader: V, fragmentShader, uniforms: { res: this.res }, depthTest: false, depthWrite: false, transparent: to === ctx.stage.scene, toneMapped: false }));
      m.frustumCulled = false;
      m.renderOrder = 20;
      to.add(m);
    }
  }
  update(foes: Foes, dt: number, time: number) {
    const { stage, sim, entities } = this.ctx;
    let n = 0;
    const put = (x: number, y: number, z: number, w: number, k: number, kind: number, dim: number) => {
      if (n >= MAX) return;
      this.pos.setXYZ(n, x, y, z);
      this.bar.setXYZW(n++, w, Math.max(0, Math.min(1, k)), kind, dim);
    };
    for (const t of sim.state.towers) {
      const p = entities.muzzle(t.id);
      if (!p || !stage.sees(p.x, p.z, 2)) continue;
      const y = p.y + this.room(t.id),
        low = t.mana < t.maxMana * 0.25;
      put(p.x, y, p.z, 16, t.mana / t.maxMana, 2, low && Math.sin(time * 9) > 0 ? 1 : 0);
      if (t.hp < t.maxHp) put(p.x, p.y - TOWER_TOP[t.kind] - 0.25, p.z, 16, t.hp / t.maxHp, 0, 0);
    }
    for (const r of sim.state.relays) {
      const p = r.hp < r.maxHp ? entities.muzzle(r.id) : null;
      if (p && stage.sees(p.x, p.z, 2)) put(p.x, p.y - RELAY_TOP - 0.25, p.z, 14, r.hp / r.maxHp, 0, 0);
    }
    for (const e of sim.state.enemies) {
      const f = foes.get(e.id);
      if (!f) continue;
      const big = e.kind === 'armor' || e.kind === 'siege',
        k = e.hp / e.maxHp;
      if (f.near > THICK) f.lone = false;
      else if (f.near < ALONE) f.lone = true;
      const show = f.big ? k < 0.995 : f.lone ? k < (big ? 0.95 : 0.7) : big && k < 0.5;
      f.tell = Math.max(0, Math.min(1, f.tell + (show ? dt * 4 : -dt * 2.5)));
      f.long = Math.max(0, Math.min(1, f.long + (f.lone ? dt * 3 : -dt * 3)));
      // у землекопа под землёй — над самым бугром
      if (f.tell > 0.03 && stage.sees(f.x, f.z, 1)) put(f.x, f.y + (e.layer === 'under' ? (f.big ? 0.9 : 0.5) : f.h + 0.12), f.z, f.big ? 30 : 8 + Math.round((big ? 6 : 1) * f.long), k, 1, f.tell);
    }
    this.geo.instanceCount = n;
    this.pos.needsUpdate = this.bar.needsUpdate = true;
    this.res.value.set(stage.gw, stage.gh);
  }
}
