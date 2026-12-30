// Боты: партии без браузера в нескольких потоках. node qa/bots.mjs [--games=24] [--only=разумный,без_боя] [--threads=8] [--waves] [--probe] [--check]
//   --waves — средний ход волн; --probe — волны, проигранные без переброски и отбитые с ней; --check — код 1, если цели баланса не выполнены.
import esbuild from 'esbuild';
import path from 'node:path';
import os from 'node:os';
import { mkdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

/** Правила одним файлом для node. */
export async function rules(name = 'gd-rules') {
  mkdirSync(path.join(ROOT, 'qa/tmp'), { recursive: true });
  const outfile = path.join(ROOT, `qa/tmp/${name}.mjs`),
    contents = ['sim/index', 'sim/level', 'sim/field', 'sim/schema', 'sim/numbers', 'game/content', 'sim/hint', 'sim/face', 'sim/masts'].map(f => `export * from './src/${f}.ts';`).join('');
  await esbuild.build({ stdin: { contents, resolveDir: ROOT, loader: 'ts' }, outfile, bundle: true, format: 'esm', platform: 'node', logLevel: 'error' });
  return outfile;
}

// ——— поведение
// aim: none — лучи ставятся только сами; calm — игрок расставляет их в затишье; battle — ещё и во время волны
// react — секунд между решениями в бою, за раз переносится один луч; two — умеет сводить два луча
const BASE = { aim: 'battle', react: 1.5, two: true, upgrades: true, economy: true, place: 'mix', kinds: { spark: 4, flame: 4, frost: 2 }, blunder: 0, prisms: 1, split: false };
export const BOTS = {
  разумный: {},
  медленный: { react: 4 },
  ленивый: { react: 9 },
  наугад: { random: true },
  без_боя: { aim: 'calm' },
  без_рук: { aim: 'none' },
  один_луч: { two: false },
  всегда_два: { pair: true },
  новичок: { react: 5, blunder: 0.4, novice: true },
  по_подсказкам: { hinted: true },
  без_улучшений: { upgrades: false, economy: false },
  только_искра: { kinds: { spark: 1 } },
  только_пламя: { kinds: { flame: 1 } },
  только_стужа: { kinds: { frost: 1 } },
  без_искры: { kinds: { flame: 7, frost: 3 } },
  без_пламени: { kinds: { spark: 7, frost: 3 } },
  без_стужи: { kinds: { spark: 1, flame: 1 } },
  только_поле: { place: 'field' },
  только_холмы: { place: 'hill' },
  без_призм: { prisms: 0 },
  раздача: { prisms: 2, split: true },
  без_боя_раздача: { aim: 'calm', prisms: 2, split: true },
  без_боя_без_призм: { aim: 'calm', prisms: 0 },
};

export function makeBot(M, sim, opt, seed) {
  // делает только то, что советует игра (src/sim/hint.ts), по одному действию в две секунды
  if (opt.hinted) {
    let clock = 0;
    return () => {
      if ((clock += M.STEP) < 2) return;
      clock = 0;
      const h = M.hint(sim);
      if (h?.command) sim.act(h.command);
      else if (sim.state.phase === 'calm') sim.act({ do: 'wave' });
    };
  }

  const o = { ...BASE, ...opt },
    { level, state: s } = sim,
    S = level.size,
    R = rnd(seed * 31 + 7),
    c = level.castle,
    F = new M.Field(level);
  F.build([]);
  // клетки дорог от каждого входа: ближе к замку — важнее
  const routes = level.gates.map(g => {
      const out = [];
      for (let k = g.cell.z * S + g.cell.x; k >= 0; k = F.next[k]) out.push({ x: (k % S) + 0.5, z: ((k / S) | 0) + 0.5 });
      return out;
    }),
    hillAt = q => level.layers.height[q.z * S + q.x],
    cover = (cell, range, g) => routes[g].reduce((a, p) => a + (Math.hypot(p.x - cell.x - 0.5, p.z - cell.z - 0.5) <= range ? 1 : 0), 0),
    slots = level.hills.flatMap(h => h.slots),
    sight = new M.Sight(level),
    lift = h => M.lift(level, h),
    field = [], masts = [];
  // в поле — у дорог, но не на них, в 5–9 клетках от замка
  for (const r of routes)
    for (const p of r) {
      const d = Math.hypot(p.x - c.x - 0.5, p.z - c.z - 0.5);
      if (d < 5 || d > 10) continue;
      for (const [a, b] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) {
        const q = { x: Math.floor(p.x + a), z: Math.floor(p.z + b) };
        if (level.layers.build[q.z * S + q.x] === 1 && level.layers.moveCost[q.z * S + q.x] !== 2 && !field.some(f => f.x === q.x && f.z === q.z)) field.push(q);
      }
    }
  // места призм: на свету, не на дороге, 4–9 клеток от замка
  if (o.prisms) for (let z = 3; z < S - 3; z++) for (let x = 3; x < S - 3; x++) {
    const d = Math.hypot(x - c.x, z - c.z);
    if (d > 4.5 && d < 14 && level.layers.build[z * S + x] && (x + z) % 2 === 0 && sight.clear(c, { x, z }) && !routes.some(r => r.some(p => Math.hypot(p.x - x - 0.5, p.z - z - 0.5) < 2.2))) masts.push({ x, z });
  }
  const dark = slots.filter(q => !sight.clear(c, q)), dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const taken = q => [...s.towers, ...s.relays].some(t => t.cell.x === q.x && t.cell.z === q.z),
    rangeOf = t => M.reach(t.kind, t.level, lift(hillAt(t.cell))),
    heatAhead = t => s.next.groups.reduce((a, g) => a + (cover(t.cell, rangeOf(t), g.gate) * g.count * M.FOE[g.kind].hp * g.power) / 100, 0);

  function kindNow() {
    const total = Object.values(o.kinds).reduce((a, b) => a + b, 0);
    let best = null, low = Infinity;
    for (const [k, w] of Object.entries(o.kinds)) {
      const have = s.towers.filter(t => t.kind === k).length, d = (have + (k === 'frost' ? 0.9 : 0.5)) / (w / total);
      if (d < low) { low = d; best = k; }
    }
    return best;
  }
  function placeNow(kind) {
    const pool = (o.place === 'field' ? field : o.place === 'hill' ? slots : [...slots, ...field]).filter(q => !taken(q) && sim.route(q));
    if (!pool.length) return null;
    // сторона, которую прикрываем хуже всех, важнее
    const strength = routes.map((_, g) => 1 + s.towers.reduce((a, t) => a + cover(t.cell, rangeOf(t), g) * t.level, 0));
    let best = null, top = -1;
    for (const q of pool) {
      const h = hillAt(q), far = dist(q, c),
        v = routes.reduce((a, _, g) => a + cover(q, M.reach(kind, 1, lift(h)), g) / strength[g], 0) * (h ? 1 : 0.55) * (o.zone === 'near' ? (far < 9.5 ? 3 : 1) : o.zone === 'far' ? (far > 11 ? 3 : 1) : 1) * (o.blunder ? 1 + R() * 2 : 1);
      if (v > top) { top = v; best = q; }
    }
    return top > 0 ? best : null;
  }
  /** Лучшее место призмы: осветить закрытые места или кормить трёх соседей. */
  function mastNow() {
    let best = null, top = 0;
    const lonely = dark.filter(q => !taken(q) && !sim.route(q)),
      fed = new Set(s.relays.flatMap(r => sight.feeds(r.cell, s.towers)));
    for (const q of masts) {
      if (taken(q)) continue;
      const lights = lonely.filter(d => dist(d, q) <= sim.relay.reach && sight.clear(q, d)).length,
        feeds = sight.feeds(q, s.towers).filter(id => !fed.has(id)).length,
        v = lights * 1.2 + (feeds >= 3 ? 1.5 : 0);
      if (v > top) { top = v; best = q; }
    }
    return top > 1 ? { cell: best, v: top } : null;
  }
  function shop() {
    for (let guard = 0; guard < 40; guard++) {
      const wants = [], n = s.towers.length, beams = s.crystals.length;
      for (const t of s.towers) if (!t.hill && t.hp < t.maxHp * 0.6 && s.phase === 'calm') wants.push([0, { do: 'repair', tower: t.id }]);
      const kind = kindNow(), cell = n < 26 ? placeNow(kind) : null, build = cell && { do: 'build', kind, cell };
      if (n < 4) { if (build) wants.push([0, build]); }
      else {
        if (build) wants.push([sim.price(build) * (n < beams * 1.6 ? 0.6 : n < beams * 2.4 ? 1.1 : 2.2), build]);
        if (s.relays.length < o.prisms && n >= (o.mastAt ?? 0)) {
          const m = mastNow();
          if (m) wants.push([sim.price({ do: 'relay' }) * (3.2 / m.v), { do: 'relay', cell: m.cell }]);
        }
        if (o.economy) {
          const need = beams * sim.beam;
          wants.push([sim.price({ do: 'source' }) * (s.source.rate < need * 0.85 ? 0.45 : s.source.rate < need * 1.05 ? 1 : 3), { do: 'source' }]);
          if (beams < 8) wants.push([sim.price({ do: 'crystal' }) * (n > beams * 1.4 ? 0.5 : 1), { do: 'crystal' }]);
        }
        if (o.upgrades) for (const t of s.towers) {
          const w = t.kind === 'frost' ? 1.6 : 1, forge = t.level > 2 ? 1.7 : 1;
          wants.push([(sim.price({ do: 'upgrade', tower: t.id }) * w * forge) / (0.6 + Math.min(1, routes.reduce((a, _, g) => a + cover(t.cell, rangeOf(t), g), 0) / 10)), { do: 'upgrade', tower: t.id }]);
        }
      }
      if (!wants.length) return;
      if (o.novice) for (const w of wants) w[0] *= 0.4 + R() * 2.2;
      wants.sort((a, b) => a[0] - b[0]);
      const r = sim.act(wants[0][1]);
      if (!r.ok) return; // копим на лучшее
      if (o.novice && R() < 0.2) return;
    }
  }
  /** Сколько лучей кому: сначала по одному самым нужным, потом вторые. */
  function wish(heat) {
    const want = new Map(), order = s.towers.map(t => [heat(t), t]).filter(q => q[0] > 0).sort((a, b) => b[0] - a[0]);
    let left = s.crystals.length;
    if (o.pair) for (const [, t] of order) { if (left < 2) break; want.set(t.id, 2); left -= 2; }
    else {
      for (const [, t] of order) if (left > 0) { want.set(t.id, 1); left--; }
      if (o.two) for (const [, t] of order) if (left > 0) { want.set(t.id, (want.get(t.id) ?? 0) + 1); left--; }
    }
    return { want, order };
  }
  /** С призмами: каждый следующий луч туда, где от него больше пользы. */
  function share(heat) {
    const want = new Map(), hot = s.towers.map(t => ({ id: t.id, h: heat(t) ** 0.5, got: 0, need: M.drain(t.kind, t.level) })).filter(q => q.h > 0),
      hubs = s.relays.map(r => ({ id: r.id, to: sight.feeds(r.cell, s.towers).map(id => hot.find(q => q.id === id)).filter(Boolean) })).filter(q => q.to.length);
    // источник не бездонный: луч на призму берёт вдвое больше
    let left = s.source.rate + s.store.mana / 10;
    for (let k = s.crystals.length; k > 0; k--) {
      let best = null, top = 0;
      const gain = (q, m) => q.h * Math.min(1, Math.max(0, q.need - q.got) / q.need, m / q.need);
      const one = Math.max(0.4, Math.min(sim.beam, left)), two = Math.max(0.4, Math.min(sim.beam * sim.relay.draw, left));
      for (const q of hot) {
        const v = gain(q, one) + (o.two && q.got >= q.need * 0.9 ? q.h * 0.15 : 0);
        if (v > top) { top = v; best = { id: q.id, on: () => { q.got += sim.beam; left -= one; } }; }
      }
      for (const r of hubs) {
        const m = (two * (1 - sim.relay.loss)) / r.to.length, v = r.to.reduce((a, q) => a + gain(q, m), 0);
        if (v > top) { top = v; best = { id: r.id, on: () => { r.to.forEach(q => (q.got += m)); left -= two; } }; }
      }
      if (!best) break;
      best.on();
      want.set(best.id, (want.get(best.id) ?? 0) + 1);
    }
    return { want };
  }
  function redirect(heat, moves) {
    if (o.blunder && R() < o.blunder) return;
    if (o.random) {
      const k = s.crystals[Math.floor(R() * s.crystals.length)], t = s.towers[Math.floor(R() * s.towers.length)];
      if (k && t) sim.act({ do: 'aim', crystal: k.id, tower: t.id });
      return;
    }
    const { want } = s.relays.length && o.split !== false ? share(heat) : wish(heat);
    for (; moves > 0; moves--) {
      const has = id => s.crystals.filter(k => k.tower === id).length;
      let need = null;
      for (const [id, n] of want) if (has(id) < n && sim.can({ do: 'aim', crystal: 0, tower: id }).why !== CLOSED) { need = id; break; }
      if (need === null) return;
      const spare = s.crystals.find(k => k.tower === null) ?? s.crystals.find(k => has(k.tower) > (want.get(k.tower) ?? 0));
      if (!spare) return;
      sim.act({ do: 'aim', crystal: spare.id, tower: need });
    }
  }
  // что видно на экране: враги у башни и на подходе
  const hot = t => {
    const r = rangeOf(t), x = t.cell.x + 0.5, z = t.cell.z + 0.5;
    let v = 0, armor = 0;
    for (const e of s.enemies) {
      const d = Math.hypot(e.x - x, e.z - z);
      if (d > r + 1.2) continue;
      const w = (d <= r ? 1 : 0.5) * Math.sqrt(e.hp);
      v += w;
      if (e.kind === 'armor') armor += w;
    }
    if (!v) return 0;
    const k = t.kind === 'spark' ? 1 - (0.6 * armor) / v : t.kind === 'frost' ? 0.7 : 1;
    return Math.min(v, 60) * k * M.damageK(t.level) * (1.25 - (0.25 * t.mana) / t.maxMana);
  };
  let clock = 0, shopped = -1;
  return function think() {
    clock += M.STEP;
    if (s.phase === 'calm') {
      if (shopped !== s.wave) {
        shopped = s.wave;
        shop();
        if (o.aim !== 'none') redirect(heatAhead, 20);
        if (s.calm === null) sim.act({ do: 'wave' });
      }
      return;
    }
    if (clock < o.react) return;
    clock = 0;
    if (s.phase === 'wave' && o.aim === 'battle') redirect(hot, 1);
    if (s.phase === "wave" && !o.novice && !o.frozen) shop();
  };
}
export function rnd(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const CLOSED = 'Луч закрыт утёсом. Поставьте призму, она обведёт луч';
/** Одна партия до падения замка или до волны cap. */
export function play(M, name, seed, { cap = 60, rep = 0, opt = BOTS[name], level = M.makeLevel(seed) } = {}) {
  const sim = M.createSim(level), s = sim.state;
  s.rng = (s.rng + rep * 7919) >>> 0; // другой ход той же карты
  const think = makeBot(M, sim, opt, seed + rep * 1009), log = [];
  let hungry = 0, fight = 0, boosted = 0;
  while (s.phase !== 'over' && s.wave <= cap && s.time < 7200) {
    think();
    for (const e of sim.step()) if (e.e === 'calm') log.push([s.wave, Math.round(s.castle.hp), s.towers.length, s.crystals.length, s.source.level, +(s.towers.reduce((a, t) => a + t.level, 0) / (s.towers.length || 1)).toFixed(1), s.points, Math.round(e.report.seconds)]);
    if (s.phase === 'wave' && s.tick % 15 === 0) for (const t of s.towers) if (t.hungry || t.reload > 0) { fight++; hungry += +t.hungry; boosted += +(t.boost > 0.4); }
  }
  return { name, seed, rep, p: opt?.prisms, wave: s.wave, prisms: s.stats.relays, time: s.time, aims: s.stats.aims, score: s.score, built: s.stats.built, lost: s.stats.lost, hungry: hungry / (fight || 1), boosted: boosted / (fight || 1), over: s.phase === 'over', log, end: M.epilogue(s, level) };
}
/** Волна-спор: разумный бот играет до волны n, дальше она разыгрывается дважды — с переброской лучей и без неё. */
export function probe(M, seed, cap = 40) {
  const sim = M.createSim(M.makeLevel(seed)), s = sim.state, think = makeBot(M, sim, BOTS.разумный, seed);
  const out = { seed, waves: 0, close: [], saved: [], spread: [], join: [] };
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
    const yes = run('battle'), no = run('calm');
    if (no.over && !yes.over) out.saved.push(yes.w);
    // свести или развести: чем кончится та же волна, если всегда по одному или всегда парами
    const one = run('battle', { two: false }), pair = run('battle', { pair: true });
    if (one.hp - pair.hp > 15) out.spread.push(yes.w);
    else if (pair.hp - one.hp > 15) out.join.push(yes.w);
    out.close.push([yes.w, Math.ceil(yes.hp), Math.ceil(no.hp)]);
  }
  return out;
}

if (!isMainThread && workerData?.bots) {
  const M = await import(workerData.file);
  parentPort.on('message', j => parentPort.postMessage(j.probe ? probe(M, j.seed) : play(M, j.name, j.seed, j)));
}
export async function pool(jobs, threads = Math.max(1, Math.min(12, os.cpus().length - 4))) {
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
    n = +(a.games ?? 18), names = a.only ? a.only.split(',') : Object.keys(BOTS), t0 = performance.now();
  if (a.probe) {
    const r = await pool(Array.from({ length: n }, (_, i) => ({ probe: 1, seed: i + 1 })), a.threads && +a.threads);
    for (const q of r.sort((x, y) => x.seed - y.seed)) console.log(`карта ${q.seed}: дошёл до ${q.waves}; только с переброской отбиты: ${q.saved.join(', ') || '—'}; врозь лучше ${q.spread.length}, парами ${q.join.length}; конец [волна, замок с ней, без неё] ${JSON.stringify(q.close.slice(-4))}`);
    const sum = f => r.reduce((a, q) => a + f(q), 0), all = sum(q => q.waves);
    console.log('волны      розыгрышей  отбито с переброской  без неё  только с ней  только без неё');
    for (const [lo, hi] of [[1, 5], [6, 10], [11, 15], [16, 20], [21, 40], [1, 40]]) {
      const c = r.flatMap(q => q.close).filter(q => q[0] >= lo && q[0] <= hi), pc = f => ((100 * c.filter(f).length) / (c.length || 1)).toFixed(0) + '%';
      console.log(`${lo}–${hi}`.padEnd(11), String(c.length).padStart(8), pc(q => q[1] > 0).padStart(16), pc(q => q[2] > 0).padStart(14), pc(q => q[1] > 0 && !(q[2] > 0)).padStart(11), pc(q => !(q[1] > 0) && q[2] > 0).padStart(13));
    }
    console.log(`волн ${all}; спасены переброской ${sum(q => q.saved.length)}; выгоднее по одному лучу ${sum(q => q.spread.length)}, парами ${sum(q => q.join.length)}, всё равно ${all - sum(q => q.spread.length + q.join.length)}`);
    console.log(`${((performance.now() - t0) / 1000).toFixed(0)} с`);
  } else {
    const jobs = [];
    for (let i = 0; i < n; i++) for (const name of names) jobs.push({ name, seed: i + 1 });
    const r = await pool(jobs, a.threads && +a.threads), med = {};
    console.log('бот               волна: медиана (10%–90%)  минут  лучей/волну  голодны  усилены  построено  потеряно');
    for (const name of names) {
      const g = r.filter(q => q.name === name), w = g.map(q => q.wave), avg = f => g.reduce((s, q) => s + f(q), 0) / g.length;
      med[name] = mid(w);
      console.log(name.padEnd(18), String(mid(w)).padStart(4), `(${mid(w, 0.1)}–${mid(w, 0.9)})`.padEnd(12), 'ср.', avg(q => q.wave).toFixed(1).padStart(5), 'худшая', String(Math.min(...w)).padStart(2), avg(q => q.time / 60).toFixed(1).padStart(8), avg(q => q.aims / q.wave).toFixed(1).padStart(8), (100 * avg(q => q.hungry)).toFixed(0).padStart(9) + '%', (100 * avg(q => q.boosted)).toFixed(0).padStart(7) + '%', avg(q => q.built).toFixed(1).padStart(8), avg(q => q.lost).toFixed(1).padStart(8), g.some(q => !q.over) ? 'НЕ ПАЛ' : '');
      if (a.waves) for (const l of g[0].log) console.log('   волна, замок, башен, кристаллов, источник, ср. уровень, очки, секунд', JSON.stringify(l));
    }
    console.log(`${r.length} партий, ${((performance.now() - t0) / 1000).toFixed(0)} с`);
    if (a.check) {
      const M = med, goals = [
        ['разумный 20–30', M.разумный >= 20 && M.разумный <= 30],
        ['новичок 8–12', M.новичок >= 8 && M.новичок <= 12],
        ['без улучшений — от 6-й волны до половины пути разумного', M.без_улучшений >= 6 && M.без_улучшений <= M.разумный / 2],
        ['переброска в бою ≥ +3', M.разумный - M.без_боя >= 3],
        ['один вид слабее смеси', Math.max(M.только_искра, M.только_пламя, M.только_стужа) < M.разумный],
        ['поле слабее холмов', M.только_поле < M.только_холмы],
        ['никто не вечен', r.every(q => q.over)],
      ];
      for (const [g, ok] of goals) console.log(ok ? '✓' : '✗', g);
      if (goals.some(g => !g[1])) process.exitCode = 1;
    }
  }
}
