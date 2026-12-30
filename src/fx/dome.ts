// Купол: гранёная полусфера из шестиугольных ячеек с юбкой до земли. Один вызов и одна программа на все купола; читается из State.
import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { STEP, type Dome as Spell, type State } from '../sim/schema';
import { BACK, groundY } from '../core/layout';
import { DOME } from '../sim/numbers';
import { MANA, MANA_HOT } from './colors';
import { material } from './pool';
/** Столько куполов сразу; граней у юбки. */
const MANY = 4,
  RIM = 40;
const VERT = `
attribute vec3 bary;attribute vec4 info; // info: номер купола, высота над землёй, юбка, доля круга
varying vec3 vB,vP,vG;flat varying vec3 vN;flat varying int vI;
void main(){vB=bary;vP=position;vN=normal;vI=int(info.x);vG=info.yzw;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`;
const FRAG = `
uniform float cap,calm;
uniform vec4 at[${MANY}],life[${MANY}],hit[${MANY}]; // at: середина, радиус; life: осталось, возраст, доля времени; hit: направление удара, возраст удара
uniform vec3 cool,hot;
varying vec3 vB,vP,vG;flat varying vec3 vN;flat varying int vI;
void main(){
  vec4 A=at[vI],L=life[vI],H=hit[vI];
  float chk=mod(floor(gl_FragCoord.x)+floor(gl_FragCoord.y),2.),skirt=vG.y,up=(vP.y-A.y)/A.w;
  bool back=dot(vN,vec3(${BACK.map(v => v.toFixed(4)).join(',')}))<0.;
  // вырастает от земли
  float grow=L.y/.4*1.15,edge=grow-up;
  if(edge<0.)discard;
  bool lead=edge<.09&&grow<1.15;
  // последняя секунда: ячейки мигают
  float warn=L.x<1.?step(.5,fract(L.x*(calm>.5?2.:5.))):1.;
  // удар: волна по граням от места, куда пришлось
  float s=distance((vP-A.xyz)/A.w,H.xyz),w=H.w,wave=w<.6?max(0.,1.-abs(s-w*3.6)/.28)*(1.-w/.6):0.,all=w<.1&&calm<.5?1.:0.;
  float a=max(vB.x,max(vB.y,vB.z)),c=min(vB.x,min(vB.y,vB.z)),e=a-(1.-a-c),px=fwidth(e),rib=fwidth(vG.z*20.);
  bool line=skirt<.5?e<px*.8:fract(vG.z*20.)<rib*.9;
  vec3 col=cool;
  // край у земли — часы купола: яркая дуга убывает
  if(vG.x<.09)col=vG.z<L.z?hot:cool*.4;
  else if(lead)col=hot;
  else if(wave>.35&&(calm<.5||chk<1.))col=mix(cool,calm>.5?hot:vec3(1.8),wave);
  else if(line){
    if((back||warn<.5)&&chk<1.)discard;
    col=(back?cool*.38:mix(cool*.8,hot,.35))*(warn<.5?.6:1.);
    if(all>.5)col=hot;
  }else{
    // грани: блик на обращённых к небу и редкая сетка, чтобы бой под куполом был виден
    vec2 q=mod(floor(gl_FragCoord.xy),4.);
    bool fill=!back&&dot(vN,normalize(vec3(-.55,.75,.35)))>.93&&chk<1.,thin=!back&&q.x==0.&&q.y==(mod(floor(gl_FragCoord.x),8.)<4.?0.:2.);
    if(warn<.5||!(fill||thin||(all>.5&&chk<1.)))discard;
    col=fill?cool*.75:cool*.5;
  }
  gl_FragColor=vec4(min(col,vec3(cap)),1.);
}`;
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
      ball = new THREE.IcosahedronGeometry(1, 2).getAttribute('position'),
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
          if (p.y < 0) {
            p.y = 0;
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
