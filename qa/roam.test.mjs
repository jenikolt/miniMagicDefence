// Кочующий замок: взлёт, полёт, поле, перестройка войска, лёд, сохранение на лету.
import test from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { BOTS, makeBot, rules } from './bots.mjs';
import { makePilot, roamLevel } from './fly.mjs';
const file = await rules(`gd-roam-${process.pid}`), M = await import(pathToFileURL(file).href);
rmSync(file, { force: true });
const run = (sim, sec, f) => { const ev = []; for (let i = 0; i < sec * 30; i++) { ev.push(...sim.step()); f?.(); } return ev; },
  risen = (seed, more = {}) => { const sim = M.createSim(roamLevel(M, seed)); sim.state.points = 9000; Object.assign(sim.state, more); assert.ok(sim.act({ do: 'rise' }).ok); run(sim, M.ROAM.rise + 0.2); return sim; },
  foe = (sim, kind, x, z, o = {}) => { const s = sim.state, n = s.enemies.length; M.crowd(s, sim.level, 1, 9, 9.1, [kind]); const e = s.enemies[n] ?? (M.crowd(s, { ...sim.level, layers: { ...sim.level.layers, height: new Uint8Array(sim.level.size ** 2) } }, 1, 9, 9.1, [kind]), s.enemies.at(-1)); return Object.assign(e, { x, z }, o); },
  /** Самая большая вода карты: клетка, вокруг которой её больше всего. */
  lake = l => { let best = null; const S = l.size; for (let z = 7; z < S - 7; z++) for (let x = 7; x < S - 7; x++) { let n = 0; for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) n += +(l.layers.ground[(z + b) * S + x + a] === 2); if (!best || n > best.n) best = { x: x + 0.5, z: z + 0.5, n }; } return best; },
  lakes = Array.from({ length: 300 }, (_, i) => i + 1).filter(s => M.traits(M.makeLevel(s)).face === 'lakes').slice(0, 3),
  crags = Array.from({ length: 300 }, (_, i) => i + 1).filter(s => M.traits(M.makeLevel(s)).face === 'crags').slice(0, 4);

test('обычная оборона о полёте не знает', () => {
  const sim = M.createSim(M.makeLevel(5));
  sim.state.points = 9000;
  assert.equal(sim.state.roam, null);
  assert.equal(sim.act({ do: 'rise' }).ok, false);
  assert.equal(sim.act({ do: 'fly', to: { x: 10, z: 10 } }).ok, false);
});
test('взлёт покупается, до него лететь нельзя, второй раз не купить', () => {
  const sim = M.createSim(roamLevel(M, 5)), s = sim.state;
  assert.match(sim.can({ do: 'rise' }).why, /Не хватает/);
  assert.equal(sim.act({ do: 'fly', to: { x: 10, z: 10 } }).ok, false);
  s.points = 1000;
  assert.ok(sim.act({ do: 'rise' }).ok);
  assert.equal(s.points, 1000 - M.ROAM.price);
  assert.equal(sim.act({ do: 'rise' }).ok, false);
  assert.match(sim.can({ do: 'fly', to: null }).why, /поднимается/);
});
test('замок летит быстрее пехоты, но не быстрее крылатых, огибает утёсы, прилетает точно; исходная карта цела', () => {
  for (const seed of crags) {
    const sim = risen(seed), r = sim.state.roam, before = JSON.stringify([sim.map.castle, [...sim.map.layers.moveCost]]), h = sim.level.layers.height;
    for (const at of [{ x: 8, z: 8 }, { x: 55, z: 9 }, { x: 54.5, z: 55.2 }, { x: 7, z: 56 }, { x: 32, z: 32 }]) {
      const to = sim.berth(at);
      assert.ok(sim.act({ do: 'fly', to: at }).ok);
      assert.deepEqual(r.to, to);
      let was = { x: r.x, z: r.z }, fast = 0;
      const ev = run(sim, 120, () => {
        fast = Math.max(fast, Math.hypot(r.x - was.x, r.z - was.z) * 30);
        was = { x: r.x, z: r.z };
        for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) if (Math.hypot(a, b) < 1.9) assert.ok(h[(Math.floor(r.z) + b) * sim.level.size + Math.floor(r.x) + a] < 4, `карта ${seed}: замок в утёсе`);
      });
      assert.ok(fast > M.FOE.infantry.speed * 1.15 && fast < M.FOE.flyer.speed, `скорость ${fast}`);
      assert.equal(ev.filter(e => e.e === 'arrive').length, 1);
      assert.deepEqual([r.x, r.z, r.to], [to.x, to.z, null]);
      assert.deepEqual([sim.level.castle.x, sim.level.castle.z], [Math.floor(to.x), Math.floor(to.z)]);
    }
    assert.equal(JSON.stringify([sim.map.castle, [...sim.map.layers.moveCost]]), before);
  }
});
test('перелёт меняет, до каких башен доходит луч', () => {
  let changed = 0;
  for (const seed of crags) {
    const sim = risen(seed), slots = sim.level.hills.flatMap(h => h.slots), see = () => slots.map(q => +!!sim.route(q)).join('');
    const first = see();
    sim.act({ do: 'fly', to: { x: 9, z: 32 } });
    run(sim, 60);
    changed += +(see() !== first);
  }
  assert.ok(changed >= 3, `сменилось на ${changed} картах из 4`);
});
test('поле принимает удары первым, пробитое молчит, потом чинится маной хранилища', () => {
  const sim = risen(5), s = sim.state, r = s.roam, full = r.maxShield;
  s.phase = 'wave';
  s.castle.hp = 90;
  foe(sim, 'siege', r.x + 3, r.z, { power: 4, hp: 1e6, maxHp: 1e6 });
  s.store.mana = 0; s.source.rate = 0;
  let ev = run(sim, 12);
  assert.ok(ev.some(e => e.e === 'guard'));
  assert.equal(s.castle.hp, 90);
  assert.ok(r.shield < full);
  ev = run(sim, 400);
  assert.ok(ev.some(e => e.e === 'guard' && e.broken));
  assert.ok(s.castle.hp < 90);
  s.enemies.length = 0; s.queue.length = 0;
  r.shield = 0; r.wait = 2; s.store.mana = 20;
  foe(sim, 'infantry', 3, 3, { hp: 1e6, maxHp: 1e6 });
  run(sim, 1.5); assert.equal(r.shield, 0);
  run(sim, 4); assert.ok(r.shield > 5); assert.ok(s.store.mana < 20);
});
test('в полёте источник слабее', () => {
  const a = risen(5), b = risen(5);
  for (const q of [a, b]) { q.state.store.mana = 0; q.state.store.max = 1e6; q.state.roam.shield = q.state.roam.maxShield; }
  b.act({ do: 'fly', to: { x: 8, z: 24 } });
  run(a, 5); run(b, 5);
  assert.ok(Math.abs(b.state.store.mana / a.state.store.mana - M.ROAM.beam) < 0.02);
});
test('войско перестраивается за три волны: стая и латники уходят, пехота берёт копья', () => {
  const sim = risen(5), s = sim.state;
  s.wave = s.roam.since = 14;
  const kinds = n => { const out = {}; for (let k = 0; k < 60; k++) { s.wave = n - 1; for (const g of M.planWave(s, sim.level).groups) out[g.kind] = (out[g.kind] ?? 0) + 1; } return out; };
  assert.deepEqual([14, 15, 16, 17, 20].map(n => +sim.learnt(n).toFixed(2)), [0, 0.33, 0.67, 1, 1]);
  const old = kinds(14), now = kinds(18);
  assert.ok(old.pack && old.armor);
  assert.ok(!now.pack && !now.armor);
  assert.ok(now.flyer + now.siege > (old.flyer ?? 0) + (old.siege ?? 0));
  assert.ok(now.infantry && now.digger);
  s.wave = 18; s.phase = 'wave'; s.queue = Array.from({ length: 30 }, () => ({ at: 0, kind: 'infantry', gate: 0, power: 1 }));
  sim.step();
  assert.ok(s.enemies.every(e => e.spear));
});
test('копейщики и осадные встают кольцом, не ближе и не дальше своего, и не сбиваются в точку', () => {
  const sim = risen(5), s = sim.state, r = s.roam;
  s.phase = 'wave'; s.castle.hp = s.castle.maxHp = 1e9; r.maxShield = 0;
  s.wave = s.roam.since + 5;
  const g = sim.level.gates[0].cell;
  for (let i = 0; i < 60; i++) foe(sim, i % 6 ? 'infantry' : 'siege', g.x + 0.3 + (i % 4) * 0.1, g.z + 0.3 + (i % 3) * 0.1, { spear: i % 6 > 0, hp: 1e9, maxHp: 1e9 });
  run(sim, 90);
  const on = s.enemies.filter(e => e.prey === 'castle');
  assert.ok(on.length >= 55, `бьют ${on.length}`);
  for (const e of on) assert.ok(Math.hypot(e.x - r.x, e.z - r.z) <= (e.kind === 'siege' ? M.SIEGE.range : M.SPEAR.r) + 1e-6);
  const near = on.reduce((n, e) => n + on.filter(q => q !== e && Math.hypot(q.x - e.x, q.z - e.z) < 0.5).length, 0) / on.length;
  assert.ok(near < 4, `соседей ${near.toFixed(1)}`);
});
test('лёд растёт до берегов, по нему доходят, улетел — трескается и топит, очков меньше', () => {
  assert.ok(lakes.length);
  for (const seed of lakes) {
    const sim = risen(seed), S = sim.level.size, s = sim.state, r = s.roam, l = lake(sim.level), to = sim.berth(l);
    sim.act({ do: 'fly', to });
    run(sim, 80);
    assert.equal(r.to, null);
    assert.ok(r.ice.filter(q => q.solid).length > 12, `карта ${seed}: льда ${r.ice.length}`);
    assert.equal(sim.can({ do: 'build', kind: 'spark', cell: { x: r.ice[0].i % S, z: (r.ice[0].i / S) | 0 } }).ok, false);
    // пехота без копий доходит по льду под замок
    s.phase = 'wave';
    const gate = sim.level.gates[0].cell, e = foe(sim, 'infantry', gate.x + 0.5, gate.z + 0.5, { hp: 1e9, maxHp: 1e9 });
    run(sim, 75);
    assert.ok(Math.hypot(e.x - r.x, e.z - r.z) < 4, `карта ${seed}: до замка ${Math.hypot(e.x - r.x, e.z - r.z).toFixed(1)}`);
    // замок улетает: кто застрял на льду — тонет
    const cell = r.ice.find(q => q.solid && Math.hypot((q.i % S) + 0.5 - r.x, ((q.i / S) | 0) + 0.5 - r.z) < 2).i, points = s.points;
    const stuck = foe(sim, 'infantry', (cell % S) + 0.5, ((cell / S) | 0) + 0.5, { hp: 1e9, maxHp: 1e9 });
    sim.act({ do: 'fly', to: { x: to.x > 32 ? 6 : 58, z: 32 } });
    const ev = run(sim, 60, () => { stuck.down = 1; });
    assert.ok(ev.some(q => q.e === 'drown' && q.enemy === stuck.id));
    assert.equal(ev.find(q => q.e === 'death' && q.enemy === stuck.id).points, Math.round(M.FOE.infantry.points * M.ICE.points));
    assert.ok(r.drowned >= 1 && s.points > points);
  }
});
test('партия продолжается с того же мига: в полёте и над льдом', () => {
  const plain = s => JSON.parse(JSON.stringify(s));
  for (const seed of [lakes[0], crags[0], 5]) {
    const sim = risen(seed), s = sim.state, bot = makeBot(M, sim, BOTS.разумный, seed), l = lake(sim.level), spots = [l, { x: l.x > 32 ? 8 : 56, z: 32 }];
    let flying = 0, iced = 0, turn = 0;
    for (let i = 1; i < 30 * 60 * 6 && s.phase !== 'over'; i++) {
      bot();
      if (!s.roam.to && i % 600 === 0) sim.act({ do: 'fly', to: spots[turn++ % 2] });
      sim.step();
      if (i % 450 || s.phase === 'over') continue;
      flying += +!!s.roam.to;
      iced += +s.roam.ice.some(q => q.solid);
      const two = M.createSim(sim.map, M.liftState(plain(sim.snapshot()))), one = M.createSim(sim.map, sim.snapshot());
      for (let k = 0; k < 300; k++) { one.step(); two.step(); }
      assert.deepEqual(plain(one.state), plain(two.state), `карта ${seed}, шаг ${s.tick}`);
      // и живая партия, не прерываясь, приходит туда же
      const copy = M.createSim(sim.map, sim.snapshot());
      copy.step(); sim.step();
      assert.deepEqual(plain(s), plain(copy.state), `карта ${seed}, живая, шаг ${s.tick}`);
    }
    assert.ok(flying > 3, `карта ${seed}: в полёте поймана ${flying}`);
    if (seed === lakes[0]) assert.ok(iced > 3, `надо льдом ${iced}`);
  }
});
test('партия прошлой версии открывается и остаётся обычной', () => {
  const sim = M.createSim(M.makeLevel(7)), old = sim.snapshot();
  delete old.roam; old.v = 4; old.lobs = [{ id: 1, x0: 0, z0: 0, x: 1, z: 1, time: 1, left: 1, prey: 'castle', amount: 1, enemy: 1 }];
  const s = M.liftState(old);
  assert.equal(s.roam, null);
  assert.equal(s.lobs[0].thrown, 'siege');
});
test('партия файлом: летящий замок открывается, испорченный и чужой режиму — нет', async () => {
  const { default: esbuild } = await import('esbuild'), out = `qa/tmp/roam-parcel-${process.pid}.mjs`;
  await esbuild.build({ entryPoints: ['src/game/parcel.ts'], outfile: out, bundle: true, format: 'esm', platform: 'node', target: 'node20', loader: { '.wasm': 'binary' }, logLevel: 'error' });
  globalThis.document ??= { querySelector: () => null };
  const P = await import(pathToFileURL(out).href);
  rmSync(out, { force: true });
  const sim = risen(lakes[0]), to = sim.berth(lake(sim.level));
  sim.act({ do: 'fly', to });
  run(sim, 20);
  const text = P.wrap(sim.map, sim.snapshot()), got = P.unwrap(text);
  assert.ok(got.ok, got.why);
  assert.deepEqual(JSON.parse(JSON.stringify(got.state)), JSON.parse(JSON.stringify(sim.snapshot())));
  assert.equal(got.level.mission.roam, true);
  for (const spoil of [o => (o.state.roam = null), o => delete o.level.mission.roam, o => (o.state.roam.x = 900), o => (o.state.roam.ice = [{ i: 99999, t: 1, solid: true, melt: false }])]) {
    const o = JSON.parse(text);
    spoil(o);
    assert.equal(P.unwrap(JSON.stringify(o)).ok, false, String(spoil));
  }
});
test('все лучи к врагам: идут к дерущимся башням, второе нажатие ничего не меняет', () => {
  const sim = M.createSim(M.makeLevel(5)), s = sim.state;
  s.points = 1e5;
  const slots = sim.level.hills.flatMap(h => h.slots).filter(q => sim.route(q));
  for (const cell of slots.slice(0, 8)) sim.act({ do: 'build', kind: 'spark', cell });
  while (s.crystals.length < 6) sim.act({ do: 'crystal' });
  sim.act({ do: 'wave' });
  while (s.enemies.length < 6) sim.step();
  const by = (a, b) => Math.hypot(a.cell.x - b.cell.x, a.cell.z - b.cell.z), hot = s.towers[0], cold = [...s.towers].sort((a, b) => by(b, hot) - by(a, hot))[0];
  for (const c of s.crystals) sim.act({ do: 'aim', crystal: c.id, tower: cold.id });
  for (const e of s.enemies) Object.assign(e, { x: hot.cell.x + 2, z: hot.cell.z + 0.5, layer: 'ground' });
  for (const q of M.rally(sim)) assert.ok(sim.act({ do: 'aim', ...q }).ok);
  assert.equal(s.crystals.filter(c => c.tower === hot.id).length, 2);
  assert.deepEqual(M.rally(sim), []);
});
