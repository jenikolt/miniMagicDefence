// Купол: сапфировый свод из сплошных граней на зубчатом поясе. Цвет свой: бирюза занята маной и лучами. Один вызов и одна программа на все купола; читается из State.
import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { STEP, type Dome as Spell, type State } from '../sim/schema';
import { BACK, groundY } from '../core/layout';
import { DOME } from '../sim/numbers';
import { SHIELD, SHIELD_HOT } from './colors';
import { GLSL, material } from './pool';
/** Столько куполов сразу; граней у юбки. */
const MANY = 4,
  RIM = 40,
  /** Высота зубчатого пояса. */
  HIGH = 0.3;
const VERT = `
attribute vec3 bary;attribute vec4 info; // info: номер купола, высота над землёй, юбка, доля круга
varying vec3 vB,vP,vG;flat varying vec3 vN;flat varying int vI;
void main(){vB=bary;vP=position;vN=normal;vI=int(info.x);vG=info.yzw;
  // дуга-часы ложится поверх ног толпы: сколько осталось, видно и в гуще
  vec4 v=viewMatrix*vec4(position,1.);v.z+=info.z*1.6;gl_Position=projectionMatrix*v;}`;
const FRAG = `
uniform vec4 at[${MANY}],life[${MANY}],hit[${MANY}]; // at: середина, радиус; life: осталось, возраст, доля времени; hit: направление удара, возраст удара
uniform vec3 cool,hot;
varying vec3 vB,vP,vG;flat varying vec3 vN;flat varying int vI;
${GLSL}
void main(){
  vec4 A=at[vI],L=life[vI],H=hit[vI];
  // всё считается по клеткам 2×2 пикселя: ступени крупные, как у замка
  vec2 g=floor(gl_FragCoord.xy),o=mod(g,2.)-.5,b=floor(g*.5);
  vec3 P=vP-dFdx(vP)*o.x-dFdy(vP)*o.y,eye=vec3(${BACK.map(v => v.toFixed(4)).join(',')});
  float skirt=vG.y,up=(P.y-A.y)/A.w,id=hash(floor(vN.xz*37.)+floor(vN.y*53.)),face=dot(vN,eye);
  // вырастает от земли гранями, а не ровным срезом
  float grow=L.y/.4*1.35,edge=grow-up-id*.2;
  if(edge<0.)discard;
  bool lead=edge<.1&&grow<1.35;
  // низ — каменный пояс с зубцами, он же часы: светлые кирпичи убывают, пройденные гаснут
  if(skirt>.5||vG.x<.06){
    // над обрывом пояс лежит внизу, у земли, а выше до свода — сквозная завеса
    if(vG.x>${(HIGH + 0.02).toFixed(2)}){gl_FragColor=vec4(cool,1.)*(fract(vG.z*14.)<.5?.3:.2);return;}
    float n=vG.z*28.,k=fract(n);bool on=vG.z<L.z;
    if(k<.12||(vG.x>.2&&k>.62))discard;
    gl_FragColor=vec4(min(on?(vG.x>.2||k<.3?hot:mix(cool,hot,.55)):cool*.3,vec3(cap)),1.);return;
  }
  // последняя секунда: грани мигают и осыпаются
  float warn=L.x<1.?step(.5,fract(L.x*(calm>.5?2.:5.))):1.;
  if(L.x<1.&&id>L.x*1.4)discard;
  // удар: волна по граням от места, куда пришлось; грань загорается целиком
  float s=distance(vN,H.xyz),w=H.w,wave=w<.6?max(0.,1.-abs(s-w*3.6)/.45)*(1.-w/.6):0.;
  vec3 q=normalize((P-A.xyz)/A.w),col;
  float a,lit=dot(vN,normalize(vec3(-.55,.75,.35)))*.75+id*.4+wave*1.2,rim=abs(dot(q,eye));
  // край силуэта — толстая ступенчатая кромка; грани — сплошные плоскости разной светлоты, без рёбер
  if(rim<.2){col=lit>.45?hot:mix(cool,hot,.4);a=1.;}
  else if(face<0.){col=cool*(id>.5?.3:.17);a=.62;}
  else if(lead){col=hot;a=1.;}
  else if(rim<.36){col=cool;a=.6;}
  else if(lit>.93){col=mix(cool,hot,.7);a=.5;}
  else if(lit>.7){col=mix(cool,hot,.25);a=.34;}
  else if(lit>.4){col=cool;a=.2;}
  else{col=cool*.35;a=.16;}
  // блик — ступенчатая полоса по светлым граням
  if(face>0.&&lit>.7&&abs(mod(b.x-b.y,23.)-4.)<1.6){col=hot;a=.6-.3*calm;}
  if(warn<.5)a*=.45;
  if(wave>.3){col=mix(col,hot,.8);a=max(a,calm>.5?.35:.65);}
  gl_FragColor=vec4(min(col,vec3(cap))*a,a);
}`;
/** Сдвиг вершины: по её месту, поэтому у соседних граней он общий. */
const jit = (p: THREE.Vector3, k: number) => {
  const q = Math.sin(Math.round(p.x * 50) * 12.9 + Math.round(p.y * 50) * 78.2 + Math.round(p.z * 50) * 37.7 + k * 9.1) * 43758.5;
  return (q - Math.floor(q) - 0.5) * 0.3;
};
export class Domes {
  private geo = new THREE.BufferGeometry();
  private mesh: THREE.Mesh;
  private ids: number[] = [];
  private blow = new Float32Array(MANY).fill(9);
  private at = Array.from({ length: MANY }, () => new THREE.Vector4());
  private life = Array.from({ length: MANY }, () => new THREE.Vector4());
  private hit = Array.from({ length: MANY }, () => new THREE.Vector4(0, 1, 0, 9));
  constructor(private ctx: Ctx) {
    const u = (v: readonly number[]) => ({ value: new THREE.Vector3(v[0], v[1], v[2]) });
    this.mesh = new THREE.Mesh(
      this.geo,
      material(
        VERT,
        FRAG,
        { at: { value: this.at }, life: { value: this.life }, hit: { value: this.hit }, cool: u(SHIELD), hot: u(SHIELD_HOT) },
        { side: THREE.DoubleSide, forceSinglePass: true },
      ),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4.5;
    this.mesh.visible = false;
    ctx.stage.scene.add(this.mesh);
  }
  reset() {
    this.ids.length = 0;
    this.blow.fill(9);
    this.mesh.visible = false;
  }
  /** Удар принял купол: направление от середины к месту удара. Под градом ударов — не чаще двух вспышек в секунду, иначе купол мигает и слепит. */
  strike(id: number, x: number, y: number, z: number) {
    const i = this.ids.indexOf(id);
    if (i < 0 || this.blow[i] < (this.ctx.settings.calm ? 0.9 : 0.5)) return;
    this.blow[i] = 0;
    const l = Math.hypot(x, y, z) || 1;
    this.hit[i].set(x / l, y / l, z / l, 0);
  }
  update(game: number, s: State) {
    const n = Math.min(MANY, s.domes.length);
    let same = n === this.ids.length;
    for (let i = 0; i < n && same; i++) same = this.ids[i] === s.domes[i].id;
    if (!same) {
      this.blow.fill(9);
      this.ids = s.domes.slice(0, n).map(d => d.id);
      if (n) this.build(s.domes.slice(0, n));
    }
    this.mesh.visible = n > 0;
    for (let i = 0; i < n; i++) {
      const left = Math.max(0, s.domes[i].left - this.ctx.alpha * STEP);
      this.life[i].set(left, DOME.left - left, left / DOME.left, 0);
      this.hit[i].w = this.blow[i] += game;
    }
  }
  /** Сетка строится один раз на купол: юбка ложится по высотам земли вокруг. */
  private build(domes: Spell[]) {
    const { level } = this.ctx.sim,
      pos: number[] = [],
      nor: number[] = [],
      bar: number[] = [],
      inf: number[] = [],
      ball = new THREE.IcosahedronGeometry(1, 1).getAttribute('position'),
      v = [0, 1, 2].map(() => new THREE.Vector3()),
      nn = new THREE.Vector3(),
      TAU = Math.PI * 2;
    domes.forEach((d, i) => {
      const y0 = groundY(level, d.x, d.z),
        /** На сколько земля у края ниже середины. */
        drop = (a: number) => Math.min(0, groundY(level, d.x + Math.sin(a) * d.r, d.z + Math.cos(a) * d.r) - y0);
      this.at[i].set(d.x, y0, d.z, d.r);
      for (let k = 0; k < ball.count; k += 3) {
        v.forEach((p, j) => p.fromBufferAttribute(ball, k + j));
        if (v.every(p => p.y < 0.02)) continue;
        for (const p of v)
          if (p.y < 0.02) {
            p.y = 0;
            p.normalize();
          } else {
            // грани разной величины, но оболочка почти круглая: радиус защиты честный
            nn.set(jit(p, 1), jit(p, 2) * 0.6, jit(p, 3));
            p.add(nn);
            p.y = Math.max(0.12, p.y);
            p.normalize();
          }
        nn.copy(v[0]).add(v[1]).add(v[2]).normalize();
        const mid = Math.atan2(nn.x, nn.z);
        v.forEach((p, j) => {
          let a = Math.atan2(p.x, p.z);
          // грань на стыке круга не должна пробегать его весь
          a -= Math.round((a - mid) / TAU) * TAU;
          pos.push(d.x + p.x * d.r, y0 + p.y * d.r, d.z + p.z * d.r);
          nor.push(nn.x, nn.y, nn.z);
          bar.push(+(j === 0), +(j === 1), +(j === 2));
          inf.push(i, p.y * d.r - drop(a), 0, (a + (mid < 0 ? TAU : 0)) / TAU);
        });
      }
      for (let k = 0; k < RIM; k++) {
        const a0 = (k / RIM) * TAU,
          a1 = ((k + 1) / RIM) * TAU,
          am = (a0 + a1) / 2,
          low = Math.min(drop(a0 + 0.01), drop(am), drop(a1 - 0.01)) - 0.02;
        for (const [a, h] of [[a0, low], [a1, low], [a1, HIGH], [a0, low], [a1, HIGH], [a0, HIGH]]) {
          pos.push(d.x + Math.sin(a) * d.r, y0 + h, d.z + Math.cos(a) * d.r);
          nor.push(Math.sin(am), 0, Math.cos(am));
          bar.push(1, 0, 0);
          inf.push(i, h - low, 1, a / TAU);
        }
      }
    });
    const set = (n: string, a: number[], k: number) => this.geo.setAttribute(n, new THREE.Float32BufferAttribute(a, k));
    this.geo.dispose();
    set('position', pos, 3);
    set('normal', nor, 3);
    set('bary', bar, 3);
    set('info', inf, 4);
  }
}
