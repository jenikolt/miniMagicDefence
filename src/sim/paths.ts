// Мост к вычислительному ядру (wasm/paths.rs): поле расстояний по всей карте. Только этот файл видит память WebAssembly.
// Ядро одно на страницу, своего состояния между вызовами не хранит: вход пишется перед счётом, итог сразу копируется.
import bytes from './paths.wasm';
interface Core {
  memory: WebAssembly.Memory;
  at(k: number): number;
  build(size: number, seeds: number, wall: number, look: number): void;
}
/** Наибольшая карта, 128×128 клеток: столько памяти отведено в ядре. */
const MAX = 128 * 128;
const core = new WebAssembly.Instance(new WebAssembly.Module(bytes as BufferSource)).exports as unknown as Core,
  // память ядра не растёт, поэтому виды на неё постоянны
  B = core.memory.buffer,
  cost = new Float32Array(B, core.at(0), MAX),
  open = new Uint8Array(B, core.at(1), MAX),
  wall = new Uint8Array(B, core.at(2), MAX),
  seed = new Uint32Array(B, core.at(3), MAX),
  from = new Float32Array(B, core.at(4), MAX),
  dist = new Float32Array(B, core.at(5), MAX),
  next = new Int16Array(B, core.at(6), MAX),
  aim = new Int16Array(B, core.at(7), MAX);
export interface Paths {
  size: number;
  /** Цена шага и проходимость клеток; tower — id башни в клетке, 0 — нет. */
  cost: Float32Array;
  open: Uint8Array;
  tower: Int32Array;
  dist: Float32Array;
  next: Int16Array;
  aim: Int16Array;
}
/** Посчитать пути ко всем истокам: seeds — клетки, d — начальные расстояния (нет — нули), price — цена прохода через башню.
 * look — нужен ли взгляд вперёд (aim): он вдвое дороже самого поля, и без врагов не нужен. */
export function spread(p: Paths, seeds: readonly number[], price: number, look: boolean, d?: readonly number[]) {
  const n = p.size * p.size;
  if (n > MAX || seeds.length > MAX) throw new Error(`карта ${p.size}×${p.size} не помещается в ядро дорог`);
  cost.set(p.cost);
  open.set(p.open);
  for (let i = 0; i < n; i++) wall[i] = p.tower[i] ? 1 : 0;
  for (let i = 0; i < seeds.length; i++) {
    seed[i] = seeds[i];
    from[i] = d ? d[i] : 0;
  }
  core.build(p.size, seeds.length, price, +look);
  p.dist.set(dist.subarray(0, n));
  p.next.set(next.subarray(0, n));
  if (look) p.aim.set(aim.subarray(0, n));
}
