// Тракт: шины, отзвук долины, предел громкости, голоса с лимитом на каждый вид звука, петли.
import { rng } from '../core/anim';
import type { Bank } from './bank';
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
/** Одинаковых звуков одновременно — не больше. */
export const SAME = 3;
/** Обычный выстрел башни и выстрелы её путей (spark, spark_a, spark_b) — один вид: и лимит, и привыкание у них общие. */
export const family = (n: string) => (n.at(-2) === '_' ? n.slice(0, -2) : n);
/** Плавно вести параметр; повтор того же значения ничего не стоит. */
export class Glide {
  private v = NaN;
  constructor(private p: AudioParam) {}
  to(v: number, now: number, tau: number) {
    if (Math.abs(v - this.v) <= Math.abs(this.v) * 0.01 + 1e-5) return;
    if (Number.isNaN(this.v)) this.p.setValueAtTime(v, now);
    else this.p.setTargetAtTime(v, now, tau);
    this.v = v;
  }
}
/** mob — бой, который уступает важному; hurt — удары по замку; оба глохнут на паузе. main — решения и сигналы. ui — без отзвука. solo — прослушивание по одному, мимо паузы. */
export type Bus = 'mob' | 'hurt' | 'main' | 'ui' | 'amb' | 'solo';
export interface Place {
  gain: number;
  pan: number;
  lp: number;
}
export const CENTER: Place = { gain: 1, pan: 0, lp: 20000 };
interface Voice {
  name: string;
  bus: Bus;
  src: AudioBufferSourceNode;
  g: GainNode;
  level: number;
  power: number;
  end: number;
}
/** Отзвук долины: редкие отражения от холмов и мягкий тёмный хвост. */
function valley(ac: BaseAudioContext, sec: number) {
  const sr = ac.sampleRate,
    n = Math.round(sec * sr),
    b = ac.createBuffer(2, n, sr);
  for (const c of [0, 1]) {
    const d = b.getChannelData(c),
      r = rng(41 + c * 7);
    let lp = 0,
      e = 0;
    for (let i = 0; i < n; i++) {
      const k = i / n,
        t = i / sr;
      lp += (r() * 2 - 1 - lp) * (0.34 * (1 - k) + 0.05);
      d[i] = t < 0.018 ? 0 : lp * Math.exp(-5.5 * k) * Math.min(1, (t - 0.018) / 0.05) * (1 - k);
      e += d[i] * d[i];
    }
    const g = 1 / Math.sqrt(e);
    for (let i = 0; i < n; i++) d[i] *= g;
  }
  return b;
}
export class Engine {
  readonly bus: Record<Bus, GainNode>;
  /** Сюда играет музыка. */
  readonly music: GainNode;
  /** Музыка для прослушивания: мимо уступок. */
  readonly soloMusic: GainNode;
  /** Как шина solo отзывается в долине: бой, решения или никак. */
  private ways: Record<'mob' | 'main' | 'ui', AudioNode[]>;
  readonly voices = new Set<Voice>();
  private live = new Map<string, number>();
  private last = new Map<string, number>();
  private volSound: Glide;
  private volMusic: Glide;
  private gate: Glide;
  private duckMob: Glide;
  private duckMusic: Glide;
  private duckAmb: Glide;
  private haze: Glide;
  private echoMob: Glide;
  private echoMain: Glide;
  private calmAt = 0;
  constructor(
    readonly ac: BaseAudioContext,
    private bank: Bank,
    private max: number,
    phone: boolean,
  ) {
    const G = (v: number, ...to: AudioNode[]) => {
        const g = ac.createGain();
        g.gain.value = v;
        for (const t of to) g.connect(t);
        return g;
      },
      clip = ac.createWaveShaper(),
      curve = new Float32Array(1025);
    // предел: компрессор ловит подъём, мягкая кривая срезает остаток; выше 0.94 не бывает
    for (let i = 0; i < 1025; i++) {
      const x = (i / 512 - 1) * 2,
        a = Math.abs(x);
      curve[i] = Math.sign(x) * (a <= 0.7 ? a : 0.7 + 0.24 * Math.tanh((a - 0.7) / 0.24));
    }
    clip.curve = curve;
    clip.connect(ac.destination);
    const lim = ac.createDynamicsCompressor();
    lim.threshold.value = -9;
    lim.knee.value = 6;
    lim.ratio.value = 10;
    lim.attack.value = 0.003;
    lim.release.value = 0.2;
    // 0.5 — под кривую ±2, остальное снимает встроенную прибавку компрессора
    lim.connect(G(0.5 * 0.85, clip));
    const sound = G(0, lim),
      score = G(0, lim),
      rev = ac.createConvolver();
    rev.normalize = false;
    rev.buffer = valley(ac, phone ? 0.7 : 1.5);
    rev.connect(sound);
    const echo = [G(0.16, rev), G(0.24, rev)],
      gate = G(1, sound, echo[0]),
      mob = G(1, gate),
      amb = G(1, sound),
      // без тумана срез стоит на половине частоты дискретизации и ничего не меняет
      haze = ac.createBiquadFilter();
    haze.type = 'lowpass';
    haze.Q.value = 0;
    haze.frequency.value = ac.sampleRate / 2;
    haze.connect(amb);
    this.bus = { mob: G(1.4, mob), hurt: G(1, gate), main: G(1, sound, echo[1]), ui: G(1, sound), amb: G(1.7, haze), solo: G(1, sound) };
    this.ways = { mob: [sound, echo[0]], main: [sound, echo[1]], ui: [sound] };
    this.soloMusic = G(0.55, score);
    this.haze = new Glide(haze.frequency);
    this.echoMob = new Glide(echo[0].gain);
    this.echoMain = new Glide(echo[1].gain);
    const quiet = G(1, score);
    this.music = G(0.55, quiet);
    this.volSound = new Glide(sound.gain);
    this.volMusic = new Glide(score.gain);
    this.gate = new Glide(gate.gain);
    this.duckMob = new Glide(mob.gain);
    this.duckMusic = new Glide(quiet.gain);
    this.duckAmb = new Glide(amb.gain);
    this.volSound.to(0, 0, 0);
    this.volMusic.to(0, 0, 0);
  }
  /** Следующий звук на solo зазвучит как на шине b. */
  audition(b: Bus) {
    this.bus.solo.disconnect();
    for (const n of this.ways[b === 'mob' || b === 'hurt' ? 'mob' : b === 'main' ? 'main' : 'ui']) this.bus.solo.connect(n);
  }
  /** Оборвать всё на шине. */
  quiet(b: Bus) {
    for (const v of this.voices) if (v.bus === b) this.hush(v);
  }
  volume(sound: number, music: number) {
    const now = this.ac.currentTime;
    this.volSound.to(clamp(sound, 0, 1) ** 1.6, now, 0.03);
    this.volMusic.to(clamp(music, 0, 1) ** 1.6, now, 0.05);
  }
  /** Туман: долина звучит глухо, холмы не откликаются. */
  fog(on: boolean) {
    const now = this.ac.currentTime;
    this.haze.to(on ? 1100 : this.ac.sampleRate / 2, now, 0.3);
    this.echoMob.to(on ? 0.05 : 0.16, now, 0.3);
    this.echoMain.to(on ? 0.1 : 0.24, now, 0.3);
  }
  /** Бой глохнет на паузе: шина закрывается, начатые звуки не доигрывают. */
  fight(on: boolean) {
    const now = this.ac.currentTime;
    this.gate.to(on ? 1 : 0, now, on ? 0.04 : 0.02);
    if (!on) for (const v of this.voices) if (v.bus === 'mob' || v.bus === 'hurt') this.hush(v);
  }
  /** Уступить важному звуку на sec секунд. */
  duck(sec: number, deep = 0.45) {
    const now = this.ac.currentTime;
    this.calmAt = Math.max(this.calmAt, now + sec);
    this.duckMob.to(deep, now, 0.012);
    // музыка — ниже и ровнее боя, ей хватает половины уступки, малой она не замечает; падение глушит всё
    if (deep <= 0.6) this.duckMusic.to(deep < 0.2 ? deep : Math.sqrt(deep), now, 0.03);
    this.duckAmb.to(deep, now, 0.03);
  }
  /** Начатые крупные звуки names на sec секунд отходят назад: поверх них сейчас скажут важное. */
  bow(names: ReadonlySet<string>, sec: number, deep: number) {
    const now = this.ac.currentTime;
    for (const v of this.voices) {
      if (!names.has(v.name) || v.bus === 'solo') continue;
      v.g.gain.setTargetAtTime(v.level * deep, now, 0.015);
      v.g.gain.setTargetAtTime(v.level, now + sec, 0.12);
    }
  }
  /** Уступить, если уже не уступаем чему-то важнее. */
  yield(sec: number, deep: number) {
    if (this.ac.currentTime >= this.calmAt) this.duck(sec, deep);
  }
  update() {
    const now = this.ac.currentTime;
    if (now < this.calmAt) return;
    this.duckMob.to(1, now, 0.18);
    this.duckMusic.to(1, now, 0.5);
    this.duckAmb.to(1, now, 0.5);
  }
  count(name: string) {
    return this.live.get(family(name)) ?? 0;
  }
  /** Звук один раз. gap — не чаще, с; brief — через сколько секунд плавно убрать хвост. Возвращает, сыграл ли. */
  shot(name: string, bus: Bus, gain: number, rate: number, at: Place = CENTER, gap = 0, brief = 0) {
    const { ac } = this,
      now = ac.currentTime,
      level = gain * at.gain,
      kin = family(name),
      n = this.count(name);
    if (level < 0.02 || n >= SAME || now - (this.last.get(kin) ?? -9) < gap) return false;
    // бой за краем кадра не занимает места у видимого
    if (bus === 'mob' && at.gain < 0.5 && n) return false;
    const b = this.bank.shot(ac, name);
    if (!b || (this.voices.size >= this.max && !this.steal(level))) return false;
    const src = ac.createBufferSource(),
      g = ac.createGain(),
      nodes: AudioNode[] = [src, g];
    src.buffer = b;
    src.playbackRate.value = rate;
    g.gain.value = level;
    let tail: AudioNode = src;
    if (at.lp < 15000) {
      const f = ac.createBiquadFilter();
      f.type = 'lowpass';
      f.Q.value = 0.4;
      f.frequency.value = at.lp;
      tail = tail.connect(f);
      nodes.push(f);
    }
    if (at.pan) {
      const p = ac.createStereoPanner();
      p.pan.value = at.pan;
      tail = tail.connect(p);
      nodes.push(p);
    }
    tail.connect(g).connect(this.bus[bus]);
    let end = now + b.duration / rate;
    if (brief && now + brief + 0.6 < end) {
      end = now + brief + 0.6;
      g.gain.setValueAtTime(level, now + brief);
      g.gain.setTargetAtTime(0, now + brief, 0.1);
    }
    const v: Voice = { name, bus, src, g, level, power: level * (bus === 'mob' ? 1 : 4), end };
    this.voices.add(v);
    this.live.set(kin, n + 1);
    this.last.set(kin, now);
    src.onended = () => {
      this.drop(v);
      for (const q of nodes) q.disconnect();
    };
    src.start(now);
    if (end < now + b.duration / rate) src.stop(end);
    return true;
  }
  private drop(v: Voice) {
    if (this.voices.delete(v)) this.live.set(family(v.name), this.count(v.name) - 1);
  }
  /** Место новому уступает самый тихий и почти доигравший, если он не важнее. */
  private steal(level: number) {
    const now = this.ac.currentTime;
    let worst: Voice | null = null,
      min = Infinity;
    for (const v of this.voices) {
      const s = v.power * clamp(v.end - now, 0.02, 1);
      if (s < min) {
        min = s;
        worst = v;
      }
    }
    if (!worst || min > level * 4) return false;
    this.hush(worst);
    return true;
  }
  /** Оборвать без щелчка. */
  private hush(v: Voice, tau = 0.008) {
    const now = this.ac.currentTime;
    this.drop(v);
    v.g.gain.cancelScheduledValues(now + 1e-3);
    v.g.gain.setTargetAtTime(0, now, tau);
    v.src.stop(now + tau * 7.5);
  }
  /** Начатый звук name больше не нужен: гаснет за tau. */
  stop(name: string, tau: number) {
    for (const v of this.voices) if (v.name === name && v.bus !== 'solo') this.hush(v, tau);
  }
  /** Новая партия: всё начатое гаснет, кроме интерфейса. */
  clear() {
    for (const v of this.voices) if (v.bus !== 'ui') this.hush(v);
    this.calmAt = 0;
  }
}
/** Петля: запускается, когда нужна, и отпускает узлы, когда стихла. */
export class Loop {
  private src: AudioBufferSourceNode | null = null;
  private g: GainNode | null = null;
  private p: StereoPannerNode | null = null;
  private gain: Glide | null = null;
  private pan: Glide | null = null;
  private speed: Glide | null = null;
  private off = 0;
  constructor(
    private e: Engine,
    private bank: Bank,
    private name: string,
    private bus: Bus,
    private rate = 1,
  ) {}
  get on() {
    return !!this.src;
  }
  /** rate — высота сейчас; без неё петля идёт своей обычной скоростью. */
  set(level: number, pan: number, tau: number, rate = this.rate) {
    const { ac } = this.e,
      now = ac.currentTime;
    if (level < 0.004) {
      if (!this.src) return;
      this.gain!.to(0, now, tau);
      if (!this.off) this.off = now + tau * 7;
      else if (now > this.off) this.free();
      return;
    }
    this.off = 0;
    if (!this.src) {
      const b = this.bank.one(ac, this.name);
      if (!b) return;
      this.src = ac.createBufferSource();
      this.g = ac.createGain();
      this.p = ac.createStereoPanner();
      this.src.buffer = b;
      this.src.loop = true;
      this.speed = new Glide(this.src.playbackRate);
      this.speed.to(rate, now, 0);
      this.src.connect(this.g).connect(this.p).connect(this.e.bus[this.bus]);
      this.gain = new Glide(this.g.gain);
      this.pan = new Glide(this.p.pan);
      this.gain.to(0, now, 0);
      this.src.start(now, Math.random() * b.duration);
    }
    this.gain!.to(level, now, tau);
    this.pan!.to(pan, now, tau);
    this.speed!.to(rate, now, tau);
  }
  private free() {
    this.src!.stop();
    this.src!.disconnect();
    this.g!.disconnect();
    this.p!.disconnect();
    this.src = this.g = this.p = this.gain = this.pan = this.speed = null;
    this.off = 0;
  }
}
