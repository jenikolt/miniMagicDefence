// Боты: партии без браузера в нескольких потоках. node qa/bots.mjs [--games=24] [--from=1] [--only=разумный,без_боя] [--threads=8] [--waves] [--probe] [--check]
//   --waves — средний ход волн; --probe — волны, проигранные без переброски или без заклинаний и отбитые с ними; --check — код 1, если цели баланса не выполнены.
import esbuild from 'esbuild';
import path from 'node:path';
import os from 'node:os';
import { mkdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { BOTS, makeBot } from './brain.mjs';
export { BOTS, makeBot, rnd } from './brain.mjs';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

/** Правила одним файлом для node. */
export async function rules(name = 'gd-rules') {
  mkdirSync(path.join(ROOT, 'qa/tmp'), { recursive: true });
  const outfile = path.join(ROOT, `qa/tmp/${name}.mjs`),
    contents = ['sim/index', 'sim/level', 'sim/field', 'sim/paths', 'sim/schema', 'sim/numbers', 'game/content', 'sim/hint', 'sim/face', 'sim/masts', 'sim/aid', 'sim/waves', 'sim/bosses', 'sim/roam', 'sim/rally', 'sim/level-wild', 'game/vault'].map(f => `export * from './src/${f}.ts';`).join('');
  await esbuild.build({ stdin: { contents, resolveDir: ROOT, loader: 'ts' }, outfile, bundle: true, format: 'esm', platform: 'node', target: 'node20', loader: { '.wasm': 'binary' }, logLevel: 'error' });
  return outfile;
}

const KINDS = [['spark', 'Искра'], ['flame', 'Пламя'], ['frost', 'Стужа'], ['ray', 'Луч'], ['gale', 'Вихрь'], ['depth', 'Глубина']];
/** Одна партия до падения замка или до волны cap. */
export function play(M, name, seed, { cap = 60, rep = 0, opt = BOTS[name], level = M.makeLevel(seed) } = {}) {
  const sim = M.createSim(level), s = sim.state;
  s.rng = (s.rng + rep * 7919) >>> 0; // другой ход той же карты
  const think = makeBot(M, sim, opt, seed + rep * 1009), log = [];
  let hungry = 0, fight = 0, boosted = 0;
  const made = new Map(); // башня → вид: что бот на деле строил
  while (s.phase !== 'over' && s.wave <= cap && s.time < 7200) {
    think();
    for (const e of sim.step()) if (e.e === 'calm') log.push([s.wave, Math.round(s.castle.hp), s.towers.length, s.crystals.length, s.source.level, +(s.towers.reduce((a, t) => a + t.level, 0) / (s.towers.length || 1)).toFixed(1), s.points, Math.round(e.report.seconds)]);
    if (s.tick % 15 === 0) for (const t of s.towers) made.set(t.id, t.kind);
    if (s.phase === 'wave' && s.tick % 15 === 0) for (const t of s.towers) if (t.hungry || t.reload > 0) { fight++; hungry += +t.hungry; boosted += +(t.boost > 0.4); }
  }
  const kinds = {};
  for (const k of made.values()) kinds[k] = (kinds[k] ?? 0) + 1;
  return { name, seed, rep, kinds, p: opt?.prisms, wave: s.wave, prisms: s.stats.relays, time: s.time, aims: s.stats.aims, score: s.score, built: s.stats.built, lost: s.stats.lost, casts: s.stats.casts, harm: s.stats.harm, broke: s.stats.broke, plan: s.stats.reports.at(-1), foes: s.enemies.map(e => [e.kind, e.layer, e.prey, +e.power.toFixed(1)]), planned: [...new Set([...s.enemies, ...s.queue].map(e => e.kind))].join('+') + ' ' + level.mission.modifiers.join('+') + ' ' + M.traits(level).face + ' входов ' + level.gates.length, last: s.next.groups.map(g => [g.kind, g.count, g.power, g.gate]), end_hp: s.stats.reports.map(r => [Math.round(r.castleLost), r.towersLost]), hungry: hungry / (fight || 1), boosted: boosted / (fight || 1), over: s.phase === 'over', log, end: M.epilogue(s, level) };
}
/** Волна-спор: каждая волна разумного бота разыгрывается заново с одной позиции — как есть, без переброски лучей и без заклинаний. */
export function probe(M, seed, cap = 40) {
  const sim = M.createSim(M.makeLevel(seed)), s = sim.state, think = makeBot(M, sim, BOTS.разумный, seed);
  const out = { seed, waves: 0, close: [], saved: [], magic: [], spread: [], join: [] };
  while (s.phase !== 'over' && s.wave < cap) {
    const was = s.phase;
    think();
    sim.step();
    if (was !== 'calm' || s.phase !== 'wave') continue;
    out.waves++;
    const run = (aim, more) => {
      const q = M.createSim(sim.level, sim.snapshot()), bot = makeBot(M, q, { aim, upgrades: false, economy: false, frozen: true, ...more }, seed), w = q.state.wave;
      while (q.state.phase === 'wave') { bot(true); q.step(); }
      return { hp: q.state.castle.hp, over: q.state.phase === 'over', w };
    };
    const yes = run('battle'), no = run('calm'), dry = run('battle', { magic: 0 });
    if (no.over && !yes.over) out.saved.push(yes.w);
    if (dry.over && !yes.over) out.magic.push(yes.w);
    // свести или развести: чем кончится та же волна, если всегда по одному или всегда парами
    const one = run('battle', { two: false }), pair = run('battle', { pair: true });
    if (one.hp - pair.hp > 15) out.spread.push(yes.w);
    else if (pair.hp - one.hp > 15) out.join.push(yes.w);
    out.close.push([yes.w, Math.ceil(yes.hp), Math.ceil(no.hp), Math.ceil(dry.hp)]);
  }
  return out;
}

if (!isMainThread && workerData?.bots) {
  const M = await import(workerData.file);
  tune(M);
  parentPort.on('message', async j => parentPort.postMessage(j.mod ? await (await import(j.mod)).job(M, j) : j.probe ? probe(M, j.seed) : play(M, j.name, j.seed, j)));
}
/** Опыт с числами без правки файлов: GD_SET='{"CREST":{"gift":12}}' node qa/… */
export function tune(M, set = JSON.parse(process.env.GD_SET ?? '{}')) {
  const mix = (to, from) => { for (const [k, v] of Object.entries(from)) if (v && typeof v === 'object' && !Array.isArray(v)) mix(to[k], v); else to[k] = v; };
  mix(M, set);
}
export async function pool(jobs, threads = Math.max(1, Math.min(+(process.env.GD_THREADS ?? 8), os.cpus().length - 4))) {
  const file = pathToFileURL(await rules(`gd-rules-${process.pid}`)).href, out = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(threads, jobs.length) }, () => new Promise((ok, bad) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { bots: true, file } }),
      go = () => (next < jobs.length ? w.postMessage(jobs[next++]) : w.terminate().then(ok));
    w.on('message', r => { out.push(r); go(); });
    w.on('error', bad);
    go();
  })));
  return out;
}
const mid = (a, p = 0.5) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))];

if (isMainThread && process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = Object.fromEntries(process.argv.slice(2).map(s => s.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? '1'])),
    n = +(a.games ?? 18), from = +(a.from ?? 1), names = a.only ? a.only.split(',') : Object.keys(BOTS), t0 = performance.now();
  if (a.probe) {
    const r = await pool(Array.from({ length: n }, (_, i) => ({ probe: 1, seed: i + from })), a.threads && +a.threads);
    for (const q of r.sort((x, y) => x.seed - y.seed)) console.log(`карта ${q.seed}: дошёл до ${q.waves}; только с переброской отбиты: ${q.saved.join(', ') || '—'}; только с заклинаниями: ${q.magic.join(', ') || '—'}; врозь лучше ${q.spread.length}, парами ${q.join.length}; конец [волна, замок, без переброски, без заклинаний] ${JSON.stringify(q.close.slice(-4))}`);
    const sum = f => r.reduce((a, q) => a + f(q), 0), all = sum(q => q.waves);
    console.log('волны      розыгрышей  отбито  без переброски  только с ней  без заклинаний  только с ними');
    for (const [lo, hi] of [[1, 5], [6, 10], [11, 15], [16, 20], [21, 40], [1, 40]]) {
      const c = r.flatMap(q => q.close).filter(q => q[0] >= lo && q[0] <= hi), pc = f => ((100 * c.filter(f).length) / (c.length || 1)).toFixed(0) + '%';
      console.log(`${lo}–${hi}`.padEnd(11), String(c.length).padStart(8), pc(q => q[1] > 0).padStart(16), pc(q => q[2] > 0).padStart(14), pc(q => q[1] > 0 && !(q[2] > 0)).padStart(11), pc(q => q[3] > 0).padStart(14), pc(q => q[1] > 0 && !(q[3] > 0)).padStart(14));
    }
    console.log(`волн ${all}; спасены переброской ${sum(q => q.saved.length)}, заклинаниями ${sum(q => q.magic.length)}; выгоднее по одному лучу ${sum(q => q.spread.length)}, парами ${sum(q => q.join.length)}, всё равно ${all - sum(q => q.spread.length + q.join.length)}`);
    console.log(`${((performance.now() - t0) / 1000).toFixed(0)} с`);
  } else {
    const jobs = [];
    for (let i = 0; i < n; i++) for (const name of names) jobs.push({ name, seed: i + from });
    const r = await pool(jobs, a.threads && +a.threads), med = {};
    console.log('бот               волна: медиана (10%–90%)  минут  лучей/волну  голодны  усилены  построено  потеряно');
    for (const name of names) {
      const g = r.filter(q => q.name === name), w = g.map(q => q.wave), avg = f => g.reduce((s, q) => s + f(q), 0) / g.length;
      med[name] = mid(w);
      console.log(name.padEnd(18), String(mid(w)).padStart(4), `(${mid(w, 0.1)}–${mid(w, 0.9)})`.padEnd(12), 'ср.', avg(q => q.wave).toFixed(1).padStart(5), 'худшая', String(Math.min(...w)).padStart(2), avg(q => q.time / 60).toFixed(1).padStart(8), avg(q => q.aims / q.wave).toFixed(1).padStart(8), (100 * avg(q => q.hungry)).toFixed(0).padStart(9) + '%', (100 * avg(q => q.boosted)).toFixed(0).padStart(7) + '%', avg(q => q.built).toFixed(1).padStart(8), avg(q => q.lost).toFixed(1).padStart(8), g.some(q => !q.over) ? 'НЕ ПАЛ' : '');
      if (a.waves) for (const l of g[0].log) console.log('   волна, замок, башен, кристаллов, источник, ср. уровень, очки, секунд', JSON.stringify(l));
    }
    console.log(`${r.length} партий, ${((performance.now() - t0) / 1000).toFixed(0)} с`);
    const own = r.filter(q => q.name === 'разумный'), part = k => own.filter(q => q.kinds[k]).length / (own.length || 1);
    if (own.length) console.log('умелый строит (доля партий, башен за партию):', KINDS.map(([k, n]) => `${n} ${(100 * part(k)).toFixed(0)}% ${(own.reduce((x, q) => x + (q.kinds[k] ?? 0), 0) / own.length).toFixed(1)}`).join(', '));
    if (a.check) {
      const tenth = own.filter(q => q.wave === 10).length / (own.length || 1);
      const M = med, goals = [
        ['разумный 20–30', M.разумный >= 20 && M.разумный <= 30],
        ['новичок 8–12', M.новичок >= 8 && M.новичок <= 12],
        ['без улучшений 6–9', M.без_улучшений >= 6 && M.без_улучшений <= 9],
        ['ленивый от 18', M.ленивый >= 18],
        ['переброска в бою ≥ +3', M.разумный - M.без_боя >= 3],
        ...['искры', 'пламени', 'стужи', 'луча', 'вихря', 'глубины'].map(k => [`без ${k} не сильнее больше чем на волну`, M[`без_${k}`] - M.разумный <= 1]),
        ...['искра', 'пламя', 'стужа', 'луч', 'вихрь', 'глубина'].map(k => [`только ${k} слабее хотя бы на 3`, M.разумный - M[`только_${k}`] >= 3]),
        ...KINDS.map(([k, n]) => [`${n}: умелый строит хотя бы в половине партий`, part(k) >= 0.5]),
        ['заклинания нужны', M.разумный > M.без_заклинаний],
        ['поле слабее холмов', M.только_поле < M.только_холмы],
        ['никто не вечен', r.every(q => q.over)],
        [`первый вожак не решает: на 10-й волне умелый падает не чаще чем в 5 % партий (${(100 * tenth).toFixed(1)} %)`, tenth <= 0.05],
      ];
      for (const [g, ok] of goals) console.log(ok ? '✓' : '✗', g);
      if (goals.some(g => !g[1])) process.exitCode = 1;
    }
  }
}
