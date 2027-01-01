// Следы особых врагов. Землекоп — foes-dig.ts, осадный — foes-lob.ts, гибель — foes-death.ts; здесь пожиратель на луче и щит шамана.
// Всё, что длится, читается из State: верно на паузе и после загрузки. События дают только всплески.
import * as THREE from 'three';
import type { Ctx } from '../core/types';
import type { Enemy, SimEvent, State } from '../sim/schema';
import type { Beams } from './beams';
import { MANA, MANA_HOT, WARD, type RGB } from './colors';
import { RING, type Decals } from './decals';
import { BossFx } from './bosses';
import { Combos } from './combos';
import { Cover } from './foes-cover';
import { Digs } from './foes-dig';
import { Lobs } from './foes-lob';
import type { Clocks, Later } from './pool';
import type { Ribbons } from './ribbons';
import { DRAIN, TETHER, WARD as SHELL } from './spots-foes';
import { SHARD, SPARKLE, type Sprites } from './sprites';
/** Доля здоровья в целом щите: SHAMAN.part в правилах. */
const PART = 0.45,
  /** Щитов в кадре и врагов, у которых щит только что приняли удар. */
  SHELLS = 170,
  HITS = 48,
  /** Пожирателей на лучах; секунд поток держится, если правила на миг отпустили луч (он почти выпит). */
  SIPS = 24,
  HANG = 0.4,
  /** Раструб пожирателя: вверх и вперёд; кольцо посоха: вверх и вправо от оси (docs/MODELS.md). */
  MOUTH = 1.45,
  REACH = 0.4,
  STAFF = 1.45,
  HAND = 0.45,
  /** Розовое на половине толпы не ярче единицы. */
  PALE: RGB = [WARD[0] * 0.8, WARD[1] * 0.8, WARD[2] * 0.8];
const DIMMER: RGB = [WARD[0] * 0.5, WARD[1] * 0.5, WARD[2] * 0.5];
type Spot = { x: number; y: number; z: number; h: number };
export class FoeFx {
  private cover: Cover;
  private digs: Digs;
  private lobs: Lobs;
  private bosses: BossFx;
  private combos: Combos;
  private tip = new THREE.Vector3();
  private hitId = new Int32Array(HITS).fill(-1);
  private hitT = new Float32Array(HITS);
  private hitN = 0;
  private sipId = new Int32Array(SIPS).fill(-1);
  private sipT = new Float32Array(SIPS);
  private sips = Array.from({ length: SIPS }, () => new THREE.Vector3());
  private broke = 0;
  /** Большая толпа: щит в покое — одна скоба над головой, а не углы вокруг каждого. */
  private dense = false;
  constructor(
    private ctx: Ctx,
    private sp: Sprites,
    lines: Ribbons,
    private spots: Decals,
    later: Later,
    clock: Clocks,
    private rnd: () => number,
    private rich: number,
    private beams?: Beams,
  ) {
    this.cover = new Cover(ctx);
    this.digs = new Digs(ctx, sp, spots, this.cover, rnd, rich);
    this.lobs = new Lobs(ctx, sp, lines, spots, this.cover, rnd, rich);
    this.bosses = new BossFx(ctx, sp, spots, later, clock, this.cover, rnd, rich);
    this.combos = new Combos(ctx, sp, later, clock, rnd, rich);
  }
  reset() {
    this.cover.build();
    this.digs.reset();
    this.lobs.reset();
    this.combos.reset();
    this.hitId.fill(-1);
    this.sipId.fill(-1);
  }
  on(e: SimEvent) {
    if (e.e === 'trick') this.bosses.on(e);
    else if (e.e === 'combo') this.combos.show(e);
    else if (e.e === 'surface') this.digs.surface(e);
    else if (e.e === 'burrow') this.digs.burrow(e);
    else if (e.e === 'blocked') this.lobs.block(e);
    else if (e.e === 'built' || e.e === 'gone' || e.e === 'rise') this.cover.build();
    else if (e.e === 'ward') this.ward(e.enemy, e.broken);
    else if (e.e === 'shield') this.shield(e.enemy, e.hits);
    else if (e.e === 'drink') this.sipId.includes(e.enemy) || this.gulp(e.enemy, 6);
    else if (e.e === 'sated') {
      const i = this.sipId.indexOf(e.enemy);
      if (i >= 0) this.sipId[i] = -1;
      this.gulp(e.enemy, 16);
    }
  }
  /** Щит на миг виден целиком: закрыли или ударили. */
  private lit(id: number, t: number) {
    let i = this.hitId.indexOf(id);
    if (i < 0) i = this.hitN = (this.hitN + 1) % HITS;
    this.hitId[i] = id;
    this.hitT[i] = t;
  }
  /** Щит принял удар: светлеет; лопнул — грани разлетаются. */
  private ward(id: number, broken: boolean) {
    if (!broken) return this.lit(id, 0.12);
    const f = this.ctx.entities.enemy(id);
    if (!f || !this.ctx.stage.sees(f.x, f.z, 1) || this.broke > 8) return;
    this.broke++;
    const { sp, rnd } = this,
      n = Math.ceil(10 * this.rich);
    sp.floor = f.y;
    sp.brush(SHARD, WARD, 0.5, 7, 4, 7, 1.2);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + rnd() * 0.5,
        s = Math.sin(a),
        c = Math.cos(a);
      sp.put(f.x + s * 0.35, f.y + f.h * (0.2 + 0.8 * rnd()), f.z + c * 0.35, s * 2.4, 0.8 + rnd() * 1.4, c * 2.4, 0, 0, 0.7 + rnd() * 0.5);
    }
    this.spots.put(RING, f.x, f.y, f.z, 0.3, 0.85, PALE, 0.28);
  }
  /** Шаман вскинул посох: нить к каждому закрытому. */
  private shield(id: number, hits: readonly number[]) {
    const m = this.ctx.entities.enemy(id);
    if (!m || !this.ctx.stage.sees(m.x, m.z, 3)) return;
    let dir = 0;
    for (const e of this.ctx.sim.state.enemies) if (e.id === id) dir = e.dir;
    const x = m.x - Math.cos(dir) * HAND,
      z = m.z + Math.sin(dir) * HAND;
    for (const h of hits) {
      const f = this.ctx.entities.enemy(h);
      this.lit(h, 0.6);
      if (f) this.spots.tie(TETHER, x, m.y + STAFF, z, f.x, f.y + f.h * 0.6, f.z, WARD, 0.6);
    }
    this.spots.put(RING, m.x, m.y, m.z, 0.9, 2.2, DIMMER, 0.45);
    this.sp.floor = m.y;
    this.sp.brush(SPARKLE, WARD, 0.6, 3, 1, -1, 2);
    for (let i = Math.ceil(9 * this.rich); i > 0; i--) this.sp.put(x, m.y + STAFF, z, (this.rnd() - 0.5) * 3, this.rnd() * 2, (this.rnd() - 0.5) * 3);
  }
  /** Присосался или насытился. */
  private gulp(id: number, n: number) {
    const f = this.ctx.entities.enemy(id);
    if (!f || !this.ctx.stage.sees(f.x, f.z, 1)) return;
    this.sp.floor = f.y;
    this.sp.brush(SPARKLE, n > 9 ? MANA_HOT : MANA, 0.6, 3, 1, 4, 1.5);
    for (let i = Math.ceil(n * this.rich); i > 0; i--) this.sp.put(f.x, f.y + f.h * 0.8, f.z, (this.rnd() - 0.5) * 3, 1 + this.rnd() * 2, (this.rnd() - 0.5) * 3);
    if (n > 9) this.spots.put(RING, f.x, f.y, f.z, 0.2, 0.9, MANA, 0.4);
  }
  update(_dt: number, game: number, s: State) {
    this.broke = 0;
    this.digs.update(game, s);
    this.lobs.update(game, s);
    this.bosses.update(game, s);
    for (let i = 0; i < HITS; i++) if (this.hitId[i] >= 0 && (this.hitT[i] -= game) <= 0) this.hitId[i] = -1;
    for (let i = 0; i < SIPS; i++) if (this.sipId[i] >= 0 && (this.sipT[i] -= game) <= 0) this.sipId[i] = -1;
    let shells = 0;
    this.dense = s.enemies.length > 60;
    for (const e of s.enemies) {
      const drinks = e.kind === 'leech' && (e.prey === 'beam' || this.sipId.includes(e.id));
      if ((!drinks && e.ward <= 0) || e.layer === 'under' || e.hp <= 0) continue;
      const f = this.ctx.entities.enemy(e.id);
      if (!f || !this.ctx.stage.sees(f.x, f.z, 1.5)) continue;
      if (drinks) this.drain(e, f);
      if (e.ward > 0 && shells < SHELLS) {
        shells++;
        this.shell(e, f);
      }
    }
  }
  private drain(e: Enemy, f: Spot) {
    let i = this.sipId.indexOf(e.id);
    if (e.prey === 'beam' && this.beams?.tap(e, this.tip)) {
      if (i < 0) i = this.sipId.indexOf(-1);
      if (i < 0) return;
      this.sipId[i] = e.id;
      this.sipT[i] = HANG;
      this.sips[i].copy(this.tip);
    }
    if (i < 0) return;
    const p = this.sips[i];
    this.spots.strip(DRAIN, p.x, p.y, p.z, f.x + Math.sin(e.dir) * REACH, f.y + MOUTH, f.z + Math.cos(e.dir) * REACH, MANA);
  }
  private shell(e: Enemy, f: Spot) {
    const h = Math.round(f.h * 26) + 9,
      wide = e.kind === 'flyer' ? 1.15 : e.kind === 'siege' ? 1.1 : e.kind === 'pack' ? 1 : 0.8,
      k = this.hitId.indexOf(e.id) < 0 ? Math.min(1, e.ward / (e.maxHp * PART)) * (this.dense ? -1 : 1) : 2;
    this.spots.hold(SHELL, f.x, f.y, f.z, Math.round((h * wide) / 2) * 2, h, PALE, k);
  }
}
