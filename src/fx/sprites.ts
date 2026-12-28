// Частицы: всё, что летит, клубится и осыпается. Один вызов отрисовки. Размер и место — целые игровые пиксели.
import * as THREE from 'three';
import { PPU } from '../core/layout';
import type { RGB } from './colors';
import { GLSL, Pool, material, type Clocks } from './pool';
/** Виды частиц. */
export const SPARKLE = 0, // светящийся квадрат, к концу мигает и гаснет
  FIRE = 1, // клуб огня: белый → рыжий → сажа
  SHARD = 2, // гранёный осколок, смотрит по движению
  HALO = 3, // венец вокруг вершины башни
  SMOKE = 4, // клуб дыма или пыли
  CRUMB = 5, // камешек: не светится
  STAR = 6, // короткая звезда удара
  SPIKE = 7; // ледяной шип, растёт из земли
const VERT = `
attribute vec4 a0,a1,a2,a3,a4;
varying vec2 vQ;flat varying vec3 vCol;flat varying vec4 vS;flat varying vec4 vDir; // vS: вид, размер, доля жизни, зерно; vDir: ось осколка, возраст, добавка
${GLSL}
vec2 toPx(vec3 p){return((projectionMatrix*viewMatrix*vec4(p,1.)).xy*.5+.5)*res;}
void main(){
  float kind=mod(a2.w,16.),age=(a2.w>=16.?clock.y:clock.x)-a0.w,life=a1.w,t=life<0.?.5:age/life;
  gl_Position=vec4(2.,2.,2.,1.);
  if(life==0.||age<0.||t>=1.)return;
  float k=a3.w,run=k>0.?(1.-exp(-k*age))/k:age;
  vec3 p=life<0.?a0.xyz:a0.xyz+a1.xyz*run-vec3(0.,.5*a3.z*age*age,0.);
  p.y=max(p.y,a4.x);
  float sz=mix(a3.x,a3.y,t);
  if(kind==7.)sz=a3.x*min(1.,age/.09)*(1.-smoothstep(.72,1.,t));
  float N=floor(sz+.5);
  if(N<1.)return;
  vec2 c=toPx(p),q=position.xy*N,o=floor(c-N*.5+.5);
  if(kind==7.)o=vec2(o.x,floor(c.y)-1.);
  vec2 dir=vec2(sin(a4.z),cos(a4.z));
  if(kind==2.&&dot(a1.xyz,a1.xyz)>.01){vec2 d=toPx(p+(a1.xyz*exp(-k*age)-vec3(0.,a3.z*age,0.))*.1)-c;if(dot(d,d)>1e-4)dir=normalize(d);}
  vec4 v=viewMatrix*vec4(p,1.);
  // нижняя половина спрайта лежит на земле в сторону зрителя, иначе её срежет склон
  float low=max(0.,c.y-(o.y+q.y));
  v.z+=(kind==6.?1.3:kind==1.?.6:.35)+low*${(1.74 / PPU).toFixed(5)};
  gl_Position=vec4((o+q)/res*2.-1.,(projectionMatrix*v).z,1.);
  vQ=q;vCol=a2.rgb;vS=vec4(kind,N,t,a4.y);vDir=vec4(dir,age,kind==1.?a4.z:a4.w);
}`;
const FRAG = `
varying vec2 vQ;flat varying vec3 vCol;flat varying vec4 vS;flat varying vec4 vDir;
${GLSL}
void main(){
  float kind=vS.x,N=vS.y,t=vS.z,seed=vS.w,age=vDir.z;
  vec2 q=floor(vQ),uv=(q+.5)/N*2.-1.;
  vec3 c=vCol;
  if(kind==0.){
    if(t>.65&&hash(vec2(floor(age*20.),seed*91.))>.62)discard;
    c*=1.25-t*.75;
  }else if(kind==1.||kind==4.){
    float n=noise(q/max(1.6,N*.2)+vec2(seed*37.,seed*11.-age*5.)),r=length(uv);
    if(kind==1.){
      float h=1.2-r*.85+(n-.5)*(1.1-vDir.w*.5)-t*1.15+vDir.w;
      if(r>1.05||h<.2)discard;
      c=h>.98?vec3(1.75,1.3,.5):h>.72?vec3(1.6,.68,.12):h>.45?vec3(1.05,.26,.05):vec3(.22,.06,.05);
      c*=vCol;
    }else{
      float h=1.05-r+(n-.5)*.8-t*.9;
      if(h<.12||(t>.45&&mod(gl_FragCoord.x-.5+gl_FragCoord.y-.5,2.)<1.))discard;
      c*=dot(uv,vec2(-.45,.7))+(n-.5)*.6>.1?1.5:.85;
    }
  }else if(kind==2.||kind==7.){
    vec2 d=kind==7.?normalize(vec2((seed-.5)*.9,1.)):vDir.xy;
    float y=dot(uv,d),x=dot(uv,vec2(d.y,-d.x)),w=kind==7.?.34*(1.-max(0.,y+.2)/1.2):.36*(1.-abs(y));
    if(abs(x)>max(w,1.2/N)||abs(y)>1.)discard;
    // три грани: светлая слева, тёмная справа, белое ребро
    c*=abs(x)*N<1.1&&y>-.3?1.5:x<0.?1.:.42;
    if(kind==7.)c*=.75+.35*uv.y;
  }else if(kind==3.){
    vec2 e=vec2(uv.x,uv.y*2.);float r=length(e);
    if(r>1.||r<1.-(N>30.?5.:3.4)/N)discard;
    float a=atan(e.y,e.x)/6.28318+age*.35;
    if(fract(a*4.)>vDir.w)discard;
    c*=uv.y>0.?.6:1.25;
  }else if(kind==6.){
    vec2 a=abs(uv);float d=min(a.x+a.y*4.,a.y+a.x*4.);
    if(d>1.)discard;
    c=mix(vec3(1.7),c,smoothstep(.1,.5,d+calm));
  }
  gl_FragColor=vec4(min(c,vec3(cap)),1.);
}`;
export class Sprites {
  pool: Pool;
  /** Кисть: свойства следующих частиц. Меняется brush(), чтобы put() был коротким и без объектов. */
  private s = { kind: 0, scene: false, c: [1, 1, 1] as RGB, life: 1, s0: 2, s1: 2, grav: 0, drag: 0 };
  /** Высота земли, ниже которой частица не падает. */
  floor = -9;
  constructor(
    scene: THREE.Scene,
    fixed: number,
    max: number,
    private clock: Clocks,
    private rnd: () => number,
  ) {
    this.pool = new Pool(fixed, max - fixed, 20, [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]);
    this.pool.layer(scene, material(VERT, FRAG), 7);
  }
  /** s0, s1 — размер в игровых пикселях в начале и в конце; scene — идти и на паузе. */
  brush(kind: number, c: RGB, life: number, s0: number, s1: number, grav = 0, drag = 0, scene = false) {
    const s = this.s;
    s.kind = kind;
    s.c = c;
    s.life = life;
    s.s0 = s0;
    s.s1 = s1;
    s.grav = grav;
    s.drag = drag;
    s.scene = scene;
  }
  /** Частица текущей кистью: место, скорость, задержка рождения, угол осколка (для огня — плотность 0..1), множитель жизни. */
  put(x: number, y: number, z: number, vx: number, vy: number, vz: number, delay = 0, angle = 0, k = 1) {
    const s = this.s,
      born = (s.scene ? this.clock.scene : this.clock.game) + delay,
      life = s.life * k;
    this.write(this.pool.next(born + life, s.scene), x, y, z, born, vx, vy, vz, life, angle, 0, this.rnd());
  }
  /** Частица на один кадр (венцы). */
  hold(x: number, y: number, z: number, extra: number) {
    const o = this.pool.slot();
    if (o >= 0) this.write(o, x, y, z, 0, 0, 0, 0, -1, 0, extra, 0);
  }
  private write(o: number, x: number, y: number, z: number, born: number, vx: number, vy: number, vz: number, life: number, angle: number, extra: number, seed: number) {
    const d = this.pool.data,
      s = this.s;
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = z;
    d[o + 3] = born;
    d[o + 4] = vx;
    d[o + 5] = vy;
    d[o + 6] = vz;
    d[o + 7] = life;
    d[o + 8] = s.c[0];
    d[o + 9] = s.c[1];
    d[o + 10] = s.c[2];
    d[o + 11] = s.kind + (s.scene ? 16 : 0);
    d[o + 12] = s.s0;
    d[o + 13] = s.s1;
    d[o + 14] = s.grav;
    d[o + 15] = s.drag;
    d[o + 16] = this.floor;
    d[o + 17] = seed;
    d[o + 18] = angle;
    d[o + 19] = extra;
  }
}
