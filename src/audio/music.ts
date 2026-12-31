// Музыка: спокойная арфа и дышащий аккорд; с угрозой светлый слой уходит, входят низкие смычки и бубен.
// Такты сочиняются на ходу по часам AudioContext с запасом вперёд, редкие кадры ритму не мешают.
import { rng } from '../core/anim';
import type { Bank } from './bank';
import { Glide, type Engine } from './engine';
import { INSTRUMENTS, keyOf, nearest, type InstName } from './instruments';
export interface Hit {
  i: InstName;
  /** MIDI. */
  n: number;
  /** Доля такта и длина, четверти. */
  at: number;
  len: number;
  g: number;
  dark: boolean;
}
export const BPM = 58;
export const BEATS = 4;
const AHEAD = 0.6;
/** Ре дорийский: покой с открытым верхом. */
const LIGHT = [
    [50, 57, 62, 65, 69, 76],
    [50, 55, 59, 62, 67, 74],
    [48, 57, 60, 64, 69, 72],
    [50, 57, 62, 64, 69, 74],
  ],
  /** Ре фригийский: полутон сверху давит. */
  DARK = [
    [50, 53, 57, 62, 65],
    [51, 55, 58, 63, 67],
    [50, 53, 57, 62, 65],
    [48, 51, 55, 60, 63],
  ],
  ROOTS = [38, 39, 38, 36];
/** Один такт. bar — номер с начала, threat — угроза 0..1, wave — номер волны: с ростом волн добавляются голоса. */
export function compose(bar: number, threat: number, wave: number, r: () => number): Hit[] {
  const hits: Hit[] = [],
    q = bar % 4,
    dark = threat > 0.4,
    chord = (dark ? DARK : LIGHT)[q],
    phrase = bar % 16,
    put = (i: InstName, n: number, at: number, len: number, g: number, d = false) => hits.push({ i, n, at, len, g, dark: d });
  if (threat < 0.12) {
    // после двенадцати тактов — тишина, слышна долина
    if (phrase >= 12) return hits;
    if (phrase === 11) {
      put('harp', 62, 0, 4, 0.3);
      return hits;
    }
  }
  put('pad', chord[0], 0, 5, 0.3);
  put('pad', chord[2], 0, 5, 0.22);
  if (wave >= 6 || phrase >= 4) put('pad', chord[1], 0, 5, 0.18);
  const busy = dark ? 0.32 : phrase < 2 ? 0.3 : 0.55;
  for (let k = 0; k < 8; k++) {
    if (k && r() > busy) continue;
    const up = k < 4 ? k : 7 - k,
      n = chord[Math.min(chord.length - 1, up + (r() < 0.35 ? 1 : 0))];
    put('harp', n + (!dark && k === 4 && r() < 0.3 ? 12 : 0), k / 2 + r() * 0.03, 3, (k % 4 ? 0.2 : 0.3) * (0.8 + r() * 0.4));
  }
  if (!dark && phrase % 4 === 3 && r() < 0.7) put('bell', [74, 81, 76][(r() * 3) | 0], 2, 4, 0.13);
  if (threat > 0.12) {
    const root = dark ? ROOTS[q] : 38;
    put('low', root, 0, 4.4, 0.34, true);
    if (threat > 0.55 || wave >= 10) put('low', root + 7, 0, 4.4, 0.18, true);
    put('drum', 50, 0, 1, 0.42, true);
    if (threat > 0.3) put('drum', 50, 2.5, 1, 0.26, true);
    if (threat > 0.55) for (const at of [1, 3, 3.5]) put('drum', 50, at, 1, 0.22, true);
    if (threat > 0.8) for (const at of [0.5, 1.5, 2]) put('drum', 50, at, 1, 0.18, true);
  }
  return hits.sort((a, b) => a.at - b.at);
}
export class Music {
  private light: GainNode;
  private dark: GainNode;
  private gLight: Glide;
  private gDark: Glide;
  private queue: Hit[] = [];
  private head = 0;
  private bar = 0;
  private t0 = 0;
  /** Молчать до этого времени. */
  private rest = 0;
  private r = rng((Math.random() * 1e9) | 0);
  private keys = Object.keys(INSTRUMENTS);
  private ready = false;
  readonly live = new Set<{ s: AudioBufferSourceNode; g: GainNode }>();
  constructor(
    private e: Engine,
    private bank: Bank,
    out: AudioNode = e.music,
  ) {
    this.light = e.ac.createGain();
    this.dark = e.ac.createGain();
    this.light.connect(out);
    this.dark.connect(out);
    this.gLight = new Glide(this.light.gain);
    this.gDark = new Glide(this.dark.gain);
    this.gLight.to(1, 0, 0);
    this.gDark.to(0, 0, 0);
  }
  update(threat: number, wave: number) {
    const { ac } = this.e,
      now = ac.currentTime,
      spb = 60 / BPM;
    if (now < this.rest) return;
    this.gLight.to(1 - 0.5 * threat, now, 0.8);
    // низкие смычки и бубен живут под боем, где он тише всего: в гуще волны поднимаются, чтобы не пропасть
    this.gDark.to(Math.min(1, threat * 1.5) * (1 + 0.8 * threat), now, 0.8);
    if (!this.ready) {
      if (!this.keys.every(k => this.bank.one(ac, k))) return;
      this.ready = true;
    }
    // кадр завис или музыку включили заново: такт начинается сейчас
    if (!this.t0 || this.t0 + BEATS * spb < now) {
      this.t0 = now + 0.1;
      this.queue = compose(this.bar++, threat, wave, this.r);
      this.head = 0;
    }
    for (let guard = 0; guard < 2; guard++) {
      while (this.head < this.queue.length) {
        const h = this.queue[this.head],
          at = this.t0 + h.at * spb;
        if (at > now + AHEAD) return;
        if (at > now - 0.05) this.note(h, Math.max(now, at), spb);
        this.head++;
      }
      if (this.t0 + BEATS * spb > now + AHEAD) return;
      this.t0 += BEATS * spb;
      this.queue = compose(this.bar++, threat, wave, this.r);
      this.head = 0;
    }
  }
  private note(h: Hit, at: number, spb: number) {
    const { ac } = this.e,
      base = nearest(h.i, h.n),
      buf = this.bank.one(ac, keyOf(h.i, base))!,
      s = ac.createBufferSource(),
      g = ac.createGain(),
      drum = h.i === 'drum',
      rate = drum ? 0.97 + 0.06 * this.r() : 2 ** ((h.n - base) / 12),
      p = { s, g };
    s.buffer = buf;
    s.playbackRate.value = rate;
    g.gain.setValueAtTime(h.g, at);
    s.connect(g).connect(h.dark ? this.dark : this.light);
    s.start(at);
    const off = at + h.len * spb;
    if (!drum && off < at + buf.duration / rate) {
      g.gain.setTargetAtTime(0, off, 0.25);
      s.stop(off + 1.6);
    }
    this.live.add(p);
    s.onended = () => {
      this.live.delete(p);
      s.disconnect();
      g.disconnect();
    };
  }
  /** Оборвать за полсекунды и молчать sec секунд. */
  hush(sec: number) {
    const now = this.e.ac.currentTime;
    for (const p of this.live) {
      p.g.gain.cancelScheduledValues(now);
      p.g.gain.setTargetAtTime(0, now, 0.15);
      p.s.stop(now + 0.9);
    }
    this.rest = now + sec;
    this.t0 = 0;
    this.bar = 0;
    this.queue = [];
    this.head = 0;
  }
}
