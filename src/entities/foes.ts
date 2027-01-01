// Слой врагов: кто где стоит, в какой позе и в каком порядке рисуется. Спрайт стоит вертикально, привязан к сетке пикселей (sheet.ts).
// Толпа и вожаки — два листа, глубина у них общая: вожака закрывают те, кто ближе. Его лист рисуется, только пока он в кадре.
import * as THREE from 'three';
import meta from '../../assets/sprites/enemies.json';
import lords from '../../assets/sprites/bosses.json';
import type { Ctx } from '../core/types';
import type { Enemy, EnemyKind } from '../sim/schema';
import { PPU_Y, RELAY_TOP, TOWER_TOP } from '../core/layout';
import { clamp, damp, ease } from '../core/anim';
import { HABIT, Moves } from './moves';
import type { Roofs } from './roofs';
import { Crowd } from './loose';
import { POSTS, Shades, Sheet, type Common, type Meta } from './sheet';
const MAX = 420, // 250 живых и лежащие
  /** Вожаков разом: двое своих и лежащие. */
  LORDS = 24,
  /** Секунд лежит и рассыпается; с какой секунды рассыпается. У вожака всё медленнее. */
  LIE = 1.6,
  LIE_BIG = 2.6,
  CRUMBLE = 0.7,
  CRUMBLE_BIG = 1.5,
  /** Плавность на глаз: правила расталкивают толпу рывками, картинка догоняет их с этой скоростью, 1/с. */
  FOLLOW = 11,
  /** Больше стольких вспышек разом — каждая слабее: удар по толпе не выбеливает её. */
  BLINKS = 5,
  /** Не чаще раза в столько секунд: под частым огнём враг не горит белым. */
  AGAIN = 0.4,
  /** Радиус тени пехотинца, клетки. */
  SHADE = 0.4;
const kinds: Meta['kinds'] = meta.kinds;
/** Приметный цвет вида: кайма силуэта за преградой. */
const KIN: Record<string, string> = { infantry: '#a9cc5c', pack: '#e6d9ae', armor: '#e0505f', flyer: '#d8404c', digger: '#f0b03c', siege: '#d88a4a', leech: '#c8587a', shaman: '#ff62c0', warlord: '#ffc25a', brood: '#ffe6a8', wyrm: '#ffb45a', mole: '#f0cf90' };
const own = (n: number) => { const v = Math.sin(n * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };
const spot = new THREE.Vector3();
/** Кратчайший поворот. */
const turn = (d: number) => d - Math.round(d / (Math.PI * 2)) * Math.PI * 2;
const sector = (dir: number) => ((Math.round(dir / (Math.PI / 4) - 1) % 8) + 8) % 8;
interface Foe {
  id: number;
  /** Вожак со своим листом. */
  big: boolean;
  /** Насколько ближе к зрителю нарисован, клетки; меняется плавно, иначе толпа накрывает вожака рывком. */
  fore: number;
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
  /** Ярость и расколотые латы: есть ли по правилам и насколько видно, 0..1. */
  rage: boolean;
  fury: number;
  split: boolean;
  crack: number;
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
/** Насколько ближе к зрителю рисуется вожак, клетки по x и z: столько рядов толпы перед ним его не закрывают. */
const NEAR = 1.5;
export class Foes {
  private map = new Map<number, Foe>();
  private list: Foe[] = [];
  private many: Sheet;
  /** Лист вожаков; null — картинки нет, вожак показан пехотинцем. */
  private lords: Sheet | null;
  private shades: Shades;
  private u;
  private lights: THREE.PointLight[] = [];
  /** Показать можно там, где та же высота и нет воды, стены и башни. */
  private crowd = new Crowd((rx, rz, x, z) => this.roofs.same(rx, rz, x, z));
  constructor(
    private ctx: Ctx,
    private roofs: Roofs,
  ) {
    const v3 = () => Array.from({ length: 6 }, () => new THREE.Vector3());
    this.u = {
      dep: ctx.stage.depth,
      res: { value: new THREE.Vector2() },
      lp: { value: v3() },
      lc: { value: v3() },
      day: { value: new THREE.Color(1.05, 1.0, 1.0) },
      keep: { value: new THREE.Vector4() },
      posts: { value: Array.from({ length: POSTS }, () => new THREE.Vector4()) },
      many: { value: 0 },
    };
    const boss = ctx.assets.texture('bosses');
    this.shades = new Shades(ctx, MAX + LORDS);
    this.many = new Sheet(ctx, meta, ctx.assets.texture('enemies'), this.u as Common, MAX, KIN);
    // силуэт вожака за преградой главнее толпы: рисуется первым
    this.lords = boss ? new Sheet(ctx, lords as Meta, boss, this.u as Common, LORDS, KIN, 0.1, 0.42) : null;
    this.lights.push(...(ctx.flashes.lights ?? []));
  }
  /** Лист и вид спрайта: пока нет своего — пехотинец. */
  private look(k: EnemyKind) {
    const big = this.lords && (this.lords.meta.kinds[k] ?? null);
    return big ?? kinds[k] ?? kinds.infantry;
  }
  clear() {
    this.map.clear();
    this.list.length = 0;
    for (const e of this.ctx.sim.state.enemies) this.add(e, false);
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
  /** fresh — появился сейчас, а не из сохранения. */
  private add(e: Enemy, fresh: boolean) {
    const h = this.look(e.kind).h,
      big = !!this.lords?.meta.kinds[e.kind],
      m = new Moves(e.kind, e.id, e.layer, this.roofs, big ? (this.lords!.meta.cast ?? 0) : 0),
      f: Foe = { id: e.id, big, fore: 0, rage: e.rage > 0, fury: +(e.rage > 0), split: e.crack > 0, crack: +(e.crack > 0), kind: e.kind, x: e.x, y: 0, z: e.z, px: e.x, pz: e.z, nx: e.x, nz: e.z, dir: e.dir, face: sector(e.dir), walk: (e.id * 0.37) % 1, m, flash: 0, chill: 0, burn: 0, power: e.power, hp: 1, dead: -1, seen: true, act: e.act, h, layer: e.layer, rx: e.x, rz: e.z, ox: (own(e.id) - 0.5) * 0.5, oz: (own(e.id * 3) - 0.5) * 0.5, vx: 0, vz: 0, still: false, busy: false, tx: 0, tz: 0, far: -1, way: 0, room: 0.7 + 0.65 * own(e.id * 11), near: 0, over: 0, rest: 0, tell: 0, lone: false, long: 0, tone: 0.84 + 0.26 * own(e.id * 5) };
    m.settle(e);
    if (big) f.ox = f.oz = 0;
    if (fresh && e.born) {
      // родился: лезет из земли у самых ног матери, дальше строй разведёт
      m.sink = 1;
      const mum = this.ctx.sim.state.enemies.find(q => q.kind === 'brood' && Math.hypot(q.x - e.x, q.z - e.z) < 1.6);
      f.ox = mum ? (mum.x - e.x) * 0.3 : 0;
      f.oz = mum ? (mum.z - e.z) * 0.3 : 0;
      f.x = f.px = f.nx = e.x + f.ox;
      f.z = f.pz = f.nz = e.z + f.oz;
    }
    f.y = m.y;
    this.aim(f, e);
    this.map.set(e.id, f);
    this.list.push(f);
    return f;
  }
  /** Стоит ли и до кого должен доставать: строй не уводит бьющего от его цели. */
  private aim(f: Foe, e: Enemy) {
    f.still = e.act !== 'walk' || e.down > 0;
    f.busy = e.act === 'cast' || f.m.hit >= 0 || f.m.drink > 0.5 || e.down > 0;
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
      const f = this.map.get(e.id) ?? this.add(e, true);
      f.layer = e.layer;
      if (e.act === 'walk') f.way += Math.hypot(e.x - f.rx, e.z - f.rz);
      f.rx = e.x;
      f.rz = e.z;
      this.aim(f, e);
      f.act = e.act;
      f.m.take(e);
      f.chill = e.chill;
      f.burn = e.burn;
      f.rage = e.rage > 0;
      f.split = e.crack > 0;
      f.hp = e.hp / e.maxHp;
      // бьющий смотрит на цель с того места, где показан
      // трубит и воет вполоборота к зрителю: рог и задранную морду видно
      const show = e.act === 'cast' && (e.kind === 'warlord' || e.kind === 'brood'),
        to = show ? (Math.abs(turn(f.dir)) < Math.abs(turn(f.dir - Math.PI / 2)) ? 0 : Math.PI / 2) : f.far >= 0 ? Math.atan2(f.tx - f.nx, f.tz - f.nz) : e.dir;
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
      put = (to: THREE.Vector4, x: number, z: number, h: number, y = this.roofs.ground(x, z)) => {
        spot.set(x, y, z).project(stage.camera);
        to.set((spot.x * 0.5 + 0.5) * stage.gw, (spot.y * 0.5 + 0.5) * stage.gh, h * PPU_Y, x + z);
      },
      c = this.ctx.entities.castle();
    put(keep.value, c.x, c.z, 4.7, c.y);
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
    let gone = false,
      blinks = 0;
    const { many, lords, shades } = this;
    many.n = shades.n = 0;
    if (lords) lords.n = 0;
    // от ближних к дальним (см. GHOST в sheet.ts); между кадрами порядок почти тот же, вставками выходит за один проход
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
        if (f.dead > (f.big ? LIE_BIG : LIE)) {
          gone = true;
          continue;
        }
      } else {
        const x = damp(f.x, f.px + (f.nx - f.px) * alpha, FOLLOW, game),
          z = damp(f.z, f.pz + (f.nz - f.pz) * alpha, FOLLOW, game);
        // ноги идут ровно столько, сколько прошло тело; крылья машут и на месте
        if (f.m.air) f.walk = (f.walk + game * f.m.flaps()) % 1;
        else if (f.m.hit < 0 && f.m.cast < 0 && f.m.down <= 0) f.walk = (f.walk + Math.hypot(x - f.x, z - f.z) / HABIT[f.kind].stride) % 1;
        f.x = x;
        f.z = z;
        if (Math.abs(turn(f.dir - Math.PI / 4 - (f.face * Math.PI) / 4)) > Math.PI / 8 + 0.14) f.face = sector(f.dir);
      }
      f.flash = Math.max(0, f.flash - dt * 5);
      f.rest = Math.max(0, f.rest - dt);
      const calmed = f.dead >= 0 || f.layer === 'under';
      f.fury = damp(f.fury, f.rage && !calmed ? 1 : 0, 6, game);
      f.crack = damp(f.crack, f.split ? 1 : 0, f.split ? 14 : 3, game);
      const m = f.m;
      m.update(game, f.x, f.z, f.dir, f.act === 'walk', f.dead >= 0);
      // рассвирепевший идёт вприпрыжку
      f.y = m.y + m.bob(f.walk) + (f.fury > 0.02 && !m.air && !f.big && m.hit < 0 ? f.fury * 0.09 * Math.abs(Math.sin(f.walk * Math.PI * 2)) : 0);
      const to = f.big ? lords! : many;
      // под землёй спрайта нет: бугор рисуют эффекты
      if (to.n >= to.max || m.sink >= 1 || !stage.sees(f.x, f.z, f.big ? 2.5 : 1.5)) continue;
      const k = m.pose(f.walk, f.dead),
        rot = f.big ? CRUMBLE_BIG : CRUMBLE,
        fade = f.dead > rot ? clamp((f.dead - rot) / ((f.big ? LIE_BIG : LIE) - rot), 0.02, 0.97) : 0,
        tame = f.big ? 0.65 : 1, // вожак и в огне остаётся собой
        cold = Math.min(1, f.chill * 2) * tame,
        hot = Math.min(1, f.burn * 2) * tame;
      const up = Math.max(0, f.y - m.ground),
        // тень летуна гуще прочих: по ней видно, что он в воздухе и над каким местом
        wide = m.air ? 1 - 0.1 * Math.cos(f.walk * Math.PI * 2) : 1,
        dark = fade > 0.4 ? 0 : (m.air ? Math.max(0.45, 0.95 / (1 + up * 0.18)) : 0.68 / (1 + up)) * (1 - m.sink) * (m.ground > this.roofs.ground(m.shx, m.shz) + 0.1 ? 0.55 : 1); // на крыше замка бледнее: край круга висит над стеной
      shades.put(m.shx, m.ground, m.shz, SHADE * HABIT[f.kind].shade * wide, dark, m.air);
      to.put(
        f.x + Math.sin(f.dir) * m.push,
        f.y,
        f.z + Math.cos(f.dir) * m.push,
        this.look(f.kind).base + f.face * to.meta.cols + k + fade,
        f.big ? 0.94 : f.tone,
        cold,
        hot,
        f.flash * blink * (f.big ? 0.6 : 1),
        m.sink > 0 ? Math.round(ease.in(m.sink) * f.h * PPU_Y) : 0,
        m.glow,
        f.big ? Math.round((f.fore = damp(f.fore, this.roofs.room(f.x, f.z, NEAR), 5, dt)) * 10) : clamp((f.over - 2.5) / 3, 0, 0.98),
        f.fury * (0.8 + 0.2 * Math.sin(f.walk * Math.PI * 4)),
        f.crack,
      );
    }
    if (gone)
      this.list = this.list.filter(f => {
        if (f.dead <= (f.big ? LIE_BIG : LIE)) return true;
        this.map.delete(f.id);
        return false;
      });
    many.flush();
    lords?.flush();
    shades.flush();
    this.u.res.value.set(stage.gw, stage.gh);
    this.frames();
    stage.moving = many.n + (lords?.n ?? 0) > 0;
    this.lights.forEach((l, i) => {
      if (i > 5) return;
      this.u.lp.value[i].copy(l.position);
      this.u.lc.value[i].set(l.color.r, l.color.g, l.color.b).multiplyScalar(l.intensity);
    });
  }
}
