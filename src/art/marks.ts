// Следы боя: текстура 512² поверх карты в памяти видеокарты. r — гарь, g — иней, b — трещины. Новые пятна дорисовываются раз в кадр.
import * as THREE from 'three';
import type { Marks } from '../core/types';
import { clamp } from '../core/anim';
import { HASH } from './glsl-ground';
const MAX = 48,
  CH = { scorch: 0, frost: 1, crack: 2 } as const;
export class MarkMap implements Marks {
  rt = new THREE.WebGLRenderTarget(512, 512, { depthBuffer: false, generateMipmaps: false });
  private scene = new THREE.Scene();
  private cam = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
  private spot = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  private kind = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1);
  private geo = new THREE.InstancedBufferGeometry();
  private n = 0;
  private wipe = true;
  private size = { value: 48 };
  constructor(private renderer: THREE.WebGLRenderer) {
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    this.geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.geo.setAttribute('spot', this.spot);
    this.geo.setAttribute('ch', this.kind);
    const m = new THREE.Mesh(
      this.geo,
      new THREE.ShaderMaterial({
        uniforms: { size: this.size },
        vertexShader: `attribute vec4 spot;attribute float ch;uniform float size;varying vec2 v,w;varying vec2 k;
          void main(){v=position.xy;w=spot.xy+v*spot.z*1.35;k=vec2(spot.w,ch);gl_Position=vec4(w/size*2.-1.,0.,1.);}`,
        fragmentShader: `varying vec2 v,w;varying vec2 k;${HASH}
          void main(){float r=length(v)*1.35+(aN(w*2.2,91)-.5)*.5+(aN(w*5.,92)-.5)*.25,a=k.x*(1.-smoothstep(.35,1.05,r));
          gl_FragColor=vec4(k.y<.5?a:0.,k.y>.5&&k.y<1.5?a:0.,k.y>1.5?a:0.,1.);}`,
        depthTest: false,
        depthWrite: false,
        transparent: true,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneMinusDstColorFactor, // след копится, но не переполняется
        blendDst: THREE.OneFactor,
      }),
    );
    m.frustumCulled = false;
    this.scene.add(m);
  }
  reset(size: number) {
    this.size.value = size;
    this.n = 0;
    this.wipe = true;
  }
  add(kind: 'scorch' | 'frost' | 'crack', x: number, z: number, r: number, k: number) {
    const i = Math.min(this.n, MAX - 1);
    this.spot.setXYZW(i, x, z, r, clamp(k, 0, 1));
    this.kind.setX(i, CH[kind]);
    this.n = i + 1;
  }
  flush() {
    if (!this.n && !this.wipe) return;
    const r = this.renderer,
      was = r.getRenderTarget(),
      auto = r.autoClear;
    r.setRenderTarget(this.rt);
    if (this.wipe) {
      r.setClearColor(0, 0);
      r.clear(true, false, false);
    }
    this.wipe = false;
    if (this.n) {
      this.geo.instanceCount = this.n;
      this.spot.needsUpdate = this.kind.needsUpdate = true;
      r.autoClear = false;
      r.render(this.scene, this.cam);
      r.autoClear = auto;
      this.n = 0;
    }
    r.setRenderTarget(was);
  }
}
