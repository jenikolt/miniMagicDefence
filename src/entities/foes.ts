// Слой врагов: один InstancedMesh на тела, один на силуэты за холмами, один на тени. Спрайт стоит вертикально, привязан к сетке пикселей.
import * as THREE from 'three';
import meta from '../../assets/sprites/enemies.json';
import type { Ctx } from '../core/types';
import type { Enemy, EnemyKind } from '../sim/schema';
import { PPU, PPU_Y, RELAY_TOP, TOWER_TOP } from '../core/layout';
import { clamp, damp, ease } from '../core/anim';
import { HABIT, Moves } from './moves';
import type { Roofs } from './roofs';
import { Crowd } from './loose';
const MAX = 420, // 250 живых и лежащие
  LIE = 1.6, // секунд лежит и рассыпается
  /** Плавность на глаз: правила расталкивают толпу рывками, картинка догоняет их с этой скоростью, 1/с. */
  FOLLOW = 11,
  /** Больше стольких вспышек разом — каждая слабее: удар по толпе не выбеливает её. */
  BLINKS = 5,
  /** Не чаще раза в столько секунд: под частым огнём враг не горит белым. */
  AGAIN = 0.4,
  /** Больше построек в кадре не бывает: остальным хватит полного силуэта. */
  POSTS = 40,
  /** Радиус тени пехотинца, клетки. */
  SHADE = 0.4;
const kinds = meta.kinds as Record<string, { base: number; h: number }>;
/** Вид спрайта: пока нет своего — пехотинец. */
const kindOf = (k: EnemyKind) => kinds[k] ?? kinds.infantry;
/** Приметный цвет вида: кайма силуэта за преградой. */
const KIN: Record<string, string> = { infantry: '#a9cc5c', pack: '#e6d9ae', armor: '#e0505f', flyer: '#d8404c', digger: '#f0b03c', siege: '#d88a4a', leech: '#c8587a', shaman: '#ff62c0' };
const own = (n: number) => { const v = Math.sin(n * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };
const spot = new THREE.Vector3();
/** Кратчайший поворот. */
const turn = (d: number) => d - Math.round(d / (Math.PI * 2)) * Math.PI * 2;
const sector = (dir: number) => ((Math.round(dir / (Math.PI / 4) - 1) % 8) + 8) % 8;
interface Foe {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  z: number;
  /** Место до и после последнего шага правил. */
  px: number;
  pz: number;
  nx: number;
  nz: number;
  dir: number;
  /** Направление спрайта 0..7; меняется с запасом, чтобы не мигать на границе. */
  face: number;
  walk: number;
  /** Высота, удар, падение — всё, чего нет в правилах. */
  m: Moves;
  flash: number;
  /** Секунд до новой вспышки. */
  rest: number;
  /** 0..1 — видна ли полоска здоровья (bars.ts). */
  tell: number;
  /** Идёт один, а не в толпе. */
  lone: boolean;
  /** 0 — полоска короткая, 1 — полная. */
  long: number;
  chill: number;
  burn: number;
  power: number;
  hp: number;
  dead: number;
  seen: boolean;
  act: Enemy['act'];
  h: number;
  layer: Enemy['layer'];
  /** Место по правилам и сдвиг картинки от него (loose.ts). */
  rx: number;
  rz: number;
  ox: number;
  oz: number;
  vx: number;
  vz: number;
  still: boolean;
  busy: boolean;
  tx: number;
  tz: number;
  far: number;
  way: number;
  room: number;
  near: number;
  over: number;
  /** Свой оттенок: соседи не сливаются. */
  tone: number;
}
const VERT = `
attribute vec3 iPos;attribute float iFrame;attribute vec4 iTint;attribute vec3 iMore;
uniform vec2 res,sheet;uniform float size,grow;uniform vec2 foot;uniform vec3 lp[6],lc[6],kin[8];
varying vec2 vUv;varying vec4 vTint;varying vec3 vLit;varying float vFade;varying vec2 vPx,vShift;varying float vGlow,vBack,vRear;varying vec3 vKin;
void main(){
  // уходящий в землю опускается, а всё ниже её линии срезано
  float sunk=iMore.x;vec2 at=vec2(position.x,max(position.y,(foot.y*min(1.,sunk*.3)+sunk)/size*step(.5,sunk)));
  vec4 c=projectionMatrix*viewMatrix*vec4(iPos,1.);
  vec2 e=(c.xy*.5+.5)*res,o=floor(e+.5),px=o+at*size-foot-vec2(0.,sunk);vShift=e-o;
  // выше ступней спрайт стоит, ниже — лежит на земле в сторону зрителя: ступни не проваливаются
  float dy=at.y*size-foot.y-sunk,up=max(dy,0.)/${PPU_Y.toFixed(5)},fw=max(-dy,0.)/${(PPU * 0.5).toFixed(5)}+.08;
  vec4 q=projectionMatrix*viewMatrix*vec4(iPos+vec3(fw*.70711,up+.03,fw*.70711),1.);
  gl_Position=vec4(px/res*2.-1.,q.z,1.);
  float f=floor(iFrame),col=mod(f,${meta.cols}.),row=floor(f/${meta.cols}.);
  vUv=vec2((col+position.x)*size/sheet.x,1.-(row+1.-at.y)*size/sheet.y);
  vRear=iMore.z;vBack=iPos.x+iPos.z;vKin=kin[int(row/8.)];vPx=at*size;vGlow=iMore.y;vTint=iTint;vFade=fract(iFrame)*1.02;
  vLit=vec3(0.);
  for(int i=0;i<6;i++){float d=distance(lp[i],iPos+vec3(0.,.5,0.));vLit+=lc[i]/(1.+d*d*.9)*step(d,7.);}
}`;
const BODY = `
uniform sampler2D map;uniform vec3 day;varying vec2 vUv;varying vec4 vTint;varying vec3 vLit;varying float vFade,vGlow,vRear;varying vec2 vPx;varying vec3 vKin;
float h(vec2 p){return fract(sin(dot(floor(p),vec2(12.9,78.2)))*43758.5);}
void main(){vec4 t=texture2D(map,vUv);if(t.a<.5||h(vPx)<vFade)discard;
  // vTint: оттенок, холод, жар, вспышка. Холод и жар красят серое и бурое, яркость та же; приметный цвет вида и тёмный контур остаются
  float hi=max(t.r,max(t.g,t.b)),lo=min(t.r,min(t.g,t.b)),l=dot(t.rgb,vec3(.25,.62,.13)),own=smoothstep(.6,.9,(hi-lo)/max(hi,1e-3)),ink=smoothstep(.012,.05,hi);
  // светлое (грива, доспех) белеет инеем, тело синеет, контур не чернее синего: в мёрзлой толпе видны спины и головы
  vec3 c=mix(t.rgb,(l*1.3+.03)*mix(vec3(.36,.97,2.05),vec3(.6,1.05,1.75),smoothstep(.16,.4,l)),vTint.y*ink*(1.-.6*vTint.z)*(.66-.54*own));
  c=mix(c,(l*1.15+.015)*vec3(2.05,.8,.26),vTint.z*ink*(.55-.45*own));
  c+=vec3(.012,.026,.06)*vTint.y*(1.-ink);
  // задние ряды плотной толпы спокойнее: рисунок и контур внутри тише, на них читается передний ряд
  c=mix(c,mix(vKin*.14,vec3(.045,.12,.25),vTint.y*(1.-.6*vTint.z)),vRear*(.52-.34*own));
  c*=(day+min(vLit*.35,vec3(.7)))*vTint.x;
  // сумма света, жара и сытости не выжигает фигуру
  c*=min(1.,.8/max(max(c.r,max(c.g,c.b)),1e-3));
  // магия на спрайте: разгораются только яркие насыщенные пиксели
  c+=t.rgb*vGlow*1.6*smoothstep(.3,.6,hi-lo)*(1.-.7*vTint.z);
  if(vFade>0.&&h(vPx)<vFade+.12)c=vec3(2.2,1.6,.8);
  // вспышка: свой цвет ярче и чуть белого, тёмный контур остаётся тёмным
  c+=(t.rgb*1.7+.35)*vTint.a*1.7*smoothstep(.015,.09,hi);
  gl_FragColor=vec4(c,1.);}`;
/** Тот же силуэт в карту сдвигов; закрытое другими отбрасывается по глубине кадра. */
const MOVE = `
uniform sampler2D map,dep;varying vec2 vUv;varying float vFade;varying vec2 vPx,vShift;
float h(vec2 p){return fract(sin(dot(floor(p),vec2(12.9,78.2)))*43758.5);}
void main(){if(texture2D(map,vUv).a<.5||h(vPx)<vFade||abs(texelFetch(dep,ivec2(gl_FragCoord.xy),0).r-gl_FragCoord.z)>1e-4)discard;
  gl_FragColor=vec4(vShift,gl_FragCoord.z,1.);}`;
/** За холмом и утёсом: та же фигура вполсилы с каймой приметного цвета вида. Альфа кадра — метка «здесь уже стоит ближний»: у мира она .5, силуэт ставит 1,
 * и смешивание (новое × (1 − метка) + прежнее × метка) дальних не пускает. Поэтому враги идут в списке от ближних к дальним.
 * За замком, башней и призмой — только тихая линия по верху фигуры: постройка остаётся целой. Чья преграда, решает место на экране:
 * keep и posts — середина низа, высота (игровые пиксели) и x + z построек. */
const GHOST = `uniform sampler2D map;uniform vec2 sheet;uniform vec4 keep,posts[${POSTS}];uniform float many;varying vec2 vUv;varying float vFade,vBack,vRear;varying vec3 vKin;
float a(float x,float y){return texture2D(map,vUv+vec2(x,y)/sheet).a;}
bool built(){vec2 g=gl_FragCoord.xy,k=g-keep.xy;k.x=abs(k.x);
  if(vBack<keep.w+.3&&k.x<104.&&k.y>k.x*.5-54.&&k.y<keep.z+54.-k.x*.5)return true;
  for(int i=0;i<${POSTS};i++){if(float(i)>=many)break;vec4 p=posts[i];k=g-p.xy;if(vBack<p.w&&abs(k.x)<20.&&k.y>-11.&&k.y<p.z)return true;}
  return false;}
void main(){vec4 t=texture2D(map,vUv);if(vFade>0.||t.a<.5)discard;
  float up=a(0.,1.);
  if(built()){if(up>.5)discard;gl_FragColor=vec4(vKin*.42,1.);return;}
  float edge=1.-step(.5,min(min(a(1.,0.),a(-1.,0.)),min(up,a(0.,-1.))));gl_FragColor=vec4(mix(t.rgb*.62,vKin*.6,edge*(1.-.6*vRear)),1.);}`;
/** Идущий по земле отбрасывает тень от солнца, вправо; у летуна (знак минус) — ровный круг под брюхом. */
const SHADOW_V = `attribute vec4 iShade;varying vec2 v;varying float k,fly;
void main(){v=position.xy;float w=abs(iShade.w),r=floor(w)/100.;k=fract(w);fly=step(iShade.w,0.);
  vec2 d=vec2(.93,-.37),o=v*r;if(fly<.5)o+=d*(dot(v,d)*.55+.42)*r;
  gl_Position=projectionMatrix*viewMatrix*vec4(iShade.xyz+vec3(o.x,.03,o.y),1.);}`;
const SHADOW_F = `varying vec2 v;varying float k,fly;void main(){if(dot(v,v)>1.||k<.02)discard;gl_FragColor=vec4(vec3(.004,.004,.012)*(1.-fly),k);}`;
export class Foes {
  private map = new Map<number, Foe>();
  private list: Foe[] = [];
  private geo = new THREE.InstancedBufferGeometry();
  private disc = new THREE.InstancedBufferGeometry();
  private pos = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
  private frame = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1);
  private tint = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  /** Сколько пикселей фигуры под землёй; накал магии; 0..1 — задний ряд толпы. */
  private more = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
  /** Тень: место на земле; сотые доли радиуса + густота. */
  private shade = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  private all = [this.pos, this.frame, this.tint, this.more, this.shade];
  private u;
  private lights: THREE.PointLight[] = [];
  /** Показать можно там, где та же высота и нет воды, стены и башни. */
  private crowd = new Crowd((rx, rz, x, z) => this.roofs.same(rx, rz, x, z));
  constructor(
    private ctx: Ctx,
    private roofs: Roofs,
  ) {
    const map = ctx.assets.texture('enemies'),
      im = map?.image as { width: number; height: number } | undefined,
      v3 = () => Array.from({ length: 6 }, () => new THREE.Vector3());
    this.u = {
      map: { value: map },
      dep: ctx.stage.depth,
      res: { value: new THREE.Vector2() },
      sheet: { value: new THREE.Vector2(im?.width ?? 1, im?.height ?? 1) },
      size: { value: meta.size },
      foot: { value: new THREE.Vector2(...(meta.foot as [number, number])) },
      lp: { value: v3() },
      lc: { value: v3() },
      day: { value: new THREE.Color(1.05, 1.0, 1.0) },
      keep: { value: new THREE.Vector4() },
      posts: { value: Array.from({ length: POSTS }, () => new THREE.Vector4()) },
      many: { value: 0 },
      kin: { value: Object.entries(kinds).sort((a, b) => a[1].base - b[1].base).map(([k]) => new THREE.Color(KIN[k] ?? '#9aa4b2')) },
    };
    const foot = meta.foot[1] / meta.size;
    for (const a of this.all) a.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute([0, foot, 1].flatMap(y => [0, y, 0, 1, y, 0]), 3));
    this.geo.setIndex([0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4]);
    const ring: number[] = [];
    for (let i = 0; i < 10; i++) for (const a of [null, i + 1, i]) ring.push(...(a === null ? [0, 0, 0] : [Math.cos((a * Math.PI) / 5) * 1.1, Math.sin((a * Math.PI) / 5) * 1.1, 0]));
    this.disc.setAttribute('position', new THREE.Float32BufferAttribute(ring, 3));
    this.geo.setAttribute('iPos', this.pos);
    this.geo.setAttribute('iFrame', this.frame);
    this.geo.setAttribute('iTint', this.tint);
    this.geo.setAttribute('iMore', this.more);
    this.disc.setAttribute('iShade', this.shade);
    this.geo.instanceCount = this.disc.instanceCount = 0;
    const add = (g: THREE.BufferGeometry, v: string, f: string, order: number, o: THREE.ShaderMaterialParameters, to = ctx.stage.scene) => {
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: v, fragmentShader: f, uniforms: this.u, toneMapped: false, ...o }));
      m.frustumCulled = false;
      m.renderOrder = order;
      to.add(m);
    };
    // силуэт проверяется против холмов и построек, поэтому рисуется до самих врагов
    add(this.disc, SHADOW_V, SHADOW_F, 1, { transparent: true, depthWrite: false });
    add(this.geo, VERT, GHOST, 2, { depthFunc: THREE.GreaterDepth, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneMinusDstAlphaFactor, blendDst: THREE.DstAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.ZeroFactor });
    add(this.geo, VERT, BODY, 3, { transparent: true });
    add(this.geo, VERT, MOVE, 1, { depthTest: false, depthWrite: false, blending: THREE.NoBlending }, ctx.stage.movers);
    ctx.stage.scene.traverse(o => (o as THREE.PointLight).isPointLight && this.lights.push(o as THREE.PointLight));
  }
  clear() {
    this.map.clear();
    this.list.length = 0;
    for (const e of this.ctx.sim.state.enemies) this.add(e);
    // продолженная партия: строй уже разошёлся
    for (let i = 0; i < 50; i++) this.crowd.step(this.list, this.ctx.sim.level, true);
    for (const f of this.list) {
      f.vx = f.vz = 0;
      f.x = f.px = f.nx = f.rx + f.ox;
      f.z = f.pz = f.nz = f.rz + f.oz;
    }
  }
  get(id: number) {
    return this.map.get(id) ?? null;
  }
  private add(e: Enemy) {
    const h = kindOf(e.kind).h,
      m = new Moves(e.kind, e.id, e.layer, this.roofs),
      f: Foe = { id: e.id, kind: e.kind, x: e.x, y: 0, z: e.z, px: e.x, pz: e.z, nx: e.x, nz: e.z, dir: e.dir, face: sector(e.dir), walk: (e.id * 0.37) % 1, m, flash: 0, chill: 0, burn: 0, power: e.power, hp: 1, dead: -1, seen: true, act: e.act, h, layer: e.layer, rx: e.x, rz: e.z, ox: (own(e.id) - 0.5) * 0.5, oz: (own(e.id * 3) - 0.5) * 0.5, vx: 0, vz: 0, still: false, busy: false, tx: 0, tz: 0, far: -1, way: 0, room: 0.7 + 0.65 * own(e.id * 11), near: 0, over: 0, rest: 0, tell: 0, lone: false, long: 0, tone: 0.84 + 0.26 * own(e.id * 5) };
    m.settle(e);
    f.y = m.y;
    this.aim(f, e);
    this.map.set(e.id, f);
    this.list.push(f);
    return f;
  }
  /** Стоит ли и до кого должен доставать: строй не уводит бьющего от его цели. */
  private aim(f: Foe, e: Enemy) {
    f.still = e.act !== 'walk' || e.down > 0;
    f.busy = f.m.hit >= 0 || f.m.drink > 0.5 || e.down > 0;
    f.far = -1;
    if (e.act !== 'hit' || e.kind === 'siege' || e.prey === null || e.prey === 'beam') return;
    const c = this.ctx.sim.level.castle,
      p = e.prey === 'castle' ? c : this.roofs.spot(e.prey as number);
    if (!p) return;
    f.tx = p.x + 0.5;
    f.tz = p.z + 0.5;
    f.far = Math.hypot(f.tx - e.x, f.tz - e.z) + 0.15;
  }
  /** После каждого шага правил: запомнить прежнее и новое место. */
  step() {
    for (const e of this.ctx.sim.state.enemies) {
      const f = this.map.get(e.id) ?? this.add(e);
      f.layer = e.layer;
      if (e.act === 'walk') f.way += Math.hypot(e.x - f.rx, e.z - f.rz);
      f.rx = e.x;
      f.rz = e.z;
      this.aim(f, e);
      f.act = e.act;
      f.m.take(e);
      f.chill = e.chill;
      f.burn = e.burn;
      f.hp = e.hp / e.maxHp;
      // бьющий смотрит на цель с того места, где показан
      const to = f.far >= 0 ? Math.atan2(f.tx - f.nx, f.tz - f.nz) : e.dir;
      f.dir += turn(to - f.dir) * 0.25;
    }
    this.crowd.step(this.list, this.ctx.sim.level);
    for (const f of this.list) {
      f.px = f.nx;
      f.pz = f.nz;
      f.nx = f.rx + f.ox;
      f.nz = f.rz + f.oz;
    }
  }
  /** Где на экране постройки: за ними силуэт тише (GHOST). */
  private frames() {
    const { stage, sim } = this.ctx,
      { keep, posts, many } = this.u,
      put = (to: THREE.Vector4, x: number, z: number, h: number) => {
        spot.set(x, this.roofs.ground(x, z), z).project(stage.camera);
        to.set((spot.x * 0.5 + 0.5) * stage.gw, (spot.y * 0.5 + 0.5) * stage.gh, h * PPU_Y, x + z);
      },
      c = sim.level.castle;
    put(keep.value, c.x + 0.5, c.z + 0.5, 4.7);
    let n = 0;
    for (const p of sim.state.towers) if (n < POSTS && stage.sees(p.cell.x, p.cell.z, 2)) put(posts.value[n++], p.cell.x + 0.5, p.cell.z + 0.5, TOWER_TOP[p.kind] + 0.6);
    for (const p of sim.state.relays) if (n < POSTS && stage.sees(p.cell.x, p.cell.z, 2)) put(posts.value[n++], p.cell.x + 0.5, p.cell.z + 0.5, RELAY_TOP + 0.3);
    many.value = n;
  }
  strike(id: number) {
    const f = this.map.get(id);
    f?.m.strike();
  }
  shield(id: number) {
    this.map.get(id)?.m.shield();
  }
  hurt(id: number) {
    const f = this.map.get(id);
    if (!f || f.rest > 0) return;
    f.flash = 0.6;
    f.rest = AGAIN;
  }
  die(id: number) {
    const f = this.map.get(id);
    if (!f) return;
    f.dead = 0;
    f.m.die();
  }
  update(dt: number, game: number) {
    const { stage, sim, alpha } = this.ctx,
      calm = this.ctx.settings.calm;
    let n = 0,
      gone = false,
      blinks = 0;
    // от ближних к дальним (см. GHOST); между кадрами порядок почти тот же, вставками выходит за один проход
    const all = this.list;
    for (let i = 1; i < all.length; i++) {
      const f = all[i],
        d = f.x + f.z;
      let j = i - 1;
      for (; j >= 0 && all[j].x + all[j].z < d; j--) all[j + 1] = all[j];
      all[j + 1] = f;
    }
    for (const f of this.list) if (f.flash > 0.1) blinks++;
    const blink = (calm ? 0.25 : 0.8) * Math.min(1, BLINKS / (blinks || 1));
    for (const f of this.list) {
      if (f.dead >= 0) {
        f.dead += game;
        if (f.dead > LIE) {
          gone = true;
          continue;
        }
      } else {
        const x = damp(f.x, f.px + (f.nx - f.px) * alpha, FOLLOW, game),
          z = damp(f.z, f.pz + (f.nz - f.pz) * alpha, FOLLOW, game);
        // ноги идут ровно столько, сколько прошло тело; крылья машут и на месте
        if (f.kind === 'flyer') f.walk = (f.walk + game * f.m.flaps()) % 1;
        else if (f.m.hit < 0 && f.m.down <= 0) f.walk = (f.walk + Math.hypot(x - f.x, z - f.z) / HABIT[f.kind].stride) % 1;
        f.x = x;
        f.z = z;
        if (Math.abs(turn(f.dir - Math.PI / 4 - (f.face * Math.PI) / 4)) > Math.PI / 8 + 0.14) f.face = sector(f.dir);
      }
      f.flash = Math.max(0, f.flash - dt * 5);
      f.rest = Math.max(0, f.rest - dt);
      const m = f.m;
      m.update(game, f.x, f.z, f.dir, f.act === 'walk', f.dead >= 0);
      f.y = m.y + m.bob(f.walk);
      // под землёй спрайта нет: бугор рисуют эффекты
      if (n >= MAX || m.sink >= 1 || !stage.sees(f.x, f.z, 1.5)) continue;
      const k = m.pose(f.walk, f.dead),
        fade = f.dead > 0.7 ? clamp((f.dead - 0.7) / (LIE - 0.7), 0.02, 0.97) : 0,
        cold = Math.min(1, f.chill * 2),
        hot = Math.min(1, f.burn * 2);
      const up = Math.max(0, f.y - m.ground),
        // тень летуна гуще прочих: по ней видно, что он в воздухе и над каким местом
        wide = f.kind === 'flyer' ? 1 - 0.1 * Math.cos(f.walk * Math.PI * 2) : 1,
        dark = fade > 0.4 ? 0 : (f.kind === 'flyer' ? Math.max(0.45, 0.95 / (1 + up * 0.18)) : 0.68 / (1 + up)) * (1 - m.sink) * (m.ground > this.roofs.ground(m.shx, m.shz) + 0.1 ? 0.55 : 1); // на крыше замка бледнее: край круга висит над стеной
      this.pos.setXYZ(n, f.x + Math.sin(f.dir) * m.push, f.y, f.z + Math.cos(f.dir) * m.push);
      this.more.setXYZ(n, m.sink > 0 ? Math.round(ease.in(m.sink) * f.h * PPU_Y) : 0, m.glow, clamp((f.over - 2.5) / 3, 0, 1));
      this.shade.setXYZW(n, m.shx, m.ground, m.shz, (f.kind === 'flyer' ? -1 : 1) * (Math.round(SHADE * HABIT[f.kind].shade * wide * 100) + dark));
      this.frame.setX(n, kindOf(f.kind).base + f.face * meta.cols + k + fade);
      this.tint.setXYZW(n, f.tone, cold, hot, f.flash * blink);
      n++;
    }
    if (gone)
      this.list = this.list.filter(f => {
        if (f.dead <= LIE) return true;
        this.map.delete(f.id);
        return false;
      });
    this.geo.instanceCount = this.disc.instanceCount = n;
    for (const a of this.all) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * a.itemSize);
      a.needsUpdate = true;
    }
    this.u.res.value.set(stage.gw, stage.gh);
    this.frames();
    stage.moving = n > 0;
    this.lights.forEach((l, i) => {
      if (i > 5) return;
      this.u.lp.value[i].copy(l.position);
      this.u.lc.value[i].set(l.color.r, l.color.g, l.color.b).multiplyScalar(l.intensity);
    });
  }
}
