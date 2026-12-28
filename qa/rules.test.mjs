// Правила: карты, случайные партии, повторяемость, сохранение посреди волны, пути врагов, тексты. node --test qa/rules.test.mjs
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { rules, rnd, play, probe } from './bots.mjs';
const file = await rules(`gd-test-${process.pid}`),
  M = await import(pathToFileURL(file).href),
  KINDS = ['spark', 'flame', 'frost'];
after(() => rmSync(file, { force: true }));

test('карты: 600 зёрен проходят проверку, запасная тоже', () => {
  let spare = 0;
  for (let seed = 0; seed < 600; seed++) {
    const l = M.makeLevel(seed);
    assert.deepEqual(M.faults(l), [], `зерно ${seed}`);
    assert.equal(l.seed, seed);
    spare += +l.fallback;
  }
  assert.ok(spare < 6, `запасных ${spare}`);
  assert.deepEqual(M.faults(M.spare(1)), []);
  assert.deepEqual(M.makeLevel(5), M.makeLevel(5));
});

/** Игрок без мыслей: любые команды с любыми, в том числе негодными, числами. */
function mess(sim, R) {
  const s = sim.state, pick = a => a[Math.floor(R() * a.length)], tower = pick(s.towers)?.id ?? 999,
    slots = sim.level.hills.flatMap(h => h.slots),
    cell = R() < 0.5 ? pick(slots) : { x: Math.floor(R() * 52) - 2, z: Math.floor(R() * 52) - 2 };
  return pick([
    { do: 'build', kind: pick(KINDS), cell }, { do: 'build', kind: pick(KINDS), cell }, { do: 'aim', crystal: Math.floor(R() * 9), tower: R() < 0.1 ? null : tower },
    { do: 'upgrade', tower }, { do: 'repair', tower }, { do: 'source' }, { do: 'crystal' }, { do: 'wave' }, R() < 0.2 ? { do: 'sell', tower } : { do: 'aim', crystal: 0, tower },
  ]);
}
function sane(s, S) {
  const ids = new Set(s.towers.map(t => t.id));
  for (const c of s.crystals) assert.ok(c.tower === null || ids.has(c.tower), 'луч в никуда');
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
    const e = M.epilogue(s);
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
  const sim = M.createSim(M.makeLevel(3)), s = sim.state, slots = sim.level.hills.flatMap(h => h.slots);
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
test('подсказок хватает, чтобы продержаться', () => {
  const w = Array.from({ length: 20 }, (_, i) => play(M, 'по_подсказкам', i + 1).wave).sort((a, b) => a - b);
  assert.ok(w[10] >= 8, `медиана ${w[10]}`);
});
test('обучение: каждый шаг наступает и выполняется', () => {
  const sim = M.createSim(M.makeLevel(6)), s = sim.state, seen = [];
  s.castle.hp = s.castle.maxHp = 1e6;
  const now = () => M.LESSONS.find(l => !seen.includes(l.id) && l.ready(s) && !l.done(s));
  for (let k = 0; k < 60000 && s.phase !== 'over' && seen.length < 6; k++) {
    const l = now();
    if (l) {
      if (l.point === 'slot') sim.act({ do: 'build', kind: KINDS[s.towers.length % 3], cell: M.bestSlot(sim) });
      if (l.point === 'wave') sim.act({ do: 'wave' });
      if (l.point === 'tower') sim.act({ do: 'aim', crystal: s.crystals.find(c => c.tower !== s.towers[0].id).id, tower: s.towers[0].id });
      if (l.point === 'source') sim.act({ do: 'source' });
      assert.ok(l.done(s), l.id);
      seen.push(l.id);
    }
    // четвёртый кристалл приводит к уроку об источнике
    if (s.wave > 1 && s.crystals.length < 4) (s.points += 500), sim.act({ do: 'crystal' });
    sim.step();
  }
  assert.deepEqual(seen, M.LESSONS.map(l => l.id));
});
test('враги у стены: подсказка строит то, что их достаёт, иначе даёт луч, иначе только показывает место', () => {
  for (let seed = 1; seed <= 25; seed++) {
    const sim = M.createSim(M.makeLevel(seed)), s = sim.state, l = sim.level;
    s.castle.hp = s.castle.maxHp = 1e6;
    s.points = 0;
    sim.act({ do: 'wave' });
    while (s.enemies.filter(e => e.prey === 'castle').length < 4 && s.time < 200) sim.step();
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
