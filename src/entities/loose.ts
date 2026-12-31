// Вольный строй: правила водят отряд плотной кучей, картинка раздвигает соседей на экране, чтобы каждого было видно.
// На бой не влияет: сдвиг живёт только здесь, до REACH клеток, и не заводит на склон, в воду, в стену и в башню.
import type { Level } from '../sim/schema';
import type { Layer } from '../sim/schema';
export interface Loose {
  kind: string;
  layer: Layer;
  /** Место по правилам. */
  rx: number;
  rz: number;
  /** Сдвиг картинки, клетки. */
  ox: number;
  oz: number;
  dead: number;
}
const REACH = 1.5,
  /** Сколько места на экране просит фигура, игровые пиксели: вбок и вглубь (задний ряд виден поверх переднего). */
  WIDE = 25,
  DEEP = 15,
  /** Крупные просят больше. */
  BULK: Record<string, number> = { armor: 1.2, siege: 1.35, pack: 0.9, infantry: 0.9 },
  PUSH = 0.085, // клеток за шаг при полном наложении
  HOME = 0.035; // доля сдвига, которая возвращается за шаг
export class Crowd {
  private head = new Int16Array(0);
  private link = new Int16Array(512);
  /** can — можно ли показать стоящего в (rx, rz) в точке (x, z). */
  constructor(private can: (rx: number, rz: number, x: number, z: number) => boolean) {}
  /** Один шаг: list — все, кого рисуем. */
  step(list: readonly Loose[], level: Level) {
    const S = level.size,
      n = Math.min(list.length, 512);
    if (this.head.length !== S * S) this.head = new Int16Array(S * S);
    const { head, link } = this;
    head.fill(-1);
    const cell = (v: number) => Math.max(0, Math.min(S - 1, Math.floor(v)));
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
        continue;
      }
      const x = f.rx + f.ox,
        z = f.rz + f.oz,
        bulk = BULK[f.kind] ?? 1;
      let pu = 0,
        pv = 0;
      for (let cz = Math.max(0, cell(z) - 1); cz <= Math.min(S - 1, cell(z) + 1); cz++)
        for (let cx = Math.max(0, cell(x) - 1); cx <= Math.min(S - 1, cell(x) + 1); cx++)
          for (let j = head[cz * S + cx]; j >= 0; j = link[j]) {
            if (j === i) continue;
            const q = list[j];
            if ((q.layer === 'air') !== (f.layer === 'air')) continue;
            const w = (bulk + (BULK[q.kind] ?? 1)) / 2,
              dx = x - q.rx - q.ox,
              dz = z - q.rz - q.oz;
            let u = ((dx - dz) * 20) / (WIDE * w),
              v = ((dx + dz) * 10) / (DEEP * w);
            const d = Math.hypot(u, v);
            if (d >= 1) continue;
            if (d < 1e-3) {
              u = i < j ? 1 : -1;
              v = 0;
            }
            const k = (1 - d) / Math.max(d, 1e-3);
            pu += u * k;
            pv += v * k;
          }
      const l = Math.hypot(pu, pv),
        s = l > 1 ? PUSH / l : PUSH;
      // экран → мир: вбок (1, −1), вглубь (1, 1)
      let ox = f.ox * (1 - HOME) + (pu + pv) * s,
        oz = f.oz * (1 - HOME) + (pv - pu) * s;
      const far = Math.hypot(ox, oz);
      if (far > REACH) {
        ox *= REACH / far;
        oz *= REACH / far;
      }
      if (this.can(f.rx, f.rz, f.rx + ox, f.rz + oz)) {
        f.ox = ox;
        f.oz = oz;
      } else if (this.can(f.rx, f.rz, f.rx + ox, f.rz + f.oz)) f.ox = ox;
      else if (this.can(f.rx, f.rz, f.rx + f.ox, f.rz + oz)) f.oz = oz;
      else if (!this.can(f.rx, f.rz, x, z)) {
        f.ox *= 0.85;
        f.oz *= 0.85;
      }
    }
  }
}
