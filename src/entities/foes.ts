// Слой врагов: один InstancedMesh на тела, один на силуэты за холмами, один на тени. Спрайт стоит вертикально, привязан к сетке пикселей.
import * as THREE from 'three';
import meta from '../../assets/sprites/enemies.json';
import type { Ctx } from '../core/types';
import type { Enemy, EnemyKind } from '../sim/schema';
import { FLY_Y, PPU, PPU_Y, groundY } from '../core/layout';
import { clamp, damp } from '../core/anim';
const MAX = 420, // 250 живых и лежащие
  LIE = 1.6, // секунд лежит и рассыпается
  /** Клеток за полный круг шага: столько проходит стоящая ступня, иначе ноги скользят. */
  STRIDE: Record<EnemyKind, number> = { infantry: 1.16, pack: 1.05, armor: 0.8, flyer: 1.4, digger: 1.1, siege: 0.9, leech: 1, shaman: 1.1 },
  /** Плавность на глаз: правила расталкивают толпу рывками, картинка догоняет их с этой скоростью, 1/с. */
  FOLLOW = 11,
  { walk: WALK, hit: HIT, die: DIE } = meta;
const kinds = meta.kinds as Record<string, { base: number; h: number }>;
/** Вид спрайта: пока нет своего — пехотинец. */
const kindOf = (k: EnemyKind) => kinds[k] ?? kinds.infantry;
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
  hit: number;
  flash: number;
  chill: number;
  burn: number;
  power: number;
  hp: number;
  dead: number;
  seen: boolean;
  act: Enemy['act'];
  layer: Enemy['layer'];
  h: number;
}
const VERT = `
attribute vec3 iPos;attribute float iFrame;attribute vec4 iTint;
uniform vec2 res,sheet;uniform float size,grow;uniform vec2 foot;uniform vec3 lp[6],lc[6];
varying vec2 vUv;varying vec4 vTint;varying vec3 vLit;varying float vFade;varying vec2 vPx,vShift;
void main(){
  vec4 c=projectionMatrix*viewMatrix*vec4(iPos,1.);
  vec2 e=(c.xy*.5+.5)*res,o=floor(e+.5),px=o+position.xy*size-foot;vShift=e-o;
  // выше ступней спрайт стоит, ниже — лежит на земле в сторону зрителя: ступни не проваливаются
  float dy=position.y*size-foot.y,up=max(dy,0.)/${PPU_Y.toFixed(5)},fw=max(-dy,0.)/${(PPU * 0.5).toFixed(5)}+.08;
  vec4 q=projectionMatrix*viewMatrix*vec4(iPos+vec3(fw*.70711,up+.03,fw*.70711),1.);
  gl_Position=vec4(px/res*2.-1.,q.z,1.);
  float f=floor(iFrame),col=mod(f,${meta.cols}.),row=floor(f/${meta.cols}.);
  vUv=vec2((col+position.x)*size/sheet.x,1.-(row+1.-position.y)*size/sheet.y);
  vPx=position.xy*size;vTint=iTint;vFade=fract(iFrame)*1.02;
  vLit=vec3(0.);
  for(int i=0;i<6;i++){float d=distance(lp[i],iPos+vec3(0.,.5,0.));vLit+=lc[i]/(1.+d*d*.9)*step(d,7.);}
}`;
const BODY = `
uniform sampler2D map;uniform vec3 day;varying vec2 vUv;varying vec4 vTint;varying vec3 vLit;varying float vFade;varying vec2 vPx;
float h(vec2 p){return fract(sin(dot(floor(p),vec2(12.9,78.2)))*43758.5);}
void main(){vec4 t=texture2D(map,vUv);if(t.a<.5||h(vPx)<vFade)discard;
  vec3 c=t.rgb*(day+vLit*.35)*vTint.rgb;if(vFade>0.&&h(vPx)<vFade+.12)c=vec3(2.2,1.6,.8);
  gl_FragColor=vec4(mix(c,vec3(1.6),vTint.a),1.);}`;
/** Тот же силуэт в карту сдвигов; закрытое другими отбрасывается по глубине кадра. */
const MOVE = `
uniform sampler2D map,dep;varying vec2 vUv;varying float vFade;varying vec2 vPx,vShift;
float h(vec2 p){return fract(sin(dot(floor(p),vec2(12.9,78.2)))*43758.5);}
void main(){if(texture2D(map,vUv).a<.5||h(vPx)<vFade||abs(texelFetch(dep,ivec2(gl_FragCoord.xy),0).r-gl_FragCoord.z)>1e-4)discard;
  gl_FragColor=vec4(vShift,gl_FragCoord.z,1.);}`;
const GHOST = `uniform sampler2D map;uniform vec3 ghost;varying vec2 vUv;varying float vFade;varying vec4 vTint;varying vec3 vLit;varying vec2 vPx;
void main(){/* через клетку: видно и врага, и то, за чем он */if(texture2D(map,vUv).a<.5||vFade>0.||mod(floor(gl_FragCoord.x)+floor(gl_FragCoord.y),2.)<.5)discard;gl_FragColor=vec4(ghost,1.);}`;
const SHADOW_V = `attribute vec3 iPos;attribute float iFrame;varying vec2 v;varying float f;
void main(){v=position.xy;f=fract(iFrame);gl_Position=projectionMatrix*viewMatrix*vec4(iPos+vec3(position.x*.36,.03,position.y*.36),1.);}`;
const SHADOW_F = `varying vec2 v;varying float f;void main(){if(dot(v,v)>1.||f>.4)discard;gl_FragColor=vec4(.02,.02,.06,.42);}`;
export class Foes {
  private map = new Map<number, Foe>();
  private list: Foe[] = [];
  private geo = new THREE.InstancedBufferGeometry();
  private disc = new THREE.InstancedBufferGeometry();
  private pos = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
  private frame = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1);
  private tint = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  private u;
  private lights: THREE.PointLight[] = [];
  constructor(private ctx: Ctx) {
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
      ghost: { value: new THREE.Color(0.3, 0.07, 0.11) },
    };
    const foot = meta.foot[1] / meta.size;
    for (const a of [this.pos, this.frame, this.tint]) a.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute([0, foot, 1].flatMap(y => [0, y, 0, 1, y, 0]), 3));
    this.geo.setIndex([0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4]);
    const ring: number[] = [];
    for (let i = 0; i < 10; i++) for (const a of [null, i + 1, i]) ring.push(...(a === null ? [0, 0, 0] : [Math.cos((a * Math.PI) / 5) * 1.1, Math.sin((a * Math.PI) / 5) * 1.1, 0]));
    this.disc.setAttribute('position', new THREE.Float32BufferAttribute(ring, 3));
    for (const g of [this.geo, this.disc]) {
      g.setAttribute('iPos', this.pos);
      g.setAttribute('iFrame', this.frame);
      g.setAttribute('iTint', this.tint);
      g.instanceCount = 0;
    }
    const add = (g: THREE.BufferGeometry, v: string, f: string, order: number, o: THREE.ShaderMaterialParameters, to = ctx.stage.scene) => {
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: v, fragmentShader: f, uniforms: this.u, toneMapped: false, ...o }));
      m.frustumCulled = false;
      m.renderOrder = order;
      to.add(m);
    };
    // силуэт проверяется против холмов и построек, поэтому рисуется до самих врагов
    add(this.disc, SHADOW_V, SHADOW_F, 1, { transparent: true, depthWrite: false });
    add(this.geo, VERT, GHOST, 2, { depthFunc: THREE.GreaterDepth, depthWrite: false, transparent: true });
    add(this.geo, VERT, BODY, 3, { transparent: true });
    add(this.geo, VERT, MOVE, 1, { depthTest: false, depthWrite: false, blending: THREE.NoBlending }, ctx.stage.movers);
    ctx.stage.scene.traverse(o => (o as THREE.PointLight).isPointLight && this.lights.push(o as THREE.PointLight));
  }
  clear() {
    this.map.clear();
    this.list.length = 0;
    for (const e of this.ctx.sim.state.enemies) this.add(e);
  }
  get(id: number) {
    return this.map.get(id) ?? null;
  }
  private add(e: Enemy) {
    const h = kindOf(e.kind).h,
      f: Foe = { id: e.id, kind: e.kind, x: e.x, y: 0, z: e.z, px: e.x, pz: e.z, nx: e.x, nz: e.z, dir: e.dir, face: sector(e.dir), walk: (e.id * 0.37) % 1, hit: -1, flash: 0, chill: 0, burn: 0, power: e.power, hp: 1, dead: -1, seen: true, act: e.act, layer: e.layer, h };
    this.map.set(e.id, f);
    this.list.push(f);
    return f;
  }
  /** После каждого шага правил: запомнить прежнее и новое место. */
  step() {
    for (const e of this.ctx.sim.state.enemies) {
      const f = this.map.get(e.id) ?? this.add(e);
      f.px = f.nx;
      f.pz = f.nz;
      f.nx = e.x;
      f.nz = e.z;
      f.act = e.act;
      f.layer = e.layer;
      f.chill = e.chill;
      f.burn = e.burn;
      f.hp = e.hp / e.maxHp;
      f.dir += turn(e.dir - f.dir) * 0.25;
    }
  }
  strike(id: number) {
    const f = this.map.get(id);
    if (f) f.hit = 0;
  }
  hurt(id: number) {
    const f = this.map.get(id);
    if (f) f.flash = Math.max(f.flash, 0.75);
  }
  die(id: number) {
    const f = this.map.get(id);
    if (f) f.dead = 0;
  }
  update(dt: number, game: number) {
    const { stage, sim, alpha } = this.ctx,
      calm = this.ctx.settings.calm;
    let n = 0,
      gone = false;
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
        // ноги идут ровно столько, сколько прошло тело
        if (f.act === 'walk') f.walk = (f.walk + Math.hypot(x - f.x, z - f.z) / STRIDE[f.kind]) % 1;
        f.x = x;
        f.z = z;
        f.y = damp(f.y, groundY(sim.level, x, z) + (f.layer === 'air' ? FLY_Y : 0), f.layer === 'air' ? 3 : 14, dt);
        if (Math.abs(turn(f.dir - Math.PI / 4 - (f.face * Math.PI) / 4)) > Math.PI / 8 + 0.14) f.face = sector(f.dir);
      }
      f.flash = Math.max(0, f.flash - dt * 6);
      if (f.hit >= 0 && (f.hit += game * 1.9) >= 1) f.hit = -1;
      // под землёй спрайта нет: бугор рисуют эффекты
      if (n >= MAX || (f.layer === 'under' && f.dead < 0) || !stage.sees(f.x, f.z, 1.5)) continue;
      const k = f.dead >= 0 ? WALK + HIT + Math.min(DIE - 1, Math.floor(f.dead * 18)) : f.hit >= 0 ? WALK + Math.min(HIT - 1, Math.floor(f.hit * HIT)) : Math.floor(f.walk * WALK) % WALK,
        fade = f.dead > 0.7 ? clamp((f.dead - 0.7) / (LIE - 0.7), 0.02, 0.97) : 0,
        cold = Math.min(1, f.chill * 2),
        hot = Math.min(1, f.burn * 2);
      this.pos.setXYZ(n, f.x, f.y, f.z);
      this.frame.setX(n, kindOf(f.kind).base + f.face * meta.cols + k + fade);
      this.tint.setXYZW(n, (1 - cold * 0.45) * (1 + hot * 0.5), 1 - cold * 0.1 - hot * 0.12, (1 + cold * 0.45) * (1 - hot * 0.35), f.flash * (calm ? 0.3 : 0.8));
      n++;
    }
    if (gone)
      this.list = this.list.filter(f => {
        if (f.dead <= LIE) return true;
        this.map.delete(f.id);
        return false;
      });
    this.geo.instanceCount = this.disc.instanceCount = n;
    for (const a of [this.pos, this.frame, this.tint]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * a.itemSize);
      a.needsUpdate = true;
    }
    this.u.res.value.set(stage.gw, stage.gh);
    stage.moving = n > 0;
    this.lights.forEach((l, i) => {
      if (i > 5) return;
      this.u.lp.value[i].copy(l.position);
      this.u.lc.value[i].set(l.color.r, l.color.g, l.color.b).multiplyScalar(l.intensity);
    });
  }
}
