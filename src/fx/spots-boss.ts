// Приёмы вожаков для слоя decals.ts: метка замаха, волна рога, вой, яма под замолчавшей башней; лента от вожака к его жертве.
export const OMEN = 40, // метка замаха: общий обод-часы, внутри — что будет. Доля — сколько прошло, зерно — приём 0..3 плюс дробь поворота
  BLARE = 41, // рог: толстые дуги звука до края круга
  HOWL = 42, // вой: тонкие бледные круги
  HOLLOW = 43, // яма под башней; доля — сколько ещё молчит
  THREAT = 26; // лента: вожак нацелился на башню; доля длины бежит от a к b
export const BOSS_SPOTS = `
void bossSpot(float kind,vec2 p,float r,float R,float t,float seed,vec2 xz,float chk,inout vec3 c,inout float a){
  float q=r/R,an=atan(p.y,p.x)/6.28318+.5,px=fwidth(r),k=1.-t,live=1.-calm;
  if(kind==40.){
    float way=floor(seed),sd=fract(seed);
    // тесный обод (все, кроме Воеводы): дальняя дуга не перечёркивает силуэт, а по бокам от него видна поверх толпы
    if(vO.w>.5&&way>.5&&p.x+p.y<0.&&abs(p.x-p.y)<1.35)discard;
    // обод: тёмная подводка, поверх светлая дуга смыкается по кругу — часы приёма
    float d=abs(r-R),on=fract(an+.125)<t?1.:0.,beat=.5+.5*sin(clock.x*mix(5.,16.,t))*live;
    if(d<px*(on>.5?1.7:.7)*(way==1.?1.35:1.)){a=1.;c=on>.5?mix(vec3(.84,.44,.12),vec3(.84,.7,.34),beat*t):vec3(.62,.2,.09);return;}
    if(d<px*(on>.5?3.:1.9)*(way==1.?1.35:1.)){a=.9;c=vec3(.09,.01,.012);return;}
    if(vO.w>.5||q>1.)discard;
    if(way<.5){
      // рог: дуги звука уходят от вожака, гуще к концу замаха
      float s=fract(r*.62-clock.x*(1.1+t)),wide=abs(fract(an*6.+.5*floor(r*.62-clock.x*(1.1+t)))-.5);
      if(s<.1+.09*t&&wide<.3){a=.55+.4*t;c=vec3(.7,.24,.1);}
      else{a=.1+.12*t;c=vec3(.3,.02,.02);}
    }else if(way<1.5){
      // вой: пять коконов набухают там, где встанут звери
      float s=6.28318/5.,g=atan(p.y,p.x)-sd*6.28318;g-=floor(g/s+.5)*s;
      vec2 e=vec2(cos(g),sin(g))*r-vec2(.9,0.);float l=length(e),rr=.12+.24*t+.03*beat;
      if(l<rr){a=1.;c=l>rr-px*1.4?vec3(.12,.05,.09):e.x+e.y<-.02?vec3(.8,.72,.62):vec3(.5,.36,.4);if(l<rr*.4)c=vec3(.84,.3,.2)*(.6+.4*beat);}
      else{a=.2+.25*t;c=vec3(.05,.015,.05);}
    }else if(way<2.5){
      // вдох: мана закручивается к башне и уходит вверх
      float s=fract(an*3.+log(max(q,.06))*.8+clock.x*(.8+1.2*t));
      if(s<.12+.1*t){a=.9;c=vec3(.1,.62,.6);}
      else if(s<.3){a=.6;c=vec3(.02,.14,.18);}
      else{a=.3+.3*t;c=vec3(.03,.01,.05);}
    }else{
      // подкоп: трещины от башни растут к ободу, земля темнеет
      float e=crackle(xz*2.6),grow=q-(1.3*t-.1),w=(.05+.13*t)*(1.15-q*.5);
      if(grow<0.&&e<w*.4){a=1.;c=mix(vec3(.3,.12,.04),vec3(.84,.5,.16),beat*t);}
      else if(grow<0.&&e<w){a=1.;c=vec3(.02,.012,.012);}
      else{a=.18+.3*t;c=vec3(.1,.05,.02);}
    }
  }else if(kind==41.){
    // три толстые волны с разрывами: видно, что это голос, а не взрыв
    float f=R*(1.-pow(1.-t,1.5))*1.25,row=(f-r)/(R*.2),id=floor(row);
    if(q>1.||row<0.||id>2.)discard;
    float s=row-id,gap=abs(fract(an*8.+id*.5)-.5),fat=(.5-id*.11)*(1.-t*.45);
    if(vO.w>.5){if(id>.5||s>fat||gap>.36||abs(s-fat*.5)*R*.2>px*1.2)discard;a=1.;c=vec3(.84,.52,.2);return;}
    if(gap>.4||s>fat+.1)discard;
    if(s>fat||gap>.37){a=.9;c=vec3(.1,.012,.012);}
    else{a=1.;c=s<fat*.4?vec3(.84,.56,.24):vec3(.66,.17,.08);}
    if(k<.3&&chk<1.)discard;
  }else if(kind==42.){
    float row=t*3.4-q*2.2,id=floor(row);
    if(q>1.||row<0.||id>2.)discard;
    float d=abs(row-id-.5)/2.2*R+(noise(vec2(an*24.,id*5.))-.5)*.14;
    if(d<px*1.1){a=1.;c=vec3(.8,.78,.72)*(.6+.4*k);}
    else if(vO.w<.5&&d<px*2.6){a=.8;c=vec3(.07,.04,.08);}
    else discard;
  }else{
    // осевшая земля: чёрная щель вокруг основания, ступенька и рваные трещины наружу; к концу затягивается
    float n=noise(xz*3.6),edge=R*(.7+.12*n)*(.35+.65*min(1.,t*5.)),e=crackle(xz*2.1);
    if(q>1.25)discard;
    if(r<edge-.16){a=.94;c=vec3(.02,.013,.018);if(n>.6&&e>.3){c=vec3(.07,.045,.035);}}
    else if(r<edge){a=1.;c=p.x+p.y<0.?vec3(.1,.06,.04):vec3(.36,.24,.14);} // дальний край в тени, ближний на свету
    else if(r<edge+px*1.3){a=1.;c=vec3(.05,.03,.025);}
    else if(e<.1*(1.35-q)*min(1.,t*4.)){a=.95;c=vec3(.03,.018,.016);}
    else discard;
  }
}`;
/** Лента THREAT: крупные стрелки-уголки бегут к цели; цвет и густоту задаёт вызов. */
export const BOSS_STRIP = `
void threat(vec2 q,vec4 d,inout vec3 c,inout float a){
  float u=mod(q.x-d.w*34.,13.)-6.,v=abs(q.y),x=u+v;
  if(v>4.||q.x<4.||q.x>d.x-4.)discard;
  if(x>=0.&&x<2.){a=1.;}
  else if(x>=-1.&&x<3.){a=.8;c*=.08;}
  else discard;
}`;
