// Долина кочующего замка: ровно ли разбросаны места, годится ли карта, можно ли уйти от погони.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { rules } from './bots.mjs';
const file = await rules(`gd-wild-${process.pid}`), M = await import(pathToFileURL(file).href);
after(() => rmSync(file, { force: true }));
test('150 долин: годны, без запасных, пустых мест почти нет', () => {
  const faces = {};
  let spare = 0, empty = 0, rich = 0;
  for (let seed = 1; seed <= 150; seed++) {
    const l = M.makeWild(seed), s = M.spreadOf(l);
    assert.deepEqual(M.wildFaults(l), [], `карта ${seed}`);
    assert.ok(l.mission.roam && l.size === 64);
    spare += +l.fallback; empty += s.empty / 150; rich += s.rich / 150;
    const f = M.traits(l).face; faces[f] = (faces[f] ?? 0) + 1;
  }
  assert.ok(spare <= 1, `запасных ${spare}`);
  assert.ok(empty < 0.03 && rich > 0.6, `пусто ${empty}, кучек ${rich}`);
  assert.equal(Object.keys(faces).length, 5, JSON.stringify(faces));
});
test('одно зерно — одна долина, лицо то же, что у карты обороны', () => {
  assert.deepEqual(M.makeWild(5), M.makeWild(5));
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) if (!M.makeWild(seed).fallback && !M.makeLevel(seed).fallback) assert.equal(M.traits(M.makeWild(seed)).face, M.traits(M.makeLevel(seed)).face);
});
test('от пехоты замок уходит, крылатый догоняет улетающий замок много позже', () => {
  const chase = (kind, flee) => {
    const flat = M.makeWild(2), sim = M.createSim({ ...flat, layers: { ...flat.layers, height: new Uint8Array(4096), ground: new Uint8Array(4096), moveCost: new Uint8Array(4096).fill(3) }, hills: [] }), s = sim.state;
    s.points = 9000;
    sim.act({ do: 'rise' });
    for (let i = 0; i < 150; i++) sim.step();
    sim.act({ do: 'wave' });
    while (!s.enemies.length) sim.step();
    const r = s.roam, e = s.enemies[0], g = sim.level.layers, free = z => Array.from({ length: 56 }, (_, x) => x + 4).every(x => g.moveCost[z * 64 + x] < 4 && g.height[z * 64 + x] === 0), z = [...Array(50).keys()].map(q => q + 7).filter(free)[0] + 0.5;
    assert.ok(z > 0, 'нет чистой прямой');
    s.queue.length = 0; s.enemies.length = 1;
    Object.assign(r, { x: 14.5, z });
    Object.assign(e, { kind, layer: M.FOE[kind].layer, x: 7.5, z, hp: 1e6, maxHp: 1e6, spear: kind === 'infantry' });
    sim.step();
    if (flee) sim.act({ do: 'fly', to: { x: 56.5, z } });
    for (let t = 0; t < 35 * 30; t++) { sim.step(); if (e.prey === 'castle') return t / 30; }
    return 35;
  };
  for (const kind of ['infantry', 'flyer']) { const still = chase(kind, false), fled = chase(kind, true); assert.ok(still < 12 && fled > still * 3, `${kind}: стоя ${still}, в полёте ${fled}`); }
});
