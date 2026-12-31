// Купол: неровный кристалл из крупных граней с юбкой до земли, родня кристаллам замка. Один вызов и одна программа на все купола; читается из State.
import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { STEP, type Dome as Spell, type State } from '../sim/schema';
import { BACK, groundY } from '../core/layout';
import { DOME } from '../sim/numbers';
import { MANA, MANA_HOT } from './colors';
import { GLSL, material } from './pool';
/** Столько куполов сразу; граней у юбки. */
const MANY = 4,
  RIM = 40;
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
  vec2 g=floor(gl_FragCoord.xy);
  float chk=mod(g.x+g.y,2.),skirt=vG.y,up=(vP.y-A.y)/A.w,id=hash(floor(vN.xz*37.)+floor(vN.y*53.)),face=dot(vN,vec3(${BACK.map(v => v.toFixed(4)).join(',')}));
  bool back=face<0.;
  // вырастает от земли гранями, а не ровным срезом
  float grow=L.y/.4*1.35,edge=grow-up-id*.2;
  if(edge<0.)discard;
  bool lead=edge<.1&&grow<1.35;
  // край у земли — часы купола: яркая дуга убывает, пройденное — редкие осколки
  if(vG.x<.1){
    bool on=vG.z<L.z;
    if(!on&&fract(vG.z*40.)>.35)discard;
    gl_FragColor=vec4(min(on?hot:cool*.4,vec3(cap)),1.);return;
  }
  // последняя секунда: грани мигают и осыпаются
  float warn=L.x<1.?step(.5,fract(L.x*(calm>.5?2.:5.))):1.;
  if(L.x<1.&&id>L.x*1.4)discard;
  // удар: волна по граням от места, куда пришлось
  float s=distance((vP-A.xyz)/A.w,H.xyz),w=H.w,wave=w<.6?max(0.,1.-abs(s-w*3.6)/.3)*(1.-w/.6):0.,all=w<.1&&calm<.5?1.:0.;
  float c=min(vB.x,min(vB.y,vB.z)),px=fwidth(c);
  // светлота грани: наклон к свету и своя примесь; четыре ступени густоты точек вместо гладкой заливки
  float lit=dot(vN,normalize(vec3(-.55,.75,.35)))*.6+id*.62+wave*1.1+all*.5,shard=dot(vB,vec3(.2,.55,.95))+hash(floor(g/3.))*.12;
  bool rim=skirt<.5&&c<px*.75;
  vec3 col=cool;float a=0.;
  if(back){
    // дальняя стенка — только редкие рёбра
    if(!rim||chk<1.||id<.45)discard;
    col=cool*.4;a=1.;
  }else if(lead){col=hot;a=1.;
  }else if(rim){
    // рёбра гранёные, с просветами: у светлой грани ярче
    if(hash(floor(vec2(max(vB.x,max(vB.y,vB.z))*9.,id*50.)))<.3-wave)discard;
    col=mix(cool*.55,hot*.8,clamp(lit-.35,0.,1.));a=1.;
  }else{
    // блик — ступень вдоль грани; остальное сквозное: бой под куполом виден
    float q=lit+(shard>.72?.28:0.);
    if(q>1.12){a=.32;col=mix(cool,hot,.45);}
    else if(q>.86){a=.17;col=cool;}
    else if(q>.55){a=.08;col=cool*.9;}
    else if(face<.42){a=.15;col=cool*.7;}
    else discard;
  }
  if(warn<.5)a*=.45;
  if(wave>.35)col=mix(col,calm>.5?hot:vec3(1.7),wave*.8);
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
        { at: { value: this.at }, life: { value: this.life }, hit: { value: this.hit }, cool: u(MANA), hot: u(MANA_HOT) },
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
        for (const [a, h] of [[a0, low], [a1, low], [a1, 0.05], [a0, low], [a1, 0.05], [a0, 0.05]]) {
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
