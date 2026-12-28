// Значки 16×16, рисованные клетками: каждая буква строки — цвет, точка — пусто.
const C: Record<string, string> = { w: '#f4ecd8', g: '#d9a441', d: '#8a6242', t: '#4fe3d0', T: '#1f8f8a', v: '#b78bff', V: '#6d4bb0', o: '#ff8a3c', y: '#ffd84a', r: '#c93b34', b: '#8fd8ff', B: '#3d7fc0', s: '#9aa4b2', S: '#59616f', l: '#6d7f4a' };
const A: Record<string, string> = {
  spark: '.....vvv/....vvv./...vvv../..vvv.../.vvwvvv./....vvv./...vvv../..vvv.../..vv..../.vv...../.v......',
  flame: '....o..../...oo..../...ooo.o./..ooooo../.ooyyooo./.oyyyyoo./ooywwyoo./ooywwyoo./.oyyyyo../..oooo...',
  frost: '....b..../.b..b..b./..b.b.b../...bwb.../bbbwwwbbb/...bwb.../..b.b.b../.b..b..b./....b....',
  mana: '....t..../....t..../...ttt.../...twt.../..ttwtt../..twttt../.ttwtttT./.ttttttT./.TttttTT./..TTTTT..',
  relay: '...tt..../..twtt.../..tttt.../...tt..../t..ss..t./.t.ss.t../...ss..../...ss..../..ssss.../.ssssss..',
  coin: '..ggggg../.gyyyyyg./gyywgyyyg/gywgyyyyg/gyygyyyyg/gyygyyyyg/gyyyyyyyg/.gyyyyyg./..ggggg..',
  heart: 's.s.s.s.s/sssssssss/.sssssss./.ssdddss./.ssdddss./.ssdddss./sssdddsss/SSSSSSSSS',
  pause: '.ww..ww./.ww..ww./.ww..ww./.ww..ww./.ww..ww./.ww..ww./.ww..ww./.ww..ww.',
  play: '.ww...../.www..../.wwww.../.wwwww../.wwwwww./.wwwww../.wwww.../.www..../.ww.....',
  fast: 'w...w..../ww..ww.../www.www../wwwwwwww./www.www../ww..ww.../w...w....',
  menu: 'wwwwwwww/........./........./wwwwwwww/........./........./wwwwwwww',
  up: '....w..../...www.../..wwwww../.wwwwwww./...www.../...www.../...www.../...www...',
  fix: '.ss...ss./sss...sss/.sssssss./...sss.../...ddd.../...ddd.../...ddd.../...ddd...',
  sell: '..ggg..../.gyyyg.../.gyyyg.r./..ggg..rr/......rrr/.rrrrrrr./.rrrrrr../......r..',
  beam: '......ttt/......twt/.....tttt/....tt.../...tt..../..tt...../.tt....../tt......./t........',
  sword: '.......ww/......www/.....www./.g..www../.ggwww.../..ggw..../.dggg..../dd..gg.../d........',
  skull: '..wwwww../.wwwwwww./wwwwwwwww/w..www..w/w..www..w/wwww.wwww/.wwwwwww./..w.w.w../..w.w.w..',
  trash: '...sss.../.sssssss./........./..sssss../..sSsSs../..sSsSs../..sSsSs../..sSsSs../..sssss..',
  crag: '....s..../...ss..../...ssS.s./..sssSss./..ssSSssS/.sssSsssS/.ssSSssSS/sssSsssSS',
  water: '.bb...bb./b..b.b..b/....b..../.BB...BB./B..B.B..B/....B..../.bb...bb./b..b.b..b',
  swamp: '..g...g../..g.g.g../..d.g.d../..l.d.l../..l.l.l../.TTTTTTT./TTtTTTtTT/.TTTTTTT.',
  gates: '..rr...../..rrrr.../..rrrrrr./..rrrr.../..rr...../..w....../..w....../..w......',
  drought: '....y..../.y..y..y./..yyyyy../..ygggy../yyygggyyy/..ygggy../..yyyyy../.y..y..y./....y....',
  storm: '..sssss../.sssssss./sssssssss/...yy..../..yyy..../...yyy.../....y..../...y.....',
  fog: '.sssssss./........./ssssss.ss/........./.ss.sssss/........./ssssssss.',
  swarm: '..d....../.dddd.d../dwdddddd./...ddddd./...d...d./......d../....dddwd/.....d..d',
  iron: '..sssss../.sSSSSSs./.sSwSwSs./.sSSSSSs./.sssSsss./..ssSss../..ssSss../...s.s...',
  x: 'w.....w/.w...w./..w.w../...w.../..w.w../.w...w./w.....w',
};
const cache = new Map<string, string>();
export function icon(n: string, cls = '') {
  let s = cache.get(n);
  if (!s) {
    const rows = (A[n] ?? A.x).split('/'),
      w = Math.max(...rows.map(r => r.length)),
      h = rows.length,
      z = Math.max(w, h),
      by = new Map<string, string>();
    rows.forEach((r, y) =>
      [...r].forEach((c, x) => {
        if (C[c]) by.set(c, (by.get(c) ?? '') + `M${x} ${y}h1v1h-1z`);
      }),
    );
    s = `viewBox="${(w - z) / 2} ${(h - z) / 2} ${z} ${z}" shape-rendering="crispEdges" aria-hidden="true">${[...by].map(([c, d]) => `<path fill="${C[c]}" d="${d}"/>`).join('')}</svg>`;
    cache.set(n, s);
  }
  return `<svg class="ico ${cls}" ${s}`;
}
