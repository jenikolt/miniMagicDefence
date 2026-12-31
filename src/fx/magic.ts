// Заклинания замка: метеор, дрожь земли, купол, прилив. Метеоры, купола и прилив читаются из State — верны на паузе и после загрузки.
import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { STEP, type SimEvent, type State } from '../sim/schema';
import { METEOR, TIDE } from '../sim/numbers';
import { PPU, RIGHT, SOURCE_TOP, groundY } from '../core/layout';
import { clods } from './attacks-new';
import { CLAY, CLAY_DARK, DEEP_HOT, DUST, EMBER, LIGHT_OF, MANA, MANA_HOT, PLUME, SHIELD_HOT, SMOKE, type RGB } from './colors';
import { RING, type Decals } from './decals';
import { Domes } from './dome';
import type { Clocks, Later } from './pool';
import { COMET, type Ribbons } from './ribbons';
import { AIM, CRATER, QUAKE, SURGE, steps } from './spots-magic';
import { CLOD, FEATHER, FIRE, FOAM, HIT, ROCK, SMOKE as PUFF, SPARKLE, STAR, type Sprites } from './sprites';
/** Места на кадр сверх лучей и призм: метеор, прилив, темя, ожоги Луча; их линии. */
export const FAST_HALOS = 48,
  FAST_LINES = 40;
const WHITE: RGB = [1, 1, 1],
  /** Откуда падает метеор: столько влево по экрану и вверх. */
  SIDE = 6.5,
  HIGH = 12,
  QUAKE_LIFE = 2.2,
  /** Отметок за одно заклинание у края и внутри круга, столько на каждую часть; их цвета, ниже порога сияния. */
  MARKS = 60,
  HIT_METEOR: RGB = [0.84, 0.62, 0.2],
  HIT_QUAKE: RGB = [0.84, 0.76, 0.52],
  /** Прилив: докуда катится волна и сколько секунд. */
  SURGE_R = 8,
  SURGE_LIFE = 1.3,
  MANA_FOAM: RGB = [0.14, 0.38, 0.36],
  MANA_DEEP: RGB = [0.02, 0.2, 0.2],
  /** Когда гребень доходит до доли радиуса q: обратная к рисунку SURGE. */
  surgeAt = (q: number) => (1 - Math.sqrt(1 - Math.min(1, Math.max(0, q - 0.3) / 0.7))) / 1.1;
export class Magic {
  private domes: Domes;
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  private drip = 0;
  constructor(
    private ctx: Ctx,
    private sp: Sprites,
    private lines: Ribbons,
    private spots: Decals,
    private later: Later,
    private clock: Clocks,
    private rnd: () => number,
    private rich: number,
  ) {
    this.domes = new Domes(ctx);
  }
  reset() {
    this.domes.reset();
  }
  on(e: SimEvent) {
    if (e.e === 'hurt') {
      if (e.by === 'quake' || e.by === 'meteor') this.mark(e.enemy, e.by === 'quake');
    } else if (e.e === 'impact') this.impact(e.at.x, e.at.z, e.r);
    else if (e.e === 'blocked') this.blocked(e);
    else if (e.e === 'down') this.down(e.enemy);
    else if (e.e === 'cast') {
      if (e.spell === 'quake' || e.spell === 'meteor') {
        this.marks = this.outs = 0;
        this.aim.x = e.at.x;
        this.aim.z = e.at.z;
        this.aim.r = e.r;
      }
      if (e.spell === 'quake') this.quake(e.at.x, e.at.z, e.r);
      else if (e.spell === 'tide') this.tide();
      this.send();
    }
  }
  /** Любое заклинание берёт ману у источника: вспышка на донжоне. */
  private send() {
    const { sp, rnd } = this,
      p = this.heart();
    sp.floor = -9;
    sp.brush(STAR, MANA_HOT, 0.25, 27, 9);
    sp.put(p.x, p.y, p.z, 0, 0, 0);
    sp.brush(SPARKLE, MANA_HOT, 0.6, 3, 1, -2, 1);
    for (let i = Math.ceil(12 * this.rich); i > 0; i--) sp.put(p.x, p.y, p.z, (rnd() - 0.5) * 2, 3 + rnd() * 4, (rnd() - 0.5) * 2);
  }
  private heart() {
    const c = this.ctx.sim.level.castle;
    return this.a.set(c.x + 0.5, SOURCE_TOP - 0.6, c.z + 0.5);
  }
  /** Отметка на задетом: там, где враг нарисован, а не где его считает бой, — в толпе это до полутора клеток. */
  private mark(id: number, late: boolean) {
    const f = this.ctx.entities.enemy(id);
    if (!f || !this.ctx.stage.sees(f.x, f.z, 0.5)) return;
    // у края и внутри счёт свой: в самой большой толпе крайние не остаются без отметки
    const out = Math.hypot(f.x - this.aim.x, f.z - this.aim.z) > this.aim.r * 0.75;
    if (out ? this.outs >= MARKS : this.marks >= MARKS) return;
    if (out) this.outs++;
    else this.marks++;
    this.sp.floor = -9;
    this.sp.brush(HIT, late ? HIT_QUAKE : HIT_METEOR, 0.55, 9, 9);
    this.sp.put(f.x, f.y + (late ? f.h * 0.15 : f.h + 0.12), f.z, 0, 0.5, 0, late ? 0.12 : 0.05);
  }
  private marks = 0;
  private outs = 0;
  /** Куда пришлось последнее заклинание. */
  private aim = { x: 0, z: 0, r: 0 };
  private impact(x: number, z: number, r: number) {
    const { sp, rnd, rich } = this,
      { level } = this.ctx.sim,
      y = groundY(level, x, z);
    this.ctx.marks.add('scorch', x, z, r * 0.95, 0.95);
    this.ctx.marks.add('crack', x, z, r * 0.7, 0.9);
    if (!this.ctx.stage.sees(x, z, r + 2)) return;
    steps(level, x, z, r, h => {
      this.spots.put(CRATER, x, h, z, r * 0.95, r * 0.95, EMBER, 5);
      this.spots.put(RING, x, h, z, 0.5, r, EMBER, 0.4);
      this.spots.put(RING, x, h, z, 0.5, r, EMBER, 0.75, 0, false, 0, true);
    });
    sp.floor = y;
    sp.brush(STAR, [1.8, 1.25, 0.5], 0.14, 71, 31);
    sp.put(x, y + 0.5, z, 0, 0, 0);
    // след падения догорает на небе: наклонный, поверх всего — у огненного шара такого нет
    sp.floor = -9;
    for (let i = 0; i < 30; i++) {
      const k = 0.05 + i * 0.018;
      sp.brush(i % 5 ? FIRE : PUFF, i % 5 ? WHITE : SMOKE, 0.5, 17 - i * 0.35, 6 - i * 0.1, -0.6, 1, false, false);
      sp.put(x - RIGHT[0] * SIDE * k + (rnd() - 0.5) * 0.15, y + 0.3 + HIGH * k, z - RIGHT[2] * SIDE * k + (rnd() - 0.5) * 0.15, 0, 0.3, 0, 0, 0.3, 1.2 - i * 0.022);
    }
    sp.floor = y;
    // столб огня стоит над местом полсекунды: узкий, по нему метеор узнают в гуще
    sp.brush(FIRE, WHITE, 0.62, 25, 15, -5, 2, false, false);
    for (let i = 0; i < 7; i++) sp.put(x + (rnd() - 0.5) * 0.7, y + 0.5 + i * 0.32, z + (rnd() - 0.5) * 0.7, 0, 1.5 + i * 0.35, 0, i * 0.03, 0.5 - i * 0.03, 0.75 + rnd() * 0.35);
    // взрыв накрывает толпу на миг, дальше горит под ногами: видно и удар, и кто уцелел
    sp.brush(FIRE, WHITE, 0.3, 21, 13, -3, 3, false, false);
    for (let i = Math.ceil(9 * rich); i > 0; i--) {
      const a = i * 2.4,
        v = r * 2.4 * Math.sqrt(i / 9);
      sp.put(x, y + 0.6, z, Math.sin(a) * v, 2.5 + rnd() * 2, Math.cos(a) * v, 0, 0.3, 0.7 + rnd() * 0.5);
    }
    sp.brush(FIRE, WHITE, 0.65, 19, 27, -2.4, 3.5);
    for (let i = Math.ceil(20 * rich); i > 0; i--) {
      const a = rnd() * 6.28,
        v = r * 3.3 * Math.sqrt(rnd());
      sp.put(x, y + 0.3, z, Math.sin(a) * v, 1 + rnd() * 4, Math.cos(a) * v, 0, 0.3, 0.6 + rnd() * 0.6);
    }
    for (let i = Math.ceil(26 * rich); i > 0; i--) {
      const a = rnd() * 6.28,
        v = 1.5 + rnd() * 3;
      sp.brush(CLOD, i % 2 ? CLAY : CLAY_DARK, 1.1, i % 3 ? 5 : 7, 4, 11, 0, false, i % 2 > 0);
      sp.put(x, y + 0.3, z, Math.sin(a) * v, 3.5 + rnd() * 4.5, Math.cos(a) * v, 0, 0, 0.7 + rnd() * 0.5);
    }
    sp.brush(SPARKLE, EMBER, 1.2, 3, 1, 5, 0.8);
    for (let i = Math.ceil(22 * rich); i > 0; i--) {
      const a = rnd() * 6.28,
        v = 2 + rnd() * 4;
      sp.put(x, y + 0.3, z, Math.sin(a) * v, 2 + rnd() * 5, Math.cos(a) * v, 0, 0, 0.6 + rnd() * 0.7);
    }
    // столб дыма над местом: узкий, поверх голов
    sp.brush(PUFF, SMOKE, 1.5, 8, 17, -2.4, 1, false, false);
    for (let i = 0; i < 4; i++) sp.put(x, y + 1.2 + i * 0.35, z, 0.2, 1.6, -0.2, 0.12 + i * 0.09);
    sp.brush(PUFF, SMOKE, 1.9, 11, 25, -1.1, 1.4);
    for (let i = Math.ceil(9 * rich); i > 0; i--) sp.put(x + rnd() - 0.5, y + 0.5, z + rnd() - 0.5, (rnd() - 0.5) * 2, 1 + rnd() * 2, (rnd() - 0.5) * 2, 0.15 + rnd() * 0.25);
    this.later.add(this.clock.game, x, y + 1.2, z, LIGHT_OF.flame, 3.4, 0.8, 0);
    this.ctx.stage.shake(0.6);
  }
  /** Дрожь: фронт бежит до края, за ним раскрываются трещины, земля подпрыгивает. */
  private quake(x: number, z: number, r: number) {
    const { sp, rnd } = this,
      { level } = this.ctx.sim,
      y = groundY(level, x, z),
      when = (q: number) => ((1 - Math.sqrt(1 - Math.min(1, q))) / 3.2) * QUAKE_LIFE;
    this.ctx.marks.add('crack', x, z, r * 0.9, 0.55);
    if (!this.ctx.stage.sees(x, z, r + 1)) return;
    steps(level, x, z, r, h => {
      this.spots.put(QUAKE, x, h, z, r, r, DEEP_HOT, QUAKE_LIFE);
      this.spots.put(QUAKE, x, h, z, r, r, DEEP_HOT, QUAKE_LIFE, 0, false, 1, true);
    });
    clods(this.ctx, sp, rnd, x, z, r, Math.ceil(56 * this.rich), when, 1.8);
    for (let i = Math.ceil(18 * this.rich); i > 0; i--) {
      const a = rnd() * 6.28,
        q = 0.25 + 0.75 * rnd(),
        px = x + Math.sin(a) * q * r,
        pz = z + Math.cos(a) * q * r;
      sp.floor = groundY(level, px, pz);
      sp.brush(PUFF, DUST, 0.9, 6, 15, -0.8, 2);
      sp.put(px, sp.floor + 0.1, pz, Math.sin(a), 0.9, Math.cos(a), when(q));
    }
    this.later.add(this.clock.game, x, y + 1, z, LIGHT_OF.depth, 1.8, 0.6, 0);
    this.ctx.stage.shake(0.75);
  }
  /** Прилив: от источника по земле катятся две волны маны, над гребнем скачут брызги, кристаллы вспыхивают. */
  private tide() {
    const p = this.heart(),
      { sp } = this;
    for (let i = 0; i < 2; i++) steps(this.ctx.sim.level, p.x, p.z, SURGE_R, h => this.spots.put(SURGE, p.x, h, p.z, SURGE_R, SURGE_R, MANA, SURGE_LIFE, i * 0.45, false, i));
    clods(this.ctx, sp, this.rnd, p.x, p.z, SURGE_R, Math.ceil(70 * this.rich), q => surgeAt(q) * SURGE_LIFE, 1.5, MANA_FOAM, MANA_DEEP);
    sp.floor = -9;
    sp.brush(STAR, MANA_HOT, 0.3, 23, 9);
    for (const c of this.ctx.sim.state.crystals) {
      const q = this.ctx.entities.crystal(c.id);
      if (q) sp.put(q.x, q.y, q.z, 0, 0, 0, 0.16);
    }
    this.later.add(this.clock.game, p.x, p.y + 0.8, p.z, LIGHT_OF.mana, 2.6, 1, 0);
  }
  /** Удар принял купол: волна по граням с той стороны, откуда били. */
  private blocked(e: Extract<SimEvent, { e: 'blocked' }>) {
    const { state, level } = this.ctx.sim,
      d = state.domes.find(q => q.id === e.dome);
    if (!d) return;
    let dx = e.x - d.x,
      dz = e.z - d.z,
      low = 2.5;
    // постройка в середине: сторону подсказывает тот, кто её бьёт
    if (Math.hypot(dx, dz) < 0.6) {
      dx = dz = 0;
      for (const q of state.enemies) {
        const l = Math.hypot(q.x - e.x, q.z - e.z);
        if (q.act !== 'hit' || l >= low) continue;
        low = l;
        dx = q.x - d.x;
        dz = q.z - d.z;
      }
    }
    const l = Math.hypot(dx, dz) || 1,
      far = dx || dz ? 1 : 0;
    this.domes.strike(d.id, (dx / l) * far, 0.45 + 0.55 * (1 - far), (dz / l) * far);
    const { sp, rnd } = this,
      px = d.x + (dx / l) * d.r * 0.9 * far,
      pz = d.z + (dz / l) * d.r * 0.9 * far,
      py = groundY(level, d.x, d.z) + d.r * (far ? 0.42 : 1);
    sp.floor = -9;
    sp.brush(SPARKLE, SHIELD_HOT, 0.45, 3, 1, 6, 1);
    for (let i = Math.ceil(5 * this.rich); i > 0; i--) sp.put(px, py, pz, (dx / l) * 1.5 + (rnd() - 0.5) * 2, 1 + rnd() * 1.5, (dz / l) * 1.5 + (rnd() - 0.5) * 2);
  }
  /** Сбитый летун теряет перья. */
  private down(id: number) {
    const f = this.ctx.entities.enemy(id);
    if (!f || !this.ctx.stage.sees(f.x, f.z, 1)) return;
    const { sp, rnd } = this;
    sp.floor = groundY(this.ctx.sim.level, f.x, f.z);
    sp.brush(FEATHER, PLUME, 1.5, 7, 6, 1.4, 1.5);
    for (let i = Math.ceil(4 * this.rich); i > 0; i--) sp.put(f.x, f.y + 0.4, f.z, (rnd() - 0.5) * 3, 1 + rnd(), (rnd() - 0.5) * 3);
  }
  update(_dt: number, game: number, s: State) {
    this.domes.update(game, s);
    for (const m of s.meteors) this.meteor(m.x, m.z, m.r, Math.max(0, m.left - this.ctx.alpha * STEP) / METEOR.fly, game);
    if (s.tide > 0 && s.phase !== 'over') this.flow(Math.max(0, s.tide - this.ctx.alpha * STEP));
  }
  /** Метеор в полёте; k — сколько осталось, 1..0. Метка на земле видна с первого кадра. */
  private meteor(x: number, z: number, r: number, k: number, game: number) {
    if (!this.ctx.stage.sees(x, z, HIGH)) return;
    const { sp, rnd, a, b } = this,
      { level } = this.ctx.sim,
      y = groundY(level, x, z),
      far = Math.min(1.05, k + 0.45);
    steps(level, x, z, r, h => {
      this.spots.hold(AIM, x, h, z, r, 1 - k, EMBER);
      this.spots.hold(AIM, x, h, z, r, 1 - k, EMBER, 1, true);
    });
    b.set(x - RIGHT[0] * SIDE * k, y + 0.3 + HIGH * k, z - RIGHT[2] * SIDE * k);
    a.set(x - RIGHT[0] * SIDE * far, y + 0.3 + HIGH * far, z - RIGHT[2] * SIDE * far);
    this.lines.hold(a, b, EMBER, 26, COMET, this.clock.game);
    const size = 25 + Math.round(6 * (1 - k));
    sp.floor = -9;
    sp.brush(ROCK, WHITE, 1, size, size);
    // на экране летит вправо и вниз
    sp.hold(b.x, b.y, b.z, 0, 2.6, Math.floor(this.clock.game * 9) * 0.13);
    if ((this.drip += game * 60 * this.rich) < 1) return;
    this.drip = 0;
    sp.brush(SPARKLE, EMBER, 0.6, 3, 1, 2, 0.5);
    sp.put(b.x, b.y, b.z, -RIGHT[0] * 2 + (rnd() - 0.5) * 2, 2.5 + rnd() * 2, -RIGHT[2] * 2 + (rnd() - 0.5) * 2);
    sp.brush(PUFF, SMOKE, 0.8, 7, 14, -0.5, 1);
    sp.put(b.x, b.y + 0.4, b.z, (rnd() - 0.5) * 0.8, 1, (rnd() - 0.5) * 0.8);
  }
  /** Прилив течёт: венцы один за другим расходятся от источника, к концу слабеют. */
  private flow(left: number) {
    const { sp } = this,
      p = this.heart(),
      k = Math.min(1, left);
    sp.floor = -9;
    for (let i = 0; i < 3; i++) {
      const u = ((TIDE.left - left) * 1.1 + i / 3) % 1,
        size = Math.round((0.5 + 3.4 * u) * PPU);
      sp.brush(FOAM, MANA, 1, size, size);
      sp.hold(p.x, p.y - 0.4 - u * 1.1, p.z, (1 - u * 0.55) * k, 0, i / 3);
    }
  }
}
