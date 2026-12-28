// Обработка кадра в низком разрешении: контуры по глубине, свечение, палитра с узором. Черновик — владелец художник.
import * as THREE from 'three';
import type { Stage } from '../core/stage';
import type { Quality } from '../core/types';
const V = `varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const FINAL = `
uniform sampler2D map,dep,glow;uniform vec2 res;uniform float bloom;varying vec2 v;
float z(ivec2 p){return texelFetch(dep,clamp(p,ivec2(0),ivec2(res)-1),0).r*159.;}
float bayer(ivec2 p){int x=p.x&3,y=p.y&3;int a=x^y;return (float(((a&1)<<3)|((y&1)<<2)|((a&2))|((y&2)>>1))+.5)/16.;}
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy);
  vec3 c=texelFetch(map,p,0).rgb;
  float d=z(p),n=min(min(z(p+ivec2(1,0)),z(p-ivec2(1,0))),min(z(p+ivec2(0,1)),z(p-ivec2(0,1))));
  c*=1.-.5*smoothstep(.45,.9,d-n);
  c+=texture2D(glow,v).rgb*bloom;
  c=1.-exp(-c*1.25);
  c=pow(max(c,0.),vec3(1./2.2));
  c=floor(c*20.+(bayer(p)-.5)*.9+.5)/20.;
  gl_FragColor=vec4(c,1.);
}`;
const BLUR = `uniform sampler2D map;uniform vec2 dir;uniform float cut;varying vec2 v;
void main(){vec3 s=vec3(0.);float w=0.;for(int i=-4;i<=4;i++){float k=exp(-float(i*i)/8.);vec3 q=texture2D(map,v+dir*float(i)).rgb;s+=max(q-cut,0.)*k;w+=k;}gl_FragColor=vec4(s/w,1.);}`;
export class Post {
  private rt: THREE.WebGLRenderTarget;
  private a: THREE.WebGLRenderTarget;
  private b: THREE.WebGLRenderTarget;
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private final: THREE.ShaderMaterial;
  private blur: THREE.ShaderMaterial;
  constructor(
    private stage: Stage,
    q: Quality,
  ) {
    const o = { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter } as const;
    this.rt = new THREE.WebGLRenderTarget(4, 4, { ...o, depthTexture: new THREE.DepthTexture(4, 4) });
    this.a = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    this.b = this.a.clone();
    const m = (f: string, u: Record<string, unknown>) =>
      new THREE.ShaderMaterial({ vertexShader: V, fragmentShader: f, depthTest: false, depthWrite: false, toneMapped: false, uniforms: Object.fromEntries(Object.entries(u).map(([k, value]) => [k, { value }])) });
    this.final = m(FINAL, { map: this.rt.texture, dep: this.rt.depthTexture, glow: this.a.texture, res: new THREE.Vector2(), bloom: 0.9 });
    this.blur = m(BLUR, { map: null, dir: new THREE.Vector2(), cut: 0 });
    this.quad.frustumCulled = false;
    this.resize(stage.gw, stage.gh);
  }
  /** Цель, в которую рисуется сцена: по ней прогреваются шейдеры. */
  get target() {
    return this.rt;
  }
  resize(w: number, h: number) {
    this.rt.setSize(w, h);
    this.a.setSize(w >> 1, h >> 1);
    this.b.setSize(w >> 1, h >> 1);
    this.final.uniforms.res.value.set(w, h);
  }
  private pass(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget) {
    this.quad.material = m as any;
    this.stage.renderer.setRenderTarget(to);
    this.stage.renderer.render(this.quad, this.cam);
  }
  render() {
    const { renderer: r, scene, camera, out, gw, gh } = this.stage,
      u = this.blur.uniforms;
    r.setRenderTarget(this.rt);
    r.clear();
    r.render(scene, camera);
    u.map.value = this.rt.texture;
    u.dir.value.set(2 / gw, 0);
    u.cut.value = 0.85;
    this.pass(this.blur, this.b);
    u.map.value = this.b.texture;
    u.dir.value.set(0, 2 / gh);
    u.cut.value = 0;
    this.pass(this.blur, this.a);
    this.pass(this.final, out);
    this.stage.blit();
  }
}
