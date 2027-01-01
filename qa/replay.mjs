// Reads the files saved by src/game/record.ts, replays every game by the rules and prints how the person played: node qa/replay.mjs файл.txt [ещё.txt] [--json]
// A replay is exact only with the rules of the build that wrote the file (start.build, start.at); «расхождение» names the first tick that differs.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { rules } from './bots.mjs';
const CHECKED = ['rng', 'hp', 'mana', 'points', 'score', 'wave'];
/** Games in order; the same game met twice (two files, one saved later) keeps its longer copy. */
export function read(...texts) {
  const by = new Map();
  for (const text of texts) {
    let lines = null;
    for (const s of text.replace(/^\uFEFF/, '').split('\n')) {
      if (!s.trim()) continue;
      const [ms, tick, kind, ...data] = JSON.parse(s), line = { ms, tick, kind, data };
      if (kind === 'start') {
        const old = by.get(data[0].id);
        lines = [];
        by.set(data[0].id, { start: data[0], lines, old });
      }
      lines?.push(line);
    }
  }
  return [...by.values()].map(g => { let best = g; for (let q = g.old; q; q = q.old) if (q.lines.length > best.lines.length) best = q; return { start: best.start, lines: best.lines }; }).sort((a, b) => (a.start.at < b.start.at ? -1 : 1));
}
/** Plays the game again. before(sim, line) is called with the rules standing at the moment of each line. */
export function replay(M, g, before = () => {}) {
  const level = M.openLevel(structuredClone(g.start.level)), sim = M.createSim(level, g.start.state), s = sim.state;
  let checks = 0, diff = null;
  const differ = (tick, what, was, now) => { checks++; if (!diff && was !== now) diff = { tick, what, was, now }; };
  for (const q of g.lines) {
    while (s.tick < q.tick && s.phase !== 'over') sim.step();
    if (diff) break;
    before(sim, q);
    if (s.tick !== q.tick) differ(q.tick, 'tick', q.tick, s.tick);
    else if (q.kind === 'do') differ(q.tick, `команда ${JSON.stringify(q.data[0])}`, true, sim.act(q.data[0]).ok);
    else if (q.kind === 'sec') ['hp', 'mana', 'points'].forEach((k, i) => differ(q.tick, k, q.data[i], { hp: s.castle.hp, mana: s.store.mana, points: s.points }[k]));
    else if (['wave', 'calm', 'end'].includes(q.kind)) {
      const d = q.data[q.kind === 'end' ? 1 : 0], now = { rng: s.rng, hp: s.castle.hp, mana: s.store.mana, points: s.points, score: s.score, wave: s.wave };
      for (const k of CHECKED) differ(q.tick, k, d[k], now[k]);
    }
  }
  return { sim, checks, diff };
}
const mid = (a, p = 0.5) => (a.length ? [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))] : null);
/** What the person did, in numbers comparable with qa/brain.mjs (react, blunder). */
export function habits(g) {
  const gaps = [], why = {}, n = {}, play = { run: 0, pause: 0 }, L = g.lines;
  let battle = false, aimed = null, run = null, frames = 0, slow = 0, goal = null;
  for (const q of L) {
    n[q.kind] = (n[q.kind] ?? 0) + 1;
    if (q.kind === 'wave') battle = true;
    if (q.kind === 'calm') (battle = false), (aimed = null);
    if (q.kind === 'no') why[q.data[1]] = (why[q.data[1]] ?? 0) + 1;
    if (q.kind === 'do') {
      const k = q.data[0].do;
      n[`do:${k}`] = (n[`do:${k}`] ?? 0) + 1;
      if (battle && k === 'aim') { if (aimed !== null && q.tick > aimed) gaps.push((q.tick - aimed) / 30); aimed = q.tick; }
    }
    if (q.kind === 'run') { if (run) play[run.data[0] ? 'pause' : 'run'] += q.ms - run.ms; run = q; }
    if (q.kind === 'sec') (frames += q.data[6][0]), (slow += q.data[6][1]);
    if (q.kind === 'goal' && q.data[0]) goal = q.data[0];
  }
  const last = L.at(-1), end = L.findLast(q => q.kind === 'end'), wave = L.findLast(q => q.kind === 'wave');
  if (run) play[run.data[0] ? 'pause' : 'run'] += last.ms - run.ms;
  return { wave: end?.data[1].wave ?? wave?.data[0].wave ?? 0, end: end?.data[0] ?? 'обрыв', minutes: last.ms / 6e4, paused: play.pause / (play.run + play.pause || 1), aimGap: mid(gaps), counts: n, why, slow: frames ? slow / frames : 0, goal };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2), files = a.filter(f => !f.startsWith('--')), M = await import(pathToFileURL(await rules('replay-rules')).href);
  for (const g of read(...files.map(f => readFileSync(f, 'utf8')))) {
    const h = habits(g), { checks, diff } = replay(M, g), { start } = g, l = start.level, c = h.counts, N = k => c[k] ?? 0;
    if (a.includes('--json')) { console.log(JSON.stringify({ id: start.id, seed: l.seed, roam: !!l.mission.roam, ...h, diff })); continue; }
    console.log(`\n${start.at.slice(0, 16).replace('T', ' ')} «${M.mapName(M.openLevel(l))}», зерно ${l.seed}${l.mission.roam ? ', кочующий замок' : ''}${start.resumed ? ', продолжена' : ''}; ${start.touch ? 'касания' : 'мышь'}, экран ${start.screen.join('×')}, сборка ${start.build}`);
    console.log(`  волна ${h.wave}, ${{ fall: 'замок пал', left: 'игрок вышел' }[h.end] ?? h.end}; ${h.minutes.toFixed(1)} мин, из них на паузе ${(100 * h.paused).toFixed(0)}%; медленных кадров ${(100 * h.slow).toFixed(1)}%`);
    console.log(`  лучей перенесено ${N('do:aim')}, в бою обычно раз в ${h.aimGap?.toFixed(1) ?? '—'} с; кнопка лучей ${N('rally')}; построено ${N('do:build')}, улучшено ${N('do:upgrade')}, призм ${N('do:relay')}, заклинаний ${N('do:cast')}, перелётов ${N('do:fly')}`);
    console.log(`  касаний ${N('tap')}, отказов ${N('no')}${Object.entries(h.why).sort((x, y) => y[1] - x[1]).slice(0, 3).map(([w, n]) => `; ${n} — «${w}»`).join('')}`);
    console.log(diff ? `  ✗ расхождение на шаге ${diff.tick}: ${diff.what}, в записи ${diff.was}, сейчас ${diff.now}` : `  ✓ пересчитана точно, сверок ${checks}`);
  }
}
