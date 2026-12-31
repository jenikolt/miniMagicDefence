// Подсказки на земле: места для башен, выбранная клетка, круг дальности, призрак башни. Рисуются поверх земли.
import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { CRAG, type Cell } from '../sim/schema';
import type { Tool } from './play';
import { groundY } from '../core/layout';
const V = `attribute vec4 iCell;attribute vec3 iCol;varying vec2 v;varying vec3 c;varying float k;
void main(){v=position.xz;c=iCol;k=iCell.w;gl_Position=projectionMatrix*viewMatrix*vec4(iCell.xyz+(iCell.w<-.5?vec3(position.x,.03,position.z):vec3(position.x*.94+.03,.05,position.z*.94+.03)),1.);}`;
const F = `varying vec2 v;varying vec3 c;varying float k;uniform float time;
void main(){vec2 d=min(v,1.-v);float e=min(d.x,d.y),m=max(d.x,d.y);bool rim=e<.07&&(k>1.5||m<.34);
  // тень утёса: ровные строки и лёгкая заливка, без рамки
  if(k<-.5){float s=fract((v.x+v.y)*1.+.25);gl_FragColor=vec4(c,s<.24?.5:.16);return;}
  float a=rim?.95:(k>.5?.16+.08*sin(time*4.):.07);gl_FragColor=vec4(c*(rim?1.15:1.),a);}`;
const RV = `varying vec3 w;void main(){w=position;gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);}`;
const RF = `varying vec3 w;uniform vec3 col;uniform float time,r;
void main(){float d=length(w.xz),a=atan(w.x,w.z);float t=.055;if(d>r+t)discard;bool rim=abs(d-r)<t&&fract(a*r*.8+time*.25)<.62;gl_FragColor=vec4(col,rim?.85:.03);}`;
const GOOD = [0.35, 1.5, 1.35],
  SLOT = [1.1, 0.95, 0.5],
  BAD = [1.6, 0.25, 0.2],
  PICK = [1.6, 1.5, 1.1],
  SHADE = [0.62, 0.3, 0.75],
  DARK = [1.25, 0.6, 1.5],
  MAX = 2600;
export class Overlay {
  private geo = new THREE.InstancedBufferGeometry();
  private cell = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  private col = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
  private time = { value: 0 };
  private ring: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private ghosts = new Map<Tool, THREE.Group>();
  private n = 0;
  constructor(private ctx: Ctx) {
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 1, 1, 0, 1, 1, 0, 0], 3));
    this.geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.geo.setAttribute('iCell', this.cell);
    this.geo.setAttribute('iCol', this.col);
    this.geo.instanceCount = 0;
    const o = { transparent: true, depthWrite: false, toneMapped: false } as const,
      m = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({ vertexShader: V, fragmentShader: F, uniforms: { time: this.time }, ...o }));
    m.frustumCulled = false;
    m.renderOrder = 1;
    this.ring = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({ vertexShader: RV, fragmentShader: RF, uniforms: { time: this.time, col: { value: new THREE.Vector3() }, r: { value: 1 } }, ...o, depthTest: false }),
    );
    this.ring.renderOrder = 5;
    this.ring.visible = false;
    this.ring.frustumCulled = false;
    ctx.stage.scene.add(m, this.ring);
  }
  private put(c: Cell, col: number[], k: number) {
    if (this.n >= MAX) return;
    this.cell.setXYZW(this.n, c.x, groundY(this.ctx.sim.level, c.x + 0.5, c.z + 0.5), c.z, k);
    this.col.setXYZ(this.n++, col[0], col[1], col[2]);
  }
  /** Перерисовать: slots — свободные места на холмах, cell — выбранная клетка, range — круг. */
  show(o: { slots: Cell[]; cell: Cell | null; ok: boolean; range: number; kind: Tool | null; picked: Cell | null; fed: Cell[]; shadow: Uint8Array | null; spot: { x: number; z: number; r: number } | null }, dt: number) {
    this.time.value += dt;
    this.n = 0;
    if (o.shadow) {
      const { size: S, layers } = this.ctx.sim.level;
      for (let i = 0; i < o.shadow.length; i++) if (o.shadow[i] && layers.height[i] < CRAG) this.put({ x: i % S, z: (i / S) | 0 }, SHADE, -1);
    }
    for (const f of o.fed) this.put(f, GOOD, 2);
    for (const s of o.slots) this.put(s, o.shadow?.[s.z * this.ctx.sim.level.size + s.x] ? DARK : SLOT, 1);
    if (o.cell) this.put(o.cell, o.ok ? GOOD : BAD, 2);
    if (o.picked) this.put(o.picked, PICK, 2);
    this.geo.instanceCount = this.n;
    this.cell.needsUpdate = this.col.needsUpdate = true;
    const c = o.cell ?? o.picked,
      r = this.ring;
    r.visible = !!o.spot || (!!c && o.range > 0);
    const y = c ? groundY(this.ctx.sim.level, c.x + 0.5, c.z + 0.5) : 0;
    const p = o.spot ?? (c && { x: c.x + 0.5, z: c.z + 0.5, r: o.range });
    if (p && r.visible) {
      r.position.set(p.x, groundY(this.ctx.sim.level, p.x, p.z) + 0.1, p.z);
      const s = p.r + 0.1;
      if (r.userData.s !== s) {
        r.geometry.dispose();
        r.geometry = new THREE.PlaneGeometry(s * 2, s * 2).rotateX(-Math.PI / 2);
        r.userData.s = s;
      }
      const v = o.spot ? PICK : o.cell ? (o.ok ? GOOD : BAD) : PICK;
      r.material.uniforms.col.value.set(v[0], v[1], v[2]);
      r.material.uniforms.r.value = p.r;
    }
    for (const g of this.ghosts.values()) g.visible = false;
    if (o.kind && o.cell) {
      let g = this.ghosts.get(o.kind);
      if (!g) {
        g = this.ctx.assets.model(o.kind === 'relay' ? 'relay' : 'tower_' + o.kind);
        for (const lv of ['lv2', 'lv3', 'lv3a', 'lv3b']) g.getObjectByName(lv)?.removeFromParent();
        g.traverse(q => {
          const m = q as THREE.Mesh;
          if (!m.isMesh) return;
          m.castShadow = false;
        });
        this.ctx.stage.scene.add(g);
        this.ghosts.set(o.kind, g);
      }
      g.visible = o.ok;
      // парит чуть выше земли: видно, что ещё не построена
      g.position.set(o.cell.x + 0.5, y + 0.18 + Math.sin(this.time.value * 4) * 0.06, o.cell.z + 0.5);
    }
  }
}
