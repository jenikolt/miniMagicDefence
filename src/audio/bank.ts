// Кладовая: рецепты выпекаются в буферы мелкими порциями между кадрами, каждый один раз за игру.
import { cook, type Recipe, type Take } from './dsp';
import { FIGHT } from './shots-fight';
import { PLAY } from './shots-play';
import { INSTRUMENTS } from './instruments';
import { BEDS } from './beds';
export type ShotName = keyof typeof FIGHT | keyof typeof PLAY;
export const SHOTS = { ...FIGHT, ...PLAY } as Record<ShotName, Recipe>;
export const BOOK: Record<string, Recipe> = { ...SHOTS, ...BEDS, ...INSTRUMENTS };
/** Зерно из имени: у каждого звука своё и постоянное. */
export const seedOf = (name: string) => [...name].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);
export class Bank {
  readonly takes = new Map<string, Take>();
  private bufs = new Map<string, AudioBuffer>();
  private last = new Map<string, number>();
  private queue: string[] = [];
  private job: { key: string; g: Generator<void, Take> } | null = null;
  constructor(private few = 9) {
    const add = (key: string) => this.queue.includes(key) || this.queue.push(key);
    // сначала то, что нужно на заставке и в первую минуту
    for (const n of ['tap', 'open', 'close', 'pick', 'deny', 'wind', 'built', 'turn', 'lock', 'crickets', 'hum']) add(n + ':0');
    for (const n in INSTRUMENTS) add(n + ':0');
    for (const n in SHOTS) add(n + ':0');
    for (const n in BEDS) add(n + ':0');
    for (const n in SHOTS) for (let i = 1; i < this.kinds(n); i++) add(`${n}:${i}`);
  }
  private kinds(name: string) {
    return Math.min(this.few, BOOK[name].n ?? 1);
  }
  get left() {
    return this.queue.length;
  }
  /** Поработать не дольше ms (плюс один шаг). */
  work(ms: number) {
    if (!this.queue.length) return;
    const end = performance.now() + ms;
    while (this.queue.length && performance.now() < end) this.step();
  }
  step() {
    if (!this.job) {
      const key = this.queue[0],
        [n, i] = key.split(':');
      this.job = { key, g: cook(BOOK[n], seedOf(n), +i) };
    }
    const { key, g } = this.job,
      r = g.next();
    if (!r.done) return;
    this.takes.set(key, r.value);
    this.queue.splice(this.queue.indexOf(key), 1);
    this.job = null;
  }
  private buffer(ac: BaseAudioContext, key: string) {
    let b = this.bufs.get(key);
    if (b) return b;
    const t = this.takes.get(key);
    if (!t) return null;
    b = ac.createBuffer(1, t.d.length, t.sr);
    b.copyToChannel(t.d, 0);
    this.bufs.set(key, b);
    this.takes.delete(key);
    return b;
  }
  /** Петля или нота; null — ещё не готова. */
  one(ac: BaseAudioContext, name: string) {
    return this.buffer(ac, name + ':0');
  }
  /** Случайный из готовых вариантов, не тот же, что в прошлый раз; null — ещё не испечён. */
  shot(ac: BaseAudioContext, name: string) {
    const n = this.kinds(name),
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
