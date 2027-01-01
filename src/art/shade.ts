// Одна программа шейдера на всё, что освещено: земля, модели, повторы. Различия — в униформах uLook и цветах.
import * as THREE from 'three';
import pal from './palette.json';
import { GROUND, HASH } from './glsl-ground';
import { LOOK, MODEL, type Look } from './glsl-model';
export const LAMPS = 12;
export const FLASHES = 6;
const C = (n: keyof typeof pal) => new THREE.Color(pal[n]);
const white = () => {
  const t = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  t.needsUpdate = true;
  return t;
};
/** Жилы маны на темени утёса. */
const RUNE = C('mana').toArray().map(v => v.toFixed(4)).join();
/** Порядок цветов uG: имена в glsl-ground.ts и glsl-wet.ts. */
export const GROUND_COLORS = [
  'grassDark', 'grass', 'grassMid', 'grassLight', 'dirtDark', 'dirt', 'dirtLight', 'paveDark', 'pave', 'paveLight', 'cliffDark', 'cliff', 'cliffLight', 'soot', 'ice', 'flower', 'site',
  'waterDark', 'water', 'waterLight', 'foam', 'mudDark', 'mud', 'mudLight', 'sedge', 'ford', 'cragDark', 'crag', 'cragLight',
] as const;
export const shared = {
  uG: {
    value: GROUND_COLORS.map(C),
  },
  /** Время мира ступенями: рябь, пузыри, отражения. */
  uT: { value: 0 },
  tCells: { value: white() as THREE.Texture },
  tMarks: { value: white() as THREE.Texture },
  uSize: { value: 48 },
  /** Снимок ровной земли (bake.ts); uBase 0 — ещё не готов, земля рисуется вживую. */
  tBase: { value: white() as THREE.Texture },
  uBase: { value: 0 },
  uLP: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4(0, -99, 0, 1)) },
  uLC: { value: Array.from({ length: LAMPS }, () => new THREE.Vector3()) },
  uLN: { value: 0 },
  /** Вспышки, что горят сейчас: место и цвет с силой, от яркой к слабой. */
  uFP: { value: Array.from({ length: FLASHES }, () => new THREE.Vector3(0, -99, 0)) },
  uFC: { value: Array.from({ length: FLASHES }, () => new THREE.Vector3()) },
  uFN: { value: 0 },
};
/** Телефон: тень одной сглаженной пробой вместо пяти. Ставится до первого материала. */
export const lite = { on: false };
const swap = (src: string, a: string, b: string) => {
  if (!src.includes(a)) console.warn('Шейдер three изменился:', a);
  return src.replace(a, () => b);
};
export class ArtMaterial extends THREE.MeshLambertMaterial {
  look: Look = 'plain';
  /** How far the model has moved from where its pattern was laid: patterns are drawn by world point. */
  readonly shift = new THREE.Vector3();
  /** Ровная яркость тени: 0 — как у всех. */
  constructor(p?: THREE.MeshLambertMaterialParameters, look: Look = 'plain') {
    super(p);
    this.look = look;
  }
  copy(m: this) {
    super.copy(m);
    this.look = m.look;
    return this;
  }
  customProgramCacheKey() {
    return 'mmd';
  }
  onBeforeCompile(s: THREE.WebGLProgramParametersWithUniforms) {
    Object.assign(s.uniforms, shared, { uLook: { value: LOOK[this.look] }, uShift: { value: this.shift } });
    s.vertexShader = swap(
      swap(s.vertexShader, '#include <common>', '#include <common>\nattribute vec3 color;attribute float kind;uniform float uLook;varying vec3 vWP,vWN,vTone;varying float vKind;'),
      '#include <project_vertex>',
      `#include <project_vertex>
      {vec4 w=vec4(transformed,1.);vec3 wn=objectNormal;
      #ifdef USE_INSTANCING
        w=instanceMatrix*w;wn=mat3(instanceMatrix)*wn;
      #endif
      vWP=(modelMatrix*w).xyz;vWN=mat3(modelMatrix)*wn;vTone=uLook>9.5?color:position;vKind=kind;}`,
    );
    let f = swap(
      s.fragmentShader,
      '#include <common>',
      `#include <common>
      varying vec3 vWP,vWN,vTone;varying float vKind;uniform float uLook;uniform vec3 uShift;uniform vec4 uLP[${LAMPS}];uniform vec3 uLC[${LAMPS}];uniform int uLN;uniform vec3 uFP[${FLASHES}],uFC[${FLASHES}];uniform int uFN;
      ${HASH}${GROUND}${MODEL}`,
    );
    f = swap(
      f,
      '#include <map_fragment>',
      `vec3 aW=normalize(vWN);
      if(uLook>9.5)diffuseColor.rgb=ground(vWP,aW,floor(vKind+.5),toneOf(vTone,vKind)),totalEmissiveRadiance+=vec3(${RUNE})*aRune*(1.05+.4*sin(uT*1.6));
      else if(uLook>6.5&&uLook<7.5)totalEmissiveRadiance=gemGlow(emissive,facet(vWP,aW),vTone,uLook);
      else diffuseColor.rgb=modelTone(diffuse,vWP-uShift,aW,uLook);
      if(uLook<9.5)aEdge=uLook>3.5&&uLook<5.5?(uLook>4.5?.37:.5):.58;`,
    );
    f = swap(
      f,
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
      for(int i=0;i<${LAMPS};i++){if(i>=uLN)break;vec3 l=uLP[i].xyz-vWP;float q=dot(l,l),R=uLP[i].w;
        if(q<R*R){float d=sqrt(q),k=1.-d/R;reflectedLight.directDiffuse+=diffuseColor.rgb*uLC[i]*k*k*(.3+.7*max(0.,dot(aW,l/max(d,.05))));}
        if(aGloss>0.)reflectedLight.directDiffuse+=uLC[i]*shimmer(l)*.42;}
      /* вспышки: формула точечного света three (дальность 7, спад 1.6), но считаются только горящие и только вблизи */
      for(int i=0;i<${FLASHES};i++){if(i>=uFN)break;vec3 l=uFP[i]-vWP;float q=dot(l,l);
        if(q<49.){float d=sqrt(q),w=1.-q*q/2401.;reflectedLight.directDiffuse+=diffuseColor.rgb*uFC[i]*(RECIPROCAL_PI*w*w/max(pow(d,1.6),.01)*max(0.,dot(aW,l/max(d,1e-4))));}
        if(aGloss>0.)reflectedLight.directDiffuse+=uFC[i]*shimmer(l)*.06;}`,
    );
    if (lite.on) {
      const pars = THREE.ShaderChunk.shadowmap_pars_fragment,
        from = pars.indexOf('float phi = interleavedGradientNoise'),
        to = pars.indexOf('* 0.2;', from);
      if (from < 0 || to < 0) console.warn('Тени three изменились: пять проб остались');
      else f = swap(f, '#include <shadowmap_pars_fragment>', `${pars.slice(0, from)}shadow = texture( shadowMap, shadowCoord.xyz );${pars.slice(to + 6)}`);
    }
    // альфа — метка для контуров в обработке: земля .5, постройка .58, скала .37
    s.fragmentShader = swap(f, '#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a=aEdge;');
  }
}
