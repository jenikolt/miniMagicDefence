// Кладовая: записи и ноты инструментов становятся буферами мелкими порциями между кадрами, каждая один раз за игру.
import { cook, type Take } from './dsp';
import { INSTRUMENTS } from './instruments';
import { CLIPS, Records, type Clip } from './records';
/** Зерно из имени: у каждой ноты своё и постоянное. */
export const seedOf = (name: string) => [...name].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);
export class Bank {
  readonly takes = new Map<string, Clip>();
  readonly records: Records;
  private bufs = new Map<string, AudioBuffer>();
  private last = new Map<string, number>();
  private queue = Object.keys(INSTRUMENTS);
  private job: Generator<void, Take> | null = null;
  constructor(
    private few = 9,
    url = (p: string) => p,
  ) {
    this.records = new Records(url, few, (key, c) => this.takes.set(key, c));
  }
  get left() {
    return this.records.left + this.queue.length;
  }
  /** Поработать не дольше ms (плюс один шаг). */
  work(ms: number) {
    if (!this.left) return;
    const end = performance.now() + ms;
    while (this.left && performance.now() < end) this.step();
  }
  step() {
    if (this.records.left) return this.records.step();
    const n = this.queue[0];
    this.job ??= cook(INSTRUMENTS[n], seedOf(n));
    const r = this.job.next();
    if (!r.done) return;
    this.takes.set(n + ':0', { ch: [r.value.d], sr: r.value.sr });
    this.queue.shift();
    this.job = null;
  }
  private buffer(ac: BaseAudioContext, key: string) {
    let b = this.bufs.get(key);
    if (b) return b;
    const t = this.takes.get(key);
    if (!t) return null;
    b = ac.createBuffer(t.ch.length, t.ch[0].length, t.sr);
    t.ch.forEach((d, c) => b!.copyToChannel(d, c));
    this.bufs.set(key, b);
    this.takes.delete(key);
    return b;
  }
  has(name: string) {
    return this.takes.has(name + ':0') || this.bufs.has(name + ':0');
  }
  /** Петля или нота; null — ещё не готова. */
  one(ac: BaseAudioContext, name: string) {
    return this.buffer(ac, name + ':0');
  }
  /** Случайный из готовых вариантов, не тот же, что в прошлый раз; null — запись ещё не пришла. */
  shot(ac: BaseAudioContext, name: string) {
    const n = Math.min(this.few, CLIPS[name].takes.length),
      prev = this.last.get(name) ?? -1,
      from = (Math.random() * n) | 0;
    let same: AudioBuffer | null = null;
    for (let q = 0; q < n; q++) {
      const i = (from + q) % n,
        b = this.buffer(ac, `${name}:${i}`);
      if (!b) continue;
      if (i === prev) {
        same = b;
        continue;
      }
      this.last.set(name, i);
      return b;
    }
    return same;
  }
}
