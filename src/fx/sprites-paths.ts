// Частицы путей, сочетаний и вожаков для sprites.ts: свои виды и их рисунок.
export const ORBIT = 20, // кружит вокруг точки: скорость — (радиус, начальный угол, подъём), тяжесть — оборотов в секунду (рад), торможение — во сколько раз за секунду сжимается круг
  FANG = 21, // ледяной клык у ног: угол > 0 — правый, < 0 — левый, 0 — прямой
  BURST = 22, // Стужа + Искра: колючая звезда льда, середина пустая
  WHIRL = 23, // Пламя + Вихрь: огненный виток
  SPLIT = 24, // Стужа + Луч: трещина на латах
  PLATE = 25, // плита земли: плоский обломок, вращается
  FUNNEL = 26; // воронка Смерча целиком: стоит на земле, размер — высота
export const PATH_FRAG = `
void pathSprite(float kind,vec2 q,vec2 uv,float N,float t,float seed,float age,vec4 dir,inout vec3 c){
  float r=length(uv),px=2./N;
  if(kind==20.){
    // снежинка или сор: штрих вдоль движения
    if(abs(uv.y)>max(px*.6,.3)||(t>.75&&hash(vec2(floor(age*14.),seed*91.))>.6))discard;
    c*=dir.w>.5?1.:.55;
  }else if(kind==21.){
    // клык загнут к врагу, корень широкий
    float s=dir.x>.1?1.:dir.x<-.1?-1.:0.,h=(uv.y+1.)*.5,mid=s*(.62-1.15*h*h),w=.44*(1.-h)+.07,x=uv.x-mid;
    if(abs(x)>w)discard;
    if(abs(x)>w-px*1.05)c=vec3(.02,.07,.16);
    else c*=x<-w*.1?1.5:x<w*.35?.85:.45;
  }else if(kind==22.){
    // восемь осколков летят наружу; у корня лиловый отсвет молнии
    float an=atan(uv.y,uv.x)/6.28318*8.+seed*3.,i=floor(an),f=abs(fract(an)-.5),hs=hash(vec2(i,seed*47.)),in1=.2+.42*t,out1=min(1.,.55+.35*hs+.25*t),
      y=(r-in1)/max(.05,out1-in1),w=.2*(1.-y)*min(1.,y*5.);
    if(y<0.||y>1.||f*r>w*.75+px*.5)discard;
    c=f*r>w*.75-px*.45?vec3(.03,.05,.2):y<.35?vec3(1.15,.85,1.6):fract(an)<.5?vec3(1.2,1.45,1.6):vec3(.42,.7,1.05);
  }else if(kind==23.){
    vec2 e=vec2(uv.x,uv.y*2.);float l=length(e),n=noise(e*4.+seed*20.),an=fract(atan(e.y,e.x)/6.28318+age*1.7+seed),u=fract(an*3.),w=(.1+.26*u)*(1.-t*.5);
    l+=(n-.5)*.14;
    if(l>1.||l<1.-w-px||u<.22+t*.6)discard;
    c=l<1.-w?vec3(.16,.02,.02):u>.8?vec3(1.5,1.05,.4):u>.52?vec3(1.3,.5,.09):vec3(.75,.16,.04);
    if(uv.y>0.)c*=.6;
  }else if(kind==24.){
    // излом молнией сверху вниз и два коротких отростка
    float y=uv.y,m=floor((y+1.)*3.),z=mix(hash(vec2(m,seed*31.)),hash(vec2(m+1.,seed*31.)),fract((y+1.)*3.))-.5,x=uv.x-z*.85,grow=step(1.-t*9.,y);
    float b1=abs(uv.x-(y-.15)*1.3-.1),b2=abs(uv.x+(y+.1)*1.2+.1);
    bool main1=abs(x)<px*(t<.5?1.1:.6),twig=(b1<px*.7&&y>.12&&y<.6)||(b2<px*.7&&y<-.05&&y>-.55),edge=abs(x)<px*2.3||(b1<px*1.7&&y>.05&&y<.68)||(b2<px*1.7&&y<.02&&y>-.62);
    if(grow<.5||!(main1||twig||edge)||abs(y)>.98)discard;
    c=main1||twig?mix(vec3(1.7,1.6,1.25),vec3(1.2,.6,.15),t):vec3(.05,.02,.03);
  }else if(kind==26.){
    // обручи бегут вверх и вращаются; между ними пусто, и врагов внутри видно
    float h=q.y/N,grow=min(1.,age*7.),mid=sin(h*5.-age*9.)*.1*h,x=uv.x-mid,w=(.07+.86*pow(h,1.35))*(1.-.35*max(0.,t-.6));
    float u=x/w;if(abs(u)>1.||h>grow)discard;
    float arc=q.y+(1.-sqrt(1.-u*u))*w*N*.16,step1=6.,row=floor((arc-age*22.)/step1),f=mod(arc-age*22.,step1),spin=fract(u*.35+age*2.6+row*.37),thick=1.+1.5*h;
    if(t>.6&&hash(vec2(row,seed*51.))<(t-.55)*2.2)discard;
    bool side=1.-abs(u)<1.6/(w*N*.5)&&mod(q.y,3.)>.9;
    if(f<thick&&spin<.72)c=spin>.52?vec3(.7,.86,.6):vec3(.36,.72,.28);
    else if(f<thick+1.2&&spin<.76)c=vec3(.02,.07,.03);
    else if(side)c=vec3(.2,.42,.17);
    else discard;
  }else{
    float s=sin(age*7.+seed*6.),w=abs(s)*.5+.22,an=seed*6.+age*2.;vec2 d=vec2(cos(an),sin(an));
    float x=dot(uv,d),y=dot(uv,vec2(-d.y,d.x))/w,m=max(abs(x)*1.1+abs(y)*.28,abs(y));
    if(m>.92)discard;
    c=m>.92-2.*px?c*.12:s>0.?c*1.45:c*.65;
  }
}`;
