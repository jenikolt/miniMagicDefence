// Край мира: ряды тёмных елей в дымке, туман и огоньки. Всё движение — в шейдерах по времени, процессор только передаёт число.
import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { hash, noise, OUT, type Land } from './land';
import { RISE } from '../core/layout';
/** Дымка у карты, глубина долины за ней, отсвет вражеских ворот, дальние ели. */
const C = { near: '#34465a', deep: '#141c2b', gate: '#c2452e', tree: '#16232a' };
const NOISE = /* glsl */ `
float h2(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}`;
export class Mist {
  /** Слой тумана в низинах и общая пелена за краем — одна сетка: mode 0 лежит в мире, mode 1 закрывает экран, mode 2 — полосы над картой в условии «туман». */
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  trees: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  motes: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private time = { value: 0 };
  private gates = { value: [0, 1, 2, 3].map(() => new THREE.Vector3(0, 0, 0)) };
  private wait = 0;
  private goal = [0.25, 0.25, 0.25, 0.25];
  constructor(private ctx: Ctx) {
    const col = (c: string) => ({ value: new THREE.Color(c) });
    this.mesh = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.ShaderMaterial({
        uniforms: { uT: this.time, uGate: this.gates, uSize: { value: 48 }, uNear: col(C.near), uDeep: col(C.deep), uHot: col(C.gate) },
        vertexShader: /* glsl */ `attribute float mode;varying vec2 vG;varying float vM;
        void main(){vM=mode;
          if(mode<.5||mode>1.5){vG=position.xz;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);return;}
          vec3 r=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),u=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]),b=vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]);
          vec3 p=cameraPosition+r*position.x/projectionMatrix[0][0]+u*position.y/projectionMatrix[1][1];
          vG=(p-b*p.y/b.y).xz;gl_Position=vec4(position.xy,-.999,1.);}`,
        fragmentShader: /* glsl */ `uniform float uT,uSize;uniform vec3 uNear,uDeep,uHot,uGate[4];varying vec2 vG;varying float vM;${NOISE}
        void main(){
          float db=max(-vG.x,-vG.y),df=max(vG.x,vG.y)-uSize;
          if(vM<1.5&&max(db,df)<.4)discard;
          /* рисуем блоками 2×2 игровых пикселя, привязанными к миру */
          vec2 s=floor(vec2(vG.x-vG.y,vG.x+vG.y)*vec2(10.,5.)),e=(s+.5)/vec2(10.,5.);
          vec2 g=vec2(e.x+e.y,e.y-e.x)*.5;
          db=max(max(-g.x,-g.y),0.);df=max(max(g.x,g.y)-uSize,0.);
          float n=vn(vec2(e.x*.11+uT*.05,e.y*.3))*.62+vn(vec2(e.x*.3-uT*.08,e.y*.8+uT*.02))*.38,j=(h2(s)-.5)*.5,a;
          vec3 c;float d=max(db,df*1.35);
          if(vM>1.5){ /* у замка пусто, холмы и утёсы торчат из него сами: слой ниже первой ступени */
            a=smoothstep(.5,.8,vn(vec2(e.x*.085+uT*.09,e.y*.27))*.7+vn(vec2(e.x*.27-uT*.05,e.y*.7))*.3)*.18*smoothstep(6.5,11.,length(g-uSize*.5))*(1.-smoothstep(1.,3.,d));
            a=floor(a*16.+.5+j)/16.;if(a<.02)discard;gl_FragColor=vec4(.15,.19,.23,a);return;}
          if(vM<.5){a=smoothstep(.45,.85,n+min(df,6.)*.05)*smoothstep(.6,2.6,df)*.75;c=mix(uNear,uDeep,smoothstep(3.,12.,d)*.6);}
          else{
            a=max(smoothstep(4.5,14.,db+(n-.5)*6.),smoothstep(4.5,15.,df+(n-.5)*5.));
            c=mix(uNear,uDeep,smoothstep(5.,24.,d));
            /* дальние гряды: каждая светлее у подножия */
            float w=d*.4+.3*max(-e.y,e.y-2.*uSize),i=floor(w/4.6),k=(w+vn(vec2(e.x*.16+i*5.,3.))*4.+vn(vec2(e.x*.9,7.+i))*.9)/4.6,t=fract(k);
            c*=mix(1.,mix(1.2,.8,floor(t*5.+j)/5.),smoothstep(9.,14.,d)*(db>df?1.:.45));
            c*=.9+.25*n;
          }
          float rag=smoothstep(.22,.68,vn(vec2(e.x*.45+uT*.06,e.y*1.1-uT*.03))*.6+vn(vec2(e.x*1.3-uT*.05,e.y*2.6))*.4);
          for(int i=0;i<4;i++){float q=length((g-uGate[i].xy)*vec2(.42));q=exp(-q*q)*uGate[i].z*(.7+.6*n)*(.25+.95*rag);c=mix(c,uHot,min(q*.55,.8));a=max(a,q*.62*step(vM,2.));}
          a=clamp(floor(a*8.+.5+j)/8.,0.,1.);
          if(a<.02)discard;
          gl_FragColor=vec4(c,a);}`,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        // альфа кадра под туманом падает к нулю: обработка может по ней гасить контуры
        blending: THREE.CustomBlending,
        blendSrc: THREE.SrcAlphaFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.ZeroFactor,
        blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      }),
    );
    this.mesh.name = 'mist';
    this.mesh.frustumCulled = false;
    this.trees = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
    this.trees.name = 'far-trees';
    this.motes = new THREE.Points(
      new THREE.BufferGeometry(),
      new THREE.ShaderMaterial({
        uniforms: { uT: this.time },
        // seed: фаза, вид (0 светлячок, 1 дым, 2 искра, 3 лист), размах, срок
        vertexShader: /* glsl */ `attribute vec4 seed;uniform float uT;varying vec4 vC;varying float vL;
        void main(){vec3 p=position;float f=seed.x*6.283,t;vL=0.;
          if(seed.y<.5){
            p+=vec3(sin(uT*.31+f)+.5*sin(uT*.83+f*3.),.35+.3*sin(uT*.6+f*2.),cos(uT*.27+f*1.7)+.5*cos(uT*.71+f))*vec3(seed.z,1.,seed.z);
            t=max(0.,sin(uT*(.7+seed.x*.6)+f*5.));vC=vec4(vec3(1.,1.15,.42)*t*1.1,0.);gl_PointSize=t>.75?2.:1.;if(t<.05)gl_PointSize=0.;
          }else{
            t=fract(uT/seed.w+seed.x);
            if(seed.y<1.5){p+=vec3(t*t*.9+sin(f+t*5.)*.09,t*seed.z,-t*t*.5);float a=min(t*6.,1.)*(1.-t)*.42;a=floor(a*8.+.5)/8.;vC=vec4(vec3(.17,.2,.27)*a,a);gl_PointSize=2.+floor(t*5.);}
            else if(seed.y>2.5){ /* лист по ветру */
              p+=vec3(1.,0.,-1.)*(t-.5)*16.+vec3(0.,abs(sin(f+t*17.))*seed.z,sin(f*3.+t*9.)*.8);vC=vec4(mix(vec3(.3,.1,.03),vec3(.36,.22,.05),seed.x),1.);gl_PointSize=t<.03||t>.97?0.:3.;if(gl_PointSize<1.)vC=vec4(0.);vL=1.+floor(fract(seed.x*7.+uT*.9)*4.);}
            else{p+=vec3(sin(f+t*7.)*.14,t*seed.z,cos(f*2.+t*5.)*.14);vC=vec4(vec3(1.6,.55,.16)*step(t,.8),0.);gl_PointSize=1.;}
          }
          gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
        // лист кувыркается: косая черта, плашмя, другая косая, ребром; светлый край спереди
        fragmentShader: `varying vec4 vC;varying float vL;void main(){if(vC.r+vC.a<.01)discard;vec4 c=vC;
          if(vL>.5){vec2 q=floor(gl_PointCoord*3.);float k=floor(vL+.1);
            bool on=k<1.5?q.x+q.y==2.||q==vec2(1.,2.):k<2.5?q.y==1.||q==vec2(1.,0.):k<3.5?q.x==q.y||q==vec2(1.,0.):q.y==1.&&q.x<2.;
            if(!on)discard;if(q.x>1.5)c.rgb*=1.5;}
          gl_FragColor=c;}`,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.ZeroFactor,
        blendDstAlpha: THREE.OneFactor,
      }),
    );
    this.motes.frustumCulled = false;
    this.motes.renderOrder = 0.6;
    this.mesh.renderOrder = 0.5;
  }
  build(l: Land, fires: THREE.Vector3[], nooks: THREE.Vector3[]) {
    const { n } = l,
      set = (geo: THREE.BufferGeometry, a: Record<string, [number[], number]>) => {
        for (const k in a) geo.setAttribute(k, new THREE.Float32BufferAttribute(...a[k]));
        return geo;
      };
    // туман низин — только спереди: там земля ниже карты
    const y = -1.05, F = n + 26, B = -20, mods = l.level.mission?.modifiers ?? [], f = 0.35,
      veil = mods.includes('fog') ? [-3, f, -3, -3, f, n + 3, n + 3, f, n + 3, -3, f, -3, n + 3, f, n + 3, n + 3, f, -3] : [];
    this.mesh.geometry.dispose();
    this.mesh.geometry = set(new THREE.BufferGeometry(), {
      position: [[...veil, n, y, B, n, y, F, F, y, F, n, y, B, F, y, F, F, y, B, B, y, n, B, y, F, n, y, F, B, y, n, n, y, F, n, y, n, -1, -1, 0, 3, -1, 0, -1, 3, 0], 3],
      mode: [[...veil.slice(0, veil.length / 3).fill(2), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1], 1],
    });
    this.mesh.material.uniforms.uSize.value = n;
    // входов бывает три: лишний отсвет погашен и убран
    for (const g of this.gates.value) g.set(-99, -99, 0);
    l.level.gates.forEach((g, i) => {
      if (i > 3) return;
      const [ox, oz] = OUT[g.side], d = ox + oz > 0 ? 5 : 6.5;
      this.gates.value[i].set(g.cell.x + 0.5 + ox * d, g.cell.z + 0.5 + oz * d, 0.25);
    });
    // ——— ряды елей: плоские зубчатые силуэты, камера всегда смотрит на них с одной стороны
    const P: number[] = [], K: number[] = [], tree = new THREE.Color(C.tree), near = new THREE.Color(C.near), deep = new THREE.Color(C.deep), c = new THREE.Color(), q = Math.SQRT1_2;
    for (let z = -15; z < n + 9; z++)
      for (let x = -15; x < n + 9; x++) {
        if (l.inside(x, z)) continue;
        const cx = x + hash(x, z, 81), cz = z + hash(x, z, 82), b = l.back(cx, cz), f = l.front(cx, cz);
        if (f > 0 ? f < 3 || f > 8 : b < 5.5 || b > 14.5) continue;
        if (l.toTrail(cx, cz) < 1.7 || l.ground(x, z) === 2 || hash(x, z, 83) > 0.3 + noise(cx * 0.2, cz * 0.2, 84) * 0.8) continue;
        const d = f > 0 ? f * 1.1 : b,
          y0 = l.h(x, z) * RISE - 0.1,
          s = (f > 0 ? 1.5 : 1.9) * (0.7 + hash(x, z, 85) * 0.6), w = s * 0.27;
        c.copy(near).lerp(deep, 0.5).lerp(tree, Math.max(0, 1 - (d - 3) / 12)).multiplyScalar(0.72 + 0.3 * hash(x, z, 86));
        for (let i = 0; i < 4; i++) {
          const a = y0 + s * (0.1 + i * 0.2), r = w * (1 - i * 0.21), top = y0 + s * Math.min(1, 0.5 + i * 0.18);
          P.push(cx - q * r, a, cz + q * r, cx + q * r, a, cz - q * r, cx, top, cz);
          K.push(c.r, c.g, c.b, c.r, c.g, c.b, c.r * 1.12, c.g * 1.12, c.b * 1.12);
        }
      }
    this.trees.geometry.dispose();
    this.trees.geometry = set(new THREE.BufferGeometry(), { position: [P, 3], color: [K, 3] });
    // ——— огоньки
    const M: number[] = [], S: number[] = [], add = (v: THREE.Vector3, kind: number, size: number, life: number) => (M.push(v.x, v.y, v.z), S.push(hash(M.length, kind, 91), kind, size, life)),
      flies = [24, 40, 70][this.ctx.quality.level], step = Math.max(1, nooks.length / flies);
    for (let i = 0; i < nooks.length; i += step) add(nooks[Math.floor(i)], 0, 0.7, 1);
    for (const f of fires) {
      for (let i = 0; i < 7; i++) add(f, 1, 1.9, 7);
      for (let i = 0; i < 4; i++) add(f, 2, 0.8, 1.7);
    }
    // костры за перевалом: два далёких дыма
    for (const [x, z] of [[-9, n * 0.3], [n * 0.28, -8]]) for (let i = 0; i < 14; i++) add(new THREE.Vector3(x, 3.2, z), 1, 5, 16);
    if (mods.includes('drought')) for (let i = [40, 70, 130][this.ctx.quality.level]; i--; ) add(new THREE.Vector3(hash(i, 1, 95) * n, 0.3, hash(i, 2, 95) * n), 3, 0.5 + hash(i, 3, 95), 7 + hash(i, 4, 95) * 5);
    this.motes.geometry.dispose();
    this.motes.geometry = set(new THREE.BufferGeometry(), { position: [M, 3], seed: [S, 4] });
  }
  /** Ворота, откуда ждать врагов, тлеют ярче; в бою — пока оттуда ещё идут. */
  update(dt: number, time: number) {
    this.time.value = time % 3600;
    if ((this.wait -= dt) <= 0) {
      this.wait = 0.4;
      const { phase, next, queue } = this.ctx.sim.state;
      this.goal.fill(phase === 'over' ? 0.6 : 0.22);
      if (phase === 'calm') for (const g of next?.groups ?? []) this.goal[g.gate] = 0.7;
      if (phase === 'wave') for (const q of queue) this.goal[q.gate] = 1.1;
    }
    for (let i = 0; i < Math.min(4, this.ctx.sim.level.gates.length); i++) {
      const g = this.gates.value[i];
      g.z += (this.goal[i] - g.z) * Math.min(1, dt * 1.6);
    }
  }
}
