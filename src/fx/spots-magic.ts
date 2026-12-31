// Пятна заклинаний и новых башен: рисунок для слоя decals.ts. Радиус постоянный, фронт волны считает сам рисунок по доле жизни.
import type { Level } from '../sim/schema';
import { RISE } from '../core/layout';
export const AIM = 3, // куда падает метеор: тень и сходящееся кольцо; доля — сколько уже пролетел
  WAVE = 4, // вал земли от Глубины
  QUAKE = 5, // дрожь: фронт и трещины до края
  CRATER = 6, // воронка остывает
  DULL = 7; // глухая вспышка под землёй
export const MAGIC_SPOTS = `
float crackle(vec2 p){
  vec2 i=floor(p),f=p-i;float a=9.,b=9.;
  for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 g=vec2(x,y),q=g+vec2(hash(i+g),hash(i+g+37.))*.9-f;float d=dot(q,q);if(d<a){b=a;a=d;}else if(d<b)b=d;}
  return sqrt(b)-sqrt(a);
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
    else if(q<1.&&chk<1.){c*=.55;a=.16+.22*t;}
    else discard;
  }else if(kind==4.){
    // вал: светлый гребень, за ним земля просела, охра только узкой каймой: на сухой земле читается светлота, а не цвет
    // гребень рваный: комья то толще, то пропадают — вздыбленная земля, а не нарисованный круг
    float dim=floor(seed),f=1.-pow(1.-min(t*1.12,1.),1.7),n=noise(xz*3.1+fract(seed)*9.),px=fwidth(r),d=((q-f)*R+(n-.5)*.34)/px,k=1.-t;
    if(n<t*.75-.12+dim*.14)discard;
    if(d>0.&&d<(n>.62?3.:n>.4?2.:1.)*(t<.6?1.:.7)){a=1.;c=vec3(.92,.8,.52)*(1.-.4*t)*(n>.5?1.:.6);}
    else if(d<=0.&&d>-3.){a=.62;c=vec3(.012,.01,.014);}
    else if(d<=-3.&&d>-4.2){a=.9;c*=.8;}
    else if(d<=-4.2&&d>-4.-16.*k&&chk<1.&&n>.5){a=.5*k;c=vec3(.012,.01,.014);}
    else discard;
  }else if(kind==5.){
    float f=1.-pow(1.-min(t*3.2,1.),2.),d=(q-f)*R,only=floor(seed),n=noise(xz*2.3+seed*7.);
    // поверх толпы идёт только фронт
    if(only>.5&&abs(d+n*.35)>fwidth(r)*.9)discard;
    if(f<1.&&abs(d+n*.35)<.2){a=1.;c=d+n*.35>0.?c*1.2:c*.45;return;}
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
    else if(chk<1.&&q<.9*k){a=.5*k;c*=.55;}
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
