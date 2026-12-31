// Режиссёр звука: события правил и состояние боя → голоса, петли, музыка.
import type { Audio, Ctx, Events, SimEvent } from '../core/types';
import type { Crystal, State, Tower } from '../sim/schema';
import { groundY } from '../core/layout';
import { Bank } from './bank';
import { CENTER, Engine, Loop, clamp, family, type Bus, type Place } from './engine';
import { Lords, OMENS } from './lords';
import { Music, threatOf } from './music';
import type { RecordName } from './records';
import { Sky, type Voice } from './sky';
import { Solo, voices } from './voices';
import { hearWay, shotName } from './ways';
import { Weather } from './weather';
const span = (a: number, b: number) => a + Math.random() * (b - a);
/** Разброс высоты: звонкие звуки ходят ступенями лада, шумные — плавно. */
const STEPS = [1, 1, 0.8909, 1.1225];
/** Секунд тишины у голодной башни между жалобами: всей обороны и одной башни. */
const HUNGER = { wait: 0.7, all: 3.2, one: 7 };
/** Передний план боя: раз в столько секунд один весомый удар звучит крупно, остальные — позади него. */
const BEAT = { gap: [0.36, 0.62], front: 1.5, back: 0.82 } as const;
/** Кто может выйти на передний план. */
const HEAVY = new Set<string>(['spark', 'flame', 'frost', 'gale', 'depth', 'hit', 'die_armor', 'die_siege', 'die_shaman']);
/** Под ударом по замку отходят назад и заклинания, и замах вожака. */
const YIELDS = new Set<string>();
/** Заклинания: самое громкое, что звучит посреди волны. */
const SPELLS = new Set<string>(['cast_meteor', 'impact', 'cast_quake', 'cast_dome', 'cast_tide']);
/** Долгие и громкие: столько секунд жалоба голодной башни ждёт, иначе её не слышно. */
const ROAR: Partial<Record<RecordName, number>> = { cast_meteor: 1, impact: 0.9, cast_quake: 1.1, cast_dome: 1, cast_tide: 1.5, wave: 2.3, calm: 2, source: 1.7, crystal: 1, broken: 0.7, cut: 0.5, upgraded_way: 0.6, omen_warlord: 1.4, omen_brood: 1.4, omen_wyrm: 1.6, omen_mole: 2 };
for (const n of ['warlord', 'brood', 'wyrm', 'mole'] as const) ((ROAR[`lord_${n}`] = 1.5), (ROAR[`trick_${n}`] = 0.9), (ROAR[`die_${n}`] = 1.2));
for (const n of [...SPELLS, ...OMENS]) YIELDS.add(n);
/** Осада: удар по замку раз в step звучит тяжело, и бой ему уступает; между такими — глуше, реже и с лёгкой уступкой. */
const SIEGE = { step: 2.6, gap: [0.75, 1.15], soft: 0.92, wait: 1.15 } as const;
export class Sound implements Audio {
  readonly bank: Bank;
  readonly volume: Audio['volume'];
  engine: Engine | null = null;
  music: Music | null = null;
  weather: Weather | null = null;
  sky: Sky | null = null;
  lords: Lords | null = null;
  solo: Solo | null = null;
  threat = 0;
  private live: AudioContext | null = null;
  private loops: Record<'wind' | 'crickets' | 'hum' | 'horde' | 'burn', Loop> | null = null;
  private spot: Place = { gain: 1, pan: 0, lp: 20000 };
  /** Плотность боя: чем чаще звуки, тем каждый тише. */
  private heat = 0;
  /** Когда можно следующий крупный удар и следующий тяжёлый удар по замку. */
  private beat = 0;
  private heavy = 0;
  private knock = 0;
  private said = -9;
  /** Когда началось последнее заклинание. */
  private boom = -9;
  /** До этого времени звучит долгое и громкое: жалоба голодной башни подождёт. */
  private roar = 0;
  private patient = 0;
  /** Насколько приелся каждый звук: растёт с повтором, проходит за секунды. */
  private worn = new Map<string, { k: number; at: number }>();
  /** Лучи, которые переставил сам игрок: их приход слышен всегда. */
  private hand = new Set<number>();
  private look = 0;
  private goal = 0;
  private hordeK = 0;
  private hordePan = 0;
  private burnK = 0;
  private burnPan = 0;
  private hunger = new Map<number, number>();
  private asked = new Map<number, number>();
  private complain = 0;
  private turning = new Float32Array(16);
  /** Призмы, через которые луч уже проходил: звон у каждой один раз. */
  private rung = new Set<number>();
  /** Какой набат уже звучал: 0 — нет, 1 — половина, 2 — четверть. */
  private alarm = 0;
  private nature = 9;
  private clock = 0;
  private silent = 0;
  private died = -9;
  constructor(private ctx: Ctx) {
    this.bank = new Bank(ctx.quality.mobile ? 3 : 9, p => ctx.assets.url(p));
    const s = ctx.settings;
    this.volume = {
      get sound() {
        return s.sound;
      },
      set sound(v) {
        s.sound = v;
      },
      get music() {
        return s.music;
      },
      set music(v) {
        s.music = v;
      },
    };
    ctx.events.on('ui', n => this.ui(n));
    // start приходит сразу после level
    ctx.events.on('start', () => void (this.playing = true));
    // первое касание включает звук, даже если интерфейс не позвал unlock сам
    if (!ctx.qa && typeof addEventListener === 'function')
      for (const n of ['pointerup', 'keydown'] as const) addEventListener(n, () => this.unlock(), { passive: true, capture: true });
  }
  // ——— прослушивание по одному, страница ?test
  voices = voices;
  sample(name: string) {
    if (this.live || !this.engine) this.unlock();
    this.solo?.play(name);
  }
  // ——— контекст
  unlock() {
    // в проверках звука нет совсем
    if (this.ctx.qa) return;
    if (!this.live) {
      const A = window.AudioContext ?? (window as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!A) return;
      // «ambient»: не прерывает музыку игрока и слушается бокового выключателя телефона
      const session = (navigator as { audioSession?: { type: string } }).audioSession;
      if (session)
        try {
          session.type = 'ambient';
        } catch {
          /* старый Safari */
        }
      try {
        const ac = new A({ latencyHint: 'interactive' });
        this.attach(ac);
        this.live = ac;
      } catch (e) {
        console.warn('Звук недоступен', e);
        this.engine = null;
        return;
      }
      document.addEventListener('visibilitychange', () => this.sync());
    }
    this.sync();
  }
  /** Подключить контекст; для проверки — офлайновый. */
  attach(ac: BaseAudioContext) {
    const { mobile } = this.ctx.quality,
      e = (this.engine = new Engine(ac, this.bank, mobile ? 16 : 26, mobile)),
      loop = (n: string, bus: Bus) => new Loop(e, this.bank, n, bus);
    this.music = new Music(e, this.bank);
    this.solo = new Solo(e, this.bank);
    this.loops = {
      wind: loop('wind', 'amb'),
      crickets: loop('crickets', 'amb'),
      hum: loop('hum', 'amb'),
      horde: loop('horde', 'mob'),
      burn: loop('burn', 'mob'),
    };
    this.weather = new Weather(
      e,
      this.bank,
      this.ctx.stage,
      (x, z) => this.at(x, z, 0),
      (n, gain, rate, at) => this.play(n, 'amb', gain, rate, at),
    );
    this.weather.level(this.ctx.sim.level);
    const voice: Voice = {
      at: (x, z, up, floor) => this.at(x, z, up, floor),
      atTower: (id, floor) => this.atTower(id, floor),
      play: (n, bus, gain = 1, rate, at, gap, brief) =>
        this.play(n, bus, (SPELLS.has(n) || n === 'boulder') && this.clock - this.said < 0.35 ? gain * 0.6 : gain, rate, at, gap, brief),
      urgent: () => this.urgent(),
      deed: (n, rate, at, gap, soft) => this.deed(n, rate, at, gap, soft),
    };
    this.sky = new Sky(e, this.bank, this.ctx, voice);
    this.lords = new Lords(e, voice);
    this.voice = voice;
    e.volume(this.ctx.settings.sound, this.ctx.settings.music);
  }
  private voice: Voice | null = null;
  private get muted() {
    return !(this.ctx.settings.sound > 0 || this.ctx.settings.music > 0);
  }
  /** Контекст работает, только когда вкладка видна и что-то включено. */
  private sync() {
    const ac = this.live;
    if (!ac) return;
    const want = !document.hidden && this.silent < 0.4;
    if (want && ac.state !== 'running') {
      this.woken = performance.now();
      ac.resume().catch(() => {});
    }
    if (!want && ac.state === 'running') ac.suspend().catch(() => {});
  }
  /** Слышно ли сейчас: иначе звуки не копим. Первое касание звучит, пока контекст ещё просыпается. */
  private get awake() {
    if (!this.engine) return false;
    return !this.live || this.live.state === 'running' || (!document.hidden && performance.now() - this.woken < 500);
  }
  private loading = false;
  private woken = -9e3;
  private wasMuted = false;
  /** Идёт партия игрока. На заставке показательный бой молчит: слышны долина и музыка. */
  private playing = false;
  // ——— где звучит
  private at(x: number, z: number, up = 1, floor = 0): Place {
    const o = this.spot,
      p = this.ctx.stage.project(x, groundY(this.ctx.sim.level, x, z) + up, z),
      w = globalThis.innerWidth || 1280,
      h = globalThis.innerHeight || 720,
      nx = (p.x / w) * 2 - 1,
      ny = (p.y / h) * 2 - 1,
      off = Math.max(0, Math.abs(nx) - 1, Math.abs(ny) - 1);
    if (!Number.isFinite(nx + ny)) return CENTER;
    o.pan = clamp(nx * 0.65, -0.8, 0.8);
    o.gain = Math.max(floor, 1 / (1 + 1.8 * off));
    o.lp = off > 0.05 ? Math.max(1100, 7000 / (1 + 2.2 * off)) : 20000;
    // в тумане бой вдали от середины кадра глохнет; важное (floor) остаётся ясным
    if (!floor && this.weather?.has('fog')) {
      const r = Math.max(Math.abs(nx), Math.abs(ny)) - 0.35;
      if (r > 0) o.lp = Math.min(o.lp, Math.max(1100, 9000 / (1 + 5 * r)));
    }
    return o;
  }
  /** Башня или призма: номера у них общие. */
  private atTower(id: number, floor = 0) {
    const { towers, relays } = this.ctx.sim.state,
      t = towers.find(q => q.id === id) ?? relays.find(q => q.id === id);
    return t ? this.at(t.cell.x + 0.5, t.cell.z + 0.5, 1.5, floor) : CENTER;
  }
  private play(n: RecordName, bus: Bus, gain = 1, rate = 1, at: Place = CENTER, gap = 0, tail = 0) {
    // сигнал, удар по своим и решение игрока узнают и по силе: она почти не гуляет, меняется высота
    const wide = bus === 'ui' ? 0 : bus === 'mob' ? 1.2 : 0.5;
    if (SPELLS.has(n)) {
      this.boom = this.clock;
      this.hold(0.6);
    }
    if (ROAR[n]) this.roar = Math.max(this.roar, this.clock + ROAR[n]);
    if (bus !== 'mob') return this.engine!.shot(n, bus, gain * this.lords!.under(n) * 10 ** (span(-wide, wide / 2) / 20), rate, at, gap, tail);
    const kin = family(n),
      front = this.clock >= this.beat && at.gain > 0.9 && HEAVY.has(kin),
      plan = front ? BEAT.front : BEAT.back / (1 + 0.1 * this.stale(kin, 1.6)),
      ok = this.engine!.shot(n, bus, (gain * plan * 10 ** (span(-2.5, 1) / 20)) / Math.sqrt(1 + this.heat / 7), rate, at, gap);
    if (!ok) return false;
    this.heat++;
    this.wear(kin, 1.6);
    if (front) this.beat = this.clock + span(...BEAT.gap);
    return true;
  }
  /** Прозвучало важное: sec секунд ни один удар боя не выходит на передний план. */
  private hold(sec: number) {
    this.beat = Math.max(this.beat, this.clock + sec);
  }
  /** Потеря башни или луча, землекоп у стен — слышны и под метеором: заклинание, которое уже звучит или вот-вот начнётся, пропускает их вперёд. */
  private urgent() {
    this.hold(0.5);
    this.said = this.clock;
    this.engine!.bow(SPELLS, 0.4, 0.45);
  }
  /** Сколько раз звук повторился недавно; проходит за tau секунд. */
  private stale(n: string, tau: number) {
    const w = this.worn.get(n);
    return w ? w.k * Math.exp((w.at - this.clock) / tau) : 0;
  }
  private wear(n: string, tau: number) {
    const k = this.stale(n, tau) + 1,
      w = this.worn.get(n);
    if (w) ((w.k = k), (w.at = this.clock));
    else this.worn.set(n, { k, at: this.clock });
  }
  /** Своя постройка или улучшение: в затишье — в полный голос, посреди волны — коротко, подряд — всё тише. */
  private deed(n: RecordName, rate: number, at: Place, gap = 0, soft = 0.62) {
    const war = this.ctx.sim.state.phase === 'wave';
    if (this.play(n, 'main', (war ? soft : 1) / (1 + (war ? 0.4 : 0.2) * this.stale(n, 5)), rate, at, gap, war ? 0.55 : 0)) this.wear(n, 5);
  }
  private ui(n: Events['ui']) {
    if (this.awake) this.play(n, 'ui', 1, 1, CENTER, 0.05);
  }
  // ——— события правил
  level() {
    if (this.loading) void this.bank.records.load();
    this.playing = false;
    this.hunger.clear();
    this.asked.clear();
    this.turning.fill(0);
    this.rung.clear();
    for (const c of this.ctx.sim.state.crystals) {
      this.turning[c.id & 15] = c.turning;
      // продолженная партия: эти призмы уже отзвенели
      if (c.turning > 0) continue;
      for (const id of c.via) this.rung.add(id);
      if (c.tower !== null) this.rung.add(c.tower);
    }
    this.weather?.level(this.ctx.sim.level);
    this.sky?.level(this.ctx.sim.state);
    this.lords?.level();
    const { hp, maxHp } = this.ctx.sim.state.castle;
    this.alarm = hp < maxHp * 0.25 ? 2 : hp < maxHp * 0.5 ? 1 : 0;
    this.threat = this.goal = this.heat = this.look = this.beat = this.heavy = this.knock = this.roar = 0;
    this.owed = -1;
    this.said = this.boom = -9;
    this.worn.clear();
    this.hand.clear();
    this.engine?.clear();
    this.solo?.stop();
    this.music?.hush(1.2);
  }
  on(events: readonly SimEvent[]) {
    if (!events.length || !this.playing || !this.awake) return;
    this.torn = false;
    const s = this.ctx.sim.state;
    for (const e of events) this.lords!.hear(e, s) || hearWay(e, this.voice!) || this.sky!.hear(e, s) || this.hear(e);
    this.sky!.flush();
  }
  /** В этой же пачке событий луч порвался. */
  private torn = false;
  private hear(e: SimEvent) {
    const s = this.ctx.sim.state,
      { level } = this.ctx.sim;
    switch (e.e) {
      case 'shot': {
        const step = STEPS[(Math.random() * STEPS.length) | 0],
          // старшая башня бьёт ниже и весомее, напитанная двумя лучами — ярче
          grow = Math.min(4, e.level - 1),
          rate = (e.kind === 'frost' ? step : span(0.93, 1.07)) * (1 - 0.03 * grow) * (1 + 0.1 * e.boost);
        this.play(shotName(e.kind, e.path), 'mob', 0.9 + 0.06 * grow + 0.15 * e.boost, rate, this.atTower(e.tower), 0.06);
        break;
      }
      case 'death':
        // гибель целой стаи — россыпь, а не шквал: не больше дюжины в секунду на всех
        if (this.clock - this.died < 0.085) break;
        if (
          this.play(
            `die_${e.kind}`,
            'mob',
            Math.min(1.3, 0.85 + 0.15 * e.power),
            span(0.94, 1.06) / Math.min(1.2, 0.9 + 0.1 * e.power),
            this.at(e.x, e.z, e.layer === 'air' ? 2 : 0.5),
          )
        )
          this.died = this.clock;
        break;
      case 'strike':
        if (e.prey === 'castle') this.struck(s);
        else {
          // призма тоньше башни: удар по ней выше и суше
          const thin = s.relays.some(q => q.id === e.prey);
          this.play('hit', 'mob', thin ? 0.9 : 1.1, span(0.94, 1.06) * (thin ? 1.35 : 1), this.atTower(e.prey, 0.5), 0.16);
        }
        break;
      case 'built':
        this.deed(e.kind === 'relay' ? 'relay_up' : 'built', span(0.98, 1.02), this.atTower(e.tower), 0, 0.75);
        break;
      case 'upgraded':
        this.deed('upgraded', 1, this.atTower(e.tower), 0.08);
        break;
      case 'repaired':
        this.deed('repaired', span(0.96, 1.04), this.atTower(e.tower), 0.1, 0.8);
        break;
      case 'source':
        this.play('source', 'main');
        break;
      case 'crystal':
        this.play('crystal', 'main');
        break;
      case 'gone':
        this.hunger.delete(e.tower);
        this.asked.delete(e.tower);
        if (e.why === 'broken') {
          this.engine!.duck(0.45, 0.45);
          this.urgent();
        }
        this.rung.delete(e.tower);
        this.play(
          e.kind !== 'relay' ? e.why : e.why === 'broken' ? 'relay_down' : 'relay_off',
          'main',
          1,
          span(0.96, 1.04),
          this.at(e.cell.x + 0.5, e.cell.z + 0.5, 0.5, 0.6),
          0.1,
        );
        break;
      case 'cut': {
        // слышно всегда и ясно, сколько бы лучей ни погасло разом; бой на миг уступает
        const at = this.atTower(e.tower, 0.8);
        if (at !== CENTER) at.lp = 20000;
        this.torn = true;
        this.engine!.duck(0.55, 0.4);
        this.urgent();
        this.play('cut', 'main', 1, span(0.97, 1.03), at, 0.3);
        break;
      }
      case 'aimed':
        // включение луча услышит update, когда поворот кончится
        this.turning[e.crystal & 15] = e.tower === null ? 0 : 1e-3;
        if (e.auto) this.hand.delete(e.crystal);
        else this.hand.add(e.crystal);
        // порванный луч никуда не ушёл: об этом уже сказал cut
        if (this.torn && e.tower === null) break;
        this.play(
          'turn',
          'main',
          e.auto ? 0.45 : 1,
          e.tower === null ? 0.7 : 1,
          e.tower === null ? CENTER : this.atTower(e.tower, 0.5),
          0.05,
          // на скорости ×2 луч доходит вдвое быстрее: поворот не должен закрывать собой звон
          0.4 / this.ctx.run.speed,
        );
        break;
      case 'wave': {
        const g = level.gates[s.queue[0]?.gate ?? -1]?.cell;
        // рог трубит с той стороны, откуда идут первые
        let at = CENTER;
        if (g) {
          at = this.at(g.x + 0.5, g.z + 0.5, 0, 1);
          at.gain = 1;
          at.lp = 20000;
        }
        this.engine!.duck(1.6, 0.6);
        this.play('wave', 'main', 1, 1, at, 1);
        break;
      }
      case 'calm':
        this.play('calm', 'main', 1, 1, CENTER, 1);
        break;
      case 'fall':
        this.engine!.duck(5.2, 0.12);
        this.music!.hush(9);
        this.play('fall', 'main', 1, 1, CENTER, 5);
        break;
    }
  }
  /** Удар по замку: толпа бьёт часто, слышен тяжёлый удар раз в пару секунд и глухие между ними, тем громче, чем меньше осталось. */
  private struck(s: State) {
    const k = s.castle.hp / Math.max(1, s.castle.maxHp),
      now = k < 0.25 ? 2 : k < 0.5 ? 1 : 0;
    if (this.owed < 0) this.owed = this.clock;
    if (now > this.alarm) this.knock = this.heavy = 0;
    this.blow(s);
    if (now > this.alarm && s.castle.hp > 0) this.play('bell', 'main', 1, now === 2 ? 1.1225 : 1, CENTER, 2);
    this.alarm = Math.max(now, this.alarm);
  }
  /** Удар, который ещё не прозвучал: пережидает прежний, потерю башни или луча и начало заклинания, но не дольше SIEGE.wait, и не пропадает. */
  private owed = -1;
  private blow(s: State) {
    const late = this.clock - this.owed;
    // старый удар уже ни о чём не говорит: запись не пришла или бой стоял
    if (late > 2) this.owed = -1;
    if (late > 2 || (late < SIEGE.wait && (this.clock < this.knock || this.clock - this.said < 0.35 || this.clock - this.boom < 0.4))) return;
    const k = s.castle.hp / Math.max(1, s.castle.maxHp),
      c = this.ctx.sim.level.castle,
      heavy = this.clock >= this.heavy;
    if (!this.play('castle', 'hurt', (1.12 + 0.12 * (1 - k)) * (heavy ? 1 : SIEGE.soft), span(0.95, 1.05) * (heavy ? 1 : 0.92), this.at(c.x + 0.5, c.z + 0.5, 2, 0.75), 0.5)) return;
    this.owed = -1;
    this.knock = this.clock + span(...SIEGE.gap);
    if (heavy) {
      this.heavy = this.clock + SIEGE.step;
      this.engine!.duck(0.3, 0.42);
    } else this.engine!.yield(0.16, 0.65);
    this.engine!.bow(YIELDS, 0.2, 0.6);
    this.hold(heavy ? 0.45 : 0.3);
  }
  // ——— каждый кадр
  update(dt: number) {
    const { ctx } = this,
      e = this.engine;
    if (ctx.qa && !e) return;
    // записи — в фоне, когда игра уже показана: загрузку они не задерживают
    if (!this.loading) {
      this.loading = true;
      void this.bank.records.load();
    }
    // режем и печём понемногу; на паузе и заставке времени больше
    if (this.bank.left) this.bank.work(ctx.run.paused ? 5 : 1.5);
    if (!e) return;
    e.volume(ctx.settings.sound, ctx.settings.music);
    this.silent = this.muted ? this.silent + dt : 0;
    if (this.live) {
      if (this.silent >= 0.4 ? this.live.state === 'running' : this.silent === 0 && this.wasMuted) this.sync();
      this.wasMuted = this.muted;
    }
    if (!this.awake) return;
    this.clock += dt;
    this.heat *= Math.exp(-dt / 0.9);
    const s = ctx.sim.state,
      go = this.playing && !ctx.run.paused,
      run = go && s.phase !== 'over';
    e.fight(go);
    e.update();
    if ((this.look -= dt) <= 0) {
      this.look = 0.25;
      this.survey(s);
    }
    this.threat += (this.goal - this.threat) * (1 - Math.exp(-dt / (this.goal > this.threat ? 1.2 : 3)));
    this.solo!.update(dt);
    this.beams(s);
    this.sky!.update(dt, s, run);
    this.lords!.update(dt, s, run);
    if (this.owed >= 0 && run) this.blow(s);
    if (run) this.hungry(s.towers, dt);
    this.valley(s, run, dt);
    if (ctx.settings.music > 0) this.music!.update(this.threat, this.playing ? s.wave : 0, this.lords!.alive);
  }
  /** Раз в четверть секунды: угроза, толпа и огонь в кадре. */
  private survey(s: State) {
    const { stage, sim } = this.ctx;
    this.goal = this.playing ? Math.max(threatOf(s, sim.level), this.lords!.alive ? 0.6 : 0) : 0;
    let n = 0,
      sum = 0,
      f = 0,
      fs = 0;
    // толпу оцениваем по каждому восьмому: панорама — в среднем
    const step = Math.max(1, s.enemies.length >> 4);
    for (let i = 0; i < s.enemies.length; i += step) {
      const q = s.enemies[i];
      // летящий и роющий не топают
      if (q.layer === 'air' || q.layer === 'under' || !stage.sees(q.x, q.z, 2)) continue;
      n += step;
      sum += this.at(q.x, q.z, 0).pan * step;
    }
    const fires = Math.min(8, s.fires.length);
    for (let i = 0; i < fires; i++) {
      const q = s.fires[i];
      if (!stage.sees(q.x, q.z, 1)) continue;
      f++;
      fs += this.at(q.x, q.z, 0).pan;
    }
    this.hordeK = 1 - Math.exp(-n / 28);
    if (n) this.hordePan = (sum / n) * 0.8;
    this.sky!.survey(s);
    this.burnK = 1 - Math.exp(-f / 3);
    if (f) this.burnPan = fs / f;
  }
  /** Поворот луча кончился: звон у башни; второй луч на ту же башню — квартой выше. */
  private beams(s: State) {
    for (const c of s.crystals) {
      const i = c.id & 15,
        was = this.turning[i];
      if (was > 0 && c.turning <= 0) {
        this.turning[i] = 0;
        if (c.tower === null || !this.playing || this.chime(c)) continue;
        let n = 0;
        for (const q of s.crystals) if (q.tower === c.tower) n++;
        // свою переброску слышно поверх любого боя, самоходный луч звенит вполголоса
        const mine = this.hand.delete(c.id);
        if (mine && this.heat > 3) this.engine!.yield(0.22, 0.6);
        const loud = mine ? 1.45 / (1 + 0.12 * this.stale('lock', 5)) : 0.55;
        this.wear('lock', 5);
        this.play('lock', 'main', loud, n > 1 ? 1.3348 : 1, this.atTower(c.tower, mine ? 0.85 : 0.5), 0.04, s.phase === 'wave' ? 0.4 : 0);
      } else if (c.turning > 0) this.turning[i] = c.tower === null ? 0 : c.turning;
      else if (c.via.length && this.playing) this.chime(c);
    }
  }
  /** Луч впервые прошёл через призму — россыпь стекла у неё. true — луч кончается на самой призме, обычный звон не нужен. */
  private chime(c: Crystal) {
    let end = false;
    for (const r of this.ctx.sim.state.relays) {
      if (this.rung.has(r.id) || (c.tower !== r.id && !c.via.includes(r.id))) continue;
      this.rung.add(r.id);
      if (this.play('ring', 'main', 1, span(0.99, 1.01), this.atTower(r.id, 0.5), 0.1) && c.tower === r.id) end = true;
    }
    return end;
  }
  /** Голодные башни жалуются по очереди, тихо и редко. */
  private hungry(towers: Tower[], dt: number) {
    this.complain -= dt;
    let who: Tower | null = null,
      old = Infinity;
    for (const t of towers) {
      const had = this.hunger.get(t.id) ?? 0,
        // нужда мигает, когда маны на донышке: копим и забываем плавно
        k = t.hungry ? Math.min(1.5, had + dt) : Math.max(0, had - dt);
      if (k !== had) this.hunger.set(t.id, k);
      if (!t.hungry || k < HUNGER.wait) continue;
      const last = this.asked.get(t.id) ?? -99;
      if (last < old && this.clock - last > HUNGER.one) {
        old = last;
        who = t;
      }
    }
    if (!who || this.complain > 0) return;
    // пережидает долгое и громкое, но не дольше секунды с небольшим: дальше заклинание уступит само
    if (this.clock < this.roar && (this.patient += dt) < 1.2) return;
    this.patient = 0;
    this.engine!.bow(SPELLS, 0.5, 0.5);
    if (this.play('hungry', 'main', 1, 1, this.atTower(who.id, 0.7))) {
      if (this.heat > 3) this.engine!.yield(0.35, 0.65);
      this.asked.set(who.id, this.clock);
      this.complain = HUNGER.all;
    }
  }
  /** Фон: ветер сильнее у края карты, сверчки смолкают от угрозы, источник гудит из замка. */
  private valley(s: State, run: boolean, dt: number) {
    const L = this.loops!,
      W = this.weather!,
      { level } = this.ctx.sim,
      over = s.phase === 'over',
      c = level.castle,
      p = this.at(c.x + 0.5, c.z + 0.5, 3),
      near = p.gain,
      pan = p.pan;
    L.wind.set((0.7 + 0.5 * (1 - near) + 0.35 * this.threat) * W.air.wind, 0, 1.5);
    L.crickets.set((1 - Math.min(0.92, this.threat * 1.9)) * W.air.crickets, 0.25, this.threat > 0.1 ? 0.6 : 3);
    L.hum.set(over ? 0 : near * (0.6 + 0.4 * (s.store.mana / Math.max(1, s.store.max))), pan, over ? 1 : 0.4);
    L.horde.set(run ? this.hordeK : 0, this.hordePan, 0.35);
    L.burn.set(run ? this.burnK * 0.9 : 0, this.burnPan, 0.25);
    W.update(dt, this.threat, over);
    if (this.threat > 0.1 || over || !W.air.birds || (this.nature -= dt) > 0) return;
    this.nature = span(14, 34);
    this.spot.pan = span(-0.8, 0.8);
    this.spot.gain = span(0.5, 1);
    this.spot.lp = 3500;
    this.play(Math.random() < 0.6 ? 'owl' : 'bird', 'amb', 1, span(0.95, 1.05), this.spot);
  }
}
