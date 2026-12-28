// Запас экземпляров: один буфер на слой. Первые fixed мест переписываются каждый кадр, остальные — кольцо «записал и забыл»:
// движение и угасание считает шейдер по времени рождения, процессор платит только за рождение.
import * as THREE from 'three';

/** Часы эффектов: x — игровое время (стоит на паузе), y — время сцены. */
export interface Clocks {
  game: number;
  scene: number;
}
export class Pool {
  readonly data: Float32Array;
  readonly geo = new THREE.InstancedBufferGeometry();
  readonly meshes: THREE.Mesh[] = [];
  private buf: THREE.InstancedInterleavedBuffer;
  private head = 0;
  /** Грязный кусок кольца, номера мест; lo > hi — чисто. */
  private lo = 1e9;
  private hi = -1;
  private used = 0;
  /** Сколько мест хвоста рисовать: они пишутся один раз на карту и живут по кругу (дождь). */
  tail = 0;
  private shown = 0;
  private rangeA = { start: 0, count: 0 };
  private rangeB = { start: 0, count: 0 };
  /** Когда умрёт последний на каждых часах. */
  private endGame = -1;
  private endScene = -1;
  constructor(
    private fixed: number,
    private ring: number,
    /** Чисел на экземпляр, кратно 4: атрибуты a0, a1, … по vec4. a0.w — рождение, a1.w — жизнь (0 — пусто, <0 — вечный). */
    readonly stride: number,
    corners: number[],
    private extra = 0,
  ) {
    const all = fixed + ring + extra;
    this.data = new Float32Array(all * stride);
    this.buf = new THREE.InstancedInterleavedBuffer(this.data, stride, 1);
    this.buf.setUsage(THREE.DynamicDrawUsage);
    this.buf.onUploadCallback = () => {
      this.lo = 1e9;
      this.hi = -1;
      this.shown = this.used;
    };
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute(corners, 3));
    this.geo.setIndex([0, 1, 3, 0, 3, 2]);
    for (let i = 0; i < stride / 4; i++) this.geo.setAttribute('a' + i, new THREE.InterleavedBufferAttribute(this.buf, 4, i * 4));
    this.geo.instanceCount = fixed + ring;
  }
  layer(scene: THREE.Scene, material: THREE.ShaderMaterial, order: number) {
    const m = new THREE.Mesh(this.geo, material);
    m.frustumCulled = false;
    m.renderOrder = order;
    scene.add(m);
    this.meshes.push(m);
  }
  /** Место в кольце: сдвиг в data. Самый старый уступает. */
  next(until: number, scene: boolean) {
    const i = this.fixed + this.head;
    this.head = (this.head + 1) % this.ring;
    if (i < this.lo) this.lo = i;
    if (i > this.hi) this.hi = i;
    if (scene) this.endScene = Math.max(this.endScene, until);
    else this.endGame = Math.max(this.endGame, until);
    return i * this.stride;
  }
  /** Место на один кадр; −1 — кончились. */
  slot() {
    return this.used < this.fixed ? this.used++ * this.stride : -1;
  }
  /** Место i в хвосте; звать после clear(), до первого кадра. */
  end(i: number) {
    this.hi = Math.max(this.hi, this.fixed + this.ring + i);
    return (this.fixed + this.ring + i) * this.stride;
  }
  begin() {
    this.used = 0;
  }
  /** Отдать изменения видеокарте; пустой слой не рисуется. */
  flush(c: Clocks) {
    const s = this.stride,
      fix = Math.max(this.used, this.shown);
    for (let i = this.used; i < fix; i++) this.data[i * s + 7] = 0;
    const ranges = this.buf.updateRanges;
    ranges.length = 0;
    if (fix) {
      this.rangeA.start = 0;
      this.rangeA.count = fix * s;
      ranges.push(this.rangeA);
    }
    if (this.hi >= this.lo) {
      this.rangeB.start = this.lo * s;
      this.rangeB.count = (this.hi - this.lo + 1) * s;
      ranges.push(this.rangeB);
    }
    if (ranges.length) this.buf.needsUpdate = true;
    this.geo.instanceCount = this.fixed + this.ring + Math.min(this.tail, this.extra);
    const live = this.used > 0 || this.tail > 0 || this.endGame > c.game || this.endScene > c.scene;
    for (const m of this.meshes) m.visible = live;
  }
  clear() {
    this.data.fill(0);
    this.head = 0;
    this.lo = this.fixed;
    this.hi = this.fixed + this.ring - 1;
    this.shown = this.fixed;
    this.used = this.tail = 0;
    this.endGame = this.endScene = -1;
  }
}

/** Общие uniform-ы слоёв. */
export const shared = {
  /** x — игровое время, y — время сцены. */
  clock: { value: new THREE.Vector2() },
  /** Размер картинки в игровых пикселях. */
  res: { value: new THREE.Vector2(4, 4) },
  /** Потолок яркости: спокойный режим ниже. */
  cap: { value: 1.9 },
  calm: { value: 0 },
};
export const material = (vertexShader: string, fragmentShader: string, uniforms: Record<string, THREE.IUniform> = {}, o: THREE.ShaderMaterialParameters = {}) =>
  new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: { ...shared, ...uniforms },
    transparent: true,
    premultipliedAlpha: true, // цвет уже умножен: непрозрачные пиксели не копят яркость
    depthWrite: false,
    toneMapped: false,
    ...o,
  });
export const GLSL = `
uniform vec2 clock,res;uniform float cap,calm;
float hash(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
`;
/** Расчёт отложенных дел без setTimeout и без новых объектов: вспышки и тряска, которые ждут удара. */
export class Later {
  private a = new Float32Array(32 * 8);
  private n = 0;
  constructor(private fire: (a: Float32Array, o: number) => void) {}
  /** at — время; дальше семь чисел на усмотрение вызывающего. */
  add(at: number, x: number, y: number, z: number, c: number, power: number, life: number, what: number) {
    if (this.n >= 32) return;
    const o = this.n++ * 8,
      { a } = this;
    a[o] = at;
    a[o + 1] = x;
    a[o + 2] = y;
    a[o + 3] = z;
    a[o + 4] = c;
    a[o + 5] = power;
    a[o + 6] = life;
    a[o + 7] = what;
  }
  run(now: number) {
    for (let i = this.n - 1; i >= 0; i--)
      if (this.a[i * 8] <= now) {
        this.fire(this.a, i * 8);
        this.n--;
        this.a.copyWithin(i * 8, this.n * 8, this.n * 8 + 8);
      }
  }
  clear() {
    this.n = 0;
  }
}

