// Значки 16×16, рисованные клетками: каждая буква строки — цвет, точка — пусто.
const C: Record<string, string> = { w: '#f4ecd8', g: '#d9a441', d: '#8a6242', D: '#553a2c', t: '#4fe3d0', T: '#1f8f8a', v: '#b78bff', V: '#6d4bb0', o: '#ff8a3c', y: '#ffd84a', r: '#c93b34', b: '#8fd8ff', B: '#3d7fc0', s: '#9aa4b2', S: '#59616f', l: '#6d7f4a', m: '#93ee6e', M: '#4d9a5a', a: '#fff0a8', h: '#c48a1c', H: '#7d5417', p: '#ff62c0', P: '#8f4474', n: '#8fae52', k: '#2a2433', R: '#9c2c38', e: '#b98c7a', E: '#7a4f4b', q: '#a63a55', Q: '#521f32', u: '#8a2f72', f: '#d0a88e', i: '#b9afa8', j: '#7d7580', J: '#4b4552', c: '#7d99a0', z: '#4a6470', I: '#a05a48' };
const A: Record<string, string> = {
  spark: '.....vvv/....vvv./...vvv../..vvv.../.vvwvvv./....vvv./...vvv../..vvv.../..vv..../.vv...../.v......',
  flame: '....o..../...oo..../...ooo.o./..ooooo../.ooyyooo./.oyyyyoo./ooywwyoo./ooywwyoo./.oyyyyo../..oooo...',
  frost: '....b..../.b..b..b./..b.b.b../...bwb.../bbbwwwbbb/...bwb.../..b.b.b../.b..b..b./....b....',
  mana: '....t..../....t..../...ttt.../...twt.../..ttwtt../..twttt../.ttwtttT./.ttttttT./.TttttTT./..TTTTT..',
  relay: '...tt..../..twtt.../..tttt.../...tt..../t..ss..t./.t.ss.t../...ss..../...ss..../..ssss.../.ssssss..',
  coin: '..ggggg../.gyyyyyg./gyywgyyyg/gywgyyyyg/gyygyyyyg/gyygyyyyg/gyyyyyyyg/.gyyyyyg./..ggggg..',
  wing: 'w........../ww.......w./www....www./wwwwwwwwww./.wwwwwwwww./..wwwwwwww./....t..t.../...tt..tt../....t..t...',
  heart: 's.s.s.s.s/sssssssss/.sssssss./.ssdddss./.ssdddss./.ssdddss./sssdddsss/SSSSSSSSS',
  pause: '.ww..ww./.ww..ww./.ww..ww./.ww..ww./.ww..ww./.ww..ww./.ww..ww./.ww..ww.',
  play: '.ww...../.www..../.wwww.../.wwwww../.wwwwww./.wwwww../.wwww.../.www..../.ww.....',
  fast: 'w...w..../ww..ww.../www.www../wwwwwwww./www.www../ww..ww.../w...w....',
  menu: 'wwwwwwww/........./........./wwwwwwww/........./........./wwwwwwww',
  up: '....w..../...www.../..wwwww../.wwwwwww./...www.../...www.../...www.../...www...',
  fix: '.ss...ss./sss...sss/.sssssss./...sss.../...ddd.../...ddd.../...ddd.../...ddd...',
  sell: '..ggg..../.gyyyg.../.gyyyg.r./..ggg..rr/......rrr/.rrrrrrr./.rrrrrr../......r..',
  rally: 't....t....t/.t...t...t./..t..t..t../...t.t.t.../....ttt..../.....w...../..r.www.r../.rr..w..rr./..r.....r..',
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
  swarm: '..s......./.ysswrrw.s/ssssSrrsss/...ssrrss./...S...S../.....s...s/....ysrrs./.....S..S.',
  iron: '..sssss../.sSSSSSs./.sSwSwSs./.sSSSSSs./.sssSsss./..ssSss../..ssSss../...s.s...',
  gale: 'mmmmmmmmm./MmmmmmmmmM/.MMMMMMMM./..mmmmmm../..MmmmmM../....MMMM../...mmm..../...MM...../....m...../.....m....',
  ray: '.....s...../a...sss...a/aaa.sSs.aaa/aaaaawaaaaa/aaa.awa.aaa/a...sss...a/....sSs..../....sss..../...sSsss.../...sssss.../..SSSSSSS..',
  depth: '.SSSSSS..../.Ss..hh..../.Ss.hwyh.../.Ss..hh..../.Ss.aaaaa../.SsakkkkkaS/..ssaaaaasS/..sssssssSS/...shhhhhS./..ssssssSS./.ssssssssSS',
  meteor: '.......r.o/.....r.oo./...r.ooy../....ooyo.r/..oooyyo../.oyywwyo../.oywwwyo../.oywwyyo../.ooyyyo.../...ooo....',
  quake: '.h.....h../....h...../h.....h..h/........../hhhhk.hhhh/ddddkkdddd/dddkkddddd/dddkdddddd/ddkkkddddd/DDDDkkDDDD',
  dome: '...ttttt.../..tt.t.tt../.tt..t..tt./.t...t...t./ttttttttttt/t...sss...t/t..sssss..t/t..ssdss..t/t..ssdss..t/SSSSSSSSSSS',
  tide: '....tttt../..tttttttt/.ttwwt..tt/.twt.....t/ttwt....../ttwtt...../tttwttt..t/tTttwwtttt/TTTtttttTT/TTTTTTTTTT',
  spells: '.VVVVVVVV./VvvvvvvvvV/VvvvyvvvvV/VvvyyyvvvV/VvyywyyvvV/VvvyyyvvvV/VvvvyvvvvV/VvvvvvvvvV/VwwwwwwwwV/.VVVVVVVV.',
  flyer: 'r.........r/rr..r.r..rr/rrr.rrr.rrr/rRrryryrrRr/rRRrrrrrRRr/r.rRRRRRr.r/...RRRRR.../....R.R..../....w.w....',
  digger: '...ggggg.../..ggwwwgg../..ggwwwgg../.ggggggggg./.ddkdddkdd./.dddeeeddd./sdddeeeddds/ssdddddddss/wssdddddssw/w.w.d.d.w.w',
  siege: 'ss........./sss......../.sdd......./...dd....../....dd..r../.....dd.r../.dddddddddd/.DDDDDDDDDD/.ddd...ddd./.dSd...dSd./.ddd...ddd.',
  leech: '.....w..w../EE.w.w..w.w/fE.wqqQqqqw/f.eqqqQqqqq/..eQqqQqqQ./..eeEEEEEE./.feeeeEeeeE/.eyeeeEeeeE/.eeeeeEeeeE/..ffffEffE./..EE...EE..',
  shaman: 'w.....w.ppp/ww...ww.pup/.wwwww..ppp/.wkwkw..udu/.wwwww...d./..www....d./.PPPPPnnnd./.PPPPP...d./PPPPPPP..d./ggggggg..d.',
  spark_a: 'vvv......../vwvvv...vvv/vvv..vv.vwv/......vvvvv/.......VVV./.....vvv.../vvvvvv...../vwvV......./vvvvv...vvv/....vvv.vwv/......vvvvv',
  spark_b: '....vvv.vvv/...vvv.vvv./..vvw.vvw../.vvwvvvwvv./...vv..vv../..vv..vv.../sswvsswvsss/sSvSSSvSSSs/SSkSSSkSSSS/.k.k.k.k...',
  flame_a: '.........o./........oo./....o...oyo/....oo.oywo/o..oyo.ooyo/oo.oywo.rrr/oyoooyorrrr/ywo.rrrrrr./oyorrrrr.../rrrrrrr..../.rrrr......',
  flame_b: 'o...yyy...o/..oyywyyo../.oyywwwyyo./..oywwwyo../o..oyyyo..o/....yyy..../...EoyoE.../..EEoyoEE../.EEDDoDDEE./.EDDDoDDDE./EDDDDDDDDDE',
  frost_a: '.....bbb.../....b...b../w.......b../.bbbbbbb..w/.........../bbbbbbbbbb./..........b/BBBBBB....b/......B.bb./.w....B...w/...BBB.....',
  frost_b: '..wwwwwww../.wbbbbbbbB./wbbbkkkbbbB/wbwbkykbbbB/wwbbbkbbbbB/wbkkkkkkkbB/wbkbkkkbkbB/wbbbkkkbbwB/wbbbkbkbwbB/.BbbkbkbbB./..BBBBBBB..',
  ray_a: 'a....a....a/aa...a...aa/.aa..a..aa./.aaa.a.aaa./..aa.a.aa../..aaawaaa../...aawaa.../....www..../....sws..../...sSSSs.../..sssssss..',
  ray_b: '........a../......a.w.a/.......aw../.......wwwa/......awa../.....awa.a./....awa..../...awa...../.ssaa....../sSSs......./.sss.......',
  gale_a: '...mmmmm.../.mmm...mmm./.m.......mm/m...MMM...m/m..MM.MM..m/m..M.wwM..m/m..M.wm..mm/m..MM...mm./mm..MMMMm../.mm......../..mmmmm....',
  gale_b: '.....mm..../mmmm..mm.../.......mm../.MMM.M.mm.s/.......Mmss/mmmmmm.Mmss/.......MmsS/.MMM.M.mmSS/.......mm.S/mmmm..mm.../.....mm....',
  depth_a: 'h....a....h/..h..a..h../....aaa..../....awa..../SSS.awa.SSS/hhhh.a.hhhh/HHHhaahHHHH/HHHhaaHHHHH/HHHHhaahHHH/.HHHaahHHH./..HHHaHHH..',
  depth_b: '...hhhhh.../.hhh...hhh./hh.......hh/h..aaaaa..h/..aa...aa../.aa.....aa./.a..www..a./...wwwww.../SSSSwwwSSSS/sSSSSwSSSSs/.sSSSSSSSs.',
  warlord: 'w....g....w/ww..sgs..ww/wwwssgssww./..wssgssw../..sykgkys../.sskkkkkss./sssSSgSSsss/rrSSSgSSwww/rrrggggwwkk/rrrSrrSSwwg/rr.SS.SS.gg',
  brood: '.....i.i.../...iijwww../..ijjwfwwfw/.ijjjwwfwww/.jjjjjwwJwJ/jjjjjjjJJJJ/yjyjjjjJJJJ/jjjJwwfwwJJ/kj.JJwf.JJJ/...JJ...JJ./..wwJ..wwJ.',
  wyrm: '.w........./..ww...I.../.cccw..II.I/.cyccc.IIII/ccccccIIIEI/ww..accIE.E/....accc.../...accc...c/..acccc..cc/..accccccc./...aacccc..',
  mole: '....s....../..s.ss.l.../.ssSssSlss./.sSSssSsSss/sSDssSDsSsS/DDDDSDDDDDD/DDydddddyDD/eDdddddddDe/eedffrffdee/eeeefrfeeee/w.w.w.w.w.w',
  shatter: 'bbb....vv.b/wwbb..vv.bb/bbb..vv.bbb/bb..vv..bwb/b..vvvvv.bb/..vvvvv..bB/bb..vv..bbB/bwb.v..bbb./bbB.v.bwbB./.BB...bbB../..B.v.BB...',
  spread: '..mm......./mmmmm.o.o../....mm.oo.o/MMMMM.oooo./....mooyyoo/mmmmmmoywyo/....mooyyoo/MMMMM.oooo./....mm.oo.o/mmmmm.o.o../..mm.......',
  crack: 'a........../.aa.sssbbb./..aaasbbwbb/.ssaawkbbbb/.sssakkbbBb/.ssskkbbbB./.SssskbbBB./.SSsskkbB../..SSskbB.../...Skk.B.../....S......',
  file: '....wwww.../....wwww.../....wwww.../.wwwwwwwww./..wwwwwww../...wwwww.../....www..../ss...w...ss/ss.......ss/sssssssssss/sssssssssss',
  open: '.gggg....../gggggg...../gwwwwwwww../gwwwwwwww../gwwgggggggg/gwgyyyyyyyg/gggyyyyyyyg/ggyyyyyyyg./ggyyyyyyyg./ggggggggg..',
  boss: 'w....w....w/g....g....g/gg..ggg..gg/ggg.ggg.ggg/gyggggggygg/gyyggyggyyg/gyyyyyyyyyg/ggrggrggrgg/ggggggggggg/.hhhhhhhhh.',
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
