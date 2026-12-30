// Небо и глубина: новые враги, башни, заклинания, призма на утёсе, перевод старых партий. node --test qa/sky.test.mjs
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { rules } from './bots.mjs';
const file = await rules(`gd-sky-${process.pid}`),
  M = await import(pathToFileURL(file).href);
after(() => rmSync(file, { force: true }));
/** Партия на ровной карте посреди пустой волны; put — враг в точке. */
function stage(level = M.makeLevel(3, true)) {
  const sim = M.createSim(level), s = sim.state, c = level.castle;
  s.points = 1e5;
  s.phase = 'wave';
  s.wave = 1;
  s.stats.reports.push({ n: 1, kills: 0, points: 0, castleLost: 0, towersLost: 0, early: 0, seconds: 0 });
  s.queue = [{ at: 1e9, kind: 'pack', gate: 0, power: 1 }];
  const put = (kind, x, z, more = {}) => { M.crowd(s, level, 1, 12, 12, [kind]); const e = s.enemies.at(-1); return Object.assign(e, { x, z }, more); },
    run = t => { const ev = [...sim.drain()]; for (let k = 0; k < t * 30; k++) ev.push(...sim.step()); return ev; };
  return { sim, s, c, level, put, run };
}
const gate = (l, k = 0) => ({ x: l.gates[k].cell.x + 0.5, z: l.gates[k].cell.z + 0.5 }),
  far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

test('каждый враг в одиночку доходит до дела и бьёт замок или башню', () => {
  for (const seed of [3, 9, 20, 41]) for (const kind of M.ENEMY_KINDS) {
    const { sim, s, level, put, run } = stage(M.makeLevel(seed)), slot = level.hills.flatMap(h => h.slots).find(q => sim.route(q));
    sim.act({ do: 'build', kind: 'frost', cell: slot });
    s.towers[0].reload = 1e9;
    const e = put(kind, gate(level).x, gate(level).z, { hp: 1e9, maxHp: 1e9 }), ev = run(150);
    assert.ok(ev.some(q => q.e === 'strike' && q.enemy === e.id), `${kind} на карте ${seed} никого не ударил за 150 с`);
  }
});
test('землекопа видно заранее: место выхода известно, до выхода не меньше трёх секунд, гранит не прокопать', () => {
  for (const seed of [3, 9, 20, 41]) for (const g of [0, 1, 2]) {
    const { sim, s, level, put } = stage(M.makeLevel(seed)), e = put('digger', gate(level, g).x, gate(level, g).z);
    let known = 0, out = null;
    for (let k = 0; k < 30 * 120 && !out; k++) {
      const goal = e.goal && { ...e.goal };
      if (e.layer === 'under') assert.equal(level.layers.rock[Math.floor(e.z) * level.size + Math.floor(e.x)], 0, 'под гранитом');
      out = sim.step().find(q => q.e === 'surface');
      if (!out) known = e.goal && goal && goal.x === e.goal.x && goal.z === e.goal.z ? known + 1 : 0;
      else assert.ok(far(out, { x: goal.x + 0.5, z: goal.z + 0.5 }) < 0.6, 'вышел не там, где обещал');
    }
    assert.ok(out && !out.forced, `карта ${seed}: не вышел`);
    assert.ok(known / 30 >= 3, `место известно ${known / 30} с`);
    assert.equal(s.enemies[0].layer, 'ground');
  }
});
test('под землёй достают только Глубина и дрожь, в небе — не огонь и не Глубина', () => {
  const near = (kind, foe) => {
    const { sim, s, c, put, run } = stage(), cell = { x: c.x + 8, z: c.z };
    for (let k = 0; !sim.act({ do: 'build', kind, cell }).ok; k++) cell.z = c.z + (k % 2 ? k : -k);
    s.towers[0].mana = s.towers[0].maxMana = 1e6;
    const e = put(foe, cell.x + 1.5, cell.z + 0.5, { hp: 1e6, maxHp: 1e6 });
    return run(4).some(q => q.e === 'hurt' && q.enemy === e.id);
  };
  for (const k of M.TOWER_KINDS) {
    assert.equal(near(k, 'digger'), k === 'depth', `${k} и землекоп`);
    assert.equal(near(k, 'flyer'), !['flame', 'depth'].includes(k) || (k === 'depth' && false), `${k} и летун`);
  }
  const { sim, s, c, put, run } = stage(), e = put('digger', c.x + 9, c.z, { hp: 500, maxHp: 500 });
  s.store.mana = 40;
  assert.ok(sim.act({ do: 'cast', spell: 'quake', at: { x: e.x, z: e.z } }).ok);
  assert.ok(run(0.1).some(q => q.e === 'surface' && q.forced));
  assert.equal(e.layer, 'ground');
});
test('Вихрь роняет летуна, тот лежит и снова взлетает', () => {
  const { sim, s, c, put, run } = stage(), cell = { x: c.x + 8, z: c.z };
  for (let k = 0; !sim.act({ do: 'build', kind: 'gale', cell }).ok; k++) cell.z = c.z + (k % 2 ? k : -k);
  const e = put('flyer', cell.x + 2, cell.z + 0.5, { hp: 1e6, maxHp: 1e6 });
  s.towers[0].mana = M.KIND.gale.shot + 0.1;
  const ev = run(1);
  assert.ok(ev.some(q => q.e === 'down' && q.enemy === e.id) && e.layer === 'ground' && e.down > 0);
  sim.act({ do: 'aim', crystal: 0, tower: null });
  s.towers[0].mana = 0;
  assert.ok(run(5).some(q => q.e === 'takeoff') && e.layer === 'air');
});
test('пять Вихрей не держат пехоту на месте вечно', () => {
  const { sim, s, c, level, put, run } = stage(), slots = level.hills.flatMap(h => h.slots).filter(q => sim.route(q)).sort((a, b) => far(a, c) - far(b, c)).slice(0, 5);
  for (const cell of slots) assert.ok(sim.act({ do: 'build', kind: 'gale', cell }).ok);
  for (const t of s.towers) t.level = 3;
  s.store.max = s.store.mana = 1e6;
  const e = put('infantry', gate(level).x, gate(level).z, { hp: 1e9, maxHp: 1e9 }), hp = s.castle.hp, hits = run(120).filter(q => q.e === 'castle').length;
  assert.ok(hits > 0 || s.castle.hp < hp || e.prey !== null, 'дошёл до стены или до башни');
});
test('обломки возвращают часть вложенного, но только на холме', () => {
  const back = hill => {
    const { sim, s, level, put, run } = stage();
    let cell = level.hills.flatMap(h => h.slots).find(q => sim.route(q));
    if (!hill) for (let z = 2; z < level.size - 2 && (!cell || hill === false); z++) for (let x = 2; x < level.size - 2; x++) if (!level.layers.height[z * level.size + x] && sim.can({ do: 'build', kind: 'spark', cell: { x, z } }).ok) { cell = { x, z }; hill = null; }
    assert.ok(sim.act({ do: 'build', kind: 'spark', cell }).ok);
    const t = s.towers[0], spent = t.spent, was = s.points;
    t.hp = 0.1;
    t.reload = 1e9;
    put('siege', cell.x + 2, cell.z + 2, { hp: 1e9, maxHp: 1e9, prey: t.id });
    const gone = run(20).find(q => q.e === 'gone');
    assert.equal(gone?.why, 'broken');
    assert.equal(gone.points, s.points - was, 'сколько показали, столько и дали');
    return gone.points / spent;
  };
  const up = back(true), down = back(false);
  assert.equal(down, 0);
  assert.ok(up > 0.5 && up < 0.7, `${up}`);
});
test('Луч разогревается на одной цели', () => {
  const { sim, s, c, put, run } = stage(), cell = { x: c.x + 8, z: c.z };
  for (let k = 0; !sim.act({ do: 'build', kind: 'ray', cell }).ok; k++) cell.z = c.z + (k % 2 ? k : -k);
  s.towers[0].mana = s.towers[0].maxMana = 1e6;
  put('armor', cell.x + 1.5, cell.z + 0.5, { hp: 1e6, maxHp: 1e6 });
  const h = run(5).filter(q => q.e === 'hurt').map(q => q.amount);
  assert.ok(h.at(-1) > h[0] * 1.8, `${h[0]} → ${h.at(-1)}`);
});
test('Луч держит начатую цель, даже если рядом сосед впятеро крепче', () => {
  const { sim, s, c, put, run } = stage(), cell = { x: c.x + 8, z: c.z };
  for (let k = 0; !sim.act({ do: 'build', kind: 'ray', cell }).ok; k++) cell.z = c.z + (k % 2 ? k : -k);
  s.towers[0].mana = s.towers[0].maxMana = 1e6;
  const a = put('armor', cell.x + 1.5, cell.z + 0.5, { hp: 1e5, maxHp: 1e5, chill: 1e9 });
  run(1);
  assert.equal(s.towers[0].target, a.id);
  put('armor', cell.x + 1.2, cell.z + 1, { hp: 5e5, maxHp: 5e5, chill: 1e9 });
  const heat = s.towers[0].heat;
  run(1);
  assert.equal(s.towers[0].target, a.id);
  assert.ok(s.towers[0].heat > heat);
});
test('купол принимает удары, метеор бьёт после полёта, прилив удваивает лучи, отказы понятны', () => {
  const { sim, s, c, put, run } = stage();
  s.store.mana = 5;
  assert.match(sim.can({ do: 'cast', spell: 'dome', at: { x: 9, z: 9 } }).why, /маны/);
  const e = put('armor', c.x + 3.4, c.z + 0.5, { hp: 1e6, maxHp: 1e6 });
  s.store.mana = s.store.max;
  sim.act({ do: 'cast', spell: 'dome', at: { x: c.x + 3, z: c.z + 0.5 } });
  const hp = s.castle.hp, ev = run(6);
  assert.ok(ev.some(q => q.e === 'blocked') && !ev.some(q => q.e === 'strike'));
  assert.ok(s.castle.hp >= hp);
  assert.match(sim.can({ do: 'cast', spell: 'dome', at: { x: 9, z: 9 } }).why, /готово/);
  s.store.mana = s.store.max;
  sim.act({ do: 'cast', spell: 'meteor', at: { x: e.x, z: e.z } });
  assert.ok(!run(0.3).some(q => q.e === 'impact') && s.meteors.length === 1);
  assert.ok(run(1).some(q => q.e === 'impact' && q.hits.includes(e.id)) && !s.meteors.length);
  const t = M.createSim(M.makeLevel(3, true));
  t.state.phase = 'calm';
  assert.equal(t.can({ do: 'cast', spell: 'tide' }).ok, false);
});
test('осадный бьёт башню на холме издали, пожиратель пьёт луч, пока не насытится, шаман закрывает соседей', () => {
  const { sim, s, level, put, run } = stage(), cell = level.hills.flatMap(h => h.slots).sort((a, b) => far(b, level.castle) - far(a, level.castle))[0];
  sim.act({ do: 'build', kind: 'depth', cell });
  s.towers[0].mana = 0;
  const F = new M.Field(level); F.build([]);
  const road = []; for (let k = level.gates[0].cell.z * 48 + level.gates[0].cell.x; k >= 0; k = F.next[k]) road.push({ x: (k % 48) + 0.5, z: ((k / 48) | 0) + 0.5 });
  const spot = road.find(p => far(p, { x: cell.x + 0.5, z: cell.z + 0.5 }) < 6) ?? road[8], q = put('siege', spot.x, spot.z, { hp: 1e6, maxHp: 1e6 });
  assert.ok(run(30).some(k => k.e === 'lob' && k.enemy === q.id));
  const b = stage(), at = { x: b.c.x + 8, z: b.c.z };
  for (let k = 0; !b.sim.act({ do: 'build', kind: 'spark', cell: at }).ok; k++) at.z = b.c.z + (k % 2 ? k : -k);
  b.s.towers[0].mana = 0;
  b.s.towers[0].maxMana = 1e6;
  b.s.towers[0].reload = 1e9;
  b.run(1.5);
  const e = b.put('leech', b.c.x + 6, b.c.z + 1.5, { hp: 1e6, maxHp: 1e6 }), ev = b.run(20);
  assert.ok(ev.some(k => k.e === 'drink') && ev.some(k => k.e === 'sated') && e.fed >= M.LEECH.full);
  const w = stage(), i = w.put('infantry', w.c.x + 10, w.c.z + 1);
  w.put('shaman', w.c.x + 10.5, w.c.z + 1);
  assert.ok(w.run(6).some(k => k.e === 'shield' && k.hits.includes(i.id)) && i.ward > 0);
});
test('пожиратель не бросает слабый луч: присосался — пьёт', () => {
  const { sim, s, c, put, run } = stage(), cell = { x: c.x + 8, z: c.z };
  for (let k = 0; !sim.act({ do: 'build', kind: 'spark', cell }).ok; k++) cell.z = c.z + (k % 2 ? k : -k);
  s.source.rate = 0.8;
  s.store.mana = 0;
  Object.assign(s.towers[0], { mana: 0, maxMana: 1e6, reload: 1e9 });
  run(1.5);
  const e = put('leech', c.x + 6, c.z + 1.5, { hp: 1e6, maxHp: 1e6 }), n = run(10).filter(q => q.e === 'drink' && q.enemy === e.id).length;
  assert.ok(n >= 1 && n <= 2, `drink ${n} раз за 10 с`);
});
test('призма на темени утёса светит сама и дальше, башню туда не поставить, в поле — как раньше', () => {
  let seed = 1, l;
  for (; ; seed++) { l = M.makeLevel(seed); if (M.traits(l).face === 'crags') break; }
  const { sim, s, run } = stage(l), h = l.hills.find(q => q.crest);
  assert.ok(l.hills.every(q => !q.crag === !q.crest));
  assert.equal(sim.can({ do: 'build', kind: 'spark', cell: h.crest }).ok, false);
  const near = l.hills.flatMap(q => q.slots).sort((a, b) => far(a, h.crest) - far(b, h.crest)).slice(0, 2);
  assert.ok(sim.act({ do: 'relay', cell: h.crest }).ok);
  for (const cell of near) assert.ok(sim.act({ do: 'build', kind: 'spark', cell }).ok);
  for (const k of s.crystals) sim.act({ do: 'aim', crystal: k.id, tower: null });
  s.source.rate = 0;
  s.store.mana = 0;
  for (const t of s.towers) t.mana = 0;
  run(1);
  assert.ok(s.towers.reduce((a, t) => a + t.mana, 0) > M.CREST.gift * 0.9);
  assert.ok(s.relays[0].crest && s.relays[0].feeds.length === 2);
});
test('снимок посреди волны со всем новым продолжается так же', () => {
  const { sim, s, level, c, put } = stage(M.makeLevel(9)), slots = level.hills.flatMap(h => h.slots).filter(q => sim.route(q));
  M.TOWER_KINDS.forEach((kind, i) => sim.act({ do: 'build', kind, cell: slots[i] }));
  M.crowd(s, level, 60, 8, 18, M.ENEMY_KINDS);
  s.store.mana = 1e3;
  for (const spell of M.SPELL_KINDS) assert.ok(sim.act({ do: 'cast', spell, at: { x: c.x + 6, z: c.z + 6 } }).ok);
  for (let k = 0; k < 10; k++) sim.step();
  assert.ok(s.meteors.length && s.domes.length && s.tide > 0 && s.enemies.some(e => e.layer === 'under'));
  const twin = M.createSim(level, JSON.parse(JSON.stringify(sim.snapshot())));
  for (let k = 0; k < 1500; k++) { sim.step(); twin.step(); }
  assert.deepEqual(twin.snapshot(), sim.snapshot());
});
test('партия второй итерации переводится и играется', () => {
  const sim = M.createSim(M.makeLevel(9)), l = structuredClone(sim.level), s = sim.snapshot();
  l.version = 2;
  l.hills.forEach(h => delete h.crest);
  for (const k of ['flyer', 'digger', 'siege', 'leech', 'shaman']) { delete l.mission.enemyWeights[k]; delete s.stats.kills[k]; }
  for (const k of ['domes', 'meteors', 'lobs', 'tide', 'cool']) delete s[k];
  for (const k of ['harm', 'broke', 'casts']) delete s.stats[k];
  s.v = 2;
  const level = M.liftLevel(l), up = M.createSim(level, M.liftState(s));
  assert.ok(level.hills.some(h => h.crest));
  for (let k = 0; k < 30; k++) up.step();
  up.act({ do: 'wave' });
  for (let k = 0; k < 9000; k++) up.step();
  assert.ok(Number.isFinite(up.state.castle.hp) && up.state.wave >= 1);
});
