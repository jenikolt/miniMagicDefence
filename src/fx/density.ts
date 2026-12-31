// Запас густоты: сколько места осталось эффекту там, где только что было то же самое. Пять Вихрей в одной точке — не пять воронок.
// Сами удары считает бой; здесь решается только, насколько пышно их рисовать.
const MANY = 40;
export class Density {
  private x = new Float32Array(MANY);
  private z = new Float32Array(MANY);
  private r = new Float32Array(MANY);
  private t = new Float32Array(MANY).fill(-99);
  private k = new Int8Array(MANY);
  private head = 0;
  reset() {
    this.t.fill(-99);
  }
  /** Удар вида kind по кругу r в момент now: доля пышности 1..0.1. Своих рядом считает целиком, чужих чуть больше чем вполовину: место одно на всех. */
  take(kind: number, x: number, z: number, r: number, now: number) {
    let sum = 0;
    for (let i = 0; i < MANY; i++) {
      const age = now - this.t[i];
      if (age > 1.1 || age < 0) continue;
      const d = Math.hypot(this.x[i] - x, this.z[i] - z),
        reach = (this.r[i] + r) * 0.75;
      if (d >= reach) continue;
      sum += (1 - (d / reach) * 0.6) * (1 - age * 0.6) * (this.k[i] === kind ? 1 : 0.6);
    }
    const i = (this.head = (this.head + 1) % MANY);
    this.x[i] = x;
    this.z[i] = z;
    this.r[i] = r;
    this.t[i] = now;
    this.k[i] = kind;
    return Math.max(0.1, 1 / (1 + sum));
  }
}
