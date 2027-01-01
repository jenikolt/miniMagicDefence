// Отпечатки обычной обороны: целые партии ботов и карты по зерну, сверенные до последнего знака. Расхождение — правила классического режима изменились.
// node qa/golden.mjs — сверить; --write — записать заново (только когда баланс меняют нарочно). Эталон — qa/golden.json.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainThread } from 'node:worker_threads';
import { BOTS, makeBot, pool } from './bots.mjs';
const FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'golden.json'),
  sha = t => createHash('sha1').update(t).digest('hex').slice(0, 12);
/** Все имена полей, что встречаются в партии: новые поля в отпечаток не входят. */
const names = (v, out) => {
  if (Array.isArray(v)) v.forEach(q => names(q, out));
  else if (v && typeof v === 'object') for (const k in v) (out.add(k), names(v[k], out));
  return out;
};
export function job(M, { seed, bot, wave, keys, maps }) {
  if (maps) return { id: `карты ${maps}`, sum: sha(Array.from({ length: 40 }, (_, i) => { const l = M.makeLevel(maps + i); return Object.values(l.layers).map(q => sha(q)).join() + JSON.stringify([l.castle, l.hills, l.gates, l.mission, l.fallback]); }).join()) };
  const sim = M.createSim(M.makeLevel(seed)), s = sim.state, think = makeBot(M, sim, BOTS[bot], seed), seen = new Set(), marks = [];
  const hash = createHash('sha1');
  while (s.phase !== 'over' && s.wave <= wave && s.time < 7200) {
    think();
    sim.step();
    if (s.tick % 150) continue;
    if (!keys) names(s, seen);
    marks.push([s.wave, JSON.stringify(s, keys ?? undefined)]);
  }
  return { id: `${bot} ${seed}`, seen: [...seen], marks: keys ? undefined : marks.length, wave: s.wave, score: s.score, tick: s.tick, sum: keys ? (marks.forEach(m => hash.update(m[1])), hash.digest('hex').slice(0, 12)) : null };
}
if (isMainThread && process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const write = process.argv.includes('--write'),
    was = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : null,
    jobs = [...[1, 2, 3, 5, 9, 33].map(seed => ({ seed, bot: 'разумный', wave: 24 })), ...[4, 7, 14].map(seed => ({ seed, bot: 'новичок', wave: 24 })), { seed: 21, bot: 'раздача', wave: 22 }, ...[1, 5001, 90001].map(maps => ({ maps }))].map(j => ({ mod: import.meta.url, ...j }));
  const keys = write ? [...new Set((await pool(jobs)).flatMap(r => r.seen ?? []))].filter(k => k !== 'v').sort() : was.keys,
    now = Object.fromEntries((await pool(jobs.map(j => ({ ...j, keys })))).sort((a, b) => (a.id < b.id ? -1 : 1)).map(({ id, wave, score, tick, sum }) => [id, { wave, score, tick, sum }]));
  if (write) writeFileSync(FILE, JSON.stringify({ keys, runs: now }, null, 1));
  let bad = 0;
  for (const id in now) {
    const ok = write || JSON.stringify(now[id]) === JSON.stringify(was.runs[id]);
    if (!ok) bad++;
    console.log(ok ? '✓' : '✗', id, JSON.stringify(now[id]), ok ? '' : 'было ' + JSON.stringify(was.runs[id]));
  }
  if (bad) process.exitCode = 1;
}
