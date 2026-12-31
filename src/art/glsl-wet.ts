// Рисунок воды, болота, брода и серого утёса. Подключается внутрь glsl-ground.ts, правила пикселей те же.
// Берег — нулевая линия полей fields() + shoreNoise(); близнец на TS — shore.ts, менять вместе.
export const WET = /* glsl */ `
uniform float uT;
#define gWatD uG[17]
#define gWat uG[18]
#define gWatL uG[19]
#define gFoam uG[20]
#define gMudD uG[21]
#define gMud uG[22]
#define gMudL uG[23]
#define gSedge uG[24]
#define gFord uG[25]
#define gCragD uG[26]
#define gCrag uG[27]
#define gCragL uG[28]
float aGloss=0.,aRune=0.,aEdge=.5;
/* сглаженные поля клеток: x — вода и брод, y — болото, z — брод, w — утёс */
vec4 fields(vec2 q){
  vec2 u=q-.5,i=floor(u),f=u-i;vec4 r=vec4(0.);
  for(int k=0;k<4;k++){vec2 o=vec2(float(k&1),float(k>>1));vec4 t=cellAt(clamp(i+o+.5,vec2(.5),vec2(uSize-.5)));
    vec2 w=mix(1.-f,f,o);r+=w.x*w.y*vec4(t.g>6.5||t.g>4.5&&t.g<5.5,t.g>5.5&&t.g<6.5,t.g>6.5,t.b>.5);}
  return r;
}
float shoreNoise(vec2 q){return (aN(q*1.7,101)*.7+aN(q*4.3,102)*.3-.5)*.5;}
/* короткие чёрточки ряби: живут на своём месте, растут и тают; 0 — нет, 1 — блик, −1 — тень под ним */
float dash(ivec2 p,ivec2 cell,int s,float dens,float rate){
  ivec2 g=ivec2(floor(vec2(p)/vec2(cell))),l=p-g*cell;float r=aH(g,s);if(r>dens)return 0.;
  float t=fract(uT*rate*(.7+.6*aH(g,s+1))+aH(g,s+2)),k=t<.6?sin(t/.6*3.1416):0.;
  int len=int(k*float(cell.x)*.62+.35),x0=int(aH(g,s+3)*float(cell.x-len)),y0=1+int(aH(g,s+4)*float(cell.y-1));
  if(len<1)return 0.;
  if(l.y==y0&&l.x>=x0&&l.x<x0+len)return 1.;
  return l.y==y0-1&&l.x>x0&&l.x<=x0+len?-1.:0.;
}
/* w — глубина от берега, в клетках */
vec3 water(ivec2 p,vec2 q,float w){
  float n=aN(q*.8+vec2(uT*.05,-uT*.03),103)*.65+aN(q*2.3-vec2(uT*.09,0.),104)*.35,d=w*1.4+(n-.5)*.5;
  vec3 c=d<.17?gWatL:d<.5||n>.63?gWat:gWatD;
  aGloss=1.;
  float r=dash(p,ivec2(15,5),105,.3+.35*n,.16);
  if(r>.5)c=d<.17?gFoam*.8:mix(gWatL,gFoam,.35);else if(r<-.5)c*=.86;
  /* прибой: рваная светлая линия у самого берега и вторая, набегающая */
  float e=aN(q*5.+vec2(0.,uT*.35),107);
  if(w<.045&&e>.4)c=gFoam;
  else{float a=fract(uT*.11+aN(q*.7,108)*1.5);if(abs(w-.3*(1.-a))<.022&&e>.35+.4*(1.-a))c=mix(c,gFoam,.25+.4*a);}
  return c;
}
/* водопад на уступах за краем карты: p.y — высота в пикселях */
vec3 falls(ivec2 p,float up){
  float n=aN(vec2(float(p.x)/2.3,floor(float(p.y)+uT*22.)/9.),171);aGloss=.3;
  vec3 c=n<.35?gWatD:n<.6?gWat:n<.78?gWatL:mix(gWatL,gFoam,.6);
  return up<2.+aH(ivec2(p.x,int(uT*6.)),172)*3.?gFoam*.9:c;
}
vec3 bog(ivec2 p,vec2 q,float w){
  float n=aN(q*.9,111)*.55+aN(q*2.4,112)*.45+(aH(p,113)-.5)*.05;
  vec3 c;
  if(n<.46&&w>.08){ /* окно стоячей воды */
    c=n<.36?gMudD:n<.42?mix(gMudD,gWatL,.22):mix(gMudD,gWatL,.4);aGloss=.6;
    if(n>.44)c=gMudL*.8;
    float r=dash(p,ivec2(15,5),114,.42,.08);if(r>.5)c=mix(gWatL,gSedge,.35);
    if(n>.38&&aH(p>>ivec2(1,0),124)<.12)c=gSedge*.72; /* ряска у кромки */
    /* пузырь: точка, бугорок, кольцо, пусто */
    ivec2 g=ivec2(floor(vec2(p)/vec2(19.,11.))),l=p-g*ivec2(19,11)-ivec2(4+int(aH(g,115)*11.),3+int(aH(g,116)*5.));
    float t=fract(uT*.13+aH(g,117))*9.;
    if(aH(g,118)<.6&&t<1.6){int a=abs(l.x),b=abs(l.y);
      if(t<.5){if(a+b==0)c=gMudL;}
      else if(t<1.25){if(a<=1&&b<=1)c=l.y==1||l.x==-1?gMudL*1.35:gMud;}
      else if((a==2&&b<1)||(b==1&&a<2))c=gMudL;}
  }else{
  c=n<.56?gMud:n<.7?mix(gMud,gMudL,.55):mix(gMudL,gSedge,.5);
  if(aH(p,119)<.05)c*=.8;
  /* кочки осоки */
  ivec2 g=ivec2(floor(vec2(p)/vec2(8.,6.))),l=p-g*ivec2(8,6)-ivec2(int(aH(g,120)*3.),int(aH(g,121)*2.));
  if(aH(g,122)<.2+n*.5&&l.x>=0&&l.x<5&&l.y>=0&&l.y<4){int k=aH(g,123)<.6?0:1;uint bit=1u<<uint(l.y*5+l.x);
    if((GL_L[k]&bit)!=0u)c=gSedge*1.12;else if((GL_D[k]&bit)!=0u)c=gMudD;}
  }
  return c;
}
/* брод: песчаное дно под тонкой водой и плоские камни */
vec3 ford(ivec2 p,vec2 q,float w){
  float n=aN(q*1.5,131)*.6+aN(q*4.,132)*.4;
  vec3 c=n<.4?mix(gFord,gWat,.6):n<.62?mix(gFord,gWatL,.35):gFord;aGloss=.5;
  float r=dash(p,ivec2(9,4),133,.42,.34);if(r>.5)c=mix(gWatL,gFoam,.55);else if(r<-.5)c*=.9;
  ivec2 g=ivec2(floor(vec2(p)/vec2(13.,8.)));vec2 l=vec2(p-g*ivec2(13,8))-vec2(4.+aH(g,134)*4.,3.+aH(g,135)*1.5),z=vec2(2.6+aH(g,136)*2.2,1.5+aH(g,137));
  if(aH(g,138)<.62){float k=length(l/z),t=aH(g,139);
    if(k<1.)c=(t<.4?gPave:t<.8?gCrag:gPaveL*.85)*(l.y>z.y*.35?1.2:l.y<-z.y*.4?.74:1.),aGloss=0.;
    else if(k<1.45&&l.y<0.)c=l.y<-z.y-.4?mix(c,gFoam,.4):c*.72;}
  return c;
}
/* утёс — одна глыба: чем ниже, тем темнее, светла только вершина, закрывающая луч */
float mass(float y){return y>2.75?1.06:y>2.05?.94:y>1.35?.86:y>.65?.79:.74;}
/* голая скала: ломаные плиты, холодный камень */
vec2 shards(vec2 q){vec2 i=floor(q);float a=9.,b=9.;ivec2 m=ivec2(0);
  for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){ivec2 k=ivec2(i)+ivec2(x,y);vec2 v=abs(vec2(k)+vec2(aH(k,141),aH(k,142))-q);float d=v.x+v.y+max(v.x,v.y)*.4;if(d<a){b=a;a=d;m=k;}else b=min(b,d);}
  return vec2(b-a,aH(m,143));}
vec3 scree(ivec2 p,vec2 q){
  float t=aH(p>>ivec2(1,0),144)*.6+aN(q*5.,145)*.4;return t<.35?gCragD:t<.72?mix(gCrag,gDirt,.35)*.86:gCrag;
}
/* peak — вершина, закрывающая луч: светлее и чище уступов */
vec3 cragTop(ivec2 p,vec2 q,bool peak){
  vec2 s=shards(q*vec2(1.9,1.5)+(aN(q*3.,146)-.5)*.35);
  vec3 c=s.y<.3?mix(gCragD,gCrag,.6):s.y<.7?gCrag:mix(gCrag,gCragL,.55);
  if(s.x<.13)c=gCragD*(s.x<.07?.8:1.);else if(s.x<.25&&s.y>.25)c=mix(c,gCragL,.55);
  if(aH(p>>ivec2(1,0),147)<.05)c*=.84;
  float l=aN(q*1.3,148);
  if(peak){ /* вокруг темени камень темнее: светлая плита видна издали */
    float d=9.;for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 o=vec2(float(x),float(y));if(cellAt(q+o).a<.7){vec2 k=abs(q-floor(q+o)-.5)-.5;d=length(max(k,0.));}}
    d+=(aH(p>>1,160)-.5)*.2;c*=d<.35?.66:d<.8?.8:1.;
  }
  c=mix(c,mix(gCragD,gCrag,.72),peak?.25:.5);aEdge=.4;
  if(!peak){c*=.84;if(l<.36)c=scree(p,q)*.9;else if(l>.66)c=grass(p,q);}
  return c;
}
/* темя утёса: тёсаные плиты, круг и жилы маны — гнездо для призмы */
vec3 crestTop(ivec2 p,vec2 q){
  vec2 f=fract(q)-.5,a=abs(f);float r=length(f),e=min(a.x,a.y),n=aN(q*5.,149);
  vec3 c=gCragL*(1.12+.18*step(.5,aH(ivec2(floor(q*2.)),150)));
  if(aH(p>>ivec2(1,0),147)<.06)c*=.86;
  if(r>.36){if(e<.03)c=gCragD;}
  else if(r>.31)c=gCragD*.85;
  else if(r>.235)aRune=1.;
  else if(r>.19)c=gCragD*.85;
  else c*=1.08;
  if(r>.36&&r<.47&&e<.03)aRune=.75;
  if(n>.8)aRune*=.45;
  if(aRune>0.)c=gCragD;
  return c;
}
/* обрыв утёса: столбы с косыми сколами вместо слоёв глины */
vec3 cragWall(ivec2 p,int side,float dn,float up){
  /* столб: своя ширина и свои сколы, поэтому ряды не складываются в кладку */
  float x=float(p.x)+floor(aN(vec2(float(p.y)/11.,float(side)+3.),152)*5.),cx=x/10.+aN(vec2(x/23.,float(side)),153)*1.6,i=floor(cx),f=(cx-i)*10.;
  float yy=float(p.y)+aH(ivec2(int(i),side),151)*40.+floor(f*(aH(ivec2(int(i),side),158)-.5)*1.3),H=15.+floor(aH(ivec2(int(i),side+5),159)*16.),j=floor(yy/H),b=yy-j*H;
  float t=aH(ivec2(int(i)*2+side,int(j)),154),g=aN(vec2(float(p.x)/3.,float(p.y)/6.),155);
  vec3 c=t<.33?mix(gCragD,gCrag,.45):t<.72?mix(gCragD,gCrag,.85):mix(gCrag,gCragL,.35);
  if(f<1.&&g>.28)c=gCragD*.8;else if(f<2.&&t>.3)c=mix(c,gCragL,.55);else if(f>8.5)c*=.84;
  if(b<1.&&g>.42)c=gCragD*.85;else if(b>H-1.5&&t>.45)c=mix(c,gCragL,.6);
  if(g>.8)c*=.82;
  c=mix(c,mix(gCragD,gCrag,.55),.45);aEdge=.4;
  if(dn<1.+aH(ivec2(p.x>>1,side),156)*2.)c=mix(gCrag,gCragL,.7);
  if(up<3.+aH(ivec2(p.x>>1,side),36)*3.)c=aH(p>>1,157)<.4?gCrag*.75:c*.68;
  return c;
}
/* отражение огня в воде: столбик на экране точно под огнём, рвётся по строкам; D — от воды до огня */
float shimmer(vec3 D){
  float row=floor((vWP.x+vWP.z)*10.),j=(aH(ivec2(int(row),int(uT*5.)),161)-.5)*.34,b=D.x-D.z+j,a=(-D.x-D.z-2.45*D.y)*.42;
  return aGloss*exp(-b*b*16.)*exp(-a*a)*step(.3,aH(ivec2(int(row),int(uT*3.)+7),162));
}
`;
