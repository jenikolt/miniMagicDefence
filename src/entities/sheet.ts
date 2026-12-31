// Листы спрайтов: тела, силуэты за преградой и сдвиги одного набора кадров — три вызова; тени — один на всех.
// У толпы и у вожаков тексты шейдеров одни и те же, разница только в числах: three берёт готовую программу.
import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { PPU, PPU_Y } from '../core/layout';
/** Больше построек в кадре не бывает: остальным хватит полного силуэта. */
export const POSTS = 40;
export interface Meta {
  size: number;
  foot: number[];
  cols: number;
  walk: number;
  hit: number;
  die: number;
  /** Кадров замаха; только у вожаков. */
  cast?: number;
  kinds: Record<string, { base: number; h: number }>;
}
/** Общее для всех листов: свет, место построек на экране. */
export type Common = Record<string, THREE.IUniform>;
const VERT = `
attribute vec3 iPos;attribute float iFrame;attribute vec4 iTint;attribute vec4 iMore;
uniform vec2 res,sheet;uniform float size,cols;uniform vec2 foot;uniform vec3 lp[6],lc[6],kin[8];
varying vec2 vUv;varying vec4 vTint;varying vec3 vLit;varying float vFade;varying vec2 vPx,vShift;varying float vGlow,vBack,vRear;varying vec3 vKin;varying vec2 vMad;
void main(){
  // уходящий в землю опускается, а всё ниже её линии срезано
  float sunk=iMore.x;vec2 at=vec2(position.x,max(position.y,(foot.y*min(1.,sunk*.3)+sunk)/size*step(.5,sunk)));
  vec4 c=projectionMatrix*viewMatrix*vec4(iPos,1.);
  vec2 e=(c.xy*.5+.5)*res,o=floor(e+.5),px=o+at*size-foot-vec2(0.,sunk);vShift=e-o;
  // вожак рисуется ближе к зрителю, чем стоит, на свободное место перед ним (near, клетки): толпа его не закрывает
  float near=floor(iMore.z)*.1;
  // выше ступней спрайт стоит, ниже — лежит на земле в сторону зрителя: ступни не проваливаются
  float dy=at.y*size-foot.y-sunk,up=max(dy,0.)/${PPU_Y.toFixed(5)},fw=max(-dy,0.)/${(PPU * 0.5).toFixed(5)}+.08;
  vec4 q=projectionMatrix*viewMatrix*vec4(iPos+vec3(fw*.70711+near,up+.03,fw*.70711+near),1.);
  gl_Position=vec4(px/res*2.-1.,q.z,1.);
  float f=floor(iFrame),row=floor((f+.5)/cols),col=f-row*cols;
  vUv=vec2((col+position.x)*size/sheet.x,1.-(row+1.-at.y)*size/sheet.y);
  vRear=fract(iMore.z);vMad=vec2(floor(iMore.w)/16.,fract(iMore.w));vBack=iPos.x+iPos.z;vKin=kin[int(row/8.)];vPx=at*size;vGlow=iMore.y;vTint=iTint;vFade=fract(iFrame)*1.02;
  vLit=vec3(0.);
  for(int i=0;i<6;i++){float d=distance(lp[i],iPos+vec3(0.,.5,0.));vLit+=lc[i]/(1.+d*d*.9)*step(d,7.);}
}`;
const BODY = `
uniform sampler2D map;uniform vec3 day;varying vec2 vUv;varying vec4 vTint;varying vec3 vLit;varying float vFade,vGlow,vRear;varying vec2 vPx,vMad;varying vec3 vKin;uniform float size,rim;uniform vec2 foot,sheet;
float al(float x,float y){return texture2D(map,vUv+vec2(x,y)/sheet).a;}
float h(vec2 p){return fract(sin(dot(floor(p),vec2(12.9,78.2)))*43758.5);}
void main(){vec4 t=texture2D(map,vUv);if(t.a<.5||h(vPx)<vFade)discard;
  // vTint: оттенок, холод, жар, вспышка. Холод и жар красят серое и бурое, яркость та же; приметный цвет вида и тёмный контур остаются
  float hi=max(t.r,max(t.g,t.b)),lo=min(t.r,min(t.g,t.b)),l=dot(t.rgb,vec3(.25,.62,.13)),own=smoothstep(.6,.9,(hi-lo)/max(hi,1e-3)),ink=smoothstep(.012,.05,hi);
  // светлое (грива, доспех) белеет инеем, тело синеет, контур не чернее синего: в мёрзлой толпе видны спины и головы
  vec3 c=mix(t.rgb,(l*1.3+.03)*mix(vec3(.36,.97,2.05),vec3(.6,1.05,1.75),smoothstep(.16,.4,l)),vTint.y*ink*(1.-.6*vTint.z)*(.66-.54*own));
  c=mix(c,(l*1.15+.015)*vec3(2.05,.8,.26),vTint.z*ink*(.55-.45*own));
  c+=vec3(.012,.026,.06)*vTint.y*(1.-ink);
  // задние ряды плотной толпы спокойнее: рисунок и контур внутри тише, на них читается передний ряд
  c=mix(c,mix(vKin*.14,vec3(.045,.12,.25),vTint.y*(1.-.6*vTint.z)),vRear*(.52-.34*own));
  // расколотые латы: две ломаные трещины, по краю скол светлее; место в фигуре постоянное
  if(vMad.y>.02){vec2 g=floor(vPx)-vec2(size*.5,foot.y);float a=g.x-floor(abs(mod(g.y+vTint.x*40.,10.)-5.)*1.3)+4.+floor(g.y*.12),b=g.y-size*.22-floor(abs(mod(g.x+vTint.x*60.,8.)-4.)*1.2)-floor(g.x*.3);
    float on=ink*(1.-own*.8);
    if((a>=0.&&a<2.)||(b>=0.&&b<2.))c*=mix(1.,.12,on*vMad.y);
    else if((a>=2.&&a<3.)||(b>=2.&&b<3.))c=mix(c,vec3(1.05,.95,.62),on*vMad.y*.75);}
  c*=(day+min(vLit*.35,vec3(.7)))*vTint.x;
  // сумма света, жара и сытости не выжигает фигуру
  c*=min(1.,.8/max(max(c.r,max(c.g,c.b)),1e-3));
  // магия на спрайте: разгораются только яркие насыщенные пиксели
  c+=t.rgb*vGlow*1.6*smoothstep(.3,.6,hi-lo)*(1.-.7*vTint.z);
  if(vFade>0.&&h(vPx)<vFade+.12)c=vec3(2.2,1.6,.8);
  // вожака сверху и слева обводит свет цвета вида, там же, откуда светит солнце листа; снизу и справа контур тёмный, как у всех: обведённый кругом смотрелся наклейкой
  if(rim>0.&&ink<.5&&min(al(0.,1.),al(-1.,0.))<.5)c+=vKin*rim*(al(0.,1.)<.5?1.:.55)*(1.-vMad.x);
  // ярость: тёмный контур наливается красным, внутри фигуры всё прежнее
  c+=vec3(.25,.014,.016)*vMad.x*(1.-ink);
  // вспышка: свой цвет ярче и чуть белого, тёмный контур остаётся тёмным
  c+=(t.rgb*1.7+.35)*vTint.a*1.7*smoothstep(.015,.09,hi);
  gl_FragColor=vec4(c,1.);}`;
/** Тот же силуэт в карту сдвигов; закрытое другими отбрасывается по глубине кадра. */
const MOVE = `
uniform sampler2D map,dep;varying vec2 vUv;varying float vFade;varying vec2 vPx,vShift;
float h(vec2 p){return fract(sin(dot(floor(p),vec2(12.9,78.2)))*43758.5);}
void main(){if(texture2D(map,vUv).a<.5||h(vPx)<vFade||abs(texelFetch(dep,ivec2(gl_FragCoord.xy),0).r-gl_FragCoord.z)>1e-4)discard;
  gl_FragColor=vec4(vShift,gl_FragCoord.z,1.);}`;
/** За холмом и утёсом: та же фигура вполсилы с каймой приметного цвета вида. Альфа кадра — метка «здесь уже стоит ближний»: у мира она .5, силуэт ставит 1,
 * и смешивание (новое × (1 − метка) + прежнее × метка) дальних не пускает. Поэтому враги идут в списке от ближних к дальним.
 * За замком, башней и призмой — только тихая линия по верху фигуры: постройка остаётся целой. Чья преграда, решает место на экране:
 * keep и posts — середина низа, высота (игровые пиксели) и x + z построек. */
const GHOST = `uniform sampler2D map;uniform vec2 sheet;uniform vec4 keep,posts[${POSTS}];uniform float many;varying vec2 vUv;varying float vFade,vBack,vRear;varying vec3 vKin;
float a(float x,float y){return texture2D(map,vUv+vec2(x,y)/sheet).a;}
bool built(){vec2 g=gl_FragCoord.xy,k=g-keep.xy;k.x=abs(k.x);
  if(vBack<keep.w+.3&&k.x<104.&&k.y>k.x*.5-54.&&k.y<keep.z+54.-k.x*.5)return true;
  for(int i=0;i<${POSTS};i++){if(float(i)>=many)break;vec4 p=posts[i];k=g-p.xy;if(vBack<p.w&&abs(k.x)<20.&&k.y>-11.&&k.y<p.z)return true;}
  return false;}
void main(){vec4 t=texture2D(map,vUv);if(vFade>0.||t.a<.5)discard;
  float up=a(0.,1.);
  if(built()){if(up>.5)discard;gl_FragColor=vec4(vKin*.42,1.);return;}
  float edge=1.-step(.5,min(min(a(1.,0.),a(-1.,0.)),min(up,a(0.,-1.))));gl_FragColor=vec4(mix(t.rgb*.62,vKin*.6,edge*(1.-.6*vRear)),1.);}`;
/** Идущий по земле отбрасывает тень от солнца, вправо; у летуна (знак минус) — ровный круг под брюхом. */
const SHADOW_V = `attribute vec4 iShade;varying vec2 v;varying float k,fly;
void main(){v=position.xy;float w=abs(iShade.w),r=floor(w)/100.;k=fract(w);fly=step(iShade.w,0.);
  vec2 d=vec2(.93,-.37),o=v*r;if(fly<.5)o+=d*(dot(v,d)*.55+.42)*r;
  gl_Position=projectionMatrix*viewMatrix*vec4(iShade.xyz+vec3(o.x,.03,o.y),1.);}`;
const SHADOW_F = `varying vec2 v;varying float k,fly;void main(){if(dot(v,v)>1.||k<.02)discard;gl_FragColor=vec4(vec3(.004,.004,.012)*(1.-fly),k);}`;
export class Sheet {
  n = 0;
  readonly max: number;
  private geo = new THREE.InstancedBufferGeometry();
  private meshes: THREE.Mesh[] = [];
  private a: Record<'pos' | 'frame' | 'tint' | 'more', THREE.InstancedBufferAttribute>;
  private all: THREE.InstancedBufferAttribute[];
  constructor(ctx: Ctx, readonly meta: Meta, map: THREE.Texture | null, common: Common, max: number, kin: Record<string, string>, first = 0, rim = 0) {
    const im = map?.image as { width: number; height: number } | undefined,
      at = (n: number) => new THREE.InstancedBufferAttribute(new Float32Array(max * n), n).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute,
      tones = Object.entries(meta.kinds).sort((a, b) => a[1].base - b[1].base).map(([k]) => new THREE.Color(kin[k] ?? '#9aa4b2'));
    while (tones.length < 8) tones.push(new THREE.Color());
    this.max = max;
    this.a = { pos: at(3), frame: at(1), tint: at(4), more: at(4) };
    this.all = Object.values(this.a);
    const u: Common = {
        ...common,
        map: { value: map },
        sheet: { value: new THREE.Vector2(im?.width ?? 1, im?.height ?? 1) },
        size: { value: meta.size },
        cols: { value: meta.cols },
        foot: { value: new THREE.Vector2(meta.foot[0], meta.foot[1]) },
        rim: { value: rim },
        kin: { value: tones.slice(0, 8) },
      },
      foot = meta.foot[1] / meta.size;
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute([0, foot, 1].flatMap(y => [0, y, 0, 1, y, 0]), 3));
    this.geo.setIndex([0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4]);
    this.geo.setAttribute('iPos', this.a.pos);
    this.geo.setAttribute('iFrame', this.a.frame);
    this.geo.setAttribute('iTint', this.a.tint);
    this.geo.setAttribute('iMore', this.a.more);
    this.geo.instanceCount = 0;
    // силуэт проверяется против холмов и построек, поэтому рисуется до самих врагов; кто раньше, тот и виден (first)
    this.meshes.push(
      layer(this.geo, VERT, GHOST, 2 - first, u, ctx.stage.scene, { depthFunc: THREE.GreaterDepth, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneMinusDstAlphaFactor, blendDst: THREE.DstAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.ZeroFactor }),
      layer(this.geo, VERT, BODY, 3, u, ctx.stage.scene, { transparent: true }),
      layer(this.geo, VERT, MOVE, 1, u, ctx.stage.movers, { depthTest: false, depthWrite: false, blending: THREE.NoBlending }),
    );
    // лист едет в видеокарту на загрузке, а не с первым врагом посреди боя
    if (map) ctx.stage.renderer.initTexture(map);
  }
  /** rear — задний ряд 0..1, целая часть — на сколько десятых клетки фигура нарисована ближе; mad — ярость 0..1, crack — расколотые латы 0..1. */
  put(x: number, y: number, z: number, frame: number, tone: number, cold: number, hot: number, flash: number, sunk: number, glow: number, rear: number, mad: number, crack: number) {
    const i = this.n++,
      { pos, frame: f, tint, more } = this.a;
    pos.setXYZ(i, x, y, z);
    f.setX(i, frame);
    tint.setXYZW(i, tone, cold, hot, flash);
    more.setXYZW(i, sunk, glow, rear, Math.round(mad * 16) + crack * 0.98);
  }
  flush() {
    const { n } = this;
    this.geo.instanceCount = n;
    for (const m of this.meshes) m.visible = n > 0;
    if (!n) return;
    for (const a of this.all) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * a.itemSize);
      a.needsUpdate = true;
    }
  }
}
function layer(g: THREE.BufferGeometry, vertexShader: string, fragmentShader: string, order: number, uniforms: Common, to: THREE.Object3D, o: THREE.ShaderMaterialParameters) {
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, toneMapped: false, ...o }));
  m.frustumCulled = false;
  m.renderOrder = order;
  to.add(m);
  return m;
}
/** Тени всех врагов, рядовых и вожаков: место на земле, сотые доли радиуса + густота. */
export class Shades {
  n = 0;
  private disc = new THREE.InstancedBufferGeometry();
  private shade: THREE.InstancedBufferAttribute;
  constructor(ctx: Ctx, max: number) {
    const ring: number[] = [];
    for (let i = 0; i < 10; i++) for (const a of [null, i + 1, i]) ring.push(...(a === null ? [0, 0, 0] : [Math.cos((a * Math.PI) / 5) * 1.1, Math.sin((a * Math.PI) / 5) * 1.1, 0]));
    this.disc.setAttribute('position', new THREE.Float32BufferAttribute(ring, 3));
    this.shade = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    this.disc.setAttribute('iShade', this.shade);
    this.disc.instanceCount = 0;
    layer(this.disc, SHADOW_V, SHADOW_F, 1, {}, ctx.stage.scene, { transparent: true, depthWrite: false });
  }
  put(x: number, y: number, z: number, r: number, dark: number, air: boolean) {
    this.shade.setXYZW(this.n++, x, y, z, (air ? -1 : 1) * (Math.round(r * 100) + dark));
  }
  flush() {
    this.disc.instanceCount = this.n;
    this.shade.clearUpdateRanges();
    this.shade.addUpdateRange(0, this.n * 4);
    this.shade.needsUpdate = true;
  }
}
