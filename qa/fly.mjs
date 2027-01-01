// Кочующий замок: партии ботов с разной манерой летать. node qa/fly.mjs [--maps=24] [--from=401001] [--only=умный,стоит] [--check] [--race=12] [--waves] [--need]
//   Манеры: земля — не взлетает; стоит — взлетел и висит; умный — перелетает, когда это выгодно; беглец — всё время прочь от врагов; озеро — висит над водой; топит — заманивает на лёд и улетает.
//   --check — приёмка: строки 8, 9 и 12 docs/ACCEPTANCE.md
//   --at=10 — с какой волны взлетать; --when=6,10,14 — на каждой карте разные волны взлёта: нет ли одной лучшей; --need — умный без каждого вида башни; --face=lakes — только карты этой земли.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainThread } from 'node:worker_threads';
import { BOTS, makeBot, pool } from './bots.mjs';
/** Куда лететь: null — оставаться. Знает то же, что видит игрок: врагов, дальность башен, поле. */
export function makePilot(M, sim, manner, { at = null } = {}) {
  const { level: l, state: s } = sim, S = l.size, N = M, G = [], water = [];
  for (let z = 6; z < S - 5; z += 3) for (let x = 6; x < S - 5; x += 3) G.push({ x: x + 0.5, z: z + 0.5 });
  for (let z = 5; z < S - 5; z++) for (let x = 5; x < S - 5; x++) {
    let n = 0;
    for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) n += +(l.layers.ground[(z + b) * S + x + a] === 2);
    if (n > 14) water.push({ x: x + 0.5, z: z + 0.5, n });
  }
  water.sort((a, b) => b.n - a.n);
  const gap = (a, x, z) => Math.hypot(a.x - x, a.z - z),
    range = t => N.reach(t.kind, t.level, N.lift(l, l.layers.height[t.cell.z * S + t.cell.x]), t.path),
    reachOf = e => (e.layer === 'air' ? 3 : e.kind === 'siege' ? N.SIEGE.range : e.spear ? N.SPEAR.r : N.isBoss(e.kind) ? N.ROAM.lord : 0),
    dps = e => { const f = N.FOE[e.kind]; return (e.spear ? N.SPEAR.hit / N.SPEAR.every : f.hit / f.every) * Math.sqrt(e.power); };
  let clock = 0, lured = false;
  /** Насколько место хорошо: кольцо вокруг него простреливают башни, а врагов, которые уже достают, мало. */
  const score = p => {
    const foes = s.enemies.filter(e => e.hp > 0 && e.layer !== 'under');
    let cover = 0;
    for (const t of s.towers) {
      if (t.kind === 'depth') continue;
      const d = gap(p, t.cell.x + 0.5, t.cell.z + 0.5), r = range(t);
      cover += Math.sqrt(t.level) * Math.max(0, Math.min(1, (r + 4 - d) / 4));
    }
    let hurt = 0;
    for (const e of foes) { const r = reachOf(e); if (r) hurt += dps(e) * Math.max(0, Math.min(1, (r + 5 - gap(e, p.x, p.z)) / 5)); }
    return cover * 1.1 - hurt * 1.6 - gap(s.roam, p.x, p.z) * 0.16;
  };
  const go = p => sim.act({ do: 'fly', to: p });
  return () => {
    const r = s.roam;
    if (!r || s.phase === 'over') return;
    if (r.since === null) {
      if (manner === 'земля') return;
      if (at !== null ? s.wave >= at : true) sim.act({ do: 'rise' });
      return;
    }
    if (r.lift < 1 || (clock += N.STEP) < 1.5) return;
    clock = 0;
    if (manner === 'стоит') return;
    if (manner === 'озеро') { if (water[0] && !r.to && gap(r, water[0].x, water[0].z) > 1) go(water[0]); return; }
    if (manner === 'круг') {
      // не останавливается: от одной кучки башен к другой, пока лучи слабые
      if (s.phase !== 'wave' || r.to) return;
      const near = G.filter(p => gap(r, p.x, p.z) > 6 && gap(r, p.x, p.z) < 16).sort((a, b) => score(b) - score(a))[0];
      if (near) go(near);
      return;
    }
    if (manner === 'беглец') {
      if (s.phase !== 'wave' || !s.enemies.length) return;
      let best = null, top = -1e9;
      for (const p of G) { const v = Math.min(...s.enemies.map(e => gap(e, p.x, p.z))) - gap(r, p.x, p.z) * 0.1; if (v > top) { top = v; best = p; } }
      if (best && (!r.to || gap(r.to, best.x, best.z) > 4)) go(best);
      return;
    }
    if (manner === 'топит' && water[0]) {
      const on = s.enemies.filter(e => e.layer === 'ground' && e.hp > 0 && l.layers.ground[(e.z | 0) * S + (e.x | 0)] === 2).length;
      if (on > 7) lured = true;
      else if (on < 2 || s.phase !== 'wave') lured = false;
      const far = G.filter(p => gap(p, water[0].x, water[0].z) > 10 && gap(p, water[0].x, water[0].z) < 14).sort((a, b) => score(b) - score(a))[0];
      const to = lured ? far : water[0];
      if (to && (!r.to || gap(r.to, to.x, to.z) > 3) && gap(r, to.x, to.z) > 1) go(to);
      return;
    }
    if (r.to) return;
    // умный: с места снимается, только если в другом заметно лучше
    const now = score(r);
    let best = null, top = now + 2.5;
    for (const p of G) { const v = score(p); if (v > top) { top = v; best = p; } }
    if (best) go(best);
  };
}
export function roamLevel(M, seed, old = false) {
  if (!old) return M.makeWild(seed);
  const l = M.makeLevel(seed);
  return { ...l, mission: { ...l.mission, roam: true } };
}
export function job(M, { seed, manner, bot = 'разумный', at = null, cap = 60, race = 0, kinds, rep = 0, tight = false, old = false, set = null }) {
  if (race) M.ROAM.race = race;
  if (set) Object.assign(M.ROAM, set);
  const sim = M.createSim(roamLevel(M, seed, old)), s = sim.state;
  s.rng = (s.rng + rep * 7919) >>> 0;
  const opt = { ...BOTS[bot], ...(kinds ? { kinds } : {}) }, think = makeBot(M, sim, opt, seed + rep * 1009), pilot = makePilot(M, sim, manner, { at });
  const out = { seed, manner, at, kinds, bot, set, old, rise: null, log: [] }, near = [];
  while (s.phase !== 'over' && s.wave <= cap && s.time < 9000) {
    // копит на взлёт: с нужной волны не тратит, пока не купит
    const save = s.roam.since === null && manner !== 'земля' && at !== null && s.wave >= at - 1 && s.phase === 'calm' && s.points < M.ROAM.price * 1.6 && s.wave >= at;
    if (!save) think(); else if (s.calm === null) sim.act({ do: 'wave' });
    pilot();
    for (const e of sim.step()) { if (e.e === 'rise') out.rise = s.wave; if (e.e === 'calm') out.log.push([s.wave, Math.round(s.castle.hp), Math.round(s.roam.shield), Math.round(s.points), Math.round(e.report.seconds)]); }
    if (tight && s.phase === 'wave' && s.tick % 30 === 0) {
      const c = s.roam, f = s.enemies.filter(e => e.hp > 0 && e.layer === 'ground' && e.prey === 'castle' && Math.hypot(e.x - c.x, e.z - c.z) < 7);
      for (const e of f) near.push(f.filter(q => q !== e && Math.hypot(q.x - e.x, q.z - e.z) < 0.5).length);
    }
  }
  return { ...out, wave: s.wave, over: s.phase === 'over', time: s.time, flown: s.roam.flown, moves: s.roam.moves, drowned: s.roam.drowned, kills: Object.values(s.stats.kills).reduce((a, b) => a + b, 0), harm: s.stats.harm, near: near.length ? near.reduce((a, b) => a + b, 0) / near.length : null };
}
export const avg = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);
/** Средняя разность пар и её погрешность (два сигма). */
export const diff = (a, b) => { const d = a.map((v, i) => v - b[i]), m = avg(d); return [m, 2 * Math.sqrt(avg(d.map(v => (v - m) ** 2)) / Math.max(1, d.length - 1))]; };
if (isMainThread && process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = Object.fromEntries(process.argv.slice(2).map(s => s.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? '1'])),
    n = +(a.maps ?? 24), from = +(a.from ?? 401001), seeds = Array.from({ length: n }, (_, i) => from + i), at = +(a.at ?? 10), race = +(a.race ?? 0),
    manners = (a.only ?? 'земля,стоит,умный,беглец,озеро,топит').split(','), t0 = performance.now(), mod = import.meta.url;
  if (a.face) {
    const { rules } = await import('./bots.mjs'), { pathToFileURL } = await import('node:url'), M = await import(pathToFileURL(await rules(`gd-fly-${process.pid}`)).href);
    seeds.length = 0;
    for (let q = from; seeds.length < n; q++) if (M.traits(M.makeLevel(q)).face === a.face) seeds.push(q);
  }
  if (a.when) {
    const W = a.when.split(',').map(Number), r = await pool(W.flatMap(w => seeds.map(seed => ({ mod, seed, manner: 'умный', at: w })))), of = w => seeds.map(q => r.find(x => x.seed === q && x.at === w).wave), all = W.map(of);
    W.forEach((w, i) => console.log(`взлёт на ${w}: волна ${avg(all[i]).toFixed(1)}, лучший на ${seeds.filter((_, k) => all[i][k] === Math.max(...all.map(v => v[k]))).length} картах из ${n}`));
    const top = all.reduce((a, b) => (avg(b) > avg(a) ? b : a)), [d, e] = diff(seeds.map((_, k) => Math.max(...all.map(v => v[k]))), top);
    console.log(`свой миг для каждой карты против лучшего в среднем: ${d.toFixed(2)} ± ${e.toFixed(2)}`);
    for (let i = 0; i < W.length; i++) { const [d, e] = diff(all[i], top); console.log(`  ${W[i]} против лучшего в среднем: ${d.toFixed(2)} ± ${e.toFixed(2)}`); }
    console.log(((performance.now() - t0) / 1000).toFixed(0), 'с');
    process.exit();
  }
  if (a.need) {
    const K = ['spark', 'flame', 'frost', 'ray', 'gale', 'depth'], full = Object.fromEntries(K.map(k => [k, 1])), r = await pool([null, ...K].flatMap(k => seeds.map(seed => ({ mod, seed, manner: 'умный', at, kinds: k ? { ...full, [k]: 0 } : full })))), of = k => seeds.map(q => r.find(x => x.seed === q && (k ? x.kinds[k] === 0 : K.every(z => x.kinds[z]))).wave);
    for (const k of K) { const [d, e] = diff(of(k), of(null)); console.log(`без ${k}: ${d.toFixed(2)} ± ${e.toFixed(2)}`); }
    console.log(((performance.now() - t0) / 1000).toFixed(0), 'с');
    process.exit();
  }
  const r = await pool(manners.flatMap(manner => seeds.map(seed => ({ mod, seed, manner, at, race, tight: true })))), of = m => seeds.map(q => r.find(x => x.seed === q && x.manner === m));
  for (const m of manners) { const g = of(m); console.log(m.padEnd(8), 'волна', avg(g.map(q => q.wave)).toFixed(1), 'худшая', Math.min(...g.map(q => q.wave)), 'взлёт', avg(g.map(q => q.rise ?? 0)).toFixed(1), 'пролетел', avg(g.map(q => q.flown)).toFixed(0), 'перелётов', avg(g.map(q => q.moves)).toFixed(0), 'утонуло', avg(g.map(q => q.drowned)).toFixed(0), 'минут', avg(g.map(q => q.time / 60)).toFixed(0), 'соседей', avg(g.map(q => q.near ?? 0)).toFixed(2), 'не пал', g.filter(q => !q.over).length); if (a.waves) for (const l of g[0].log.slice(-14)) console.log('   волна, замок, поле, очки, секунд', JSON.stringify(l)); }
  for (const m of manners) if (m !== 'стоит' && manners.includes('стоит')) { const [d, e] = diff(of(m).map(q => q.wave), of('стоит').map(q => q.wave)); console.log(`${m} против «стоит»: ${d.toFixed(2)} ± ${e.toFixed(2)}`); }
  if (a.check) {
    const wave = m => of(m).map(q => q.wave), say = (ok, t) => (console.log(ok ? '✓' : '✗', t), ok || (process.exitCode = 1)), f = ([d, e]) => `${d.toFixed(2)} ± ${e.toFixed(2)}`;
    const gain = diff(wave('умный'), wave('стоит'));
    say(gain[0] >= 2, `вовремя перелетающий держится дольше стоящего хотя бы на 2 волны: ${f(gain)}`);
    for (const m of ['беглец', 'озеро', 'топит']) { const d = diff(wave(m), wave('умный')); say(d[0] < 0, `«${m}» не обгоняет умного: ${f(d)}`); }
    const near = m => avg(of(m).map(q => q.near ?? 0));
    say(near('умный') <= near('земля'), `вокруг летящего замка не теснее, чем у стен: соседей ${near('умный').toFixed(2)} против ${near('земля').toFixed(2)}`);
  }
  console.log(((performance.now() - t0) / 1000).toFixed(0), 'с');
}
