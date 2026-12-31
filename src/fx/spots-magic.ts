// Пятна заклинаний и новых башен: рисунок для слоя decals.ts. Радиус постоянный, фронт волны считает сам рисунок по доле жизни.
import type { Level } from '../sim/schema';
import { RISE } from '../core/layout';
export const AIM = 3, // куда падает метеор: тень и сходящееся кольцо; доля — сколько уже пролетел
  WAVE = 4, // вал земли от Глубины
  QUAKE = 5, // дрожь: фронт и трещины до края
  CRATER = 6, // воронка остывает
  DULL = 7, // глухая вспышка под землёй
  SURGE = 14; // волна прилива
export const MAGIC_SPOTS = `
float crackle(vec2 p){
  vec2 i=floor(p),f=p-i;float a=9.,b=9.;
  for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 g=vec2(x,y),q=g+vec2(hash(i+g),hash(i+g+37.))*.9-f;float d=dot(q,q);if(d<a){b=a;a=d;}else if(d<b)b=d;}
  return sqrt(b)-sqrt(a);
}
/* сдвиг по земле к зрителю: им рисуется высота глыб и гребня */
const vec2 LIFT=vec2(.7071);
/* глыба вала: 0 — пусто, иначе светлота верха */
float slab(vec2 p,float R,float f,float sd,float t,float dim){
  float n=floor(6.28*max(f,.25)*R*1.7),a=(atan(p.y,p.x)/6.28318+.5)*n,i=floor(a),h=hash(vec2(i,sd*61.)),g=hash(vec2(i+7.,sd*83.));
  if(g<.18+t*.35+dim*.16||abs(fract(a)-.5)>.28+.2*h)return 0.;
  return abs(length(p)-f*R+(h-.4)*1.1)<(.16+.22*g)*(1.-t*.4)?.35+.65*h:0.;
}
/* сколько до гребня прилива изнутри; гребень из языков */
float surge(vec2 p,float R,float f,float sd){
  vec2 u=normalize(p);
  float w=noise(u*2.6+sd*23.+9.),a=(atan(p.y,p.x)/6.28318+.5)*15.+w*3.,l=abs(fract(a)-.5)*2.;
  return f*R-length(p)-(.2+.7*w)*l*l-.7*noise(p*.9+sd*17.);
}
void magicSpot(float kind,vec2 p,float r,float R,float t,float seed,float age,vec2 xz,float chk,inout vec3 c,inout float a){
  if(r>R*1.12)discard;
  float q=r/R,an=atan(p.y,p.x)/6.28318+.5;
  if(kind==3.){
    float in1=1.-t*t,w=.07/R;
    // край удара стоит на месте, четыре клина смотрят внутрь, малое кольцо сходится к середине
    if(seed>.5)w=fwidth(q)*.7; // поверх толпы — тонкие кольца
    if(abs(q-1.)<w*1.3){a=1.;}
    else if(abs(q-in1)<w*(1.+t)){a=1.;c=c*.5+vec3(.75,.6,.35);}
    else if(q>.8&&q<1.&&abs(fract(an*4.)-.5)<(q-.78)*.16){a=1.;}
    else if(seed>.5)discard; // поверх толпы видны только кольца
    else if(q<.22+.5*t){c=vec3(.01,.005,.02);a=.35+.4*t;}
    else if(q<1.){c*=.5;a=.08+.12*t;}
    else discard;
  }else if(kind==4.){
    // вал: вздыбленные глыбы — светлый верх, тёмный бок к зрителю, под ними тень. Глыбы стоят врозь, поэтому это земля, а не круг
    float dim=floor(seed),sd=fract(seed),f=1.-pow(1.-min(t*1.12,1.),1.7),h=.8*(1.-t*.6),s0=slab(p,R,f,sd,t,dim),s1=slab(p+LIFT*h*.5,R,f,sd,t,dim),s2=slab(p+LIFT*h,R,f,sd,t,dim);
    if(s2>0.){a=1.;c=mix(vec3(.24,.16,.085),vec3(.47,.31,.15),s2);}
    else if(s1>0.){a=1.;c=vec3(.13,.075,.045);}
    else if(s0>0.){a=1.;c=vec3(.05,.03,.026);}
    else if(slab(p-LIFT*.3,R,f,sd,t,dim)>0.&&t<.7){a=.55;c=vec3(.012,.01,.014);}
    else discard;
  }else if(kind==14.){
    // прилив: гребень приподнят — пенный верх, тёмный бок к зрителю; за ним катится масса с пенными полосами
    float sd=fract(seed),low=floor(seed),f=.3+.7*(1.-pow(1.-min(t*1.1,1.),2.)),k=1.-t,wide=(.75-.4*low)*(.35+.65*k),h=.75*(.35+.65*k);
    float b=surge(p,R,f,sd),u=surge(p+LIFT*h,R,f,sd),m=surge(p+LIFT*h*.5,R,f,sd),n=noise(xz*2.6+sd*9.),out1=smoothstep(.6,1.,t);
    if(n<out1*1.1)discard;
    if(u>0.&&u<wide){a=1.;c=u<.2||noise(xz*3.4+vec2(t*9.,-t*7.))>.66?vec3(.6,.84,.8):u<wide*.6?vec3(.13,.7,.62):vec3(.05,.42,.38);}
    else if((m>0.&&m<wide)||(b>0.&&b<wide)){a=.95;c=vec3(.012,.13,.14);}
    else if(b>=wide&&b<wide+2.2*k){
      float g=noise(vec2(an*46.,b*1.3+t*5.)),q1=(b-wide)/(2.2*k);
      if(g>.66&&q1<.8){a=.9;c=vec3(.2,.74,.68);}
      else if(g>q1*.8){a=.5*(1.-q1*.6);c=vec3(.03,.36,.34);}
      else discard;
    }else discard;
    c*=1.-.3*calm; // спокойный режим: волна тусклее
  }else if(kind==5.){
    float f=1.-pow(1.-min(t*3.2,1.),2.),d=(q-f)*R,only=floor(seed),n=noise(xz*2.3+seed*7.);
    // поверх толпы идёт только фронт
    if(only>.5&&abs(d+n*.35)>fwidth(r)*.9)discard;
    if(f<1.&&abs(d+n*.35)<.2){a=1.;c=d+n*.35>.06?vec3(.84,.62,.3):d+n*.35>-.08?vec3(.62,.36,.1):vec3(.16,.08,.03);return;}
    if(q>min(f,1.)||only>.5)discard;
    float cool=clamp((t-.25)*1.5,0.,1.),e=crackle(xz*.95+seed*5.),w=(.15-.09*q)*(1.-cool*.5);
    if(e<w*.45&&n<1.05-cool)c=mix(c*1.1+vec3(.5,.4,.2)*(1.-q),c*.25,cool);
    else if(e<w){c=vec3(.02,.012,.015);}
    else discard;
    a=1.-cool*cool;
    if(cool>.55&&chk<1.)discard;
  }else if(kind==6.){
    float n=noise(xz*2.4+seed*9.),e=crackle(xz*1.7+seed*5.),k=1.-t,edge=.62+.3*n;
    if(q>edge)discard;
    if(q>edge-.1){c=mix(vec3(.05,.035,.035),c,k*k);a=min(1.,k*2.);}
    else if(e<.12*k+.02){c=mix(vec3(.3,.04,.02),vec3(1.6,.85,.25),clamp(k*1.7-.6-q*.4,0.,1.));a=min(1.,k*2.);}
    else{c=vec3(.025,.015,.025);a=.75*min(1.,k*2.);}
  }else{
    // свет пробивается сквозь трещины, поверхность цела
    float e=crackle(xz*2.2+seed*5.),k=1.-t;
    if(q>1.)discard;
    if(e<.2*k*(1.2-q)){a=1.;c*=.5+k;}
    else if(q<.9*k){a=.28*k;c*=.55;}
    else discard;
  }
}`;
/** По экземпляру на каждую ступень высоты в круге: пятно лежит на одной ступени, а волна идёт и по холмам. */
export function steps(l: Level, x: number, z: number, r: number, f: (y: number) => void) {
  const { size: S } = l,
    h = l.layers.height;
  let mask = 0;
  for (let cz = Math.max(0, Math.floor(z - r)); cz <= Math.min(S - 1, z + r); cz++)
    for (let cx = Math.max(0, Math.floor(x - r)); cx <= Math.min(S - 1, x + r); cx++)
      if ((cx + 0.5 - x) ** 2 + (cz + 0.5 - z) ** 2 <= r * r) mask |= 1 << h[cz * S + cx];
  for (let i = 0; i < 5; i++) if (mask & (1 << i)) f(i * RISE);
}
