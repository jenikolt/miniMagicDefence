// Линии: лучи маны, молнии, столб падения. Два вызова: видимая часть и ослабленная там, где её заслоняют.
// Толщина считается в целых пикселях поперёк линии прямо во фрагменте, поэтому луч ровный под любым углом.
import * as THREE from 'three';
import type { RGB } from './colors';
import { GLSL, Pool, material, type Clocks } from './pool';
export const BEAM = 0, // flow (меньше нуля — выпит: рваный и тусклый), phase, сила перевивки 0..1 плюс целое 0..8 — прилив
  DOTS = 1, // тихая нить полной башни; p1 — сдвиг, p2 — шаг точек
  DASH = 2, // заказ или призрак: бегущий пунктир; p1 — сдвиг
  BOLT = 3, // молния; p0 — размах, p1 — зерно
  COLUMN = 4, // столб маны при падении замка
  TORN = 5, // порванный луч: p0 — конец, где порвалось, p1 — зерно; идёт и на паузе
  FOCUS = 6, // удар башни Луч: сходится от линзы к цели; p0 — накал, p1 — время
  SKY = 7, // мана неба падает на призму темени; p0 — сила, p1 — сдвиг
  COMET = 8; // хвост метеора, конец линии — сам камень; p0 — время
const VERT = `
uniform float over,hid;attribute vec4 a0,a1,a2,a3;
flat varying vec3 vCol;flat varying vec4 vP,vL;flat varying vec4 vT; // vP: вид и три числа; vL: начало и конец в пикселях; vT: толщина, доля жизни, возраст
${GLSL}
void main(){
  float kind=mod(a3.x,16.),life=a1.w,age=(a3.x>=16.?clock.y:clock.x)-a0.w,t=life<0.?0.:age/life;
  gl_Position=vec4(2.,2.,2.,1.);
  // под врагами — тело лучей маны, столб неба и нити; поверх — удары и тонкая жила луча
  if(life==0.||(life>0.&&(age<0.||t>=1.))||(hid<.5&&over<.5&&kind!=0.&&kind!=1.&&kind!=7.)||(over>.5&&(kind==1.||kind==7.)))return;
  vec4 A=projectionMatrix*viewMatrix*vec4(a0.xyz,1.),B=projectionMatrix*viewMatrix*vec4(a1.xyz,1.);
  vec2 a=floor((A.xy*.5+.5)*res),b=floor((B.xy*.5+.5)*res),d=b-a;
  float L=length(d);
  if(L<1.)return;
  // молнию фигуры врагов не заслоняют: она на клетку ближе к зрителю, холмы и стены — заслоняют
  d/=L;
  float w=a2.w*.5+2.+(kind==3.?a3.y*1.5+6.:kind==0.?4.+floor(mod(a3.w,16.))*.25:0.);
  vec2 p=mix(a,b,position.x)+.5+d*(position.x*2.-1.)*2.+vec2(-d.y,d.x)*position.y*w;
  gl_Position=vec4(p/res*2.-1.,mix(A.z,B.z,position.x)-(kind==3.||kind==6.?.016:.002),1.);
  vCol=a2.rgb;vP=vec4(kind,a3.yzw);vL=vec4(a,b);vT=vec4(a2.w,t,age,L);
}`;
const FRAG = `
uniform float hid,over;flat varying vec3 vCol;flat varying vec4 vP,vL;flat varying vec4 vT;
${GLSL}
float jag(float x,float s){float i=floor(x);return mix(hash(vec2(i,s)),hash(vec2(i+1.,s)),x-i)*2.-1.;}
float bend(float m,float M,float s){return vP.y*min(1.,min(m,M-m)/9.)*(jag(m/6.,s)*.75+jag(m/2.5,s+7.)*.35);}
void main(){
  vec2 p=floor(gl_FragCoord.xy),e=p-vL.xy,D=vL.zw-vL.xy;
  bool xm=abs(D.x)>=abs(D.y);
  if(!xm){e=e.yx;D=D.yx;}
  float M=abs(D.x),m=e.x*sign(D.x),k=e.y-floor(m*D.y/M+.5),c=M/vT.w,s=m/c,L=vT.w,w=vT.x,kind=vP.x;
  if(m<0.||m>M)discard;
  float r=abs(k)*c;
  vec3 col=vCol;float al=1.;
  if(kind==0.){
    // бегущие искры: яркая голова впереди, хвост тает к замку
    bool drained=vP.y<0.;
    float P=24.,u=mod(s-vP.z,P)/P,head=smoothstep(.45,1.,u),h=drained?0.:head*head*head,flow=abs(vP.y);
    if(drained&&fract((s-vP.z)/11.)<.4)discard;
    // чётная толщина ложится на полпикселя в сторону: ступени 1, 2, 3, 4, 5 различимы
    // в прилив по лучу бегут вздутия
    float code=floor(vP.w),sw=drained?0.:mod(code,16.)/8.,many=mod(floor(code/16.),4.),cut=floor(code/64.),swell=.5+.5*sin((s-vP.z)*.16);
    swell*=swell*sw;
    // концы: у кристалла и у цели луч ярок и толще, между ними — спокойная просвечивающая лента
    float tail=mod(cut,2.)<.5?s:999.,nose=cut<2.?L-s:999.,end=max(1.-smoothstep(3.,20.,tail),1.-smoothstep(4.,34.,nose));
    float W=floor(w+.5+swell*2.6+(end>.55?1.:0.)+(nose<7.?1.:0.)),hw=W*.5;
    r=abs(k-(mod(W,2.)<.5?.5:0.))*c;
    bool twist=fract(vP.w)>.02&&abs(k-floor(sin(s*.42-vP.z*.42)*2.4+.5))<.5;
    if(r>=hw&&!twist)discard;
    bool core=r<.6;
    // поверх врагов остаётся только жила: видно, куда идёт луч, и видно, кто под ним
    if(over>.5&&!core&&!(h>.3&&r<1.6))discard;
    vec3 hot=vCol*.5+vec3(.62,.95,.92);
    float spark=h*(r<1.6?1.:.35)*(1.-many*.14);
    col=mix(vCol*(core?.52+.2*flow:.34+.16*flow),hot,clamp(spark*.8+end*(core?.75:.25)+swell*.32,0.,1.));
    al=core||over>.5?1.:max(max(end,spark),swell)*.5+.5-many*.1;
    if(twist){col=mix(col,vec3(1.45,1.7,1.65),.18+.6*end);al=1.;}
  }else if(kind==1.){
    // p0 > 0 — только хвостики у концов длиной p0: кому луч приписан, видно, поле боя чистое
    if(r>=.6||mod(s-vP.z,vP.w)>=2.||(vP.y>0.&&s>vP.y&&L-s>vP.y))discard;
  }else if(kind==2.){
    float u=mod(s-vP.z,9.);
    if(r>=max(.6,w*.5)||u<4.)discard;
    if(u>7.)col*=1.45;
  }else if(kind==3.){
    float sd=vP.z+(calm>.5?0.:floor(vT.z*22.)*13.),a=bend(m,M,sd),b=bend(m+1.,M,sd),lo=floor(min(a,b)+.5),hi=floor(max(a,b)+.5);
    float t=vT.y,out0=max(lo-k,k-hi);
    // отросток: отходит от ствола и быстро кончается
    float m0=floor(M*(.2+.5*hash(vec2(sd,3.)))),dm=m-m0,sg=hash(vec2(sd,5.))<.5?-1.:1.,len=6.+vP.y*1.6;
    bool twig=false;
    if(dm>0.&&dm<len&&t<.6){float f=floor(bend(m0,M,sd)+dm*.7*sg+jag(dm/3.,sd+2.)*2.+.5);twig=abs(k-f)<1.;}
    float th=t<.4?w-1.:t<.75?w-2.:0.;
    if(out0>max(0.,th)&&!twig)discard;
    if(t>.55&&hash(vec2(floor(m/4.),sd))<(t-.45)*1.6)discard;
    col=out0<=(w>2.5&&t<.3?1.:0.)&&t<.7?vCol*.35+vec3(1.05,.95,1.2):vCol*(twig&&out0>0.?.75:.8);
    col*=1.-t*.45;
  }else if(kind==5.){
    // догорает от разрыва к другому концу, позади остаются тающие обрывки
    float t=vT.y,q=vP.y>.5?L-s:s,edge=q-L*min(1.,t*1.7);
    if(r>=w*.5*(1.-t*.6)+.1)discard;
    if(edge<0.&&hash(vec2(floor(s/5.),vP.z))<.45+t*.8)discard;
    col=edge>=0.&&edge<9.?vec3(1.7,1.55,1.3):edge<0.?vCol*(.9-t*.7):vCol;
  }else if(kind==6.){
    // пучок линзы: широкий и сквозной у башни, сходится в точку; с накалом сплошной и белый. Ничего не бежит — это не мана
    float x=s/L,H=vP.y,side=mix(w*.5,.6,x),core=.55+H*1.5;
    if(r<core)col=mix(vCol,vec3(1.8,1.75,1.5),.35+.65*H);
    else if(abs(r-side)<.55+H*.5)col=vec3(1.55,.95,.16)*(.75+.35*H);
    else if(r<side&&(H>.75||mod(p.x+p.y,2.)<1.&&r<side*(.4+H)))col=vec3(1.3,.78,.12)*(.5+.5*H);
    else discard;
    if(calm<.5)col*=.93+.1*sin(vP.z*38.+x*5.);
  }else if(kind==7.){
    float x=s/L,hw=w*.5,h1=hash(vec2(k,3.)),u=fract((s-vP.z*(.8+.5*h1))/(26.+20.*h1)+h1*7.);
    if(r>hw)discard;
    float edge=r/hw;
    if(hash(p*.37+1.)>x*1.7)discard;
    if(r<.6+vP.y)col=mix(vCol*.8,vec3(1.3,1.65,1.6),.2+.3*vP.y+.3*step(.8,u));
    else if(u>.6+edge*.25)col=vCol*(.2+.45*u);
    else if(edge>.8?mod(floor(s*.5),2.)<1.:mod(p.x+p.y,2.)<1.&&mod(p.y,4.)<2.)col=vCol*.26;
    else discard;
  }else if(kind==8.){
    float x=s/L,n=noise(vec2(k*.45+4.,s*.13-vP.y*9.)),hw=w*.5*pow(x,.8)*(.55+.75*n);
    if(r>hw)discard;
    float heat=x*1.15-r/max(hw,1.)*.45+(n-.5)*.35;
    if(heat<.35&&mod(p.x+p.y,2.)<1.)discard;
    col=heat>.85?vec3(1.8,1.45,.7):heat>.58?vec3(1.65,.75,.14):heat>.32?vec3(1.05,.26,.05):vec3(.3,.09,.07);
  }else{
    float n=noise(vec2(k*.35+9.,s*.09-vP.z*.12)),hw=w*.5*(.72+.5*n)*(1.-.45*smoothstep(.5,1.,s/L));
    if(r>hw||s>L*(.8+.2*n))discard;
    float q=r/hw;
    col=q<.35?vec3(1.5,1.8,1.75):q<.7?vCol*1.35:vCol*.7;
    if(q>.7&&mod(p.x+p.y,2.)<1.)discard;
  }
  if(hid>.5){if(mod(p.x+p.y,2.)<1.)discard;col*=.62;}
  gl_FragColor=vec4(min(col,vec3(cap))*al,al);
}`;
export class Ribbons {
  pool: Pool;
  constructor(
    scene: THREE.Scene,
    fixed: number,
    ring: number,
    private clock: Clocks,
  ) {
    this.pool = new Pool(fixed, ring, 16, [0, -1, 0, 1, -1, 0, 0, 1, 0, 1, 1, 0]);
    this.pool.layer(scene, material(VERT, FRAG, { hid: { value: 1 }, over: { value: 0 } }, { depthFunc: THREE.GreaterDepth }), 2.4);
    this.pool.layer(scene, material(VERT, FRAG, { hid: { value: 0 }, over: { value: 0 } }), 2.5);
    this.pool.layer(scene, material(VERT, FRAG, { hid: { value: 0 }, over: { value: 1 } }), 6);
  }
  /** Линия на этот кадр. */
  hold(a: THREE.Vector3, b: THREE.Vector3, c: RGB, width: number, kind: number, p0 = 0, p1 = 0, p2 = 0) {
    const o = this.pool.slot();
    if (o >= 0) this.write(o, a.x, a.y, a.z, 0, b.x, b.y, b.z, -1, c, width, kind, p0, p1, p2);
  }
  /** Звено молнии, гаснет само по игровому времени. */
  bolt(ax: number, ay: number, az: number, bx: number, by: number, bz: number, c: RGB, width: number, amp: number, seed: number, delay: number, life: number) {
    const born = this.clock.game + delay;
    this.write(this.pool.next(born + life, false), ax, ay, az, born, bx, by, bz, life, c, width, BOLT, amp, seed, 0);
  }
  /** Порванный отрезок луча: догорает сам по времени сцены. */
  torn(a: THREE.Vector3, b: THREE.Vector3, c: RGB, width: number, at: number, seed: number) {
    const born = this.clock.scene,
      life = 0.6;
    this.write(this.pool.next(born + life, true), a.x, a.y, a.z, born, b.x, b.y, b.z, life, c, width, TORN + 16, at, seed, 0);
  }
  private write(o: number, ax: number, ay: number, az: number, born: number, bx: number, by: number, bz: number, life: number, c: RGB, width: number, kind: number, p0: number, p1: number, p2: number) {
    const d = this.pool.data;
    d[o] = ax;
    d[o + 1] = ay;
    d[o + 2] = az;
    d[o + 3] = born;
    d[o + 4] = bx;
    d[o + 5] = by;
    d[o + 6] = bz;
    d[o + 7] = life;
    d[o + 8] = c[0];
    d[o + 9] = c[1];
    d[o + 10] = c[2];
    d[o + 11] = width;
    d[o + 12] = kind;
    d[o + 13] = p0;
    d[o + 14] = p1;
    d[o + 15] = p2;
  }
}
