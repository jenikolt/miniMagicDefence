// Записи: наборы mp3 грузятся в фоне по одному, декодируются вне главного потока и режутся на звуки между кадрами.
// Собирает их tools/audio.mjs, он же пишет clips.json: где в наборе лежит каждый звук и какой он громкости.
import index from '../../assets/audio/clips.json';
import lv from './levels.json';
import { db, type Samples } from './dsp';
export type RecordName = keyof typeof lv;
export type PackName = keyof typeof index.packs;
/** Громкость каждого звука на слух, дБ: удар — самое громкое окно 60 мс, петля — среднее. Баланс меняется здесь, без пересборки записей. */
export const LEVELS: Record<string, number> = lv;
/** [начало, длина, громкость в файле]: секунды и дБ. */
export const CLIPS = index.clips as unknown as Record<string, { pack: PackName; takes: [number, number, number][] }>;
export const PACKS = index.packs;
/** Готовый звук: один или два канала. */
export interface Clip {
  ch: Samples[];
  sr: number;
}
/** Декодированный набор: AudioBuffer в игре, простой объект в проверках. */
export type Pack = Pick<AudioBuffer, 'numberOfChannels' | 'sampleRate' | 'length' | 'getChannelData'>;
/** Одни декодеры оставляют тишину, которую добавил кодек, другие убирают. Сдвиг узнаём по щелчку-метке в начале набора, с. */
export function shiftOf(p: Pack) {
  const d = p.getChannelData(0),
    n = Math.min(d.length, Math.round(0.14 * p.sampleRate));
  let at = 0;
  for (let i = 1; i < n; i++) if (Math.abs(d[i]) > Math.abs(d[at])) at = i;
  return at / p.sampleRate - index.mark;
}
export function slice(p: Pack, shift: number, name: string, i: number): Clip {
  const [at, len, loud] = CLIPS[name].takes[i],
    sr = p.sampleRate,
    from = Math.max(0, Math.round((at + shift) * sr)),
    g = db(LEVELS[name] - loud),
    ch: Samples[] = [];
  for (let c = 0; c < p.numberOfChannels; c++) {
    const d = p.getChannelData(c).slice(from, from + Math.round(len * sr)) as Samples;
    for (let k = 0; k < d.length; k++) d[k] *= g;
    ch.push(d);
  }
  return { ch, sr };
}
export class Records {
  private packs = new Map<PackName, { p: Pack; shift: number }>();
  private done = new Set<PackName>();
  private queue: [name: string, i: number][] = [];
  private busy = false;
  /** Этот набор ждут сейчас: он качается следующим. */
  private first: PackName | null = null;
  constructor(
    private url: (path: string) => string,
    private few: number,
    private ready: (key: string, c: Clip) => void,
  ) {}
  /** Скачать недостающее. Не вышло — попробуем при следующей партии, а пока этих звуков нет. */
  async load() {
    if (this.busy) return;
    this.busy = true;
    const plan = (Object.keys(PACKS) as PackName[]).filter(n => !this.done.has(n));
    while (plan.length) {
      const [n] = plan.splice(Math.max(0, plan.indexOf(this.first!)), 1);
      try {
        const { sr } = PACKS[n],
          res = await fetch(this.url(`audio/${n}.mp3`));
        if (!res.ok) throw new Error(String(res.status));
        this.put(n, await new OfflineAudioContext(1, 1, sr).decodeAudioData(await res.arrayBuffer()));
      } catch (e) {
        console.warn('Звуки недоступны:', n, (e as Error).message);
      }
    }
    this.busy = false;
  }
  /** Звук нужен прямо сейчас: его набор — вперёд, его вырезка — первой. Нескачанное попробуем снова. */
  hurry(name: string) {
    this.first = CLIPS[name].pack;
    this.queue.sort(([a], [b]) => +(b === name) - +(a === name));
    if (!this.done.has(this.first)) void this.load();
  }
  /** Набор декодирован: его звуки встают в очередь, первые варианты — вперёд. */
  put(n: PackName, p: Pack) {
    this.done.add(n);
    this.packs.set(n, { p, shift: shiftOf(p) });
    for (let i = 0; i < this.few; i++) for (const c in CLIPS) if (CLIPS[c].pack === n && i < CLIPS[c].takes.length) this.queue.push([c, i]);
  }
  get left() {
    return this.queue.length;
  }
  /** Вырезать один звук. Весь набор роздан — отпускаем его. */
  step() {
    const [name, i] = this.queue.shift()!,
      { pack } = CLIPS[name],
      { p, shift } = this.packs.get(pack)!;
    this.ready(`${name}:${i}`, slice(p, shift, name, i));
    if (!this.queue.some(([c]) => CLIPS[c].pack === pack)) this.packs.delete(pack);
  }
}
