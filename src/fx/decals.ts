// Пятна на земле: кольца, круг холода, пожар, заклинания (spots-magic.ts), следы врагов (spots-foes.ts). Один вызов.
// На чужую ступень холма пятно не переползает. Здесь же стоячие рисунки врагов: бугор, щит, снаряд.
import * as THREE from 'three';
import type { Level } from '../sim/schema';
import { RISE } from '../core/layout';
import type { RGB } from './colors';
import { GLSL, Pool, material, type Clocks } from './pool';
import { FOE_SPOTS, FOE_VERT } from './spots-foes';
import { BOSS_SPOTS } from './spots-boss';
import { MAGIC_SPOTS } from './spots-magic';
import { PATH_SPOTS } from './spots-paths';
/** Номера: 0–2 общие, 3–7 и 14 заклинания, 8–13 следы врагов, 16–23 стоячие, 24–31 ленты, 32–39 лежачие пути башен, 40–47 приёмы вожаков. Дальше признаки: часы сцены и «за преградой». */
export const RING = 0, // расходящееся кольцо
  ICE = 1, // шестигранный фронт холода, внутри гранёный узор
  BURN = 2; // тлеющий участок; r1 — сила
/** Вода в слое ground. */
export const WATER = 2;
const SCENE = 64,
  HID = 128,
  /** Мест на кадр сверх пожаров: заклинания, землекопы, сотня с лишним щитов. */
  HOLD = 460,
  RINGS = 60;
const VERT = `
uniform float over;attribute vec4 a0,a1,a2;
varying vec2 vXZ;flat varying vec4 vC;flat varying vec4 vD; // vC: цвет, вид; vD: радиус, доля жизни, зерно, возраст
flat varying vec4 vO; // vO: середина, за преградой ли
${GLSL}
${FOE_VERT}
void main(){
  float kind=mod(a2.w,64.),age=(mod(a2.w,128.)>=64.?clock.y:clock.x)-a0.w,life=a1.w,t=life<0.?a1.y:age/life;
  gl_Position=vec4(2.,2.,2.,1.);
  // лежачее — под лучами и врагами; стоячее и «за преградой» — поверх
  bool up=kind>=16.&&kind<32.;
  if(life==0.||(life>0.&&(age<0.||t>=1.))||(up||a2.w>=128.)!=(over>.5))return;
  vC=vec4(a2.rgb,kind);vO=vec4(a0.xyz,a2.w>=128.?1.:0.);
  if(up){
    if(kind<24.)stand(kind,t);else strip(kind,t);
    if(vO.w>.5)gl_Position.z=-.97;
    return;
  }
  float e=1.-min(t*(kind==1.?3.5:1.),1.),r=life<0.?a1.x:mix(a1.x,a1.y,1.-e*e*e),R=r*1.25;
  vec3 p=a0.xyz+vec3((position.x*2.-1.)*R,.04,(position.y*2.-1.)*R);
  vec4 v=viewMatrix*vec4(p,1.);v.z+=.1;
  gl_Position=projectionMatrix*v;
  if(vO.w>.5)gl_Position.z=-.97;
  vXZ=p.xz;vD=vec4(r,t,a1.z,age);
}`;
const FRAG = `
uniform sampler2D high;uniform float side;
varying vec2 vXZ;flat varying vec4 vC;flat varying vec4 vD;flat varying vec4 vO;
${GLSL}
${MAGIC_SPOTS}
${FOE_SPOTS}
${PATH_SPOTS}
${BOSS_SPOTS}
void main(){
  // vO.w — рисуем поверх преграды или толпы: каждый рисунок оставляет от себя только контур или кольцо, без заливки
  if(vC.w>=16.&&vC.w<32.){
    vec3 k=vC.rgb;float o=0.;
    if(vC.w<24.)foeStand(vC.w,vXZ,vD,vO.xyz,k,o);else foeStrip(vC.w,vXZ,vD,k,o);
    gl_FragColor=vec4(min(k,vec3(cap))*o,o);return;
  }
  if(any(lessThan(vXZ,vec2(0.)))||any(greaterThanEqual(vXZ,vec2(side))))discard;
  float cell=texelFetch(high,ivec2(vXZ),0).r*255.;
  // вода помечена прибавкой 64: вал Глубины по ней не идёт
  if(cell>63.){if(vC.w==4.)discard;cell-=64.;}
  if(abs(cell*${RISE.toFixed(2)}-vO.y)>.3)discard;
  // лёд, вал, трещины, гарь у обрыва и берега осыпаются рвано, а не по клетке
  if(vC.w!=0.&&vC.w!=3.&&(vC.w<8.||vC.w==14.||vC.w>=32.)&&vC.w!=40.){
    vec2 q=clamp(vXZ+(vec2(noise(vXZ*4.3),noise(vXZ*4.3+19.))-.5)*.9,vec2(0.),vec2(side-1.));
    if(abs(mod(texelFetch(high,ivec2(q),0).r*255.+.25,64.)*${RISE.toFixed(2)}-vO.y)>.3)discard;
  }
  vec2 xz=vXZ;
  // редеет и просвечивает цельными лоскутами: шахматка через пиксель читается как сбой картинки
  float chk=step(.5,noise(xz*5.+7.));
  vec2 p=xz-vO.xz;float r=length(p),R=vD.x,t=vD.y;
  vec3 c=vC.rgb;float a=0.;
  if(vC.w==0.){
    float w=.05+.07*(1.-t);
    if(vO.w>.5){
      // поверх толпы — кольцо взрыва: светлая линия между двумя тёмными
      float d=abs(r-R)/fwidth(r);
      if(d>2.6||(t>.6&&noise(xz*3.)<(t-.6)*2.5))discard;
      gl_FragColor=vec4(d<1.2?vec3(.84,.5,.16):vec3(.12,.03,.01),1.);return;
    }
    if(abs(r-R)<w){a=1.;c*=1.1-t*.5;if(t>.5&&chk<1.)discard;}
    else if(r<R&&r>R-.35*(1.-t))a=.25*(1.-t);
    else discard;
    c*=min(1.,.84/max(c.r,max(c.g,c.b))); // ниже порога сияния: без мягкого ореола
  }else if(vC.w==1.){
    // наледь: край — неровные зубцы, внутри трещины и редкие светлые льдины; повтор на том же месте — только края
    float sd=fract(vD.z),dim=floor(vD.z),an=(atan(p.y,p.x)/6.28318+.5)*13.,k0=floor(an),f0=abs(fract(an+sd*3.)-.5)*2.;
    k0=floor(an+sd*3.);
    float n=noise(vXZ*2.1+sd*31.),edge=R*min(1.,mix(.96,.72,f0)*(.82+.2*hash(vec2(mod(k0,13.),sd*77.)))+.12*n);
    if(r>edge)discard;
    float front=1.-smoothstep(.28,.45,t),e=crackle(vXZ*1.55+sd*9.),px=fwidth(r),k=1.-t,rim=edge-r;
    if(n<(t-.45)*1.7||(t>.5&&chk<1.&&rim<R*.3))discard;
    if(dim>2.5&&(rim>px*1.3||front<.05))discard; // поверх толпы — один зубчатый край, на миг
    if(rim<px*(front>.3?2.2:1.2)){a=dim>1.?.5*k:min(1.,k*1.6);c=c*(.5+.3*k)+vec3(.45,.6,.65)*front;}
    else if(e<.055&&dim<2.){a=.75*k/(1.+dim);c=c*.85+vec3(.2,.26,.28)*front;}
    else{a=(e>.42?.5:.3)*k/(1.+dim*1.5);c*=.6;}
    c*=min(1.,.84/max(c.r,max(c.g,c.b)));
  }else if((vC.w>=3.&&vC.w<8.)||vC.w==14.)magicSpot(vC.w,p,r,R,t,vD.z,vD.w,xz,chk,c,a);
  else if(vC.w>=40.)bossSpot(vC.w,p,r,R,t,vD.z,vXZ,chk,c,a);
  else if(vC.w>=32.)pathSpot(vC.w,p,r,R,t,vD.z,vD.w,vXZ,chk,c,a);
  else if(vC.w>=8.)foeSpot(vC.w,p,r,R,t,vD.z,vXZ,chk,c,a);
  else{
    float n=noise(vXZ*2.6+vec2(0.,-vD.w*.5)),m=noise(vXZ*7.+vec2(vD.w*.35,vD.w*-.9)),edge=R*(.82+.3*n);
    if(r>edge)discard;
    float hot=m+.35*(1.-r/R)-(1.-t)*.9;
    if(hot>.92){c=vec3(1.5,.8,.2);a=.95;}
    else if(hot>.7){c=vec3(1.05,.3,.06);a=.85;}
    else if(hot>.5&&chk<1.){c=vec3(.5,.1,.04);a=.8;}
    else{c=vec3(.03,.02,.03);a=.38*t;}
  }
  gl_FragColor=vec4(min(c,vec3(cap))*a,a);
}`;
export class Decals {
  pool: Pool;
  private high = new THREE.DataTexture(new Uint8Array(48 * 48), 48, 48, THREE.RedFormat);
  private side = { value: 48 };
  private tex: THREE.IUniform = { value: this.high };
  constructor(
    scene: THREE.Scene,
    fixed: number,
    ring: number,
    private clock: Clocks,
    private rnd: () => number,
  ) {
    this.pool = new Pool(fixed + HOLD, ring + RINGS, 12, [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]);
    this.pool.layer(scene, material(VERT, FRAG, { high: this.tex, side: this.side, over: { value: 0 } }, { side: THREE.DoubleSide }), 2.2);
    this.pool.layer(scene, material(VERT, FRAG, { high: this.tex, side: this.side, over: { value: 1 } }, { side: THREE.DoubleSide }), 4);
  }
  level(l: Level) {
    if (this.side.value !== l.size) {
      this.high.dispose();
      this.high = new THREE.DataTexture(new Uint8Array(l.size * l.size), l.size, l.size, THREE.RedFormat);
      this.tex.value = this.high;
      this.side.value = l.size;
    }
    const d = this.high.image.data as Uint8Array;
    for (let i = 0; i < d.length; i++) d[i] = l.layers.height[i] + (l.layers.ground[i] === WATER ? 64 : 0);
    this.high.needsUpdate = true;
  }
  /** dim 0..3 — насколько бледнее: повтор на том же месте (лёд, вал). hid — поверх толпы, тонким контуром. */
  put(kind: number, x: number, y: number, z: number, r0: number, r1: number, c: RGB, life: number, delay = 0, scene = false, dim = 0, hid = false) {
    const born = (scene ? this.clock.scene : this.clock.game) + delay;
    this.write(this.pool.next(born + life, scene), kind + (scene ? SCENE : 0) + (hid ? HID : 0), x, y, z, born, r0, r1, this.rnd() * 0.99 + dim, life, c);
  }
  /** То же, но зерно задаёт вызывающий: направление, сила повтора. */
  cast(kind: number, x: number, y: number, z: number, r: number, c: RGB, life: number, delay: number, seed: number, hid = false) {
    const born = this.clock.game + delay;
    this.write(this.pool.next(born + life, false), kind + (hid ? HID : 0), x, y, z, born, r, r, seed, life, c);
  }
  /** Пятно на этот кадр: k 0..1 приходит в рисунок долей t; hid — рисовать поверх преграды, тонким контуром. */
  hold(kind: number, x: number, y: number, z: number, r: number, k: number, c: RGB, seed = 0, hid = false) {
    const o = this.pool.slot();
    if (o >= 0) this.write(o, kind + (hid ? HID : 0), x, y, z, 0, r, k, seed, -1, c);
  }
  /** Участок на этот кадр: сила 0..1. */
  burn(x: number, y: number, z: number, r: number, k: number, c: RGB) {
    this.hold(BURN, x, y, z, r, k, c);
  }
  /** Лента между двумя точками на этот кадр. */
  strip(kind: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, c: RGB) {
    const o = this.pool.slot();
    if (o >= 0) this.write(o, kind, ax, ay, az, 0, bx, by, bz, -1, c);
  }
  /** Лента, которая гаснет сама. */
  tie(kind: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, c: RGB, life: number) {
    const born = this.clock.game;
    this.write(this.pool.next(born + life, false), kind, ax, ay, az, born, bx, by, bz, life, c);
  }
  private write(o: number, kind: number, x: number, y: number, z: number, born: number, r0: number, r1: number, seed: number, life: number, c: RGB) {
    const d = this.pool.data;
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = z;
    d[o + 3] = born;
    d[o + 4] = r0;
    d[o + 5] = r1;
    d[o + 6] = seed;
    d[o + 7] = life;
    d[o + 8] = c[0];
    d[o + 9] = c[1];
    d[o + 10] = c[2];
    d[o + 11] = kind;
  }
}
