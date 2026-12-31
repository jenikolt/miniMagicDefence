// Рисунки следов врагов для слоя decals.ts: лежачие (место выхода, борозда, тени, воронки), стоячие лицом к зрителю
// (бугор, щит, снаряд, столб комьев) и ленты между двумя точками (мана к пожирателю, нить шамана).
import { PPU, PPU_Y } from '../core/layout';
export const EXIT = 8, // место выхода: разрытая земля, трещины, кольцо-часы; доля — сколько уже прорыто вверх
  FURROW = 9, // звено борозды; доля — свежесть, зерно — направление
  SHADE = 10, // тень снаряда
  TARGET = 11, // куда упадёт снаряд; доля пути
  PIT = 12, // яма после выхода
  SINK = 13, // воронка: землекоп ушёл вниз
  // стоячие: r0 и r1 — ширина и высота в игровых пикселях
  MOUND = 16, // бугор; зерно — сила 0..1
  WARD = 17, // щит шамана; зерно — сколько осталось 0..1, больше 1 — принял удар
  ROCK = 18, // снаряд осадного; зерно — поворот
  VENT = 19, // комья и свет из трещин; зерно — сила
  // ленты: вторая точка вместо r0, r1, зерна
  DRAIN = 24, // мана из луча к пожирателю: от a к b
  TETHER = 25; // шаман закрывает соседа
/** Стоячие и ленты: место вершины. Лежачие считает decals.ts. */
export const FOE_VERT = `
vec2 toPx(vec3 p){return((projectionMatrix*viewMatrix*vec4(p,1.)).xy*.5+.5)*res;}
void stand(float kind,float t){
  float W=a1.x,H=a1.y,low=kind==16.?3.:kind==17.?4.:kind==18.?H*.5:2.;
  vec2 c=floor(toPx(a0.xyz)+.5),q=vec2(position.x*W,position.y*(H+low)),px=c+vec2(q.x-floor(W*.5),q.y-low);
  // как у спрайтов врагов: выше опоры стоит, ниже — лежит в сторону зрителя
  float dy=q.y-low,up=max(dy,0.)/${PPU_Y.toFixed(5)},fw=max(-dy,0.)/${(PPU * 0.5).toFixed(5)};
  vec4 v=viewMatrix*vec4(a0.xyz+vec3(fw,up,fw)*vec3(.70711,1.,.70711),1.);
  // бугор на ходу ближе склона, на месте выхода — вровень с тем, кто уже вылез: он виден целиком
  v.z+=kind==16.?(a1.z>0.?(position.y>.5?-.1:.12):.75):kind==17.?.12:kind==19.?-.05:.3;
  gl_Position=vec4(px/res*2.-1.,(projectionMatrix*v).z,1.);
  vXZ=q-vec2(floor(W*.5),low);vD=vec4(W,H,a1.z,clock.x);
}
void strip(float kind,float t){
  vec4 A=projectionMatrix*viewMatrix*vec4(a0.xyz,1.),B=projectionMatrix*viewMatrix*vec4(a1.xyz,1.);
  vec2 a=floor((A.xy*.5+.5)*res),b=floor((B.xy*.5+.5)*res),d=b-a;
  float L=max(length(d),1.),w=kind==24.?8.:11.;
  d/=L;
  vec2 n=vec2(-d.y,d.x),e=vec2(position.x*(L+4.)-2.,(position.y*2.-1.)*w);
  gl_Position=vec4((a+.5+d*e.x+n*e.y)/res*2.-1.,mix(A.z,B.z,position.x)-.006,1.);
  vXZ=e;vD=vec4(L,w,hash(a0.xz),kind==24.?clock.y:t);
}`;
export const FOE_SPOTS = `
/* Лежачие. p — от середины, R — радиус, t — доля. */
void foeSpot(float kind,vec2 p,float r,float R,float t,float seed,vec2 xz,float chk,inout vec3 c,inout float a){
  float q=r/R;
  if(kind==8.){
    float an=atan(p.y,p.x)/6.28318+.5,n=noise(xz*3.3);
    if(vO.w>.5){
      // за преградой — маленький знак: две скобки по бокам места; за три секунды до выхода они смыкаются в яркое кольцо
      float u=abs(p.x-p.y)*.70711/max(r,.001),px=fwidth(r);
      if(abs(r-R*.9)>px*(t>0.?1.1:.8))discard;
      if(u<mix(.8,-.1,min(1.,t*1.15)))discard;
      a=1.;c=t>0.?mix(c*1.2,vec3(1.85,1.35,.5),.4+.35*sin(clock.y*9.)*(1.-calm)):c*.8;return;
    }
    // кольцо-часы: сперва редкий пунктир, за три секунды смыкается ярким
    if(abs(q-.93)<.045/R+.02*t){
      bool on=fract(an+.125)<t;
      if(!on&&fract(an*12.+clock.y*.35)>.55)discard;
      a=1.;c=on?mix(c,vec3(1.75,1.2,.45),.35+.3*sin(clock.y*9.)*t):c*mix(.42,.85,min(1.,t*6.));return;
    }
    if(q>.88)discard;
    // семь рваных трещин от середины, растут наружу
    float k7=an*7.+seed*5.,i=floor(k7),len=(.58+.4*hash(vec2(i,seed*31.)))*mix(.92,1.15,t),
      side=abs(fract(k7)-.5+(noise(vec2(r*5.,i*3.+seed))-.5)*.55)*6.28318/7.*r,w=(.04+.055*t)*(1.25-q/len);
    float net=crackle(xz*1.6+seed*7.);
    bool crack=(q<len&&side<w)||(net<.05+.07*t&&q<.3+.5*t);
    float beat=.5+.5*sin(clock.y*mix(3.,11.,t));
    if(crack){a=1.;c=mix(c*(.72+.28*beat),vec3(1.85,1.35,.5),t*(.45+.55*beat)*(1.-q*.6));}
    else if(q<.62+.25*n){a=.9;c=n>.62?vec3(.15,.1,.062):vec3(.042,.028,.024);if(q>.5+.25*n&&chk<1.)discard;}
    else discard;
  }else if(kind==9.){
    // борозда: тёмное дно, по краям отвалы, светлый со стороны света
    float s=sin(seed),o=cos(seed),u=dot(p,vec2(s,o)),v=dot(p,vec2(o,-s)),n=noise(xz*6.),w=.15+.1*n;
    if(abs(u)>R*.98||n>t*1.6+.1)discard;
    if(abs(v)<w*.62){c=c*.16;a=.92;}
    else if(abs(v)<w*1.55&&n>.28){c*=-p.x-p.y>0.?.62:1.25;a=1.;}
    else discard;
    if(t<.5&&chk<1.)discard;
  }else if(kind==10.){
    if(q>1.||(q>.72&&chk<1.))discard;
    c=vec3(.008,.006,.02);a=.35+.35*t;
  }else if(kind==11.){
    // четыре скобки сходятся к месту удара
    float an=abs(fract(atan(p.y,p.x)/6.28318*4.+.5)-.5),in1=mix(1.05,.6,t);
    if(abs(q-in1)<.034/R&&an<.33){a=1.;c*=.6+.65*t;}
    else if(q<in1&&q>in1-.2&&an<.03/q){a=1.;c*=.6+.65*t;}
    else if(vO.w<.5&&q<in1){c*=.3+.5*t;a=.1+.14*t;}
    else discard;
  }else if(kind==12.){
    float n=noise(xz*4.+seed*7.),e=.62+.3*n,k=1.-t;
    if(q>e+.2||(t>.6&&n<(t-.6)*2.5))discard;
    if(q<e*.8){c=vec3(.016,.01,.012);a=.9*min(1.,k*3.);}
    else if(n>.3){c*=p.x+p.y<0.?.6:1.2;a=min(1.,k*3.);if(q>e&&chk<1.)discard;}
    else discard;
  }else{
    // земля закручивается внутрь и проваливается
    float an=atan(p.y,p.x)/6.28318,arm=fract(an*3.+log(max(q,.05))*.9+t*2.6);
    if(q>1.)discard;
    if(q<.26+.2*t){c=vec3(.014,.009,.012);a=.95;}
    else if(arm<.34){c*=1.2-q*.5;a=1.;}
    else if(arm<.72){c*=.22;a=.85;}
    else if(chk<1.)discard;
    else{c*=.5;a=.6;}
    if(t>.65&&hash(floor(xz*9.))<(t-.65)*3.)discard;
  }
}
/* Стоячие. q — пиксели от опоры. */
void foeStand(float kind,vec2 q,vec4 d,vec3 at,inout vec3 c,inout float a){
  q=floor(q)+.5;float W=d.x,H=d.y,k=d.z,id=fract(at.x*.37+at.z*.61);
  if(kind==16.){
    // куча: два горба дышат, комья по краю, снизу ложится на землю
    float x=q.x/(W*.5),go=floor(d.w*9.),h=(1.-x*x)*(.8+.16*sin(x*5.+go*1.3)+.32*(hash(vec2(floor(q.x/2.),go))-.5))*H,
      base=-3.*sqrt(max(0.,1.-x*x));
    if(abs(x)>=1.||q.y>h||q.y<base)discard;
    float n=hash(vec2(floor(q.x/3.+go*.5),floor(q.y/2.)+go*3.)),lit=-x*.75+(q.y/H)*.9;
    a=1.;
    if(h-q.y<1.1||1.-abs(x)<2./W||q.y-base<1.)c=vO.w>.5?c*1.5:vec3(.02,.013,.018);
    else if(vO.w>.5)a=0.; // за преградой — контур кучи и огонёк
    else if(h-q.y<2.3)c*=x<.35?2.1:1.2;
    else c*=(lit>.42?1.55:lit>-.05?1.:.55)*(n>.78?1.35:n<.16?.45:1.);
    // щели светятся: внутри огонёк каски
    float e=abs(q.x-floor(sin(floor(q.y/2.)*2.4+go*.7)*2.+.5)-.5);
    if(e<.8+.9*k&&q.y>1.&&q.y<h-2.5){c=mix(vec3(1.5,.55,.1),vec3(1.85,1.35,.5),k*.7);a=1.;}
    if(a<.5)discard;
  }else if(kind==17.){
    // вытянутый шестиугольник в один пиксель, внутри грани сверху
    vec2 m=vec2(q.x,q.y-(H*.5-2.));
    float ax=abs(m.x)/(W*.5-1.),ay=abs(m.y)/(H*.5),f=max(ax,ax*.45+ay),px=2./W,py=2./H,hit=step(1.01,k);
    bool cap=k<0.;k=abs(k);
    float run=fract((m.x+m.y)*.018-clock.y*.42+id),shine=step(.9,run);
    if(f>1.)discard;
    if(max(ax+px,(ax+px)*.45+ay)>1.||max(ax,ax*.45+ay+py)>1.){
      // в покое видны только углы: в куче закрытых сетка не спорит с врагами
      if(cap&&(m.y<0.||ax>.62))discard;
      if(!cap&&hit<.5&&(ax>1.-px*1.5?ay<.3:abs(ax-.52)<.2))discard;
      if(cap?ax>.62*k+.1:hash(floor((q+99.)/4.)+id*50.)>k*1.25+.12)discard;
      c=mix(c*(hit>.5?.95:.5),vec3(1.,.72,.9),max(shine*.45,hit*.6));a=1.;
    }else if(hit>.5&&m.y>0.&&(abs(ay-.5+ax*.5)<py*.55)&&mod(q.x-.5,2.)<1.){c*=.5+shine*.4;a=.8;}
    else if(hit>.5&&mod(floor(gl_FragCoord.x)+floor(gl_FragCoord.y),2.)<1.){c*=.7;a=.22;}
    else discard;
  }else if(kind==18.){
    float r=length(q/(W*.5));
    if(r>1.)discard;
    vec2 u=vec2(cos(k)*q.x-sin(k)*q.y,sin(k)*q.x+cos(k)*q.y);
    float n=hash(floor(u/2.6)+7.);a=1.;
    c=r>1.-2.2/W?vec3(.02,.015,.02):c*(dot(q,vec2(-.6,.8))>W*.12?1.7:dot(q,vec2(-.6,.8))>-W*.18?1.:.45)*(n>.72?.6:1.);
  }else{
    // столбики света и земли бьют из трещин, выше к концу
    float col=floor(q.x/2.),z=hash(vec2(col,id*40.)),x=abs(q.x)/(W*.5),y=fract(clock.x*(1.3+z)+z*7.),
      top=H*(1.-x*x)*(.35+.65*z);
    if(x>1.||q.y<0.||q.y>top)discard;
    bool clod=abs(q.y-y*top)<1.6;
    if(clod){c=vO.w>.5?c*.7:vec3(.16,.105,.07);a=1.;}
    else if(vO.w>.5)discard;
    else if(z>.5&&q.y<top*(.55+.3*k)&&mod(q.x-.5+floor(q.y),2.)<1.){c*=1.-.6*q.y/top;a=.85;}
    else discard;
  }
}
/* Ленты. q — вдоль и поперёк, пиксели. */
void foeStrip(float kind,vec2 q,vec4 d,inout vec3 c,inout float a){
  float L=d.x,s=q.x/L,z=d.z;q=floor(q+.5);
  if(s<0.||s>1.)discard;
  if(kind==24.){
    // широко у луча, узко у хобота; капли бегут к пожирателю
    float w=mix(5.5,1.4,pow(s,.6)),mid=sin(s*9.-d.w*11.+z*9.)*w*.45*(1.-s),v=q.y-mid,u=fract((q.x-d.w*46.)/11.+z);
    if(abs(v)>w)discard;
    bool drop=length(vec2((u-.5)*11.,v*1.15))<mix(3.4,2.,s);
    if(drop){c=mix(c,vec3(1.1,1.7,1.6),.55);a=1.;}
    else if(abs(v)<max(.8,w*.32)){c*=.75;a=1.;}
    else if(mod(q.x+q.y,2.)<1.)discard;
    else{c*=.45;a=.8;}
  }else{
    // нить пробегает от посоха к соседу и рвётся
    float t=d.w,mid=sin(s*3.14159)*7.,v=abs(q.y-floor(mid+.5)),front=min(1.,t*3.2);
    if(s>front||s<(t-.45)*1.9)discard;
    if(v>(t<.35?1.5:.6))discard;
    if(t>.5&&mod(q.x,4.)<2.)discard;
    c=v<.6&&t<.5?mix(c,vec3(1.,.75,.92),.6):c;a=1.;
  }
}`;
