// Частицы: всё, что летит, клубится и осыпается. Один вызов отрисовки. Размер и место — целые игровые пиксели.
import * as THREE from 'three';
import { PPU } from '../core/layout';
import type { RGB } from './colors';
import { GLSL, Pool, material, type Clocks } from './pool';
import { PATH_FRAG } from './sprites-paths';
/** Виды частиц. */
export const SPARKLE = 0, // светящийся квадрат, к концу мигает и гаснет
  FIRE = 1, // клуб огня: белый → рыжий → сажа
  SHARD = 2, // гранёный осколок, смотрит по движению
  HALO = 3, // венец вокруг вершины башни
  SMOKE = 4, // клуб дыма или пыли
  CRUMB = 5, // камешек: не светится
  STAR = 6, // короткая звезда удара
  SPIKE = 7, // ледяной шип, растёт из земли
  PRISM = 8, // узел призмы: светлая грань и три цвета вокруг; добавка 0 — тихий
  CROSS = 9, // красный крест: луч упёрся в скалу
  DROP = 10, // капля дождя: косой штрих и брызги, место выбирает шейдер
  RIPPLE = 11, // круг на воде в случайной точке своей клетки
  GUST = 12, // серп ветра, выгнут по движению
  SWIRL = 13, // виток вихря: два быстрых рукава вокруг вертикали
  ROCK = 14, // метеор: корка, горящая со стороны падения; угол — куда летит на экране
  FEATHER = 15, // перо, падает качаясь
  CLOD = 16, // ком земли: светлый верх, тёмный низ
  STONE = 18, // угловатый камень: тёмный контур, светлый верх
  HIT = 19, // отметка на задетом заклинанием: уголок над головой
  FOAM = 17; // пенный круг прилива вокруг источника; добавка — сколько его цело
/** Эти по умолчанию под фигурами врагов: огонь и пыль видны между ними и вокруг, силуэты целы. */
const UNDER = new Set([FIRE, SMOKE, SPIKE, SWIRL, CLOD, STONE]);
const VERT = `
attribute vec4 a0,a1,a2,a3,a4;
uniform float over;varying vec2 vQ;flat varying vec3 vCol;flat varying vec4 vS;flat varying vec4 vDir; // vS: вид, размер, доля жизни, зерно; vDir: ось осколка, возраст, добавка
${GLSL}
vec2 toPx(vec3 p){return((projectionMatrix*viewMatrix*vec4(p,1.)).xy*.5+.5)*res;}
void main(){
  float kind=mod(a2.w,32.),age=(mod(a2.w,64.)>=32.?clock.y:clock.x)-a0.w,life=a1.w,t=life<0.?.5:age/life;
  gl_Position=vec4(2.,2.,2.,1.);
  if(life==0.||age<0.||t>=1.||(a2.w<64.)!=(over>.5))return;
  if(kind==10.){
    // капля падает в точку, привязанную к миру: при прокрутке дождь не едет за экраном
    float q=clock.y/.55+a4.y*7.,n=floor(q),f=q-n;
    vec2 pad=res+60.,g=floor(mod(vec2(hash(vec2(a4.y*97.,mod(n,911.))),hash(vec2(mod(n,877.)+5.,a4.y*71.)))*pad+toPx(vec3(0.)),pad))-30.;
    bool fly=f<.72;
    vec2 box=fly?vec2(5.,14.):vec2(5.,3.),o=fly?g+floor(vec2(.3,1.)*(1.-f/.72)*110.):g-vec2(2.,0.);
    gl_Position=vec4((o+position.xy*box)/res*2.-1.,-.98,1.);
    vQ=position.xy*box;vCol=a2.rgb;vS=vec4(kind,14.,f,a4.y);vDir=vec4(fly?1.:0.,0.,age,0.);
    return;
  }
  float k=a3.w,run=k>0.?(1.-exp(-k*age))/k:age;
  vec3 p=life<0.?a0.xyz:a0.xyz+a1.xyz*run-vec3(0.,.5*a3.z*age*age,0.);
  if(kind==20.){float w=a1.y+a3.z*age,R=a1.x*exp(-k*age);p=a0.xyz+vec3(cos(w)*R,a1.z*age,sin(w)*R);}
  p.y=max(p.y,a4.x);
  if(kind==11.){float q=clock.y/1.1+a4.y*9.,n=mod(floor(q),911.);t=fract(q);p=a0.xyz+vec3(hash(vec2(n,a4.y*53.))-.5,0.,hash(vec2(a4.y*31.,n))-.5)*.9;}
  float sz=kind>=8.&&kind<12.?a3.x:mix(a3.x,a3.y,t);
  if(kind==7.||kind==21.)sz=a3.x*min(1.,age/(kind==7.?.09:.06))*(1.-smoothstep(kind==7.?.72:.9,1.,t));
  float N=floor(sz+.5);
  if(N<1.)return;
  vec2 c=toPx(p),q=position.xy*N,o=floor(c-N*.5+.5);
  if(kind==7.||kind==21.||kind==26.)o=vec2(o.x,floor(c.y)-(kind==21.?3.:1.));
  vec2 dir=vec2(sin(a4.z),cos(a4.z));
  if(kind==15.){float w=sin(age*5.+a4.y*20.);p.xz+=vec2(.7,-.7)*w*.18;c=toPx(p);o=floor(c-N*.5+.5);dir=vec2(cos(w*.9),sin(w*.9)+.25);}
  if((kind==2.||kind==12.)&&dot(a1.xyz,a1.xyz)>.01){vec2 d=toPx(p+(a1.xyz*exp(-k*age)-vec3(0.,a3.z*age,0.))*.1)-c;if(dot(d,d)>1e-4)dir=normalize(d);}
  if(kind==20.)dir=vec2(0.,1.);
  vec4 v=viewMatrix*vec4(p,1.);
  // нижняя половина спрайта лежит на земле в сторону зрителя, иначе её срежет склон
  float low=max(0.,c.y-(o.y+q.y));
  // огонь, шипы и комья, оставленные поверх толпы, встают перед соседями, а не между ними
  v.z+=(over>.5&&(kind==1.||kind==4.||kind==7.||kind==16.||kind==18.||kind==25.)?1.7:kind==20.||kind==21.||kind==26.?.8:kind>=22.&&kind<25.?1.5:kind==9.?9.:kind==6.?1.3:kind==19.?2.:kind==8.?1.:kind==1.?.6:kind==11.?.05:kind==14.?4.:kind==12.||kind==13.?1.:.35)+low*${(1.74 / PPU).toFixed(5)};
  gl_Position=vec4((o+q)/res*2.-1.,(projectionMatrix*v).z,1.);
  vQ=q;vCol=a2.rgb;vS=vec4(kind,N,t,a4.y);vDir=vec4(dir,age,kind==1.?a4.z:kind==20.?step(0.,sin(a1.y+a3.z*age)):a4.w);
}`;
const FRAG = `
varying vec2 vQ;flat varying vec3 vCol;flat varying vec4 vS;flat varying vec4 vDir;
${GLSL}
${PATH_FRAG}
void main(){
  float kind=vS.x,N=vS.y,t=vS.z,seed=vS.w,age=vDir.z;
  vec2 q=floor(vQ),uv=(q+.5)/N*2.-1.;
  vec3 c=vCol;
  if(kind>=20.)pathSprite(kind,q,uv,N,t,seed,age,vDir,c);
  else if(kind==0.){
    if(t>.65&&hash(vec2(floor(age*20.),seed*91.))>.62)discard;
    c*=1.25-t*.75;
  }else if(kind==1.||kind==4.){
    float n=noise(q/max(1.6,N*.2)+vec2(seed*37.,seed*11.-age*5.)),r=length(uv);
    if(kind==1.){
      float h=1.2-r*.85+(n-.5)*(1.1-vDir.w*.5)-t*1.15+vDir.w;
      if(r>1.05||h<.2)discard;
      c=h>.98?vec3(1.3,.95,.4):h>.72?vec3(1.15,.48,.09):h>.45?vec3(.8,.2,.04):vec3(.2,.055,.045);
      c*=vCol;
    }else{
      float h=1.05-r+(n-.5)*.8-t*.9;
      if(h<.12||(t>.45&&noise(q*.32+seed*53.)<(t-.4)*1.5))discard;
      c*=dot(uv,vec2(-.45,.7))+(n-.5)*.6>.1?1.5:.85;
    }
  }else if(kind==2.||kind==7.){
    vec2 d=kind==7.?normalize(vec2((seed-.5)*.9,1.)):vDir.xy;
    float y=dot(uv,d),x=dot(uv,vec2(d.y,-d.x)),w=kind==7.?.34*(1.-max(0.,y+.2)/1.2):.36*(1.-abs(y));
    if(abs(x)>max(w,1.2/N)||abs(y)>1.)discard;
    // три грани: светлая слева, тёмная справа, белое ребро
    c*=abs(x)*N<1.1&&y>-.3?1.5:x<0.?1.:.42;
    if(kind==7.)c*=.75+.35*uv.y;
  }else if(kind==3.){
    vec2 e=vec2(uv.x,uv.y*2.);float r=length(e);
    if(r>1.||r<1.-(N>30.?5.:3.4)/N)discard;
    float a=atan(e.y,e.x)/6.28318+age*.35;
    if(fract(a*4.)>vDir.w)discard;
    c*=uv.y>0.?.6:1.25;
  }else if(kind==6.){
    vec2 a=abs(uv);float d=min(a.x+a.y*4.,a.y+a.x*4.);
    if(d>1.)discard;
    c=mix(vec3(1.7),c,smoothstep(.1,.5,d+calm));
  }else if(kind==8.){
    vec2 a=abs(q-floor(N*.5));float d=a.x+a.y,H=floor(N*.5),on=vDir.w;
    float ray=min(a.x,a.y)<.5?1.:0.;
    if(d<=(on>.5?4.:2.))c=on>.5?vec3(1.75):vCol*1.3;
    else if(d<=(on>.5?6.:3.))c=vCol;
    else if(on<.5)discard;
    else if(d>=H-3.&&d<=H-1.){
      // кольцо-ромб из трёх цветов медленно обходит узел
      float s3=floor(fract(atan(uv.y,uv.x)/6.28318+floor(age*8.)/40.)*6.);
      if(mod(s3,2.)<1.)discard;
      c=s3<2.?vec3(1.25,.8,1.6):s3<4.?vec3(1.6,1.05,.4):vec3(.6,1.2,1.65);
    }else if(ray<.5||d>H||mod(d,2.)<1.)discard;
  }else if(kind==9.){
    vec2 a=abs(q-floor(N*.5));float e=abs(a.x-a.y);
    if(e>1.5)discard;
    c=e<.5?vec3(1.8,1.3,1.1):vCol;
  }else if(kind==10.){
    if(vDir.x>.5){if(q.x!=floor(q.y*.3))discard;gl_FragColor=vec4(c,1.)*(.12+.3*(1.-q.y/14.));return;}
    if(q.y<.5?abs(q.x-2.)>.5:abs(q.x-2.)!=(t<.86?1.:2.)||q.y>1.5)discard;
    gl_FragColor=vec4(c,1.)*.4*(1.-t)/.28;return;
  }else if(kind==11.){
    vec2 e=vec2(uv.x,uv.y*2.);float r=length(e);
    if(t>.7||abs(r-(.12+t*1.2))>1.1/N*2.*.6)discard;
    gl_FragColor=vec4(c,1.)*.75*(1.-t/.7);return;
  }else if(kind==12.){
    // порыв: тонкий серп в два пикселя, к концам в один, и три струи в пиксель за ним — видно, откуда и куда
    vec2 d=vDir.xy;float y=dot(uv,d),x=dot(uv,vec2(d.y,-d.x)),r=length(vec2(x,y)),px=2./N;
    float w=px*(1.+2.*max(0.,y));
    if(r<1.&&r>1.-w-px&&y>.2+.6*t)c=r<1.-w?vec3(.02,.07,.02):y>.75?vec3(.66,.84,.56):vec3(.36,.78,.24);
    else{
      float k=floor(x*2.6+.5),y0=-.95+.7*t+.25*hash(vec2(k,seed*31.));
      if(abs(k)>1.||abs(x-k/2.6)>px*.55||y<y0||y>y0+.9-.5*t-.2*abs(k))discard;
      c*=.75;
    }
  }else if(kind==13.){
    vec2 e=vec2(uv.x,uv.y*2.);float r=length(e),a=fract(atan(e.y,e.x)/6.28318+floor(age*24.)/24.*2.2+seed),u=fract(a*2.);
    float w=(1.+2.*u)/N*2.;
    if(r>1.||r<1.-w-2./N||u<.4+t*.45)discard;
    c=r<1.-w?vec3(.02,.07,.02):u>.85?vec3(.66,.84,.56):vec3(.36,.78,.24);
    c*=uv.y>0.?.6:1.;
  }else if(kind==14.){
    vec2 d=vDir.xy;float n=noise(q*.32+seed*19.),r=length(uv),edge=.8+.25*n,y=dot(uv,d);
    if(r>edge)discard;
    float hot=y*.75+.45+(n-.5)*.7+(r>edge-.16?.18:0.);
    c=hot>.95?vec3(1.8,1.5,.8):hot>.72?vec3(1.7,.8,.15):hot>.5?vec3(1.1,.28,.05):dot(uv,vec2(-.5,.8))>.25?vec3(.2,.13,.13):vec3(.07,.045,.06);
  }else if(kind==15.){
    vec2 d=normalize(vDir.xy);float y=dot(uv,d),x=dot(uv,vec2(d.y,-d.x))+y*y*.25;
    if(abs(x)>max(.3*(1.-y*y),1./N)||abs(y)>1.)discard;
    c*=abs(x)*N<1.?1.5:x<0.?1.:.6;
  }else if(kind==17.){
    vec2 e=vec2(uv.x,uv.y*2.);float r=length(e),n=noise(e*3.+vec2(clock.x*1.5,seed*9.)),w=max(.12,5./N);
    if(r>1.-.12*n||r<1.-w-.12*n||n<.95-vDir.w)discard;
    c=r>1.-w*.4-.12*n?vec3(.16,.42,.4):uv.y>0.?vec3(.015,.12,.12):vec3(.03,.24,.23);
  }else if(kind==18.){
    // многоугольник из трёх пар граней, у каждого камня свой
    float a=seed*6.28,m=0.;
    for(int i=0;i<3;i++){float b=a+float(i)*1.05+.3*sin(seed*40.+float(i)*2.);m=max(m,abs(dot(uv,vec2(cos(b),sin(b))))*(1.12+.3*fract(seed*17.+float(i)*.37)));}
    if(m>1.)discard;
    float l=dot(uv,vec2(-.45,.8))+(hash(floor(q*.5)+seed*31.)-.5)*.25;
    c=m>1.-2.2/N?c*.12:l>.22?c*1.55:l>-.25?c:c*.5;
  }else if(kind==19.){
    // уголок вниз, 7×6 пикселей, в тёмной обводке: одна короткая фигура на врага, толпа не рябит
    float x=abs(q.x-floor(N*.5)),y=q.y-x-1.;
    if(x>4.||y<-1.||y>2.||(x>3.&&y>1.))discard;
    if(x>3.||y<0.||y>1.)c=vec3(.05,.015,.01);
  }else if(kind==16.){
    vec2 a=abs(uv);
    if(a.x+a.y>1.45)discard;
    c*=uv.y>.3?1.7:uv.x>.3?.5:1.;
  }
  gl_FragColor=vec4(min(c,vec3(cap)),1.);
}`;
export class Sprites {
  pool: Pool;
  /** Кисть: свойства следующих частиц. Меняется brush(), чтобы put() был коротким и без объектов. */
  private s = { kind: 0, scene: false, c: [1, 1, 1] as RGB, life: 1, s0: 2, s1: 2, grav: 0, drag: 0, under: false };
  /** Высота земли, ниже которой частица не падает. */
  floor = -9;
  constructor(
    scene: THREE.Scene,
    fixed: number,
    max: number,
    private clock: Clocks,
    private rnd: () => number,
    extra = 0,
  ) {
    this.pool = new Pool(fixed, max - fixed, 20, [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0], extra);
    this.pool.layer(scene, material(VERT, FRAG, { over: { value: 0 } }), 2.7);
    this.pool.layer(scene, material(VERT, FRAG, { over: { value: 1 } }), 7);
  }
  /** under — рисовать под врагами: крупное и рыхлое не прячет толпу, фигуры видны поверх. s0, s1 — размер в игровых пикселях в начале и в конце; scene — идти и на паузе. */
  brush(kind: number, c: RGB, life: number, s0: number, s1: number, grav = 0, drag = 0, scene = false, under = UNDER.has(kind)) {
    const s = this.s;
    s.under = under;
    s.kind = kind;
    s.c = c;
    s.life = life;
    s.s0 = s0;
    s.s1 = s1;
    s.grav = grav;
    s.drag = drag;
    s.scene = scene;
  }
  /** Частица текущей кистью: место, скорость, задержка рождения, угол осколка (для огня — плотность 0..1), множитель жизни. */
  put(x: number, y: number, z: number, vx: number, vy: number, vz: number, delay = 0, angle = 0, k = 1) {
    const s = this.s,
      born = (s.scene ? this.clock.scene : this.clock.game) + delay,
      life = s.life * k;
    this.write(this.pool.next(born + life, s.scene), x, y, z, born, vx, vy, vz, life, angle, 0, this.rnd());
  }
  /** Частица на один кадр (венцы). */
  hold(x: number, y: number, z: number, extra: number, angle = 0, seed = 0) {
    const o = this.pool.slot();
    if (o >= 0) this.write(o, x, y, z, 0, 0, 0, 0, -1, angle, extra, seed);
  }
  /** Вечная частица хвоста (дождь). */
  tail(i: number, x: number, y: number, z: number) {
    this.write(this.pool.end(i), x, y, z, 0, 0, 0, 0, -1, 0, 0, this.rnd());
  }
  private write(o: number, x: number, y: number, z: number, born: number, vx: number, vy: number, vz: number, life: number, angle: number, extra: number, seed: number) {
    const d = this.pool.data,
      s = this.s;
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = z;
    d[o + 3] = born;
    d[o + 4] = vx;
    d[o + 5] = vy;
    d[o + 6] = vz;
    d[o + 7] = life;
    d[o + 8] = s.c[0];
    d[o + 9] = s.c[1];
    d[o + 10] = s.c[2];
    d[o + 11] = s.kind + (s.scene ? 32 : 0) + (s.under ? 64 : 0);
    d[o + 12] = s.s0;
    d[o + 13] = s.s1;
    d[o + 14] = s.grav;
    d[o + 15] = s.drag;
    d[o + 16] = this.floor;
    d[o + 17] = seed;
    d[o + 18] = angle;
    d[o + 19] = extra;
  }
}
