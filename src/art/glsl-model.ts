// Рисунок моделей по точке мира: кладка, черепица, доски, листва, скала, металл, кристалл. Столбец пикселя (x − z)·20 общий для всех граней,
// поэтому ряды сами ложатся вдоль стены и вокруг круглой башни.
import { PPU_Y } from '../core/layout';
export const LOOK = { plain: 0, masonry: 1, roof: 2, wood: 3, foliage: 4, rock: 5, metal: 6, gem: 7, wind: 7.2, ember: 7.4, cloth: 8, window: 9, ground: 10 } as const;
export type Look = keyof typeof LOOK;
export const MODEL = /* glsl */ `
vec3 masonry(vec3 c,ivec2 p,vec3 P,vec3 N){
  float k=1.;
  if(N.y>.6){
    ivec2 t=ivec2(floor(vec2((P.x-P.z)*20.,(P.x+P.z)*10.)));vec2 q=aXZ(t);
    vec2 g=q/vec2(.42,.6);g.y+=aH(ivec2(int(floor(g.x)),1),71);vec2 f=fract(g)*vec2(.42,.6);float t2=aH(ivec2(floor(g)),72);
    k=f.x<.05||f.y<.05?.72:t2<.25?.9:t2>.8?1.12:1.;
  }else{
  /* ряды по 5 пикселей; рисуем не каждый камень, а пятна кладки */
  int row=int(floor(float(p.y)/5.)),ly=p.y-row*5;
  float w=9.,x=(float(p.x)+.5)+float(row&1)*4.+floor(aH(ivec2(row,2),73)*3.),b=floor(x/w),fx=x-b*w;ivec2 id=ivec2(int(b),row);
  float t=aH(id,74),clump=aN(vec2(float(p.x)/22.,float(p.y)/13.),75);
  k=t<.24?.85:t>.8?1.15:1.;
  if(clump>.34){if(ly==0)k*=.62;else if(fx<1.)k*=.68;else if(ly==4&&t>.3)k*=1.16;}
  else if(ly==0&&t<.4)k*=.78;
  k*=.93+.14*aN(vec2(float(p.x)/9.,float(p.y)/30.),76);
  }
  return c*k;
}
vec3 modelTone(vec3 c,vec3 P,vec3 N,float look){
  ivec2 p=ivec2(floor(vec2((P.x-P.z)*20.,P.y*${PPU_Y.toFixed(4)})));
  if(look<.5)return c;
  if(look<1.5)return masonry(c,p,P,N);
  if(look<2.5){ /* черепица: чешуя рядами */
    int row=int(floor(float(p.y)/4.)),ly=p.y-row*4;int x=p.x+(row&1)*3,b=int(floor(float(x)/6.)),fx=x-b*6;float t=aH(ivec2(b,row),81);
    return c*(ly==0?.66:fx==0&&ly<3?.76:ly==3&&t>.3?1.2:t<.22?.86:t>.88?1.16:1.);
  }
  if(look<3.5){ /* доски */
    int b=int(floor(float(p.x)/4.)),fx=p.x-b*4;float t=aH(ivec2(b,5),82);
    return c*(fx==0?.62:t<.3?.86:t>.75?1.12:1.)*(aH(ivec2(p.x,p.y>>2),83)<.16?.84:1.);
  }
  if(look<4.5){ /* листва комьями */
    ivec2 g=p>>ivec2(1,1);float t=aN(vec2(p)/vec2(5.,4.),84)*.7+aH(g,85)*.3;vec2 b=floor(P.xz/1.3);
    c*=.86+.28*aH(ivec2(b),86);
    return c*(t<.34?.68:t>.66?1.32:1.);
  }
  if(look<5.5){ /* камень: сколы и мох сверху */
    float t=aN(vec2(p)/vec2(8.,5.),87)*.65+aH(p>>1,88)*.35;c*=t<.32?.86:t>.68?1.1:1.;
    /* свет по граням ровнее: частокол скал не спорит с замком */
    c*=mix(1.12,.8,smoothstep(.1,.9,dot(N,vec3(-.566,.793,.226))));
    if(cellAt(P.xz).b>.5)c=mix(c,uG[27],.5)*mass(P.y-.3);
    return N.y>.55&&aN(vec2(p)/6.,89)>(P.y>1.2?.8:.56)?mix(c,uG[1],.7):c; /* на утёсах мха почти нет */
  }
  if(look<6.5){float s=dot(N,normalize(vec3(-.55,.75,.35)));return c*(s>.82?1.65:s>.45?1.08:.82)*(aH(p>>1,90)<.1?.8:1.);}
  if(look>7.5&&look<8.5){float s=sin(float(p.x)*.9+P.y*2.);return c*(s>.45?1.2:s<-.5?.76:1.);}
  return c;
}
/* кристалл светится гранями: тёмная сторона насыщенная, светлая — почти белая */
vec3 facet(vec3 P,vec3 N){vec3 n=cross(dFdx(P),dFdy(P));float l=length(n);return l>1e-9?n/l:N;}
/* L — точка в осях самого камня: рисунок вертится и падает вместе с ним */
vec3 gemGlow(vec3 e,vec3 N,vec3 L,float look){
  float s=dot(N,normalize(vec3(-.55,.6,.58))),v=N.x*.612+N.y*.5+N.z*.612;
  float k=s>.72?1.55:s>.3?1.05:s>-.2?.68:.42;
  vec3 c=e*k;if(s>.72)c+=dot(e,vec3(.33))*.75;
  if(look>7.3){ /* жар: снизу багровый янтарь, к верху добела */
    float h=fract(L.y*2.6),t=h<.2?.62:h<.62?1.:1.35;c=e*vec3(1.,mix(.62,1.12,step(.2,h)),1.)*k*t+(h>.8?vec3(.9,.62,.2):vec3(0.));
  }else if(look>7.1){ /* ветер: у оси тёмная зелень, к краю струи: светлые и тёмные вперемежку */
    float r=length(L.xz),w=sin(atan(L.z,L.x)*3.+L.y*5.),t=r<.17?.4:r<.28?.66:r<.4?1.:w>.35?1.4:w>-.35?1.02:.66;
    bool low=L.y>.26&&L.y<1.25;if(low)t*=.62; /* завиток у подножия тише парусов: не спорит с врагами */
    c=e*mix(vec3(.55,.9,.95),vec3(1.),min(t,1.))*k*t+(r>.4&&w>.35&&!low?vec3(.26,.3,.16):vec3(0.));
  }
  if(v<.32)c*=.8;
  return c;
}
`;
