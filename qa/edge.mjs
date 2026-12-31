// Стрелка к месту за краем экрана не закрывает подпись входа: камеру водим вокруг замка. node qa/edge.mjs — собранный сайт, оба размера
import { chromium } from 'playwright-core';
import { serve } from '../tools/serve.mjs';
import { slot } from '../tools/page.mjs';
const srv = await serve();
let bad = 0;
await Promise.all([[1280, 720], [390, 844]].map(async ([w, h]) => {
  const free = await slot(), b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
  try {
    const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: w < 500 ? 2 : 1, hasTouch: w < 500, isMobile: w < 500 });
    p.on('pageerror', e => (bad++, console.log('ОШИБКА', e.message)));
    await p.goto(`http://127.0.0.1:${srv.address().port}/?qa`);
    await p.waitForFunction(() => document.body.dataset.ready && document.querySelector('#starts button'), null, { timeout: 60000 });
    const r = JSON.parse(await p.evaluate(SEED => {
  const P = __mmd; P.game.begin(+SEED); const s = P.ctx.sim, t = s.state, c = s.level.castle; P.ctx.run.paused=false; P.step(1/30,20); document.querySelector('.card[data-kind=spark]')?.click(); P.step(1/30,10);
const out=[];let n=0,hit=0;
  for(let a=0;a<240&&n<400;a++){P.stage.look(c.x+Math.cos(a*2.4)*(4+a%17),c.z+Math.sin(a*2.4)*(4+a%17),1);P.step(1/30,2);
    if(t.phase!=='calm')break;
    const R=e=>[...e.querySelectorAll(':scope > span')].map(q=>q.getBoundingClientRect()).filter(r=>r.width);
    const p=[...document.querySelectorAll('.mark.point.off')].filter(e=>!e.hidden)[0];if(!p)continue;n++;
    for(const g of document.querySelectorAll('.mark.gate'))if(!g.hidden)for(const r of R(g))for(const q of R(p))if(q.left<r.right-1&&q.right>r.left+1&&q.top<r.bottom-1&&q.bottom>r.top+1){hit++;out.push([q,r].map(r=>[r.left,r.top,r.right,r.bottom].map(Math.round).join()).join(' на '))}}
  return JSON.stringify({кадров:n,наложений:hit,примеры:out.slice(0,3),цель:document.querySelector('#goal').innerText.slice(0,60)});
}, 3)), ok = r['кадров'] > 50 && !r['наложений'];
    if (!ok) bad++;
    console.log(ok ? '✓' : '✗', `${w}×${h} стрелка не закрывает подписи входов`, JSON.stringify(r));
  } finally {
    await b.close();
    free();
  }
}));
srv.close();
srv.closeAllConnections();
process.exit(bad ? 1 : 0);
