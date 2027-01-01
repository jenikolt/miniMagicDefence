// Обработка кадра в низком разрешении: контуры по глубине, свечение, палитра с узором. 
import * as THREE from 'three';
import type { Stage } from '../core/stage';
import type { Pass } from '../core/probe';
import type { Quality } from '../core/types';
import { haze } from './weather';
const V = `varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const FINAL = `
uniform sampler2D map,dep,glow;uniform vec2 res;uniform float bloom;uniform float rim;uniform vec4 haze;varying vec2 v;
vec4 tap(ivec2 p){return texelFetch(map,clamp(p,ivec2(0),ivec2(res)-1),0);}
float z(ivec2 p){return texelFetch(dep,clamp(p,ivec2(0),ivec2(res)-1),0).r*159.;}
/* у спрайтов контур свой; земля рядом с ними не темнеет, иначе тёмная кайма отстаёт от врага */
float own(float a,float z){return a>.97?1e3:z;}
/* сосед ближе этой точки и он постройка: метка альфы .58 (shade.ts) */
float built(float a,float z,float d){return a>.54&&a<.62?smoothstep(.3,.7,d-z):0.;}
float bayer(ivec2 p){int x=p.x&3,y=p.y&3;int a=x^y;return (float(((a&1)<<3)|((y&1)<<2)|((a&2))|((y&2)>>1))+.5)/16.;}
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy);
  vec4 s=tap(p);vec3 c=s.rgb;
  float d=z(p),l=z(p-ivec2(1,0)),r=z(p+ivec2(1,0)),u=z(p+ivec2(0,1)),b=z(p-ivec2(0,1));
  /* контур: пиксель за чужим краем темнеет в свой цвет, не в чёрный */
  float al=tap(p-ivec2(1,0)).a,ar=tap(p+ivec2(1,0)).a,au=tap(p+ivec2(0,1)).a,ab=tap(p-ivec2(0,1)).a;
  float n=min(min(own(al,l),own(ar,r)),min(own(au,u),own(ab,b)));
  float o=smoothstep(.35,.9,d-n);
  /* за краем постройки, если дальше не она же, — те же чернила, что у спрайтов врагов: одна рука рисовала и тех, и других */
  float ink=s.a>.54?0.:max(max(built(al,l,d),built(ar,r,d)),max(built(au,u,d),built(ab,b,d)));
  float seen=s.a<.5?s.a*s.a*4.:clamp((1.-s.a)*2.2,0.,1.);
  c*=mix(vec3(1.),vec3(.34,.33,.42),o*seen);c=mix(c,vec3(.0042,.003,.0085),ink*seen*.8);
  /* изломы граней: выпуклое ребро ловит свет, вогнутый угол в тени. Метка в альфе: .5 — земля, .58 — постройка, .37 — скала (грани и контуры вполсилы); туман края карты ведёт её к 0, спрайты и эффекты к 1, и рисунок граней под ними гаснет */
  if(seen>.4&&o<.05){
    float h=l+r-2.*d,w=u+b-2.*d,far=max(max(abs(l-d),abs(r-d)),max(abs(u-d),abs(b-d)));
    if(far<.55){
      float k=clamp((abs(h)>abs(w)?h:w)*16.,-1.,1.);
      c*=1.+seen*(k>.35?.38*k:k<-.35?.34*k:0.);
    }
  }
  /* сияние ступенями, как рисуют пикселями: кольца с чёткой кромкой вместо мягкого ореола. По краю кольца — шашечка в один ряд */
  vec3 g=texture2D(glow,v).rgb*bloom;float gm=max(g.r,max(g.g,g.b));
  if(gm>0.){float e=log2(gm/.018)*.8+(mod(float(p.x+p.y),2.)-.5)*.16,k=floor(clamp(e+1.,0.,5.));g*=k<.5?0.:.018*exp2((k-.6)/.8)/gm;}
  /* дымка погоды ложится на землю; враги, лучи и яркая магия остаются чистыми */
  c=mix(c,haze.rgb,haze.a*(s.a>.97?.25:1.)*(1.-smoothstep(.25,.8,max(c.r,max(c.g,c.b)))));c+=g;
  /* сжатие по самому яркому каналу: сильный свет сохраняет цвет */
  float m=max(max(c.r,c.g),max(c.b,1e-4)),t=1.-exp(-m*1.35);
  c*=t/m;c=mix(c,vec3(t),smoothstep(.9,1.,t)*.55);
  float y=dot(c,vec3(.25,.62,.13));
  c=mix(vec3(y),c,1.08);c+=vec3(-.004,-.002,.012)*(1.-smoothstep(0.,.18,y));
  c=pow(max(c,0.),vec3(1./2.2));
  /* ступени яркости, оттенок цел; узор только в сиянии, где есть плавный переход */
  y=max(max(c.r,c.g),max(c.b,1e-3));
  float q=floor(y*26.+(bayer(p)-.5)*.04+.5)/26.;
  vec2 e=(v-.5)*2.;
  c*=q/y*(1.-dot(e,e)*.075);
  gl_FragColor=vec4(c*mix(vec3(1.),vec3(.3,.25,.38),rim*smoothstep(.76,1.42,length(e))*(s.a>.97?.3:1.)),1.);
}`;
const BLUR = `uniform sampler2D map;uniform vec2 dir;uniform float cut;varying vec2 v;
void main(){vec3 s=vec3(0.);float w=0.;for(int i=-4;i<=4;i++){float k=exp(-float(i*i)/8.);vec3 q=texture2D(map,v+dir*float(i)).rgb;float m=max(q.r,max(q.g,q.b));s+=q*max(m-cut,0.)/max(m,1e-3)*k;w+=k;}gl_FragColor=vec4(s/w,1.);}`;
/** Второй проход: те же девять весов, но соседние пары берутся одной пробой между текселями — источник сглаженный. */
const PAIR = (() => {
  const w = [0, 1, 2, 3, 4].map(i => Math.exp((-i * i) / 8)),
    sum = w[0]! + 2 * (w[1]! + w[2]! + w[3]! + w[4]!),
    two = (i: number) => ({ k: (w[i]! + w[i + 1]!) / sum, at: i + w[i + 1]! / (w[i]! + w[i + 1]!) }),
    f = (v: number) => v.toFixed(7),
    tap = ({ k, at }: { k: number; at: number }) => `(texture2D(map,v+dir*${f(at)}).rgb+texture2D(map,v-dir*${f(at)}).rgb)*${f(k)}`;
  return `uniform sampler2D map;uniform vec2 dir;varying vec2 v;void main(){gl_FragColor=vec4(texture2D(map,v).rgb*${f(w[0]! / sum)}+${tap(two(1))}+${tap(two(3))},1.);}`;
})();
/** Battle vignette, 0..1: the wave darkens only the screen edges, never the whole picture. */
export const rim = { value: 0 };
export class Post {
  private rt: THREE.WebGLRenderTarget;
  private a: THREE.WebGLRenderTarget;
  private b: THREE.WebGLRenderTarget;
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private final: THREE.ShaderMaterial;
  private blur: THREE.ShaderMaterial;
  private pair: THREE.ShaderMaterial;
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
    this.final = m(FINAL, { map: this.rt.texture, dep: this.rt.depthTexture, glow: this.a.texture, res: new THREE.Vector2(), bloom: 0.8 });
    this.final.uniforms.haze = haze;
    this.final.uniforms.rim = rim;
    this.blur = m(BLUR, { map: this.rt.texture, dir: new THREE.Vector2(), cut: 0.85 });
    this.pair = m(PAIR, { map: this.b.texture, dir: new THREE.Vector2() });
    this.quad.frustumCulled = false;
    stage.depth.value = this.rt.depthTexture;
    this.resize(stage.gw, stage.gh);
    this.build();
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
    this.blur.uniforms.dir.value.set(2 / w, 0);
    this.pair.uniforms.dir.value.set(0, 2 / h);
  }
  private pass(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget) {
    this.quad.material = m as any;
    this.stage.renderer.setRenderTarget(to);
    this.stage.renderer.render(this.quad, this.cam);
  }
  /** Проходы кадра по порядку; ?test меряет каждый отдельно (core/probe.ts). */
  readonly passes: Pass[] = [];
  private build() {
    const { stage } = this,
      { renderer: r, scene, camera } = stage;
    this.passes.push(
      {
        name: 'мир',
        to: this.rt,
        run: () => {
          r.setRenderTarget(this.rt);
          r.clear();
          r.render(scene, camera);
        },
      },
      {
        name: 'сдвиги врагов',
        to: stage.shift,
        run: () => {
          if (!stage.moving) return;
          r.setRenderTarget(stage.shift);
          r.clear();
          r.render(stage.movers, camera);
        },
      },
      { name: 'свечение 1', to: this.b, run: () => this.pass(this.blur, this.b) },
      { name: 'свечение 2', to: this.a, run: () => this.pass(this.pair, this.a) },
      { name: 'контуры и цвет', to: stage.out, run: () => this.pass(this.final, stage.out) },
      { name: 'на экран', to: null, run: () => stage.blit() },
    );
  }
  render() {
    for (const p of this.passes) p.run();
  }
}
