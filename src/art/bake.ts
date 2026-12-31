// Рисунок ровной земли, снятый один раз в текстуру: тексель = игровой пиксель (x − z)·20, (x + z)·10. Каждый кадр шейдер только читает его.
// Живыми остаются вода, болото, брод и жилы маны (в них альфа 0), а следы боя ложатся поверх прочитанного. Чтение — flatGround() в glsl-ground.ts.
import * as THREE from 'three';
import { BASE, GROUND, HASH } from './glsl-ground';
const { W, H, UP } = BASE;
/** Выше земли на карте ничего нет: высота уходит в глубину, верхняя ступень закрывает нижнюю. */
const TALL = 12;
export class LandBake {
  private rt = new THREE.WebGLRenderTarget(W, H, {
    type: THREE.HalfFloatType,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    generateMipmaps: false,
    depthTexture: new THREE.DepthTexture(W, H, THREE.UnsignedShortType),
  });
  private mat: THREE.ShaderMaterial;
  private scene = new THREE.Scene();
  private cam = new THREE.Camera();
  private all = true;
  private spots: { x: number; z: number }[] = [];
  private compiled = false;
  /** Шейдер собран; до этого земля рисуется вживую. */
  readonly ready: Promise<unknown>;
  constructor(
    private renderer: THREE.WebGLRenderer,
    private world: THREE.Scene,
    private ground: THREE.Material,
    private shared: Record<string, { value: any }>,
  ) {
    const { tBase: _, uBase: __, ...uniforms } = shared;
    this.mat = new THREE.ShaderMaterial({
      name: 'land-bake',
      defines: { BAKE: 1 },
      uniforms,
      side: THREE.DoubleSide,
      blending: THREE.NoBlending,
      toneMapped: false,
      vertexShader: `attribute vec3 color;attribute float kind;varying vec3 vWP,vWN,vTone;varying float vKind;
        void main(){vWP=position;vWN=normal;vTone=color;vKind=kind;
          gl_Position=vec4((position.x-position.z)*${(40 / W).toFixed(8)},((position.x+position.z)*10.+${UP}.)*${(2 / H).toFixed(8)}-1.,-position.y/${TALL}.,1.);}`,
      fragmentShader: `varying vec3 vWP,vWN,vTone;varying float vKind;
        ${HASH}${GROUND}
        void main(){vec3 n=normalize(vWN);float k=floor(vKind+.5);if(n.y<.5||k>2.5&&k<3.5)discard;
          vec3 c=ground(vWP,n,k,toneOf(vTone,k));gl_FragColor=vec4(c,aLive?0.:aEdge*2.);}`,
    });
    const probe = new THREE.Mesh(new THREE.PlaneGeometry(), this.mat),
      g = probe.geometry;
    g.setAttribute('color', g.attributes.position!);
    g.setAttribute('kind', new THREE.Float32BufferAttribute(4, 1));
    this.scene.add(probe);
    this.ready = renderer.compileAsync(this.scene, this.cam).then(() => {
      this.compiled = true;
      this.scene.clear();
      g.dispose();
    });
    // после потери контекста текстура пуста
    renderer.domElement.addEventListener('webglcontextrestored', () => this.reset());
  }
  /** Новая карта: всё заново. */
  reset() {
    this.all = true;
    this.spots.length = 0;
    this.shared.uBase!.value = 0;
  }
  /** Построили или убрали: сменилась тень у подножия, перерисовать вокруг клетки. */
  touch(x: number, z: number) {
    if (!this.all) this.spots.push({ x, z });
  }
  flush() {
    if (!this.compiled || (!this.all && !this.spots.length)) return;
    const r = this.renderer,
      was = r.getRenderTarget(),
      auto = r.autoClear,
      color = r.getClearColor(new THREE.Color()),
      alpha = r.getClearAlpha(),
      { rt } = this;
    this.scene.clear();
    this.world.traverse(o => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || m.material !== this.ground) return;
      const q = new THREE.Mesh(m.geometry, this.mat);
      q.frustumCulled = false;
      this.scene.add(q);
    });
    r.autoClear = false;
    r.setClearColor(0, 0);
    const draw = (x: number, y: number, w: number, h: number) => {
      rt.scissorTest = true;
      rt.scissor.set(x, y, w, h);
      r.setRenderTarget(rt);
      r.clear();
      r.render(this.scene, this.cam);
    };
    if (this.all) draw(0, 0, W, H);
    // тень тянется меньше чем на клетку от построенной
    else for (const { x, z } of this.spots) draw((x - z) * 20 + W / 2 - 60, (x + z + 1) * 10 + UP - 30, 120, 60);
    this.scene.clear();
    r.setRenderTarget(was);
    r.setClearColor(color, alpha);
    r.autoClear = auto;
    this.all = false;
    this.spots.length = 0;
    this.shared.tBase!.value = rt.texture;
    this.shared.uBase!.value = 1;
  }
}
