// Читается ли толпа: какую долю каждого врага видно из-за соседей в настоящих поздних боях. node qa/crowd.mjs [--list=7:22,5:20] [--check]
// Берёт места и кадры прямо из слоя врагов, раскладывает силуэты атласа по глубине и считает незакрытые пиксели. Башни и холмы не в счёт.
import { chromium } from 'playwright-core';
import { bundle } from '../tools/bundle.mjs';
import { attach, slot } from '../tools/page.mjs';
import { LATE, lateText, OPEN_LATE } from './late.mjs';
const list = (process.argv.find(a => a.startsWith('--list='))?.slice(7) ?? LATE).split(','),
  check = process.argv.includes('--check'),
  { js, css } = await bundle(),
  free = await slot();
let b, bad = 0;
const all = [];
try {
  b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  p.on('pageerror', e => (bad++, console.log('ОШИБКА', e.message)));
  await attach(p, { js, css });
  await p.goto('http://qa.local/?qa');
  await p.waitForFunction(() => document.body.dataset.ready, null, { timeout: 60000 });
  for (const q of list) {
    const r = await p.evaluate(`(async()=>{const P=__mmd,c=P.ctx,s=${OPEN_LATE}(${lateText(...q.split(':'))});c.run.paused=false;
      const im=c.assets.texture('enemies').image,k=document.createElement('canvas');k.width=im.width;k.height=im.height;const g=k.getContext('2d',{willReadFrequently:true});g.drawImage(im,0,0);
      const A=(window.__A??=g.getImageData(0,0,im.width,im.height).data),W=im.width,S=64,cols=W/S;let mesh;c.stage.scene.traverse(o=>{if(o.geometry?.attributes.iFrame&&o.renderOrder===3&&!(mesh?.geometry.attributes.iFrame.count>o.geometry.attributes.iFrame.count))mesh=o}); // слой вожаков меньше: берём общий
      const out=[];
      for(let t=0;t<6;t++){for(let i=0;i<30;i++)P.tick(1/30);
        const G=mesh.geometry,n=G.instanceCount,pos=G.attributes.iPos.array,fr=G.attributes.iFrame.array,F=[];
        // лежащие и рассыпающиеся закрывают, но сами не в счёт: у них дробный кадр или поза гибели
        for(let i=0;i<n;i++){const x=pos[i*3],y=pos[i*3+1],z=pos[i*3+2],f=Math.floor(fr[i]);F.push({u:Math.round((x-z)*20),v:Math.round((x+z)*10-y*24.5),d:x+z,sx:(f%cols)*S,sy:Math.floor(f/cols)*S,live:f%cols<25,all:0,seen:0})}
        F.sort((a,b)=>b.d-a.d);const taken=new Set();
        for(const f of F)for(let y=0;y<S;y++)for(let x=0;x<S;x++){if(A[((f.sy+y)*W+f.sx+x)*4+3]<128)continue;f.all++;const key=(f.u+x+4000)*8192+(f.v+y+4000);if(!taken.has(key)){taken.add(key);f.seen++}}
        // толпа — у кого рядом есть соседи
        for(const f of F)if(f.live&&F.some(o=>o!==f&&Math.abs(o.u-f.u)<30&&Math.abs(o.v-f.v)<30))out.push(f.seen/f.all)}
      return out})()`);
    all.push(...r);
    r.sort((x, y) => x - y);
    console.log(q.padEnd(6), `в толпе ${r.length}: видно ${(100 * r[r.length >> 1]).toFixed(0)} % (середина), почти закрыты (меньше четверти) ${((100 * r.filter(v => v < 0.25).length) / r.length).toFixed(0)} %`);
  }
} finally {
  await b?.close();
  free();
}
all.sort((x, y) => x - y);
const mid = all[all.length >> 1], lost = all.filter(v => v < 0.25).length / all.length;
console.log(`всего ${all.length}: видно ${(100 * mid).toFixed(0)} %, почти закрыты ${(100 * lost).toFixed(0)} %`);
if (!all.length || (check && !(mid >= 0.35 && lost <= 0.25))) bad++;
process.exitCode = bad ? 1 : 0;
