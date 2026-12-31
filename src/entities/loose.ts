// Вольный строй: правила водят отряд плотной кучей, картинка раздвигает соседей на экране, чтобы каждого было видно.
// На бой не влияет: сдвиг живёт только здесь, до REACH клеток, и не заводит на склон, в воду, в стену и в башню.
import type { Level } from '../sim/schema';
import type { Layer } from '../sim/schema';
export interface Loose {
  id: number;
  kind: string;
  /** Вожак: рядовые расступаются перед ним, сам идёт точно по правилам. */
  big: boolean;
  layer: Layer;
  /** Место по правилам. */
  rx: number;
  rz: number;
  /** Сдвиг картинки, клетки. */
  ox: number;
  oz: number;
  /** Скорость сдвига, клеток за шаг. */
  vx: number;
  vz: number;
  dead: number;
  /** Стоит: бьёт, пьёт или лежит — без нужды не переступает. */
  still: boolean;
  /** Замах, глоток, лежит: ноги заняты, вбок не едет совсем. */
  busy: boolean;
  /** Кого бьёт вплотную: середина цели; far < 0 — никого. far — не дальше стольких клеток от неё. */
  tx: number;
  tz: number;
  far: number;
  /** Пройдено клеток: от него зависит, где в строю идёт. */
  way: number;
  /** Своё место в строю: одному нужно больше простора, другому меньше. */
  room: number;
  /** Сколько соседей рядом, сглажено. */
  near: number;
  /** Сколько соседей заслоняют спереди, сглажено. */
  over: number;
}
const REACH = 1.5,
  /** Сколько места на экране просит фигура, игровые пиксели: вбок и вглубь (задний ряд виден поверх переднего). */
  WIDE = 27,
  DEEP = 19,
  /** Крупные просят больше. */
  BULK: Record<string, number> = { armor: 1.2, siege: 1.35, pack: 0.85, infantry: 0.95, warlord: 2.1, brood: 2.8, wyrm: 2.2, mole: 2.8 },
  PUSH = 0.11, // клеток за шаг при полном наложении
  HOME = 0.03, // доля сдвига, которая возвращается за шаг
  /** Быстрее этого никто не отходит вбок, клеток за шаг: идущий и стоящий. */
  PACE = 0.034,
  SHUFFLE = 0.013,
  /** Насколько идущий гуляет по строю и на сколько держатся врозь кучки, клетки: без этого толпа укладывается сотами. */
  ROAM = 0.45,
  BAND = 0.8;
export class Crowd {
  private head = new Int16Array(0);
  private link = new Int16Array(512);
  /** can — можно ли показать стоящего в (rx, rz) в точке (x, z). */
  constructor(private can: (rx: number, rz: number, x: number, z: number) => boolean) {}
  /** Один шаг: list — все, кого рисуем; rush — расставить сразу, без оглядки на скорость. */
  step(list: readonly Loose[], level: Level, rush = false) {
    const S = level.size,
      n = Math.min(list.length, 512);
    if (this.head.length !== S * S) this.head = new Int16Array(S * S);
    const { head, link } = this;
    head.fill(-1);
    const cell = (v: number) => (v < 0 ? 0 : v >= S ? S - 1 : v | 0);
    for (let i = 0; i < n; i++) {
      const f = list[i];
      if (f.dead >= 0 || f.layer === 'under') continue;
      const c = cell(f.rz + f.oz) * S + cell(f.rx + f.ox);
      link[i] = head[c];
      head[c] = i;
    }
    for (let i = 0; i < n; i++) {
      const f = list[i];
      if (f.dead >= 0) continue;
      if (f.layer === 'under') {
        f.ox *= 0.8;
        f.oz *= 0.8;
        f.vx = f.vz = f.near = f.over = 0;
        continue;
      }
      const x = f.rx + f.ox,
        z = f.rz + f.oz,
        bulk = (BULK[f.kind] ?? 1) * (f.big ? 1 : f.room),
        air = f.layer === 'air',
        x0 = cell(x - 1),
        x1 = cell(x + 1),
        z1 = cell(z + 1);
      let pu = 0,
        pv = 0,
        near = 0,
        over = 0;
      for (let cz = cell(z - 1); cz <= z1; cz++)
        for (let cx = x0; cx <= x1; cx++)
          for (let j = head[cz * S + cx]; j >= 0; j = link[j]) {
            if (j === i) continue;
            const q = list[j];
            if ((q.layer === 'air') !== air || (f.big && !q.big)) continue;
            const w = (bulk + (BULK[q.kind] ?? 1) * (q.big ? 1 : q.room)) / 2,
              dx = x - q.rx - q.ox,
              dz = z - q.rz - q.oz;
            let u = ((dx - dz) * 20) / (WIDE * w),
              // перед вожаком (ближе к зрителю) расступаются шире: видно его до пояса и ниже
              v = ((dx + dz) * 10) / (DEEP * w * (q.big && !f.big && dx + dz > 0 ? 2.4 : 1));
            const d = Math.sqrt(u * u + v * v);
            if (d >= 1.25) continue;
            near++;
            if (d >= 1) continue;
            if (dx + dz < 0) over++;
            if (d < 1e-3) {
              u = f.id < q.id ? 1 : -1;
              v = 0;
            }
            const k = (1 - d) / Math.max(d, 1e-3);
            pu += u * k;
            pv += v * k;
          }
      f.near += (near - f.near) * (rush ? 0.3 : 0.04);
      f.over += (over - f.over) * (rush ? 0.3 : 0.04);
      const l = Math.sqrt(pu * pu + pv * pv),
        s = l > 1 ? PUSH / l : PUSH,
        // идущий то нагоняет соседей, то отстаёт; стоящий никуда не гуляет
        a = f.way * 0.8 + f.id * 2.4,
        b = (f.id >> 2) * 2.4,
        hx = f.big ? 0 : Math.sin(a) * ROAM + Math.sin(b) * BAND,
        hz = f.big ? 0 : Math.cos(a * 0.73) * ROAM + Math.cos(b * 1.7) * BAND;
      // экран → мир: вбок (1, −1), вглубь (1, 1)
      let vx = (hx - f.ox) * HOME + (pu + pv) * s,
        vz = (hz - f.oz) * HOME + (pv - pu) * s;
      const want = Math.sqrt(vx * vx + vz * vz),
        // мелкая толкотня не в счёт: иначе плотная толпа дрожит
        rest = f.still ? 0.008 : 0.002,
        top = rush ? PUSH : f.still ? SHUFFLE : PACE,
        go = f.busy && !rush ? 0 : want > rest ? Math.min(top, want - rest) / want : 0;
      vx *= go;
      vz *= go;
      if (!rush) {
        vx = f.vx + (vx - f.vx) * 0.3;
        vz = f.vz + (vz - f.vz) * 0.3;
      }
      let ox = f.ox + vx,
        oz = f.oz + vz;
      // бьёт вплотную: обходит цель кругом, но не отступает от неё
      if (f.far >= 0) {
        const gx = f.tx - f.rx - ox,
          gz = f.tz - f.rz - oz,
          g = Math.sqrt(gx * gx + gz * gz),
          k = g > f.far ? Math.min(g - f.far, rush ? 1 : 0.05) / g : 0;
        ox += gx * k;
        oz += gz * k;
      }
      const far = Math.sqrt(ox * ox + oz * oz);
      if (far > REACH) {
        ox *= REACH / far;
        oz *= REACH / far;
      }
      const wx = f.ox,
        wz = f.oz;
      if (this.can(f.rx, f.rz, f.rx + ox, f.rz + oz)) {
        f.ox = ox;
        f.oz = oz;
      } else if (this.can(f.rx, f.rz, f.rx + ox, f.rz + f.oz)) f.ox = ox;
      else if (this.can(f.rx, f.rz, f.rx + f.ox, f.rz + oz)) f.oz = oz;
      else if (!this.can(f.rx, f.rz, x, z)) {
        // впереди уступ или башня: возвращается к своему месту скорым шагом
        const d = Math.sqrt(f.ox * f.ox + f.oz * f.oz),
          k = Math.max(0, 1 - 0.09 / (d || 1));
        f.ox *= k;
        f.oz *= k;
      }
      f.vx = Math.max(-PACE, Math.min(PACE, f.ox - wx));
      f.vz = Math.max(-PACE, Math.min(PACE, f.oz - wz));
    }
  }
}
