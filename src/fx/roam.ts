// Кочующий замок, временный вид пробы: лёд, поле вокруг замка, место под ним, всплески. Отделка — этап 2 (docs/idea/17-wandering-castle.md).
import * as THREE from 'three';
import type { Ctx } from '../core/types';
import type { SimEvent } from '../sim/schema';
import { BACK, groundY } from '../core/layout';
import { damp } from '../core/anim';
import { DUST, FROST, FROST_HOT, MANA_HOT, SHIELD, SHIELD_HOT } from './colors';
import { RING, type Decals } from './decals';
import { GLSL, material } from './pool';
import { SHADE } from './spots-foes';
import { SHARD, SMOKE, STAR, type Sprites } from './sprites';
const CELLS = 400,
  /** Поле: середина над основанием замка и радиус. */
  MID = 1.7,
  R = 3.7;
const ICE_V = `attribute vec4 cell;varying vec2 p;flat varying vec2 k; // cell: x, z, толщина 0..1, тает ли
void main(){p=position.xz+cell.xy;k=cell.zw;gl_Position=projectionMatrix*viewMatrix*vec4(p.x,.06,p.y,1.);}`;
const ICE_F = `varying vec2 p;flat varying vec2 k;uniform vec3 cool,hot;${GLSL}
void main(){
  vec2 q=floor(p*10.)/10.;
  float n=noise(q*2.3)*.7+hash(q*7.)*.3,crack=abs(noise(q*1.7+9.)-.5);
  if(k.x<1.&&k.y<.5&&n>k.x)discard;
  float wide=k.y>.5?.02+.16*(1.-k.x):.012;
  if(crack<wide){if(k.y>.5)discard;gl_FragColor=vec4(cool*.55*.9,.9);return;}
  vec3 c=mix(cool,hot,step(.62,n)*.5+.1);
  if(k.y>.5)c*=.72+.1*step(.5,fract(clock.x*3.));
  gl_FragColor=vec4(c*.88,.88);
}`;
const SHELL_V = `varying vec3 n;void main(){n=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
const SHELL_F = `varying vec3 n;uniform vec3 cool,hot;uniform float force,blow;${GLSL}
void main(){
  float rim=1.-abs(dot(normalize(n),vec3(${BACK.map(v => v.toFixed(4)).join(',')})));
  vec2 b=floor(gl_FragCoord.xy/2.);
  float a=step(.72,rim)*.3+step(.86,rim)*.45,lit=blow*(1.-.6*calm);
  // слабое поле рвётся: пикселей всё меньше
  if(hash(b)>.25+force*.85+lit)discard;
  a+=lit*.14+.04;
  gl_FragColor=vec4(min(mix(cool,hot,step(.86,rim)*.6+lit*.5),vec3(cap))*a,a);
}`;
export class Aloft {
  private geo = new THREE.InstancedBufferGeometry();
  private cells = new THREE.InstancedBufferAttribute(new Float32Array(CELLS * 4), 4);
  private ice: THREE.Mesh;
  private shell: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private force = 0;
  private blow = 0;
  constructor(
    private ctx: Ctx,
    private sp: Sprites,
    private spots: Decals,
    private rnd: () => number,
  ) {
    const u = (v: readonly number[]) => ({ value: new THREE.Vector3(v[0], v[1], v[2]) });
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 1, 1, 0, 1, 1, 0, 0], 3));
    this.geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.geo.setAttribute('cell', this.cells);
    this.geo.instanceCount = 0;
    this.ice = new THREE.Mesh(this.geo, material(ICE_V, ICE_F, { cool: u([0.36, 0.55, 0.68]), hot: u([0.72, 0.86, 0.92]) }));
    this.ice.frustumCulled = false;
    this.ice.renderOrder = 1;
    this.shell = new THREE.Mesh(
      new THREE.IcosahedronGeometry(R, 5),
      material(SHELL_V, SHELL_F, { cool: u(SHIELD), hot: u(SHIELD_HOT), force: { value: 0 }, blow: { value: 0 } }),
    );
    this.shell.renderOrder = 4.6;
    this.shell.visible = this.ice.visible = false;
    ctx.stage.scene.add(this.ice, this.shell);
  }
  reset() {
    this.force = this.blow = 0;
  }
  on(e: SimEvent) {
    const { sp, rnd, ctx } = this;
    if (e.e === 'guard') this.blow = e.broken ? 1 : Math.max(this.blow, 0.55);
    if (e.e === 'guard' && e.broken) {
      const c = ctx.entities.castle();
      sp.floor = -9;
      sp.brush(SHARD, SHIELD_HOT, 0.9, 7, 4, 6, 1);
      for (let i = 0; i < 26; i++) {
        const a = rnd() * 6.283,
          y = rnd();
        sp.put(c.x + Math.sin(a) * R * 0.9, c.y + MID + y * 2, c.z + Math.cos(a) * R * 0.9, Math.sin(a) * 3, 1 + y * 3, Math.cos(a) * 3);
      }
      ctx.stage.shake(0.3);
    } else if (e.e === 'rise') {
      const c = ctx.entities.castle();
      sp.floor = 0;
      sp.brush(SMOKE, DUST, 1.8, 13, 26, -0.6, 1.6);
      for (let i = 0; i < 30; i++) {
        const a = rnd() * 6.283;
        sp.put(c.x + Math.sin(a) * 2.6, 0.3, c.z + Math.cos(a) * 2.6, Math.sin(a) * 2.4, 0.5 + rnd(), Math.cos(a) * 2.4, rnd() * 1.2);
      }
      this.spots.put(RING, c.x, 0, c.z, 2, 6, MANA_HOT, 1.1);
      ctx.stage.shake(0.6);
    } else if (e.e === 'drown' && ctx.stage.sees(e.x, e.z, 1)) {
      sp.floor = -9;
      sp.brush(STAR, FROST_HOT, 0.25, 15, 6);
      sp.put(e.x, 0.2, e.z, 0, 0, 0);
      sp.brush(SHARD, FROST, 0.7, 5, 3, 10);
      for (let i = 0; i < 6; i++) sp.put(e.x, 0.1, e.z, (rnd() - 0.5) * 3, 2 + rnd() * 2, (rnd() - 0.5) * 3);
      this.spots.put(RING, e.x, 0.02, e.z, 0.2, 1, FROST, 0.6);
    }
  }
  update(game: number, dt: number) {
    const r = this.ctx.sim.state.roam,
      up = !!r && r.since !== null;
    this.ice.visible = up && r.ice.length > 0;
    this.shell.visible = up && this.ctx.sim.state.phase !== 'over';
    if (!up) return;
    const S = this.ctx.sim.level.size,
      n = (this.geo.instanceCount = Math.min(CELLS, r.ice.length));
    for (let i = 0; i < n; i++) {
      const q = r.ice[i];
      this.cells.setXYZW(i, q.i % S, (q.i / S) | 0, q.t, +q.melt);
    }
    if (n) {
      this.cells.clearUpdateRanges();
      this.cells.addUpdateRange(0, n * 4);
      this.cells.needsUpdate = true;
    }
    const c = this.ctx.entities.castle(),
      u = this.shell.material.uniforms;
    // солнце уводит настоящую тень вбок: пятно показывает, над каким местом замок
    this.spots.hold(SHADE, c.x, groundY(this.ctx.sim.level, c.x, c.z), c.z, 2.6, 0.75 * r.lift, DUST);
    this.force = damp(this.force, r.shield <= 0 ? 0 : 0.35 + 0.65 * (r.shield / (r.maxShield || 1)), 6, dt);
    this.blow = Math.max(0, this.blow - game * 2.6);
    this.shell.position.set(c.x, c.y + MID, c.z);
    this.shell.visible &&= this.force > 0.02;
    u.force.value = this.force;
    u.blow.value = this.blow;
  }
}
