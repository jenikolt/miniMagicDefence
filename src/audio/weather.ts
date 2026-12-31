// Земля и погода: вода и болото в кадре, дождь с далёким громом, сухой ветер, туман. Всё на шине долины.
// Скучный повтор слышен там, где петля одна: здесь каждая играет двумя голосами разной скорости, а сила плавает медленными волнами.
import type { Level, Stage } from '../core/types';
import type { ModifierId } from '../sim/schema';
import type { Bank } from './bank';
import { Loop, clamp, type Bus, type Engine, type Place } from './engine';
import type { RecordName } from './records';
const span = (a: number, b: number) => a + Math.random() * (b - a);
/** Скорости двух голосов петли: рисунок сходится заново реже чем раз в 10 минут (проверяется тестом). */
export const RATES = { rain: [1, 0.87], water: [1, 0.89], reeds: [1, 0.83] } as const;
/** Секунд между раскатами грома: первый и следующие. */
export const THUNDER = { first: [12, 28], next: [40, 110] } as const;
/** Проб земли каждого вида: больше на слух не нужно. */
const PROBES = 72;
/** Медленная волна 0..1 из двух несоизмеримых. */
export const sway = (t: number, a: number, b: number) => 0.5 + 0.3 * Math.sin((t * 6.283) / a) + 0.2 * Math.sin((t * 6.283) / b);
/** Как погода и угроза меняют ветер, сверчков и птиц. */
export interface Air {
  wind: number;
  crickets: number;
  birds: boolean;
}
export class Pair {
  private a: Loop;
  private b: Loop;
  constructor(e: Engine, bank: Bank, name: keyof typeof RATES, bus: Bus = 'amb') {
    this.a = new Loop(e, bank, name, bus, RATES[name][0]);
    this.b = new Loop(e, bank, name, bus, RATES[name][1]);
  }
  get on() {
    return this.a.on || this.b.on;
  }
  set(level: number, pan: number, tau: number, _rate?: number, wide = 0.55) {
    this.a.set(level * 0.71, clamp(pan - wide, -1, 1), tau);
    this.b.set(level * 0.71, clamp(pan + wide, -1, 1), tau);
  }
}
/** Земля одного вида: пробы по карте и сколько её видно. */
class Wet {
  /** x, z, вес подряд. */
  private spots: number[] = [];
  private step = 1;
  k = 0;
  pan = 0;
  /** Случайное видимое место: оттуда квакнет. */
  x = 0;
  z = 0;
  scan({ size, layers }: Level, weight: (ground: number) => number) {
    const all: number[] = [];
    layers.ground.forEach((g, i) => {
      const w = weight(g);
      if (w) all.push((i % size) + 0.5, Math.floor(i / size) + 0.5, w);
    });
    this.step = Math.max(1, Math.ceil(all.length / 3 / PROBES));
    this.spots = this.step === 1 ? all : all.filter((_, i) => Math.floor(i / 3) % this.step === 0);
    this.k = this.pan = 0;
  }
  look(stage: Stage, at: (x: number, z: number) => Place, full: number) {
    const l = this.spots;
    let n = 0,
      sum = 0,
      seen = 0;
    for (let i = 0; i < l.length; i += 3) {
      if (!stage.sees(l[i], l[i + 1], 0)) continue;
      const { pan } = at(l[i], l[i + 1]),
        w = l[i + 2] * (1 - 0.5 * Math.abs(pan));
      n += w;
      sum += pan * w;
      if (Math.random() * ++seen < 1) ((this.x = l[i]), (this.z = l[i + 1]));
    }
    this.k = 1 - Math.exp((-n * this.step) / full);
    if (n) this.pan = (sum / n) * 0.7;
  }
}
export class Weather {
  readonly loops: Record<keyof typeof RATES, Pair>;
  readonly water = new Wet();
  readonly swamp = new Wet();
  readonly air: Air = { wind: 1, crickets: 1, birds: true };
  private mods: readonly ModifierId[] = [];
  private t = 0;
  private look = 0;
  private thunder = 20;
  private bubble = 3;
  private frog = 4;
  /** Сколько ещё раз квакнет эта лягушка, её голос и место. */
  private croaks = 0;
  private voice = 1;
  private home = { x: 0, z: 0 };
  private far: Place = { gain: 1, pan: 0, lp: 1000 };
  constructor(
    private e: Engine,
    bank: Bank,
    private stage: Stage,
    private at: (x: number, z: number) => Place,
    private play: (n: RecordName, gain: number, rate: number, at: Place) => boolean,
  ) {
    this.loops = { rain: new Pair(e, bank, 'rain'), water: new Pair(e, bank, 'water'), reeds: new Pair(e, bank, 'reeds') };
  }
  has(m: ModifierId) {
    return this.mods.includes(m);
  }
  level(level: Level) {
    this.mods = level.mission.modifiers;
    // у брода вода говорит громче
    this.water.scan(level, g => (g === 2 ? 1 : g === 4 ? 2 : 0));
    this.swamp.scan(level, g => (g === 3 ? 1 : 0));
    this.look = 0;
    this.croaks = 0;
    this.t = span(0, 500);
    this.thunder = span(...THUNDER.first);
    this.bubble = span(1, 4);
    this.frog = span(2, 8);
    this.e.fog(this.has('fog'));
  }
  /** Каждый кадр; over — замок пал: стихия стихает вместе с ним. */
  update(dt: number, threat: number, over: boolean) {
    const { loops: L, water, swamp, air } = this,
      storm = this.has('storm'),
      fog = this.has('fog'),
      drought = this.has('drought'),
      t = (this.t += dt);
    if ((this.look -= dt) <= 0) {
      this.look = 0.5;
      water.look(this.stage, this.at, 20);
      swamp.look(this.stage, this.at, 20);
    }
    const calm = (over ? 0.5 : 1) * (1 - 0.3 * threat),
      // порывы: долгие затишья, редкие сильные
      gust = drought ? sway(t, 37, 13.7) ** 2 : 0;
    // дождь ходит от мороси до ливня за полторы-две минуты
    L.rain.set(storm ? calm * (0.4 + 0.75 * sway(t, 131, 47)) : 0, 0, 1.5, 1, 0.7);
    L.water.set(water.k * calm * (0.85 + 0.3 * sway(t, 53, 19)), water.pan, 0.8, 1, 0.35);
    L.reeds.set(calm * Math.max(drought ? 0.15 + 1.1 * gust : 0, swamp.k * (0.2 + 0.4 * sway(t, 29, 11))), drought ? 0 : swamp.pan, 1, 1, 0.6);
    air.wind = (storm ? 1.15 : 1) * (fog ? 0.6 : 1) * (drought ? 0.75 + 1.2 * gust : 1);
    air.crickets = storm ? 0 : fog ? 0.35 : 1;
    air.birds = !storm;
    if (over) return;
    if (storm && (this.thunder -= dt) <= 0) {
      this.thunder = span(...THUNDER.next);
      this.far.pan = span(-0.75, 0.75);
      this.far.lp = span(700, 1600);
      this.play('thunder', span(0.75, 1), span(0.8, 1.02), this.far);
    }
    if (swamp.k > 0.12) this.pond(dt, threat);
  }
  /** Болото: пузыри всегда, лягушки — пока тихо, по нескольку раз с одного места. */
  private pond(dt: number, threat: number) {
    const { swamp } = this;
    if ((this.bubble -= dt) <= 0) {
      this.bubble = span(3, 12);
      this.play('bubble', span(0.5, 1) * (0.5 + 0.5 * swamp.k), span(0.8, 1.15), this.at(swamp.x, swamp.z));
    }
    if (threat > 0.1) {
      this.croaks = 0;
      this.frog = Math.max(this.frog, 6);
      return;
    }
    if ((this.frog -= dt) > 0) return;
    if (!this.croaks) {
      this.croaks = 1 + ((Math.random() * 4) | 0);
      this.voice = span(0.8, 1.1);
      this.home.x = swamp.x;
      this.home.z = swamp.z;
    }
    this.play('frog', span(0.6, 1), this.voice * span(0.98, 1.02), this.at(this.home.x, this.home.z));
    this.frog = --this.croaks ? span(0.6, 1.5) : span(10, 32);
  }
}
