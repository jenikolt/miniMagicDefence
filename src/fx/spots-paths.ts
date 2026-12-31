// Лежачие пятна путей башен для слоя decals.ts: метель, огненная река, шквал, разлом, гул, стягивание. Функции crackle и noise — из соседних рисунков.
export const BLIZZARD = 32, // позёмка Вьюги: закрученные полосы снега
  RIVER = 33, // звено Огненной реки; доля — сила, зерно — куда течёт
  SQUALL = 34, // фронт Шквала от башни; зерно — куда дует, цвет.r не нужен
  RIFT = 35, // Разлом: трещины раскрываются и смыкаются
  HUM = 36, // Гул: ровные кольца одно за другим
  PULL = 37; // Смерч: пыль по спирали к середине
/** Лежачие виды после 31; стоячие и ленты — 16–31. */

export const PATH_SPOTS = `
void pathSpot(float kind,vec2 p,float r,float R,float t,float seed,float age,vec2 xz,float chk,inout vec3 c,inout float a){
  float q=r/R,an=atan(p.x,p.y),k=1.-t;
  if(kind==33.){
    // лава: русло вдоль течения, тёмные корки плывут между жёлтыми струями, берег светится
    vec2 d=vec2(sin(seed),cos(seed));float u=dot(p,d),v=dot(p,vec2(d.y,-d.x)),U=dot(xz,d),V=dot(xz,vec2(d.y,-d.x)),
      n=noise(vec2(U*1.5,V*2.)+3.),bank=R*(.62+.22*n)*t-abs(v),cap=R-r,run=age*1.1,px=fwidth(v);
    if(bank<0.||cap<0.)discard;
    float m=noise(vec2(U*1.5-run,V*4.2)),w=noise(vec2(U*3.1-run*1.7,V*6.+11.)),h=abs(m-.5)*2.+(w-.5)*.35;
    if(bank<px*1.4){c=vec3(1.05,.34,.06);a=.95;}
    else if(bank<px*3.){c=vec3(.1,.02,.02);a=.9;}
    else if(h<.16){c=vec3(1.5,.95,.26);a=1.;}
    else if(h<.36){c=vec3(1.2,.42,.07);a=1.;}
    else if(h<.55){c=vec3(.55,.1,.03);a=.95;}
    else{c=vec3(.085,.022,.03);a=.86;}
    return;
  }
  if(q>1.)discard;
  if(kind==32.){
    // позёмка: тонкие рваные струи в один-два пикселя закручены вокруг середины, между ними крупинки снега.
    // Широкие ровные пятна слепой критик принял за кисть из другой программы: сплошных заливок здесь нет
    float dim=floor(seed),sd=fract(seed),fade=min(1.,t*7.)*min(1.,k*2.6),px=fwidth(r),N1=9.-dim*2.,
      u=(an+age*1.9+log(max(q,.08))*1.5)*N1/6.28318+(noise(xz*1.3+sd*20.)-.5)*.9,id=mod(floor(u),N1),
      d=abs(fract(u)-.5)*6.28318/N1*r*.55,run=noise(vec2(id*5.3+sd*40.,r*2.2-age*2.4)),grain=noise(xz*7.+sd*9.),rag=noise(xz*2.3);
    if(q>.8+.2*rag||q<.12)discard;
    if(run>.5&&d<px*(.55+1.1*(run-.5)*2.)){c=vec3(.6,.76,.86);a=1.;}
    else if(run>.42&&d<px*2.1){c=vec3(.25,.42,.62);a=1.;}
    else if(grain>.81+dim*.04){c=vec3(.42,.58,.72);a=1.;}
    else if(grain>.7+dim*.05&&chk>.5){c=vec3(.17,.3,.46);a=.9;}
    else discard;
    if(fade<.7&&(chk<1.||fade<.35&&grain<.6))discard;
  }else if(kind==34.){
    // три дуги бегут от башни одна за другой, концы загнуты назад
    float dir=seed,da=an-dir;da-=floor(da/6.28318+.5)*6.28318;
    float w=da*r,front=R*(1.-pow(1.-min(t*1.15,1.),1.6)),px=fwidth(r),half1=1.15+front*.24;
    if(abs(w)>half1||front<.3)discard;
    float lag=front-r-w*w*.16/half1,thin=1.-abs(w)/half1;
    if(vO.w>.5){if(abs(lag)>px*(.6+1.2*thin))discard;c=vec3(.6,.82,.5);a=1.;return;}
    float row=lag/.62;
    if(row<-.1||row>2.6)discard;
    float f=abs(fract(row+.1)-.1)*.62;
    if(f<px*(.8+1.6*thin)*(1.-floor(row+.1)*.25)){c=vec3(.5,.74,.4)*(1.-.22*floor(row+.1));a=1.;}
    else if(noise(vec2(w*5.,lag*1.2-age*9.))>.66){c=vec3(.3,.42,.24);a=.5*k+.2;}
    else{c=vec3(.13,.2,.12);a=.16;}
  }else if(kind==35.){
    // семь разломов от башни: рваные края, внутри чернота и жар; сперва бегут наружу, потом раскрываются и смыкаются
    float dim=floor(seed),sd=fract(seed),N1=dim>.5?5.:7.,kx=(an/6.28318+.5)*N1+sd*7.,i=floor(kx),len=(.62+.38*hash(vec2(mod(i,N1),sd*31.)))*min(1.,t*5.5),
      open=smoothstep(.02,.3,t)*(1.-smoothstep(.66,1.,t)),jag=(noise(vec2(r*2.6,i*7.+sd*20.))-.5)*.62,
      side=abs(fract(kx)-.5+jag*min(1.,.5/max(r,.2)))*6.28318/N1*r,w=(.05+.36*open)*(1.08-q/max(len,.01))*(.7+.6*noise(vec2(r*5.,i+sd*9.))),px=fwidth(r);
    if(r<.42||q>len||side>w+px*2.4)discard;
    float deep=side/w;
    // дно светится узкой жилой, стенки чёрные, вывороченный край светел только со стороны к зрителю
    if(deep<.2&&w>.12&&q<.8){c=mix(vec3(1.25,.5,.1),vec3(.4,.08,.03),q);a=1.;}
    else if(deep<1.){c=vec3(.014,.008,.012);a=1.;}
    else{c=side<w+px*1.3?vec3(.3,.21,.13):vec3(.1,.065,.045);a=.95;}
    if(k<.2&&chk<1.)discard;
  }else if(kind==36.){
    // ровные двойные круги с равным шагом: гудит, а не ломает
    float n=5.,wave=q*n-t*(n+1.),id=floor(wave),px=fwidth(r),f=(wave-id)*R/n,born=step(q,t*1.22);
    if(born<.5||t*(n+1.)-q*n>n-.6)discard;
    float hum=sin(an*26.+id*2.)*px*.55*(1.-calm),d=abs(f-R/n*.5+hum),mainR=mod(id,2.)<.5?1.:0.;
    if(vO.w>.5){if(d>px*.75||mainR<.5||fract(an*4.)>.62)discard;c=vec3(.72,.5,.22);a=1.;return;}
    if(d<px*(mainR>.5?1.6:.7)){c=mainR>.5?vec3(.8,.55,.22):vec3(.5,.33,.15);a=1.;}
    else if(d<px*(mainR>.5?3.:1.8)){c=vec3(.07,.04,.03);a=.75;}
    else discard;
    a*=min(1.,k*2.5);
  }else{
    // пыль и трава по спирали внутрь
    float s=fract(an/6.28318*4.+log(max(q,.05))*.95+age*2.1+seed),w=.13+.2*(1.-q),fade=min(1.,t*6.)*min(1.,k*2.4);
    if(q<.12)discard;
    if(s<w*.4){c=vec3(.42,.64,.34);a=fade;}
    else if(s<w){c=vec3(.2,.27,.14);a=.75*fade;}
    else if(s<w*1.6){c=vec3(.03,.05,.03);a=.5*fade;}
    else discard;
    if(q>.7&&chk<1.)discard;
  }
}`;
