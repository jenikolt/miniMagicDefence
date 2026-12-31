import * as THREE from 'three';
import type { Level } from '../sim/schema';
import type { Quality, Stage as IStage } from './types';
import { BACK, PPU, RIGHT, RISE, UP, groundY } from './layout';
import { clamp } from './anim';

export function pickQuality(): Quality {
  const mobile = matchMedia('(pointer: coarse)').matches || /iPhone|iPad|Android/.test(navigator.userAgent),
    q = new URLSearchParams(location.search).get('quality'),
    level = Math.max(0, Math.min(2, q ? +q : mobile ? 1 : 2)) as 0 | 1 | 2;
  return { mobile, level, shadow: [1024, 2048, 2048][level], particles: [500, 800, 3000][level] };
}
const VERT = `varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`;
/** Последний шаг: целое увеличение без сглаживания. Сдвиг на доли игрового пикселя делает прокрутку плавной, а сетку — неподвижной. */
const BLIT = `uniform sampler2D map,shift;uniform vec2 off;uniform float px,movers;
/* Враги нарисованы по сетке, а в shift лежит, на какую долю игрового пикселя каждый отстал от своего места. Здесь их пиксели ставятся точно: движение идёт по экранным пикселям, рисунок остаётся крупным. */
vec4 best;ivec2 from;vec2 at;
void look(ivec2 n){vec4 s=texelFetch(shift,n,0);if(s.a>.5&&s.z<best.z&&floor((at-floor(s.xy*px+.5))/px)==vec2(n)){best=s;from=n;}}
bool still(ivec2 n){return texelFetch(shift,n,0).a<.5;}
void main(){
  at=floor(gl_FragCoord.xy+off);ivec2 p=ivec2(floor(at/px));from=p;
  if(movers>.5){
    best=vec4(0.,0.,9.,0.);
    vec2 k=(at+.5)/px-vec2(p);ivec2 s=ivec2(k.x<.5?-1:1,k.y<.5?-1:1),h=ivec2(s.x,0),v=ivec2(0,s.y);
    look(p);look(p+h);look(p+v);look(p+s);
    /* враг отсюда сдвинулся: открылась полоска того, что рядом */
    if(best.a<.5&&!still(p))from=still(p+h)?p+h:still(p+v)?p+v:still(p+s)?p+s:p;
  }
  gl_FragColor=vec4(texelFetch(map,from,0).rgb,1.);
}`;

/** Рендерер, камера, прокрутка, масштаб ступенями, перевод координат. Свет и обработка кадра — в src/art. */
export class Stage implements IStage {
  scene = new THREE.Scene();
  camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 160);
  renderer: THREE.WebGLRenderer;
  /** Готовая картинка в игровых пикселях (цвет уже для экрана). */
  out = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  /** Сдвиг движущихся: xy — доля игрового пикселя, z — глубина, a — есть ли. Заполняет Post из сцены movers. */
  shift = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  movers = new THREE.Scene();
  /** Глубина готового кадра: по ней movers отбрасывают закрытое. */
  depth: { value: THREE.Texture | null } = { value: null };
  /** Есть ли в кадре движущиеся. */
  moving = false;
  onResize: ((gw: number, gh: number) => void) | null = null;
  pixel = 2;
  gw = 4;
  gh = 4;
  /** Середина кадра в осях экрана (u вправо, v вверх), единицы мира. */
  u = 0;
  v = 0;
  level: Level | null = null;
  /** Меньше тряски. */
  steady = false;
  private W = 1;
  private H = 1;
  private jolt = 0;
  private quad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  constructor(
    public canvas: HTMLCanvasElement,
    public quality: Quality,
    qa: boolean,
  ) {
    const r = (this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      depth: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: qa,
    }));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.shadowMap.autoUpdate = false;
    r.debug.checkShaderErrors = qa;
    r.info.autoReset = false;
    r.setPixelRatio(1);
    this.quad = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: BLIT,
        uniforms: { map: { value: this.out.texture }, shift: { value: this.shift.texture }, movers: { value: 0 }, off: { value: new THREE.Vector2() }, px: { value: 2 } },
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.quad.frustumCulled = false;
    this.pixel = this.fit();
    this.resize();
    addEventListener('resize', () => this.resize());
  }
  /** Ступени масштаба для этого экрана: от «видно полкарты» до «видно лица». */
  steps() {
    const d = devicePixelRatio;
    return d >= 2.5 ? [2, 3, 4, 5] : d >= 1.5 ? [2, 3, 4] : [1, 2, 3, 4];
  }
  private fit() {
    const d = devicePixelRatio;
    return d >= 2.5 ? 2 : d >= 1.5 ? (innerWidth > 1000 ? 3 : 2) : innerWidth > 2200 ? 3 : 2;
  }
  resize() {
    const d = devicePixelRatio,
      r = this.renderer;
    this.W = Math.max(2, Math.round(innerWidth * d));
    this.H = Math.max(2, Math.round(innerHeight * d));
    r.setSize(this.W, this.H, false);
    const even = (n: number) => Math.ceil(n / this.pixel / 2) * 2 + 4;
    this.gw = even(this.W);
    this.gh = even(this.H);
    this.out.setSize(this.gw, this.gh);
    this.shift.setSize(this.gw, this.gh);
    this.onResize?.(this.gw, this.gh);
    this.move(0, 0);
    this.place();
  }
  /** Сменить масштаб, сохранив место под точкой экрана (CSS-пиксели). */
  zoom(px: number, x = innerWidth / 2, y = innerHeight / 2) {
    if (px === this.pixel) return;
    const a = this.plane(x, y);
    this.pixel = px;
    this.resize();
    const b = this.plane(x, y);
    this.move(a.u - b.u, a.v - b.v);
    this.place();
  }
  /** Сдвиг середины кадра; не выпускает за карту. */
  move(du: number, dv: number) {
    this.u += du;
    this.v += dv;
    const n = this.level?.size ?? 48,
      m = n * Math.SQRT1_2;
    // карта на экране — ромб: u в ±m, v от −m до 0 (середина −m/2)
    this.u = clamp(this.u, -m * 0.8, m * 0.8);
    this.v = clamp(this.v, -m * 0.92, -m * 0.08);
  }
  /** Поставить середину кадра на место карты. */
  look(x: number, z: number, y = 0, at = innerHeight / 2) {
    this.u = x * RIGHT[0] + z * RIGHT[2];
    this.v = x * UP[0] + y * UP[1] + z * UP[2];
    this.move(0, ((at - innerHeight / 2) * devicePixelRatio) / this.pixel / PPU);
    this.place();
  }
  shake(k: number) {
    if (!this.steady) this.jolt = Math.min(1, Math.max(this.jolt, k));
  }
  /** Камера по сетке игровых пикселей; остаток уходит в сдвиг увеличения. */
  place(dt = 0, time = 0) {
    let { u, v } = this;
    if (this.jolt > 0.01) {
      u += (Math.sin(time * 71) * this.jolt * 4) / PPU;
      v += (Math.sin(time * 93 + 1) * this.jolt * 4) / PPU;
      this.jolt *= Math.exp(-dt * 7);
    }
    const c = this.camera,
      gu = Math.round(u * PPU),
      gv = Math.round(v * PPU),
      D = 80;
    c.left = -this.gw / 2 / PPU;
    c.right = -c.left;
    c.top = this.gh / 2 / PPU;
    c.bottom = -c.top;
    c.updateProjectionMatrix();
    const p = (i: 0 | 1 | 2) => (RIGHT[i] * gu + UP[i] * gv) / PPU + BACK[i] * D;
    c.position.set(p(0), p(1), p(2));
    c.up.set(0, 1, 0);
    c.lookAt(p(0) - BACK[0], p(1) - BACK[1], p(2) - BACK[2]);
    c.updateMatrixWorld();
    const m = this.quad.material.uniforms,
      px = this.pixel;
    m.px.value = px;
    m.off.value.set(
      Math.round((this.gw * px - this.W) / 2 + (u * PPU - gu) * px),
      Math.round((this.gh * px - this.H) / 2 + (v * PPU - gv) * px),
    );
  }
  /** Вывести готовую картинку на экран. */
  blit() {
    this.quad.material.uniforms.movers.value = this.moving ? 1 : 0;
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.quad, this.flat);
  }
  /** Точка экрана в осях u, v. */
  plane(x: number, y: number) {
    const k = devicePixelRatio / this.pixel / PPU;
    return { u: this.u + (x - innerWidth / 2) * k, v: this.v - (y - innerHeight / 2) * k };
  }
  project(x: number, y: number, z: number) {
    const k = (this.pixel * PPU) / devicePixelRatio,
      u = x * RIGHT[0] + z * RIGHT[2],
      v = x * UP[0] + y * UP[1] + z * UP[2];
    return { x: innerWidth / 2 + (u - this.u) * k, y: innerHeight / 2 - (v - this.v) * k };
  }
  pick(px: number, py: number) {
    const l = this.level;
    if (!l) return null;
    const { u, v } = this.plane(px, py);
    // сверху вниз по ступеням, от темени утёса: первая плоскость, где высота клетки не ниже плоскости
    for (let h = 4; h >= 0; h--) {
      const y = h * RISE,
        s = (y * UP[1] - v) / 0.5, // (x+z)·√½
        x = (s + u) * Math.SQRT1_2,
        z = (s - u) * Math.SQRT1_2;
      if (x < 0 || z < 0 || x >= l.size || z >= l.size) continue;
      if (groundY(l, x, z) >= y - 1e-3) return { x, z, cell: { x: Math.floor(x), z: Math.floor(z) } };
    }
    return null;
  }
  sees(x: number, z: number, pad = 1) {
    const u = x * RIGHT[0] + z * RIGHT[2] - this.u,
      v = x * UP[0] + z * UP[2] - this.v;
    return Math.abs(u) < this.gw / 2 / PPU + pad && v < this.gh / 2 / PPU + pad && v > -this.gh / 2 / PPU - pad - 2;
  }
}
