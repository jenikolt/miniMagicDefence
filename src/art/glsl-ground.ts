// Рисунок земли пикселями: трава, мостовая, место башни, обрыв, тропа, следы боя. Один тексель = один игровой пиксель.
// На горизонтальной плоскости экранный пиксель это (x − z)·20 и (x + z)·10, на отвесной — тот же столбец и высота y·24.5:
// камера стоит на сетке пикселей, поэтому рисунок не мерцает при прокрутке.
import { Color } from 'three';
import { PPU_Y, RISE } from '../core/layout';
import { WET } from './glsl-wet';
import pal from './palette.json';

/** Мелочь на траве, 5×4: L — светлый пиксель, D — тёмный. Верхняя строка — верх. */
const GLYPHS = [
  ['L....', 'L..L.', '.L.L.', '.DDD.'], // высокий пучок
  ['.....', '...L.', '.L.L.', '.DDD.'], // низкий пучок
  ['.....', '.....', 'L.L..', '.DD..'], // травинки
  ['.....', '.LL..', '.LDD.', '..DD.'], // камешек
  ['.....', '.L...', 'L.L..', '.D...'], // цветок
];
const mask = (g: string[], c: string) => g.reduce((s, row, r) => s + [...row].reduce((q, ch, x) => q + (ch === c ? 2 ** ((3 - r) * 5 + x) : 0), 0), 0) + 'u';
const list = (c: string) => `uint[${GLYPHS.length}](${GLYPHS.map(g => mask(g, c)).join(',')})`;

/** Яркость цвета палитры: по ней из цвета вершины достаётся оттенок, даже если земля перекрашена засухой. */
const lum = (n: keyof typeof pal) => {
  const c = new Color(pal[n]);
  return (c.r * 0.3 + c.g * 0.6 + c.b * 0.1).toFixed(5);
};
export const HASH = /* glsl */ `
float aH(ivec2 p,int s){uint n=uint(p.x)*374761393u+uint(p.y)*668265263u+uint(s)*974711u;n=(n^(n>>13u))*1274126177u;n^=n>>16u;return float(n&65535u)/65536.;}
float aN(vec2 p,int s){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);ivec2 a=ivec2(i);
  return mix(mix(aH(a,s),aH(a+ivec2(1,0),s),f.x),mix(aH(a+ivec2(0,1),s),aH(a+ivec2(1,1),s),f.x),f.y);}
/* середина пикселя плоскости → точка мира */
vec2 aXZ(ivec2 p){vec2 k=(vec2(p)+.5)/vec2(20.,10.);return vec2(k.y+k.x,k.y-k.x)*.5;}
`;
/** Снимок земли в игровых пикселях: ширина и высота, UP — строк за верхним углом карты. По бокам за картой земля рисуется вживую. */
export const BASE = { W: 1920, H: 1440, UP: 240 };
export const GROUND = /* glsl */ `
uniform vec3 uG[29];uniform sampler2D tCells;uniform float uSize;
#ifdef BAKE
bool aLive=false;
#else
uniform sampler2D tMarks,tBase;uniform float uBase;
#endif
#define gDark uG[0]
#define gBase uG[1]
#define gMid uG[2]
#define gLite uG[3]
#define gDirtD uG[4]
#define gDirt uG[5]
#define gDirtL uG[6]
#define gPaveD uG[7]
#define gPave uG[8]
#define gPaveL uG[9]
#define gClifD uG[10]
#define gClif uG[11]
#define gClifL uG[12]
#define gSoot uG[13]
#define gIce uG[14]
#define gFlow uG[15]
#define gSite uG[16]
const uint GL_L[${GLYPHS.length}]=${list('L')},GL_D[${GLYPHS.length}]=${list('D')};
/* клетка: r — ступень, g — вид: 1 мостовая, 2 место башни, 5 вода, 6 болото, 7 брод; b — 1 холм-утёс, .2 башня, .3 замок; a — меньше 1 на темени утёса */
vec4 cellAt(vec2 q){vec4 t=texelFetch(tCells,clamp(ivec2(floor(q)),ivec2(0),ivec2(int(uSize)-1)),0);return vec4(floor(t.r*255.+.5),floor(t.g*255.+.5),t.b,t.a);}
vec3 grass(ivec2 p,vec2 q){
  float a=aN(q*.42,1)*.62+aN(q*1.3,2)*.38,j=(aH(p,3)-.5)*.07,b=a+j;
  vec3 c=b<.36?gDark:b<.58?gBase:b<.74?gMid:gLite;
  float bare=aN(q*.55+7.,4)*.7+aN(q*2.1,5)*.3+j;
  if(bare>.765)c=bare>.8?gDirt:gDirtD;
  /* мелочь: одна фигурка на квадрат 9×6 пикселей, не везде */
  ivec2 g=ivec2(floor(vec2(p)/vec2(9.,6.))),l=p-g*ivec2(9,6)-ivec2(int(aH(g,6)*4.),int(aH(g,7)*2.));
  float r=aH(g,8),thick=smoothstep(.3,.75,a)*.42+.1;
  if(r<thick&&l.x>=0&&l.x<5&&l.y>=0&&l.y<4){
    float t=aH(g,9);int k=bare>.74?(t<.75?3:2):t<.34?0:t<.62?1:t<.9?2:t<.955?3:4;uint bit=1u<<uint(l.y*5+l.x);
    if((GL_L[k]&bit)!=0u)c=k==3?gPaveL*.8:k==4?gFlow:gLite*1.16;
    else if((GL_D[k]&bit)!=0u)c=k==3?gPaveD*.8:gDark*.8;
  }
  return c;
}
vec3 dirt(ivec2 p,vec2 q){
  float a=aN(q*1.6,11)*.6+aN(q*4.,12)*.4+(aH(p,13)-.5)*.1;
  vec3 c=a<.34?gDirtD:a<.68?gDirt:gDirtL;
  ivec2 g=ivec2(floor(vec2(p)/vec2(7.,5.))),l=p-g*ivec2(7,5)-ivec2(int(aH(g,14)*4.),int(aH(g,15)*3.));
  if(aH(g,16)<.22&&l.x>=0&&l.x<3&&l.y>=0&&l.y<2)c=l.y==1&&l.x<2?gPaveL*.82:gDirtD*.72;
  return c;
}
/* кладка плитами: w — ширина ряда и плиты в клетках */
vec3 slabs(ivec2 p,vec2 q,vec2 w,float worn){
  float row=floor(q.x/w.x),z=q.y/w.y+aH(ivec2(int(row),3),21);vec2 f=vec2(q.x/w.x-row,fract(z))*w;ivec2 id=ivec2(int(row),int(floor(z)));
  float t=aH(id,22),e=aN(q*3.1,24);
  vec3 c=t<.3?gPave*.88:t<.78?gPave:gPave*1.13;
  if(aH(p,23)<.05)c*=.88;
  if(f.x<.05||f.y<.05)return e>.62?mix(gDark,gBase,.5):gPaveD;       /* шов, местами мох */
  if((f.x<.1||f.y<.1)&&e<.7)return mix(c,gPaveL,.55);                 /* освещённая кромка */
  if(t>.9&&abs(f.x-f.y*.6-.1+(aN(q*9.,25)-.5)*.12)<.035)return gPaveD; /* трещина */
  if(t<worn*.05&&aN(q*2.7,26)>.35)return dirt(p,q);
  return c;
}
/* расстояние до ближайшей соседней клетки другого вида; рваная кромка */
float border(vec2 q,float kind){
  vec2 f=fract(q);float d=1.;
  if(cellAt(q+vec2(-1.,0.)).g!=kind)d=min(d,f.x);if(cellAt(q+vec2(1.,0.)).g!=kind)d=min(d,1.-f.x);
  if(cellAt(q+vec2(0.,-1.)).g!=kind)d=min(d,f.y);if(cellAt(q+vec2(0.,1.)).g!=kind)d=min(d,1.-f.y);
  return d;
}
${WET}
vec3 cliff(ivec2 p,vec3 P,vec3 N){
  vec2 in2=P.xz-N.xz*.35,out2=P.xz+N.xz*.35;const float ST=${(RISE * PPU_Y).toFixed(4)};
  float y=float(p.y)+.5,top=cellAt(in2).r*ST,foot=cellAt(out2).r*ST;
  /* за краем карты высот нет: каждая ступень — своя кромка */
  if(min(in2.x,in2.y)<0.||max(out2.x,out2.y)>=uSize){top=(floor(P.y/${RISE.toFixed(2)}-.02)+1.)*ST;foot=top-ST;}
  int side=N.x>N.z?1:0;
  vec3 c;
  if(cellAt(in2).b>.5&&min(in2.x,in2.y)>=0.&&max(in2.x,in2.y)<uSize)c=cragWall(p,side,top-y,y-foot)*mass(P.y-.36);else{
  /* пласты: волнистые слои по 5–7 пикселей, каждый рассечён на глыбы */
  float wob=floor(aN(vec2(float(p.x)/19.,float(side)),31)*8.+aN(vec2(float(p.x)/5.,float(side)+9.),39)*2.6),yy=y+wob,S=yy/13.,L=floor(S)*2.,ly=yy-floor(S)*13.;if(ly>=7.){ly-=7.;L+=1.;}float hh=mod(L,2.)<.5?7.:6.;ivec2 lay=ivec2(int(L),side);
  float w=11.+floor(aH(lay,32)*12.),bx=(float(p.x)+.5+floor(ly*(aH(lay,30)-.5)*1.5))/w+aH(lay,33),fx=fract(bx)*w;ivec2 id=ivec2(int(floor(bx)),int(L)*2+side);
  float t=aH(id,34);
  c=t<.3?mix(gClifD,gClif,.55):t<.75?gClif:mix(gClif,gClifL,.45);
  float gap=aN(vec2(float(p.x)/7.,L*3.+float(side)),29);
  if(ly<1.)c=gap>.36?gClifD:c*.86;
  else if(fx<1.&&t<.45)c=ly>hh*.6&&t<.2?c:gClifD;
  else if(ly>=hh-1.&&gap>.42)c=mix(c,gClifL,.6);
  else if(ly<2.)c*=.86;
  if(aH(p,35)<.04)c*=.8;
  float dn=top-y,up=y-foot;
  if(up<3.+aH(ivec2(p.x>>1,side),36)*2.)c*=.72;
  /* трава свисает с кромки */
  float hang=1.+floor(aH(ivec2(p.x,side),37)*2.5+aH(ivec2(p.x>>2,side),38)*3.);
  if(dn>-2.&&dn<hang)c=dn>hang-1.?gDark:dn<1.2?gMid:gBase;
  else if(dn>=0.&&dn<hang+1.5)c*=.66;
  }
  return c;
}
float vor(vec2 q){vec2 i=floor(q);float a=9.,b=9.;for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 g=i+vec2(x,y);ivec2 k=ivec2(g);
  float d=length(g+vec2(aH(k,41),aH(k,42))-q);if(d<a){b=a;a=d;}else b=min(b,d);}return b-a;}
/* оттенок клетки: насколько цвет вершины светлее своего вида */
float toneOf(vec3 c,float kind){float b=kind<.5?${lum('grass')}:kind<1.5?${lum('pave')}:kind<2.5?${lum('dirt')}:kind<3.5?${lum('cliff')}:kind<4.5?${lum('dirt')}:kind<5.5?${lum('water')}:kind<6.5?${lum('mud')}:${lum('ford')};
  float t=clamp(dot(c,vec3(.3,.6,.1))/b,.24,1.28);return t<1.?mix(t,1.,smoothstep(.45,.78,t)):1.+(t-1.)*.45;}
/* насколько близко подножие постройки из клетки t; g — от середины той клетки */
float stand(vec4 t,vec2 g){if(t.b<.1||t.b>.5)return 0.;g-=vec2(.05,-.02);float d=t.b<.25?length(g)-.52:max(abs(g.x),abs(g.y))-.5;return clamp(1.-max(d,0.)/.26,0.,1.);}
#ifndef BAKE
/* следы боя поверх готовой земли */
vec3 scars(vec3 c,ivec2 p,vec2 q,float wet){
  vec3 m=textureLod(tMarks,q/uSize,0.).rgb;m.rb*=1.-wet; /* на воде остаётся только лёд */
  if(m.r+m.g+m.b>.04){
    float n=aN(q*2.6,61)*.55+aN(q*7.,62)*.3+aH(p,63)*.15;
    float k=m.b*1.15-n*.5;
    if(k>.05){float e=vor(q*2.3);if(e<.035+k*.075)c=gSoot*.75;else if(e<.1+k*.08&&k>.25)c*=.8;}
    k=m.r*1.25-n*.62;c=k>.42?mix(gSoot,c,.12):k>.22?mix(gSoot,c,.42):k>.04?c*vec3(.8,.72,.66):c;
    if(k>.42&&aH(p,64)<.035)c=gPave*.9;
    k=m.g*1.1-n*.95;
    /* иней: корка с гранями, по краю — иглы и искры */
    if(k>-.12){float v2=vor(q*3.2+5.);bool rib=v2<.12,spk=aH(p>>ivec2(1,0),65)<.1+max(k,0.)*.35;
      c=k>.2?mix(gIce*(rib?1.12:.74),c,.22):k>.06?mix(gIce*.8,c,rib?.1:.6):rib&&k>-.05?mix(gIce,c,.35):spk?mix(gIce,c,.5):c;}
  }
  return c;
}
#endif
vec3 flatGround(vec3 P,float kind,float tint){
  ivec2 p=ivec2(floor(vec2((P.x-P.z)*20.,(P.x+P.z)*-10.)));
  vec2 q=aXZ(ivec2(p.x,-p.y-1));
  bool in1=min(q.x,q.y)>=0.&&max(q.x,q.y)<uSize,river=!in1&&kind>4.5;
  vec4 me=in1?cellAt(q):vec4(99.,0.,0.,1.);
  vec3 c;float rag=(aN(q*3.7,51)-.5)*.3,wet=0.;
  /* вода, болото, брод: вид берётся из полей клеток, а не с вершин, поэтому берег ровно по пикселям */
  bool low=in1?me.r<.5:river||P.y<.01;vec4 F=in1||low?fields(q):vec4(0.);
  if(kind>4.5||me.g>4.5)kind=0.;
  float W=-1.,B=-1.;
  if(low&&F.x+F.y>.05){float s=shoreNoise(q);W=F.x-.5+s;B=F.y-.5+s;}
  if(!in1){B=-1.;if(!river&&W>.27)W=-1.;} /* за краем карты: только русло и его кромка */
  if(W>0.){
    /* вода ниже земли на 3 пикселя, брод на 1: луч зрения уходит под берег, за дальней кромкой виден её борт */
    bool fo=F.z+(aN(q*2.1,109)-.5)*.3>F.x*.5;int sink=fo?1:3;vec2 qw=q-.05*float(sink);
    float w=fields(qw).x-.5+shoreNoise(qw);
    if(w>0.){c=fo?ford(p,q,w):water(p+ivec2(0,sink),qw,w);wet=1.;}
    else c=(w<-.05&&!fo?gDirt:gDirtD)*(aH(ivec2(p.x>>1,p.y),110)<.3?.7:.85);
    if(in1)tint=1.;
  }else if(B>0.){c=bog(p,q,B);wet=.5;if(in1)tint=1.;}
  else if(me.b>.5&&me.g<1.5)c=me.a<.7?crestTop(p,q):cragTop(p,q,me.r>3.5)*mass(P.y);
  else if(kind<.5)c=grass(p,q);
  else if(kind<1.5){float d=border(q,1.);c=d+rag<.12?grass(p,q):d+rag<.17?gDirtD:slabs(p,q,vec2(.5,.8),1.);}
  else if(kind<2.5){
    vec2 f=fract(q)-.5;float r=length(f),d=border(q,2.);
    c=d+rag<.02?grass(p,q):dirt(p,q);
    /* площадка внутри каменной кромки: светлый мощёный круг */
    if(r<.33)c=mix(slabs(p,q+.13,vec2(.3,.36),0.),gSite,.45);else if(r<.38)c=gDirtD*.8;
  }else c=aN(q*2.3,53)>.74?grass(p,q):dirt(p,q);
  if(wet==0.&&W<=0.){
    /* мокрая кромка: сырой песок, потом потемневший дёрн */
    float k=W+rag*.25;if(k>-.045)c=gDirtL*.92;else if(k>-.15)c=dirt(p,q)*.8;else if(k>-.21)c*=.84;
    k=B+rag*.3;if(k>-.05&&aN(q*3.3,56)>.42)c=gMudD;else if(k>-.24)c=mix(c,gMud,aN(q*4.,54)>.45?.75:.35);
    /* осыпь у подножия утёса */
    if(me.b<.5&&F.w+rag>.3&&aH(p>>ivec2(1,0),55)<(F.w+rag-.3)*3.4)c=scree(p,q);
  }
  c*=tint;
  /* подножие холма темнее */
  float h=me.r,ao=0.;vec2 f=fract(q);
  vec4 nw=cellAt(q+vec2(-1.,0.)),nn=cellAt(q+vec2(0.,-1.)),ne=cellAt(q+vec2(1.,0.)),ns=cellAt(q+vec2(0.,1.));
  if(nw.r>h)ao=max(ao,1.-f.x/.42);if(nn.r>h)ao=max(ao,1.-f.y/.42);
  if(ne.r>h)ao=max(ao,1.-(1.-f.x)/.42);if(ns.r>h)ao=max(ao,1.-(1.-f.y)/.42);
  float n0=(aH(p>>1,52)-.5)*.3;ao+=n0;c*=ao>.62?.68:ao>.22?.84:1.;
  /* постройка стоит на земле: плотная тень вплотную к подножию, дальше полутон */
  if(in1){vec2 g=f-.5;float s=max(max(stand(me,g),max(stand(nw,g+vec2(1.,0.)),stand(nn,g+vec2(0.,1.)))),max(stand(ne,g-vec2(1.,0.)),stand(ns,g-vec2(0.,1.))));
    s+=n0*.5*step(.05,s);c*=s>.66?vec3(.3,.29,.38):s>.3?vec3(.6,.59,.68):s>.08?vec3(.82,.81,.86):vec3(1.);}
#ifdef BAKE
  aLive=wet>0.||aRune>0.;return c;
#else
  return scars(c,p,q,wet);
#endif
}
#ifndef BAKE
/* готовый рисунок (bake.ts); альфа 0 — здесь вода, жила маны или край снимка: считаем вживую */
vec4 snap(vec3 P){
  ivec2 t=ivec2(floor(vec2((P.x-P.z)*20.,(P.x+P.z)*-10.)));t=ivec2(t.x+${BASE.W / 2},-t.y-1+${BASE.UP});
  return uBase>.5&&t.x>=0&&t.y>=0&&t.x<${BASE.W}&&t.y<${BASE.H}?texelFetch(tBase,t,0):vec4(0.);
}
#endif
vec3 ground(vec3 P,vec3 N,float kind,float tint){
  vec3 res=gBase;
  if(kind>4.5&&kind<5.5&&N.y<.5){ivec2 p=ivec2(floor(vec2((P.x-P.z)*20.,P.y*${PPU_Y.toFixed(4)})));res=falls(p,fract(P.y/${RISE.toFixed(2)}+.001)*${(RISE * PPU_Y).toFixed(2)})*tint;}
  else if(kind>2.5&&kind<3.5||N.y<.5)res=cliff(ivec2(floor(vec2((P.x-P.z)*20.,P.y*${PPU_Y.toFixed(4)}))),P,N);
  else{
#ifdef BAKE
    res=flatGround(P,kind,tint);
#else
    vec4 b=snap(P);
    if(b.a>.1){ivec2 p=ivec2(floor(vec2((P.x-P.z)*20.,(P.x+P.z)*-10.)));aEdge=b.a*.5;res=scars(b.rgb,p,aXZ(ivec2(p.x,-p.y-1)),0.);}
    else res=flatGround(P,kind,tint);
#endif
  }
  return res;
}
`;
