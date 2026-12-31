// Правила: карты, случайные партии, повторяемость, сохранение посреди волны, пути врагов, тексты. node --test qa/rules.test.mjs
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { pool, rules, rnd, play, probe } from './bots.mjs';
const file = await rules(`gd-test-${process.pid}`),
  M = await import(pathToFileURL(file).href),
  KINDS = M.TOWER_KINDS;
after(() => rmSync(file, { force: true }));

test('карты: 1000 зёрен подряд годны или честно заменены, все лица встречаются', () => {
  // процессорное время, а не часы: соседние боты не должны ронять тест
  const faces = {}, names = new Set(), t0 = process.cpuUsage();
  let spare = 0;
  for (let seed = 0; seed < 1000; seed++) {
    const l = M.makeLevel(seed);
    assert.deepEqual(M.faults(l), [], `зерно ${seed}`);
    assert.equal(l.seed, seed);
    spare += +l.fallback;
    const f = M.traits(l).face, m = l.mission.modifiers, name = M.mapName(l), notes = M.mapNotes(l);
    faces[f] = (faces[f] ?? 0) + 1;
    names.add(name);
    assert.ok(name.length <= 24 && name.includes(' '), name);
    assert.ok(notes.length >= 1 && notes.length <= 4 && notes.every(n => n.text.length > 8 && n.text.length <= 70), JSON.stringify(notes));
    assert.ok(m.length <= 2 && m.every(k => M.MODIFIERS[k]) && m.filter(k => ['drought', 'storm', 'fog'].includes(k)).length < 2);
    for (let i = 0; i < l.size * l.size; i++) if (l.layers.ground[i] === 2) assert.ok(!l.layers.decor[i] && !l.layers.build[i] && !l.layers.height[i]);
  }
  assert.ok(spare < 10, `запасных ${spare}`);
  for (const f of ['open', 'river', 'lakes', 'swamp', 'crags']) assert.ok(faces[f] > 100, `${f} ${faces[f]}`);
  assert.ok(names.size > 300, `имён ${names.size}`);
  const { user, system } = process.cpuUsage(t0);
  assert.ok((user + system) / 1e6 < 60, `в среднем до 60 мс вместе с проверкой, вышло ${((user + system) / 1e6).toFixed(0)}`);
  assert.deepEqual(M.faults(M.spare(1)), []);
  assert.deepEqual(M.makeLevel(5), M.makeLevel(5));
});
test('у каждой земли свои гости, но новые враги есть везде, и карточка называет частого', () => {
  const said = {};
  for (let seed = 1; seed <= 120; seed++) {
    const l = M.makeLevel(seed), w = l.mission.enemyWeights, often = ['flyer', 'digger', 'leech'].find(k => w[k] >= 2);
    for (const k of M.ENEMY_KINDS) assert.ok(w[k] >= 0.25, `${k} на карте ${seed}`);
    const note = M.mapNotes(l).find(n => /зачастят/.test(n.text));
    assert.ok(note && note.text.length < 70 && { flyer: /летуны/, digger: /землекопы/, leech: /пожиратели/ }[often].test(note.text));
    said[often] = 1;
  }
  assert.equal(Object.keys(said).length, 3);
  // первая встреча с каждым — в свою волну и заранее объявлена, какая бы ни была земля
  for (const seed of [2, 5, 8, 11, 14, 17]) {
    const sim = M.createSim(M.makeLevel(seed)), s = sim.state;
    for (const [k, n] of Object.entries(M.SINCE)) if (n > 5) { s.wave = n - 1; assert.ok(M.planWave(s, sim.level).groups.some(g => g.kind === k), `${k} на волне ${n}, карта ${seed}`); }
  }
});
test('учебная карта: ровная, без условий, четыре входа', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const l = M.makeLevel(seed, true), t = M.traits(l);
    assert.deepEqual(M.faults(l), []);
    assert.ok(l.mission.lesson && !l.mission.modifiers.length && !t.crags && !t.water && !t.swamp && l.gates.length === 4);
  }
});

/** Карта с тенью и партия на ней. */
function shady(seed = 1) {
  for (; ; seed++) {
    const l = M.makeLevel(seed), sh = M.shade(l);
    if (sh.dark.length > 1 && sh.masts.length) return { l, sh, sim: M.createSim(l) };
  }
}
test('призму советуют на темя, где есть кого кормить, а внизу — только ради площадки с видом на дорогу', () => {
  let peaks = 0, low = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const l = M.makeLevel(seed), sh = M.shade(l), sim = M.createSim(l), m = M.bestMast(sim);
    if (m) { low++; assert.ok(!m.feeds && sh.masts.find(q => q.cell === m.cell).lights.some(i => sh.sees[i]), 'внизу'); }
    if (!l.hills.some(h => h.crest)) continue;
    sim.state.points = 1e5;
    for (let k = 0; k < 8; k++) sim.act({ do: 'build', kind: 'spark', cell: M.bestSlot(sim) });
    const top = M.bestMast(sim);
    if (!top?.feeds) continue;
    peaks++;
    const r = sim.act({ do: 'relay', cell: top.cell });
    assert.ok(r.ok, r.why);
    run(sim, 0.1);
    assert.ok(sim.state.relays[0].crest && sim.state.relays[0].feeds.length >= 2, 'кормит хотя бы двоих');
  }
  assert.ok(peaks > 8 && low, `темя ${peaks}, внизу ${low}`);
});
const run = (sim, t) => { const ev = [...sim.drain()]; for (let k = 0; k < t * 30; k++) ev.push(...sim.step()); return ev; };
test('утёс закрывает луч, призма обводит, поломка гасит', () => {
  for (const from of [1, 20, 40]) {
    const { sim, sh } = shady(from), s = sim.state;
    s.points = 1000;
    const mast = M.bestMast(sim), cell = sh.dark.find(q => sim.relayAt(mast.cell).lights && (() => { const t = M.createSim(sim.level); t.state.points = 1e3; t.act({ do: 'relay', cell: mast.cell }); return t.route(q); })());
    assert.equal(sim.route(cell), null);
    const id = sim.act({ do: 'build', kind: 'spark', cell }).id;
    assert.ok(s.crystals.every(c => c.tower === null), 'в тень луч сам не идёт');
    assert.equal(sim.can({ do: 'aim', crystal: 0, tower: id }).ok, false);
    assert.equal(M.hint(sim).why, 'dark');
    assert.deepEqual(M.hint(sim).command?.do, 'relay');
    assert.ok(sim.act(M.hint(sim).command).ok);
    const c = s.crystals.find(q => q.tower === id);
    assert.equal(c.via.length, 1, 'свободный кристалл пошёл через призму');
    s.towers[0].mana = 0;
    run(sim, 2);
    assert.ok(s.towers[0].mana > 1, 'мана дошла');
    // враг ломает призму
    s.relays[0].hp = 0.01;
    s.relays[0].hill = false;
    const r = s.relays[0].cell;
    M.crowd(s, sim.level, 12);
    s.enemies.length = 1;
    Object.assign(s.enemies[0], { kind: 'infantry', x: r.x + 0.5, z: r.z + 1.4, prey: s.relays[0].id, act: 'hit', reload: 0.01, hp: 1e6, maxHp: 1e6 });
    const ev = run(sim, 0.2);
    assert.ok(ev.some(e => e.e === 'gone' && e.kind === 'relay') && ev.some(e => e.e === 'cut' && e.tower === id));
    assert.ok(s.crystals.every(q => q.tower !== id));
    assert.deepEqual([M.hint(sim).why, M.hint(sim).broken], ['dark', true], 'подсказка объясняет, почему погас луч');
  }
});
test('раздача призмы: три башни, потери 15 %, источник не обмануть', () => {
  const sim = M.createSim(M.makeLevel(3, true)), s = sim.state, c = sim.level.castle;
  s.points = 1e4;
  const spots = [];
  for (let z = c.z - 9; z < c.z + 9; z++) for (let x = c.x + 5; x < c.x + 12; x += 2) if (sim.level.layers.build[z * 48 + x] === 1 && spots.length < 5) spots.push({ x, z });
  const mast = sim.act({ do: 'relay', cell: spots[0] }).id;
  for (const cell of spots.slice(1)) sim.act({ do: 'build', kind: 'spark', cell });
  for (const k of s.crystals) sim.act({ do: 'aim', crystal: k.id, tower: k.id ? null : mast });
  run(sim, 1);
  for (const t of s.towers) t.mana = 0;
  s.store.mana = 0;
  s.phase = 'wave';
  s.queue = [{ at: 1e9, kind: 'pack', gate: 0, power: 1 }];
  run(sim, 1);
  assert.equal(s.relays[0].feeds.length, 3);
  const got = s.towers.reduce((a, t) => a + t.mana, 0);
  assert.ok(Math.abs(got - 8 * 0.85) < 0.3, `дошло ${got}`);
  assert.ok(Math.abs(s.crystals[0].flow - 8) < 0.5);
});
test('условия карты: туман, гроза, засуха, мокрые враги', () => {
  const l = M.makeLevel(3, true), as = m => ({ ...l, mission: { ...l.mission, modifiers: m } }), info = (m, kind, h) => M.createSim(as(m)).info(kind, 1, h);
  assert.ok(info([], 'spark', 2).range > info([], 'spark', 0).range);
  assert.equal(info(['fog'], 'spark', 3).range, info(['fog'], 'spark', 0).range);
  assert.ok(info(['storm'], 'spark', 0).damage > info([], 'spark', 0).damage);
  assert.ok(info(['storm'], 'flame', 0).damage < info([], 'flame', 0).damage);
  for (let seed = 1; seed < 200; seed++) {
    const q = M.makeLevel(seed), s = M.createSim(q).state, dry = q.mission.modifiers.includes('drought');
    assert.equal(s.source.rate < 10, dry);
    assert.equal(s.points > 300, dry);
  }
});
test('карта и партия первой версии играются дальше', () => {
  const l = M.makeLevel(4, true), old = structuredClone(l), s = M.createSim(l).snapshot();
  old.version = 1;
  delete old.mission;
  for (const h of old.hills) delete h.crag;
  s.v = 1;
  delete s.relays;
  delete s.stats.relays;
  for (const c of s.crystals) delete c.via;
  const L = M.liftLevel(old), sim = M.createSim(L, M.liftState(s));
  sim.act({ do: 'build', kind: 'spark', cell: L.hills[0].slots[0] });
  sim.act({ do: 'wave' });
  run(sim, 40);
  assert.ok(M.mapName(L) && M.mapNotes(L).length && M.epilogue(sim.state, L).title);
  assert.equal(M.liftLevel({ ...l, version: 99 }), null);
});

/** Игрок без мыслей: любые команды с любыми, в том числе негодными, числами. */
function mess(sim, R) {
  const s = sim.state, pick = a => a[Math.floor(R() * a.length)], tower = pick([...s.towers, ...s.relays])?.id ?? 999,
    slots = sim.level.hills.flatMap(h => h.slots),
    cell = R() < 0.5 ? pick(slots) : { x: Math.floor(R() * 52) - 2, z: Math.floor(R() * 52) - 2 };
  return pick([
    { do: 'cast', spell: pick(M.SPELL_KINDS), at: { x: R() * sim.level.size, z: R() * sim.level.size } }, { do: 'relay', cell }, { do: 'build', kind: pick(KINDS), cell }, { do: 'build', kind: pick(KINDS), cell }, { do: 'aim', crystal: Math.floor(R() * 9), tower: R() < 0.1 ? null : tower },
    { do: 'upgrade', tower }, { do: 'repair', tower }, { do: 'source' }, { do: 'crystal' }, { do: 'wave' }, R() < 0.2 ? { do: 'sell', tower } : { do: 'aim', crystal: 0, tower },
  ]);
}
function sane(s, S) {
  const ids = new Set([...s.towers, ...s.relays].map(t => t.id));
  for (const c of s.crystals) assert.ok(c.tower === null || ids.has(c.tower), 'луч в никуда');
  for (const c of s.crystals) assert.ok(c.via.every(id => s.relays.some(r => r.id === id)), 'путь через сломанную призму');
  for (const t of s.towers) assert.ok(t.mana >= -1e-9 && t.mana <= t.maxMana + 1e-6 && t.hp > 0 && t.boost >= 0 && t.boost <= 1, 'башня');
  for (const e of s.enemies) assert.ok(e.x >= 0 && e.z >= 0 && e.x < S && e.z < S && e.hp > 0 && Number.isFinite(e.dir), 'враг');
  assert.ok(s.points >= 0 && s.score >= 0 && s.store.mana >= 0 && s.store.mana <= s.store.max + 1e-6 && s.enemies.length <= 250);
  assert.equal(s.next.n, s.phase === 'calm' ? s.wave + 1 : s.next.n);
  assert.ok(s.next.groups.length && s.next.groups.every(g => g.count > 0 && g.power >= 1));
}
function random(seed, stop = Infinity) {
  const sim = M.createSim(M.makeLevel(seed)), s = sim.state, R = rnd(seed), done = [];
  while (s.phase !== 'over' && s.tick < stop && s.time < 3600) {
    if (s.tick % 20 === 0 || s.calm === null) {
      const c = mess(sim, R), before = s.points, can = sim.can(c), r = sim.act(c);
      assert.equal(can.ok, r.ok);
      if (!r.ok) { assert.ok(r.why.length > 5); assert.equal(s.points, before); }
      done.push([s.tick, c]);
    }
    const ev = sim.step();
    if (s.tick % 50 === 0) sane(s, sim.level.size);
    for (const e of ev) if (e.e === 'aimed') assert.ok(s.crystals[e.crystal]);
  }
  return { sim, done };
}
test('150 случайных партий: без исключений, каждая кончается падением', () => {
  for (let seed = 1; seed <= 150; seed++) {
    const { sim } = random(seed), s = sim.state;
    assert.equal(s.phase, 'over', `зерно ${seed} волна ${s.wave}`);
    const e = M.epilogue(s, sim.level);
    assert.ok(e.title && e.why && e.advice && !/undefined|NaN/.test(JSON.stringify(e)));
    assert.equal(sim.act({ do: 'source' }).ok, false);
  }
});
test('пустая оборона тоже кончается, и не первой волной', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const sim = M.createSim(M.makeLevel(seed));
    sim.act({ do: 'wave' });
    while (sim.state.phase !== 'over' && sim.state.time < 900) sim.step();
    assert.equal(sim.state.phase, 'over');
    assert.ok(sim.state.wave > 1, 'первая волна прощает');
  }
});
test('одно зерно и одни команды — один итог', () => {
  for (const name of ['разумный', 'новичок']) assert.deepEqual(play(M, name, 4), play(M, name, 4));
});
test('снимок посреди волны продолжается так же, как партия', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const { sim } = random(seed, 2500 + seed * 90);
    if (sim.state.phase === 'over') continue;
    sim.drain();
    const twin = M.createSim(sim.level, JSON.parse(JSON.stringify(sim.snapshot())));
    for (let k = 0; k < 1500; k++) assert.equal(JSON.stringify(sim.step()), JSON.stringify(twin.step()), `зерно ${seed} шаг ${k}`);
    assert.deepEqual(sim.snapshot(), twin.snapshot());
  }
});
test('врагов не запереть: замок в кольце башен всё равно падёт', () => {
  for (let seed = 1; seed <= 8; seed++) {
    const sim = M.createSim(M.makeLevel(seed)), s = sim.state, c = sim.level.castle;
    s.points = 1e6;
    for (const r of [4, 5]) for (let z = -r; z <= r; z++) for (let x = -r; x <= r; x++) if (Math.max(Math.abs(x), Math.abs(z)) === r) sim.act({ do: 'build', kind: 'frost', cell: { x: c.x + x, z: c.z + z } });
    for (const t of s.towers) { t.mana = 0; t.kind = 'frost'; }
    s.crystals.forEach(k => (k.tower = null));
    s.source.rate = 0;
    s.store.mana = 0;
    sim.act({ do: 'wave' });
    while (s.phase !== 'over' && s.time < 3000) { sim.step(); for (const t of s.towers) t.mana = 0; }
    assert.equal(s.phase, 'over', `зерно ${seed}`);
    assert.ok(s.stats.lost > 0, 'кольцо пробито');
  }
});
test('луч и деньги: подхват, поворот, продажа, два луча, хранилище', () => {
  const sim = M.createSim(M.makeLevel(3, true)), s = sim.state, slots = sim.level.hills.flatMap(h => h.slots);
  s.points = 1000;
  const a = sim.act({ do: 'build', kind: 'spark', cell: slots[0] }).id, b = sim.act({ do: 'build', kind: 'flame', cell: slots[1] }).id;
  assert.deepEqual(s.crystals.map(c => c.tower), [a, b, null]);
  sim.act({ do: 'aim', crystal: 2, tower: a });
  for (let k = 0; k < 60; k++) sim.step();
  assert.ok(s.towers[0].boost > 0.5, 'два луча усиливают');
  assert.equal(s.towers[1].boost, 0);
  const back = sim.price({ do: 'sell', tower: a }), had = s.points;
  sim.act({ do: 'sell', tower: a });
  assert.equal(s.points, had + back);
  assert.equal(back, Math.round(60 * 0.7));
  assert.ok(s.crystals.every(c => c.tower === null || c.tower === b));
  for (let k = 0; k < 900; k++) sim.step();
  assert.equal(s.store.mana, s.store.max);
  s.castle.hp = 50;
  for (let k = 0; k < 90; k++) sim.step();
  assert.ok(s.castle.hp > 50, 'лишняя мана чинит стены');
  assert.equal(sim.state.time > 0 && s.phase, 'calm', 'первое затишье без срока');
});
test('переброска лучей спасает волны, проигранные без неё', () => {
  const r = [1, 2, 3].map(seed => probe(M, seed));
  for (const q of r) assert.ok(q.saved.length >= 2, `карта ${q.seed}: ${q.saved}`);
});
test('подсказок хватает, чтобы продержаться: на любой карте', async () => {
  const jobs = Array.from({ length: 60 }, (_, i) => ({ name: 'по_подсказкам', seed: i + 1 })), w = (await pool(jobs)).map(q => q.wave).sort((a, b) => a - b);
  assert.ok(w[30] >= 15, `медиана ${w[30]}`);
  assert.ok(w[4] >= 8, `слабые ${w.slice(0, 8)}`);
});
test('подсказки выполнимы и не зовут в тень', () => {
  for (let seed = 1; seed <= 25; seed++) {
    const sim = M.createSim(M.makeLevel(seed)), s = sim.state;
    for (let k = 0; k < 9000 && s.phase !== 'over'; k++) {
      sim.step();
      if (k % 45) continue;
      const h = M.hint(sim), c = h?.command;
      if (c) {
        assert.ok(sim.can(c).ok, `${h.why} ${JSON.stringify(c)} ${sim.can(c).why}`);
        if (c.do === 'build') assert.ok(sim.route(c.cell), 'место в тени');
        sim.act(c);
      } else if (s.phase === 'calm') sim.act({ do: 'wave' });
    }
  }
});
test('обучение: каждый шаг наступает и выполняется за три волны, без подарков', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const level = M.makeLevel(seed, true), sim = M.createSim(level), s = sim.state, seen = [];
    const now = () => M.LESSONS.find(l => !seen.includes(l.id) && l.ready(s, level) && !l.done(s, level));
    for (let k = 0; k < 9000 && s.phase !== 'over' && s.wave < 4; k++) {
      const l = now();
      if (l) {
        if (l.point === 'slot') sim.act({ do: 'build', kind: M.bestKind(sim), cell: M.bestSlot(sim) });
        if (l.point === 'wave') sim.act({ do: 'wave' });
        if (l.point === 'tower') sim.act({ do: 'aim', crystal: s.crystals.find(c => c.tower !== s.towers[0].id).id, tower: s.towers[0].id });
        if (l.point === 'source') sim.act({ do: 'source' });
        assert.ok(l.done(s, level), l.id);
        seen.push(l.id);
        if (l.id === 'beam') assert.equal(s.wave, 2, 'луч — вторая волна');
        if (l.id === 'source') assert.ok(s.wave <= 3, 'источник — к третьей волне');
      }
      sim.step();
    }
    assert.deepEqual(seen, ['build', 'three', 'last', 'wave', 'beam', 'source'], `зерно ${seed}`);
  }
});
test('урок призмы приходит, только когда её есть куда поставить', () => {
  const l = M.LESSONS.find(q => q.id === 'prism');
  let came = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const level = M.makeLevel(seed), sim = M.createSim(level), s = sim.state;
    s.wave = 2;
    s.points = 1e4;
    for (let k = 0; k < 6; k++) sim.act({ do: 'build', kind: 'spark', cell: M.bestSlot(sim) });
    assert.ok(!M.LESSONS.some(q => q.id !== 'prism' && q.ready(s, level)), 'на обычной карте учебных шагов нет');
    if (!l.ready(s, level)) continue;
    came++;
    const m = M.bestMast(sim);
    assert.ok(m?.feeds >= 2, `зерно ${seed}: урок зовёт на темя, а совет — нет`);
    assert.ok(sim.act({ do: 'relay', cell: m.cell }).ok && l.done(s, level));
  }
  assert.ok(came > 8, `пришёл на ${came} картах`);
  assert.ok(!l.ready(M.createSim(M.makeLevel(1, true)).state, M.makeLevel(1, true)));
});
test('урок заклинания: приходит в бою, и подсказка тут же даёт, что и куда колдовать', () => {
  const l = M.LESSONS.find(q => q.id === 'spell');
  let came = 0;
  for (let seed = 1; seed <= 16; seed++) {
    const sim = M.createSim(M.makeLevel(seed)), s = sim.state;
    for (let k = 0; s.phase !== 'over' && s.wave < 9; k++) {
      sim.step();
      if (k % 30) continue;
      const h = M.hint(sim);
      if (l.ready(s, sim.level) && !l.done(s)) {
        assert.equal(h?.why, 'cast', `зерно ${seed} волна ${s.wave}`);
        assert.ok(sim.act(h.command).ok && l.done(s));
        came++;
        break;
      }
      if (h?.command && h.command.do !== 'cast') sim.act(h.command);
      else if (s.phase === 'calm') sim.act({ do: 'wave' });
    }
  }
  assert.ok(came >= 12, `пришёл на ${came} картах из 16`);
});
test('итог называет виновника и чем его бить', () => {
  const sim = M.createSim(M.makeLevel(5)), s = sim.state;
  for (let k = 0; k < 5; k++) { s.points = 1000; sim.act({ do: 'build', kind: 'spark', cell: M.bestSlot(sim) }); }
  s.wave = 12;
  s.phase = 'over';
  s.stats.breach.n = 90;
  const words = { digger: [/землекоп/i, /Глубин|Дрожь/], flyer: [/летун/i, /Вихр/], siege: [/осадн/i, /Луч/], armor: [/панцирник/i, /Пламя|Луч/], leech: [/пожирател/i, /луч/], shaman: [/шаман/i, /Метеор/] };
  for (const [kind, [who, what]] of Object.entries(words)) {
    for (const k of M.ENEMY_KINDS) s.stats.harm[k] = k === kind ? 90 : 2;
    const e = M.epilogue(s, sim.level);
    assert.match(e.why, who);
    assert.match(e.advice, what);
    for (const t of [e.why, e.advice, ...e.lines]) assert.ok(!/undefined|NaN/.test(t) && t.length < 190, t);
  }
});
test('враги у стены: подсказка строит то, что их достаёт, иначе даёт луч, иначе только показывает место', () => {
  for (let seed = 1; seed <= 25; seed++) {
    const sim = M.createSim(M.makeLevel(seed)), s = sim.state, l = sim.level;
    s.castle.hp = s.castle.maxHp = 1e6;
    s.points = 0;
    sim.act({ do: 'wave' });
    while (s.enemies.filter(e => e.prey === 'castle').length < 4 && s.time < 200) sim.step();
    s.store.mana = 0; // иначе первым советом было бы заклинание
    const empty = M.hint(sim);
    assert.equal(empty.why, 'wall');
    assert.equal(empty.command, null, 'ни очков, ни башен');
    const near = c => Math.hypot(empty.at.x - c.x - 0.5, empty.at.z - c.z - 0.5), hitters = s.enemies.filter(e => e.prey === 'castle');
    assert.ok(hitters.some(e => Math.hypot(e.x - empty.at.x, e.z - empty.at.z) < 3), 'место среди врагов');
    s.points = 100;
    const b = M.hint(sim);
    assert.equal(b.command?.do, 'build', `зерно ${seed}`);
    assert.ok(near(b.command.cell) <= M.reach(b.command.kind, 1, l.layers.height[b.command.cell.z * l.size + b.command.cell.x]));
    const r = sim.act(b.command);
    assert.ok(r.ok, r.why);
    s.points = 0;
    const c = M.hint(sim);
    assert.deepEqual([c.why, c.command?.do, c.command?.tower], ['wall', 'aim', r.id], 'второй луч ей же');
    assert.ok(sim.act(c.command).ok);
  }
});
test('башня без луча среди врагов: подсказка берёт луч там, где тише, и не отбирает его обратно', () => {
  let came = 0;
  for (let seed = 1; seed <= 25; seed++) {
    const sim = M.createSim(M.makeLevel(seed)), s = sim.state, l = sim.level;
    s.points = 1e4;
    const cells = [...l.layers.build].flatMap((b, i) => (b === 2 ? [{ x: i % l.size, z: Math.floor(i / l.size) }] : [])).filter(c => sim.route(c)), a = cells[0], far = cells.reduce((p, c) => (Math.hypot(c.x - a.x, c.z - a.z) > Math.hypot(p.x - a.x, p.z - a.z) ? c : p));
    const quiet = sim.act({ do: 'build', kind: 'spark', cell: a }).id, busy = sim.act({ do: 'build', kind: 'spark', cell: far }).id;
    for (const c of s.crystals) sim.act({ do: 'aim', crystal: c.id, tower: quiet });
    sim.act({ do: 'wave' });
    while (!s.enemies.length) sim.step();
    s.points = s.store.mana = 0;
    // один враг у тихой башни, остальные у той, что без луча
    const e = s.enemies[0], put = (id, cell) => ({ ...structuredClone(e), id, x: cell.x + 0.5, z: cell.z + 0.5 });
    s.enemies = [put(9001, a), ...[2, 3, 4, 5].map(i => put(9000 + i, far))];
    const h = M.hint(sim);
    if (h?.why === 'cast') continue;
    assert.deepEqual([h?.why, h?.command?.do, h?.command?.tower], ['hungry', 'aim', busy], `зерно ${seed}`);
    assert.ok(sim.act(h.command).ok);
    const next = M.hint(sim);
    assert.ok(next?.command?.do !== 'aim' || next.command.tower === busy, 'луч не гоняют туда-сюда');
    came++;
  }
  assert.ok(came >= 20, `проверено карт: ${came}`);
});
