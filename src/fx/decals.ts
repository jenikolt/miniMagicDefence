// Пятна на земле: кольца, круг холода, пожар, заклинания (spots-magic.ts), следы врагов (spots-foes.ts). Один вызов.
// На чужую ступень холма пятно не переползает. Здесь же стоячие рисунки врагов: бугор, щит, снаряд.
import * as THREE from 'three';
import type { Level } from '../sim/schema';
import { RISE } from '../core/layout';
import type { RGB } from './colors';
import { GLSL, Pool, material, type Clocks } from './pool';
import { FOE_SPOTS, FOE_VERT } from './spots-foes';
import { MAGIC_SPOTS } from './spots-magic';
/** Номера: 0–2 общие, 3–7 заклинания, 8–15 следы врагов, 16–23 стоячие, 24–31 ленты. Дальше признаки: часы сцены и «за преградой». */
export const RING = 0, // расходящееся кольцо
  ICE = 1, // шестигранный фронт холода, внутри гранёный узор
  BURN = 2; // тлеющий участок; r1 — сила
const SCENE = 64,
  HID = 128,
  /** Мест на кадр сверх пожаров: заклинания, землекопы, сотня с лишним щитов. */
  HOLD = 460,
  RINGS = 60;
const VERT = `
attribute vec4 a0,a1,a2;
varying vec2 vXZ;flat varying vec4 vC;flat varying vec4 vD; // vC: цвет, вид; vD: радиус, доля жизни, зерно, возраст
flat varying vec4 vO; // vO: середина, за преградой ли
${GLSL}
${FOE_VERT}
void main(){
  float kind=mod(a2.w,64.),age=(mod(a2.w,128.)>=64.?clock.y:clock.x)-a0.w,life=a1.w,t=life<0.?a1.y:age/life;
  gl_Position=vec4(2.,2.,2.,1.);
  if(life==0.||(life>0.&&(age<0.||t>=1.)))return;
  vC=vec4(a2.rgb,kind);vO=vec4(a0.xyz,a2.w>=128.?1.:0.);
  if(kind>=16.){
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
void main(){
  float chk=mod(floor(gl_FragCoord.x)+floor(gl_FragCoord.y),2.);
  // за холмом, утёсом или башней — через клетку: видно и след, и то, за чем он
  if(vO.w>.5&&chk<1.)discard;
  if(vC.w>=16.){
    vec3 k=vC.rgb;float o=0.;
    if(vC.w<24.)foeStand(vC.w,vXZ,vD,vO.xyz,k,o);else foeStrip(vC.w,vXZ,vD,k,o);
    gl_FragColor=vec4(min(k,vec3(cap))*o,o);return;
  }
  if(any(lessThan(vXZ,vec2(0.)))||any(greaterThanEqual(vXZ,vec2(side))))discard;
  if(abs(texelFetch(high,ivec2(vXZ),0).r*255.*${RISE.toFixed(2)}-vO.y)>.3)discard;
  vec2 p=vXZ-vO.xz;float r=length(p),R=vD.x,t=vD.y;
  vec3 c=vC.rgb;float a=0.;
  if(vC.w==0.){
    float w=.05+.14*(1.-t);
    if(abs(r-R)<w){a=1.;c*=1.1-t*.5;if(t>.5&&chk<1.)discard;}
    else if(r<R&&r>R-.35*(1.-t)&&chk<1.)a=.45*(1.-t);
    else discard;
  }else if(vC.w==1.){
    float a0=vD.z*1.05,h=0.;
    for(int i=0;i<3;i++){float q=a0+float(i)*1.0472;h=max(h,abs(dot(p,vec2(cos(q),sin(q)))));}
    float front=1.-smoothstep(.3,.42,t);
    if(h>R)discard;
    // грани: треугольная решётка, половина граней светлее
    vec2 g=p*2.2;float x=g.x+vD.z*9.,y1=g.x*.5+g.y*.866,y2=g.x*-.5+g.y*.866;
    vec3 f=vec3(fract(x),fract(y1),fract(y2));vec3 id=floor(vec3(x,y1,y2));
    float cell=hash(id.xy+id.z*17.),edge=min(min(f.x,1.-f.x),min(min(f.y,1.-f.y),min(f.z,1.-f.z)));
    if(R-h<.1*front+.03&&t<.55){a=1.;c=c*.6+vec3(.55,.7,.75)*front;}
    else if(cell<(t-.35)*1.7)discard;
    else if(edge<.07){a=.7*(1.-t);c*=.95;}
    else {a=(cell>.6?.42:.2)*(1.-t);c*=.8;}
  }else if(vC.w>=3.&&vC.w<8.)magicSpot(vC.w,p,r,R,t,vD.z,vD.w,vXZ,chk,c,a);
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
    this.pool.layer(scene, material(VERT, FRAG, { high: this.tex, side: this.side }, { side: THREE.DoubleSide }), 4);
  }
  level(l: Level) {
    if (this.side.value !== l.size) {
      this.high.dispose();
      this.high = new THREE.DataTexture(new Uint8Array(l.size * l.size), l.size, l.size, THREE.RedFormat);
      this.tex.value = this.high;
      this.side.value = l.size;
    }
    (this.high.image.data as Uint8Array).set(l.layers.height);
    this.high.needsUpdate = true;
  }
  put(kind: number, x: number, y: number, z: number, r0: number, r1: number, c: RGB, life: number, delay = 0, scene = false) {
    const born = (scene ? this.clock.scene : this.clock.game) + delay;
    this.write(this.pool.next(born + life, scene), kind + (scene ? SCENE : 0), x, y, z, born, r0, r1, this.rnd(), life, c);
  }
  /** Пятно на этот кадр: k 0..1 приходит в рисунок долей t; hid — рисовать поверх преграды, через клетку. */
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
