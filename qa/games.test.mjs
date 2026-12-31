// Целые партии: случайные команды, повторяемость, снимок посреди волны, пути врагов. node --test qa/games.test.mjs
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { rules, rnd, play } from './bots.mjs';
const file = await rules(`gd-games-${process.pid}`),
  M = await import(pathToFileURL(file).href),
  KINDS = M.TOWER_KINDS;
after(() => rmSync(file, { force: true }));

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
