// Поздние волны по-настоящему: умелый бот доигрывает до волны, снимок берётся за 6 с до самой большой толпы у замка.
//   зерно с буквой k (k5:20) — кочующий замок: снимок берётся на лету
//   --bench — ещё и положить снимки страницы ?test в assets/bench (короче: числа до тысячных)
// node qa/late.mjs [--list=5:20,9:22] [--bot=разумный] — пишет qa/tmp/late/<зерно>-<волна>.json; открыть: node tools/shot.mjs --late=9:22 --t=6
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainThread } from 'node:worker_threads';
import { BOTS, makeBot, pool } from './bots.mjs';
import { makePilot, roamLevel } from './fly.mjs';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url))), DIR = path.join(ROOT, 'qa/tmp/late');
/** Карты всех земель и условий, волны 16–24. */
export const LATE = '1:20,2:22,3:18,5:20,7:22,9:24,14:16,33:20';
export const lateFile = (seed, wave) => path.join(DIR, `${seed}-${wave}.json`);
/** Снимок как текст: матрицы карты — обычными массивами. */
export function lateText(seed, wave) {
  const f = lateFile(seed, wave);
  if (!existsSync(f)) throw new Error(`нет ${f}: node qa/late.mjs --list=${seed}:${wave}`);
  return readFileSync(f, 'utf8');
}
/** Код для страницы: открыть снимок. */
export const OPEN_LATE = `(j=>{const P=__mmd,l=j.level;for(const k in l.layers)l.layers[k]=Uint8Array.from(l.layers[k]);const s=P.createSim(l,P.liftState(j.state));P.ctx.use(s);return s})`;

export async function job(M, { seed, wave, bot }) {
  const roam = String(seed)[0] === 'k', n0 = +String(seed).replace('k', ''), level = roam ? roamLevel(M, n0) : M.makeLevel(n0), sim = M.createSim(level), s = sim.state, think = makeBot(M, sim, BOTS[bot], n0), pilot = roam ? makePilot(M, sim, 'умный', { at: 10 }) : () => {}, c = sim.level.castle, tail = [];
  let best = -1, snap = null, foes = 0, at = 0;
  while (s.phase !== 'over' && s.wave <= wave && s.time < 7200) {
    think();
    pilot();
    sim.step();
    if (s.wave !== wave || s.phase !== 'wave' || s.tick % 15) continue;
    tail.push(sim.snapshot());
    if (tail.length > 12) tail.shift();
    const n = s.enemies.filter(e => Math.hypot(e.x - c.x, e.z - c.z) < 12).length;
    if (n > best && (!roam || tail[0].roam.to)) [best, snap, foes, at] = [n, tail[0], s.enemies.length, s.time];
  }
  const m = level.mission.modifiers.join('+') || 'ясно', face = M.traits(level).face;
  if (!snap) return `✗ ${seed}:${wave} ${face}, ${m}: замок пал на волне ${s.wave}`;
  mkdirSync(DIR, { recursive: true });
  const layers = Object.fromEntries(Object.entries(level.layers).map(([k, v]) => [k, Array.from(v)]));
  writeFileSync(lateFile(seed, wave), JSON.stringify({ level: { ...level, layers }, state: snap }));
  const lv = snap.towers.reduce((a, t) => ((a[t.kind] = (a[t.kind] ?? '') + t.level), a), {});
  return `✓ ${seed}:${wave} ${face}, ${m}: у замка ${best} из ${foes} врагов, ${Math.round(at / 60)} мин, башни ${JSON.stringify(lv)}, лучей ${snap.crystals.length}, призм ${snap.relays.length}`;
}
if (isMainThread && process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = Object.fromEntries(process.argv.slice(2).map(s => s.replace(/^--/, '').split('='))),
    jobs = (a.list ?? LATE).split(',').map(s => s.split(':')).map(([seed, wave]) => ({ mod: import.meta.url, seed: seed[0] === 'k' ? seed : +seed, wave: +wave, bot: a.bot ?? 'разумный' }));
  for (const r of (await pool(jobs)).sort()) console.log(r);
  if ('bench' in a) {
    mkdirSync(path.join(ROOT, 'assets/bench'), { recursive: true });
    for (const [seed, wave] of [[9, 24], [7, 22]]) writeFileSync(path.join(ROOT, `assets/bench/${seed}-${wave}.json`), JSON.stringify(JSON.parse(lateText(seed, wave)), (k, v) => (typeof v === 'number' && !Number.isInteger(v) ? +v.toFixed(3) : v)));
  }
}
