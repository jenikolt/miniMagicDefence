// Одна программа шейдера на всё, что освещено: земля, модели, повторы. Различия — в униформах uLook и цветах.
import * as THREE from 'three';
import pal from './palette.json';
import { GROUND, HASH } from './glsl-ground';
import { LOOK, MODEL, type Look } from './glsl-model';
export const LAMPS = 12;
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
/** Общие униформы: карта клеток, следы, лампы магии. */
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
};
const swap = (src: string, a: string, b: string) => {
  if (!src.includes(a)) console.warn('Шейдер three изменился:', a);
  return src.replace(a, () => b);
};
export class ArtMaterial extends THREE.MeshLambertMaterial {
  look: Look = 'plain';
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
    Object.assign(s.uniforms, shared, { uLook: { value: LOOK[this.look] } });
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
      varying vec3 vWP,vWN,vTone;varying float vKind;uniform float uLook;uniform vec4 uLP[${LAMPS}];uniform vec3 uLC[${LAMPS}];uniform int uLN;
      ${HASH}${GROUND}${MODEL}`,
    );
    f = swap(
      f,
      '#include <map_fragment>',
      `vec3 aW=normalize(vWN);
      if(uLook>9.5)diffuseColor.rgb=ground(vWP,aW,floor(vKind+.5),toneOf(vTone,vKind)),totalEmissiveRadiance+=vec3(${RUNE})*aRune*(1.05+.4*sin(uT*1.6));
      else if(uLook>6.5&&uLook<7.5)totalEmissiveRadiance=gemGlow(emissive,facet(vWP,aW),vTone,uLook);
      else diffuseColor.rgb=modelTone(diffuse,vWP,aW,uLook);
      if(uLook<9.5)aEdge=uLook>3.5&&uLook<5.5?(uLook>4.5?.37:.5):.58;`,
    );
    f = swap(
      f,
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
      for(int i=0;i<${LAMPS};i++){if(i>=uLN)break;vec3 l=uLP[i].xyz-vWP;float d=length(l),k=max(0.,1.-d/uLP[i].w);
        reflectedLight.directDiffuse+=diffuseColor.rgb*uLC[i]*k*k*(.3+.7*max(0.,dot(aW,l/max(d,.05))));
        if(aGloss>0.)reflectedLight.directDiffuse+=uLC[i]*shimmer(l)*.42;}
      #if NUM_POINT_LIGHTS>0
      if(aGloss>0.)for(int i=0;i<NUM_POINT_LIGHTS;i++)reflectedLight.directDiffuse+=pointLights[i].color*shimmer((pointLights[i].position+vViewPosition)*mat3(viewMatrix))*.06;
      #endif`,
    );
    // альфа — метка для контуров в обработке: земля .5, постройка .58, скала .37
    s.fragmentShader = swap(f, '#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a=aEdge;');
  }
}
