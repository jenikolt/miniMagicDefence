// Приёмы вожаков. Замах и молчание башни читаются из State (Enemy.mark, omen; Tower.numb): верны на паузе и после загрузки.
// Удар и срыв — всплески по событию trick.
import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { STEP, type BossKind, type Enemy, type SimEvent, type State } from '../sim/schema';
import { isBoss } from '../sim/bosses';
import { TRICK, own } from '../sim/numbers';
import { groundY } from '../core/layout';
import { clamp } from '../core/anim';
import { CLAY, CLAY_DARK, DUST, HOWLING, LIGHT_OF, MANA, MANA_HOT, RAGE, SMOKE, STONE_DARK, THROAT, type RGB } from './colors';
import { RING, type Decals } from './decals';
import type { Cover } from './foes-cover';
import { SOIL } from './foes-dig';
import type { Clocks, Later } from './pool';
import { BLARE, HOLLOW, HOWL, OMEN, THREAT } from './spots-boss';
import { DRAIN } from './spots-foes';
import { CLOD, CRUMB, SHARD, SMOKE as PUFF, SPARKLE, STAR, STONE, type Sprites } from './sprites';
import { ORBIT, PLATE } from './sprites-paths';
import { steps } from './spots-magic';
type Trick = Extract<SimEvent, { e: 'trick' }>;
type Spot = readonly [up: number, ahead: number, left: number];
const WAY: Record<BossKind, number> = { warlord: 0, brood: 1, wyrm: 2, mole: 3 },
  WARN: RGB = [1.3, 0.42, 0.13],
  // точки на рисунке: вверх, вперёд, влево от середины, клеток (docs/MODELS.md, «Вожаки»); в замахе и в миг удара
  JAW: Spot = [1.5, 0.85, 0],
  // по рисунку вперёд 1.3, но сразу после вдоха Змей отворачивает, а струя ещё течёт
  JAW_HIT: Spot = [1.25, 0.95, 0],
  HORN: Spot = [1.85, 0.75, 0.3],
  HORN_HIT: Spot = [2.1, 0.12, 0.3],
  /** Клеток от середины башни до края ямы. */
  PITR = 1.12;
export class BossFx {
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  constructor(
    private ctx: Ctx,
    private sp: Sprites,
    private spots: Decals,
    private later: Later,
    private clock: Clocks,
    private cover: Cover,
    private rnd: () => number,
    private rich: number,
  ) {}
  on(e: Trick) {
    if (!this.ctx.stage.sees(e.at.x, e.at.z, e.r + 3)) return;
    if (e.stage === 'broken') this.broken(e);
    else if (e.stage === 'strike') {
      if (e.kind === 'warlord') this.horn(e);
      else if (e.kind === 'brood') this.litter(e);
      else if (e.kind === 'wyrm') this.gulp(e);
      else this.cave(e);
    }
  }
  private light(x: number, y: number, z: number, kind: keyof typeof LIGHT_OF, power: number, life: number) {
    this.later.add(this.clock.game, x, y, z, LIGHT_OF[kind], power, life, 0);
  }
  /** Точка на фигуре; куда смотрит — из State. */
  private at(id: number, [up, ahead, left]: Spot, out: THREE.Vector3) {
    const f = this.ctx.entities.enemy(id);
    let dir = 0;
    for (const q of this.ctx.sim.state.enemies) if (q.id === id) dir = q.dir;
    const s = Math.sin(dir),
      c = Math.cos(dir);
    return f ? out.set(f.x + s * ahead + c * left, f.y + up, f.z + c * ahead - s * left) : null;
  }
  update(game: number, s: State) {
    for (const e of s.enemies) if (e.omen > 0 && e.mark && isBoss(e.kind)) this.omen(e, game);
    for (const t of s.towers) {
      if (t.numb <= 0) continue;
      const x = t.cell.x + 0.5,
        z = t.cell.z + 0.5;
      if (!this.ctx.stage.sees(x, z, 1.5)) continue;
      const left = clamp((t.numb - this.ctx.alpha * STEP) / TRICK.mole.left, 0, 1);
      // последнюю секунду яма затягивается; на узком холме её край ложится и ступенью ниже
      steps(this.ctx.sim.level, x, z, PITR + 0.35, h => this.spots.hold(HOLLOW, x, h, z, PITR, left, CLAY));
      if (this.rnd() < game * 3 * this.rich) {
        const a = this.rnd() * 6.283;
        this.sp.floor = groundY(this.ctx.sim.level, x, z) - 0.3;
        this.sp.brush(CRUMB, CLAY, 0.5, 3, 2, 8);
        this.sp.put(x + Math.sin(a) * PITR * 0.75, this.sp.floor + 0.5, z + Math.cos(a) * PITR * 0.75, -Math.sin(a), 0.8, -Math.cos(a));
      }
    }
  }
  /** Замах: обод-часы на месте удара; если удар придётся не по самому вожаку — стрелки от него к жертве. */
  private omen(e: Enemy, game: number) {
    const m = e.mark!,
      kind = e.kind as BossKind,
      { sp, spots, rnd } = this,
      { level } = this.ctx.sim,
      t = clamp(1 - (e.omen - this.ctx.alpha * STEP) / TRICK[kind].omen, 0, 1),
      far = kind === 'wyrm' || kind === 'mole',
      // у башни обод чуть шире круга: иначе его закрывает сама башня
      r = far ? Math.max(1.05, m.r) : m.r;
    if (!this.ctx.stage.sees(m.x, m.z, r + 1) && !this.ctx.stage.sees(e.x, e.z, 1)) return;
    const y = groundY(level, m.x, m.z),
      seed = WAY[kind] + own(e.id) / 6.2832;
    steps(level, m.x, m.z, r, h => spots.hold(OMEN, m.x, h, m.z, r, t, WARN, seed));
    // поверх толпы — тонкий обод: круг виден и там, где землю закрыли ноги
    if (!far || this.cover.hides(m.x, y + 0.4, m.z)) spots.hold(OMEN, m.x, y, m.z, r, t, WARN, seed, true);
    const f = this.ctx.entities.enemy(e.id);
    if (!f) return;
    if (kind === 'wyrm') {
      const p = this.at(e.id, JAW, this.a);
      if (!p) return;
      // вдох: от башни к пасти тянет воздух и первые капли маны
      spots.strip(THREAT, m.x, y + 1.7, m.z, p.x, p.y, p.z, [0.84, 0.76, 0.5]);
      if (rnd() < game * (10 + 26 * t) * this.rich) {
        sp.floor = -9;
        sp.brush(SPARKLE, rnd() < 0.5 * t ? MANA : THROAT, 0.35, 3, 1);
        const q = 0.4 + 0.9 * rnd(),
          k = (rnd() - 0.5) * 1.6;
        sp.put(p.x + (m.x - p.x) * 0.3 * q - k * 0.4, p.y + (rnd() - 0.4) * 0.9, p.z + (m.z - p.z) * 0.3 * q + k * 0.4, (-(m.x - p.x) * 0.3 * q + k * 0.4) / 0.35, 0, (-(m.z - p.z) * 0.3 * q - k * 0.4) / 0.35);
      }
    } else if (kind === 'mole') {
      spots.strip(THREAT, f.x, groundY(level, f.x, f.z) + 0.25, f.z, m.x, y + 0.2, m.z, [0.84, 0.46, 0.16]);
      if (rnd() < game * (6 + 22 * t) * this.rich) {
        const a = rnd() * 6.283,
          q = r * (0.5 + 0.5 * rnd());
        sp.floor = y;
        sp.brush(CLOD, rnd() < 0.5 ? CLAY : CLAY_DARK, 0.45, 5, 3, 12, 0, false, false);
        sp.put(m.x + Math.sin(a) * q, y + 0.05, m.z + Math.cos(a) * q, 0, 1.4 + 1.6 * t, 0);
      }
    } else if (kind === 'warlord') {
      // вдыхает в рог: искры стягиваются к голове
      if (rnd() < game * (8 + 22 * t) * this.rich) {
        const a = rnd() * 6.283,
          q = 1.1 + rnd() * 0.6,
          p = this.at(e.id, HORN, this.a)!;
        sp.floor = -9;
        sp.brush(SPARKLE, RAGE, 0.4, 2, 1);
        sp.put(p.x + Math.sin(a) * q, p.y + (rnd() - 0.5) * 0.6, p.z + Math.cos(a) * q, (-Math.sin(a) * q) / 0.4, 0, (-Math.cos(a) * q) / 0.4);
      }
    } else if (rnd() < game * (5 + 14 * t) * this.rich) {
      const a = (Math.floor(rnd() * 5) / 5) * 6.283 + own(e.id);
      sp.floor = y;
      sp.brush(PUFF, HOWLING, 0.6, 5, 10, -1, 1, false, false);
      sp.put(m.x + Math.cos(a) * 0.9, y + 0.15, m.z + Math.sin(a) * 0.9, 0, 0.5, 0);
    }
  }
  /** Рог: три толстые волны до края круга, над каждым рассвирепевшим вскидывается красная искра. */
  private horn(e: Trick) {
    const { sp, rnd, spots } = this,
      { x, z } = e.at,
      { level } = this.ctx.sim,
      y = groundY(level, x, z),
      f = this.at(e.enemy, HORN_HIT, this.a);
    steps(level, x, z, e.r, h => spots.put(BLARE, x, h, z, e.r, e.r, RAGE, 1));
    spots.put(BLARE, x, y, z, e.r, e.r, RAGE, 1, 0, false, 0, true);
    if (f) {
      sp.floor = -9;
      sp.brush(STAR, [1.7, 0.9, 0.35], 0.22, this.ctx.settings.calm ? 21 : 35, 13);
      sp.put(f.x, f.y, f.z, 0, 0, 0);
      this.light(f.x, f.y + 0.2, f.z, 'flame', 1.6, 0.5);
    }
    let left = Math.ceil(46 * this.rich);
    for (const id of e.hits) {
      if (left-- <= 0) break;
      const q = this.ctx.entities.enemy(id);
      if (!q) continue;
      const d = 0.05 + (Math.hypot(q.x - x, q.z - z) / e.r) * 0.45;
      sp.floor = -9;
      sp.brush(SPARKLE, RAGE, 0.5, 3, 2, 2);
      for (let j = -1; j < 2; j += 2) sp.put(q.x + j * 0.12, q.y + q.h + 0.05, q.z - j * 0.12, j * 0.7, 1.7, -j * 0.7, d);
    }
    sp.brush(PUFF, DUST, 0.7, 7, 15, -0.5, 2.5);
    for (let i = Math.ceil(18 * this.rich); i > 0; i--) {
      const a = (i / 18) * 6.283 + rnd() * 0.4;
      sp.floor = y;
      sp.put(x + Math.sin(a) * 0.7, y + 0.15, z + Math.cos(a) * 0.7, Math.sin(a) * 7, 0.5, Math.cos(a) * 7, 0.02 + rnd() * 0.06);
    }
    this.ctx.stage.shake(0.3);
  }
  /** Вой: бледные круги, и пять коконов лопаются там, где встали звери. */
  private litter(e: Trick) {
    const { sp, rnd, spots } = this,
      { x, z } = e.at,
      { level, state } = this.ctx.sim,
      y = groundY(level, x, z);
    steps(level, x, z, 3.4, h => spots.put(HOWL, x, h, z, 3.4, 3.4, HOWLING, 0.9));
    spots.put(HOWL, x, y, z, 3.4, 3.4, HOWLING, 0.9, 0, false, 0, true);
    for (const id of e.hits) {
      const f = this.ctx.entities.enemy(id);
      let px = 0,
        pz = 0;
      if (f) {
        px = f.x;
        pz = f.z;
      } else for (const q of state.enemies) if (q.id === id) [px, pz] = [q.x, q.z];
      if (!px) continue;
      const g = groundY(level, px, pz);
      sp.floor = g;
      spots.put(RING, px, g, pz, 0.25, 0.75, HOWLING, 0.4);
      for (let j = Math.ceil(9 * this.rich); j > 0; j--) {
        const a = j * 0.7 + rnd() * 0.4,
          v = 1.4 + rnd() * 1.4;
        sp.brush(SHARD, j % 3 ? HOWLING : [0.32, 0.2, 0.18], 0.65, 9, 5, 9);
        sp.put(px, g + 0.35, pz, Math.sin(a) * v, 1.8 + rnd() * 1.8, Math.cos(a) * v);
      }
      sp.brush(PUFF, [0.36, 0.3, 0.28], 0.6, 8, 16, -0.5, 2);
      for (let j = 0; j < 2; j++) sp.put(px, g + 0.2, pz, (rnd() - 0.5) * 2, 0.6, (rnd() - 0.5) * 2);
    }
    this.light(x, y + 1.5, z, 'ray', 0.8, 0.5);
    this.ctx.stage.shake(0.14);
  }
  /** Вдох Змея: мана срывается с башни и с её лучей и тяжёлыми каплями летит в пасть; вокруг башни кольцо схлопывается. */
  private gulp(e: Trick) {
    const { sp, rnd, spots, a, b } = this,
      { x, z } = e.at,
      y = groundY(this.ctx.sim.level, x, z);
    if (!this.at(e.enemy, JAW_HIT, b)) return;
    for (const id of e.hits) {
      const m = this.ctx.entities.muzzle(id);
      if (!m) continue;
      a.copy(m);
      const dx = b.x - a.x,
        dy = b.y - a.y,
        dz = b.z - a.z,
        T = 0.5;
      spots.tie(DRAIN, a.x, a.y, a.z, b.x, b.y, b.z, MANA, 0.85);
      sp.floor = -9;
      for (let i = Math.ceil(26 * this.rich); i > 0; i--) {
        sp.brush(SPARKLE, i % 3 ? MANA_HOT : MANA, T, i % 3 ? 4 : 3, 2);
        const k = (rnd() - 0.5) * 0.5;
        sp.put(a.x + k, a.y + (rnd() - 0.5) * 0.5, a.z - k, (dx - k) / T, dy / T, (dz + k) / T, rnd() * 0.45);
      }
      // луч втягивается следом: капли бегут по нему к башне и дальше
      for (const c of this.ctx.sim.state.crystals) {
        const q = c.tower === id && c.turning > 0 ? this.ctx.entities.crystal(c.id) : null;
        if (!q || c.via.length) continue;
        const n = Math.ceil(12 * this.rich);
        sp.brush(SPARKLE, MANA, 0.45, 3, 1);
        for (let i = 0; i < n; i++) {
          const k = i / n;
          sp.put(q.x + (a.x - q.x) * k, q.y + (a.y - q.y) * k, q.z + (a.z - q.z) * k, ((a.x - q.x) * (1 - k)) / 0.45, ((a.y - q.y) * (1 - k)) / 0.45, ((a.z - q.z) * (1 - k)) / 0.45);
        }
      }
      sp.brush(PUFF, SMOKE, 1, 7, 15, -1, 1, false, false);
      for (let i = 0; i < 3; i++) sp.put(a.x, a.y - 0.1, a.z, (rnd() - 0.5) * 0.7, 0.5, (rnd() - 0.5) * 0.7, 0.35 + i * 0.1);
    }
    spots.put(RING, x, y, z, 1.7, 0.45, MANA, 0.45);
    sp.floor = -9;
    sp.brush(STAR, [1.5, 1.35, 0.9], 0.4, 17, 27);
    sp.put(b.x, b.y, b.z, 0, 0, 0, 0.45);
    this.light(b.x, b.y, b.z, 'mana', 1.4, 0.7);
  }
  /** Подкоп: земля ухает вниз, края подпрыгивают, пыль встаёт кольцом. Яму дальше держит numb. */
  private cave(e: Trick) {
    const { sp, rnd } = this,
      { x, z } = e.at,
      { level } = this.ctx.sim,
      y = groundY(level, x, z),
      ground = level.layers.ground[Math.floor(z) * level.size + Math.floor(x)],
      soil = SOIL[ground] ?? SOIL[0];
    sp.floor = y - 0.5;
    for (let i = Math.ceil(24 * this.rich); i > 0; i--) {
      const a = i * 2.4,
        s = Math.sin(a),
        c = Math.cos(a),
        big = i % 4 === 0;
      sp.brush(big ? PLATE : STONE, big ? soil : i % 2 ? CLAY : STONE_DARK, 0.85, big ? 13 : 8, 6, 11, 0, false, !big);
      sp.put(x + s * 0.85, y + 0.1, z + c * 0.85, s * (0.8 + rnd()), 2.6 + rnd() * 2.4, c * (0.8 + rnd()));
    }
    sp.floor = y;
    sp.brush(PUFF, DUST, 1.1, 10, 21, -0.5, 2.2);
    for (let i = Math.ceil(16 * this.rich); i > 0; i--) {
      const a = (i / 16) * 6.283 + rnd() * 0.3;
      sp.put(x + Math.sin(a) * 0.9, y + 0.15, z + Math.cos(a) * 0.9, Math.sin(a) * 2.6, 0.5, Math.cos(a) * 2.6, rnd() * 0.08);
    }
    // несколько клубов поверх: удар видно и в толпе
    sp.brush(PUFF, [0.2, 0.17, 0.15], 0.7, 9, 17, -0.8, 2, false, false);
    for (let i = 0; i < 4; i++) sp.put(x + (rnd() - 0.5) * 1.4, y + 0.5, z + (rnd() - 0.5) * 1.4, 0, 0.9, 0, i * 0.04);
    this.spots.put(RING, x, y, z, 0.9, 2, WARN, 0.4);
    this.light(x, y + 0.8, z, 'depth', 1.2, 0.4);
    this.ctx.marks.add('crack', x, z, 1.5, 0.7);
    this.ctx.stage.shake(0.45);
  }
  /** Срыв: обод рассыпается осколками, у вожака звёзды перед глазами. */
  private broken(e: Trick) {
    const { sp, rnd } = this,
      { x, z } = e.at,
      { level } = this.ctx.sim,
      far = e.kind === 'wyrm' || e.kind === 'mole',
      r = Math.max(1.05, e.r),
      n = Math.ceil((far ? 14 : 26) * this.rich);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283,
        px = x + Math.sin(a) * r,
        pz = z + Math.cos(a) * r;
      sp.floor = groundY(level, px, pz);
      sp.brush(SHARD, i % 2 ? [0.84, 0.5, 0.18] : [0.42, 0.1, 0.05], 0.6, 9, 4, 8);
      sp.put(px, sp.floor + 0.15, pz, Math.sin(a) * (0.5 + rnd()), 1.5 + rnd() * 1.3, Math.cos(a) * (0.5 + rnd()));
    }
    const f = this.ctx.entities.enemy(e.enemy);
    if (!f) return;
    // искры кружат над головой, пока он приходит в себя
    sp.floor = -9;
    for (let i = 0; i < 6; i++) {
      sp.brush(ORBIT, i % 2 ? [1.5, 1.2, 0.5] : [1.2, 1.2, 1.2], 1.1, 5, 4, 5.5, 0.1);
      sp.put(f.x, f.y + f.h + 0.12, f.z, 0.55, (i / 6) * 6.283, 0);
    }
    sp.brush(STAR, [1.6, 1.4, 0.9], 0.16, 23, 9);
    sp.put(f.x, f.y + f.h * 0.75, f.z, 0, 0, 0);
    sp.brush(PUFF, DUST, 0.6, 7, 14, -0.6, 2, false, false);
    for (let i = 0; i < 4; i++) sp.put(f.x, f.y + f.h * 0.6, f.z, (rnd() - 0.5) * 3, 0.8, (rnd() - 0.5) * 3);
  }
}
