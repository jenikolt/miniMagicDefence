// Вожаки, пути башен, сочетания стихий, стихия земли, партии версии 3. node --test qa/lords.test.mjs
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, rmSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { rnd, rules } from './bots.mjs';
const file = await rules(`gd-lords-${process.pid}`),
  M = await import(pathToFileURL(file).href), LORDS = M.BOSS_KINDS;
after(() => rmSync(file, { force: true }));
/** Партия на ровной карте посреди пустой волны; put — враг в точке, tower — башня третьего уровня на пути path. */
function stage(level = M.makeLevel(3, true)) {
  const sim = M.createSim(level), s = sim.state, c = level.castle;
  s.points = 1e6;
  s.phase = 'wave';
  s.wave = 1;
  s.stats.reports.push({ n: 1, kills: 0, points: 0, castleLost: 0, towersLost: 0, early: 0, seconds: 0, hp: 100 });
  s.queue = [{ at: 1e9, kind: 'pack', gate: 0, power: 1 }];
  const put = (kind, x, z, more = {}) => {
      M.crowd(s, level, 1, 12, 12, [kind]);
      const e = s.enemies.at(-1);
      if (M.isBoss(kind) && !s.stats.bosses.some(q => q.id === e.id)) s.stats.bosses.push({ id: e.id, kind, wave: 1, by: null, tower: null, broke: 0, harm: 0, tricks: 0 });
      return Object.assign(e, { x, z, hp: 1e7, maxHp: 1e7 }, more);
    },
    run = t => { const ev = [...sim.drain()]; for (let k = 0; k < t * 30; k++) ev.push(...sim.step()); return ev; },
    tower = (kind, path, x = c.x + 8, z = c.z, level = 3) => {
      for (let k = 0; !sim.act({ do: 'build', kind, cell: { x, z } }).ok; k++) z += k % 2 ? k : -k;
      const t = s.towers.at(-1);
      while (t.level < level) assert.ok(sim.act({ do: 'upgrade', tower: t.id, path: path ?? 'a' }).ok);
      if (!path) t.path = null;
      t.mana = t.maxMana = 1e6;
      return t;
    };
  return { sim, s, c, level, put, run, tower };
}
const of = (ev, stage, e) => ev.filter(q => q.e === 'trick' && q.stage === stage && (!e || q.enemy === e.id)), idle = t => (t.reload = 1e9);
/** Вожак у башни; войско вокруг, чтобы было кого гнать. */
function scene(kind, more = {}) {
  const q = stage(), t = q.tower('frost', null);
  idle(t);
  const e = q.put(kind, t.cell.x + 3, t.cell.z + 0.5, { trick: 0.5, ...more }), army = [0, 1, 2, 3].map(i => q.put('infantry', t.cell.x + 3 + i * 0.4, t.cell.z + 2));
  return { ...q, t, e, army };
}

test('вожаки приходят на 10-й, 20-й, 30-й волне, хозяин один и тот же, с 30-й вдвоём, и всегда объявлены', () => {
  const hosts = new Set();
  for (let seed = 1; seed <= 60; seed++) {
    const l = M.makeLevel(seed), sim = M.createSim(l), s = sim.state;
    for (let n = 1; n <= 45; n++) {
      const b = sim.bosses(n);
      assert.equal(b.length, n % 10 ? 0 : n < 30 ? 1 : 2);
      if (!b.length) continue;
      assert.equal(b[0], M.host(l));
      assert.equal(new Set(b).size, b.length);
      s.wave = n - 1;
      const plan = M.planWave(s, l).groups.filter(g => M.isBoss(g.kind));
      assert.deepEqual(plan.map(g => g.kind), b);
      assert.ok(plan.every(g => g.count === 1 && g.power >= 1));
    }
    hosts.add(M.host(l));
  }
  assert.equal(hosts.size, 4);
});
test('каждый вожак с любого входа доходит до дела и применяет приём', () => {
  for (const seed of [3, 9, 20, 41]) for (const kind of LORDS) {
    const { sim, s, level, run } = stage(M.makeLevel(seed)), slot = level.hills.flatMap(h => h.slots).find(q => sim.route(q));
    sim.act({ do: 'build', kind: 'frost', cell: slot });
    idle(s.towers[0]);
    s.queue = [{ at: 0, kind, gate: 0, power: 1 }, ...[0, 1, 2, 3, 4].map(() => ({ at: 0.1, kind: 'infantry', gate: 0, power: 50 })), { at: 1e9, kind: 'pack', gate: 0, power: 1 }];
    s.castle.hp = s.castle.maxHp = 1e9;
    const ev = run(150), e = s.stats.bosses[0];
    assert.ok(ev.some(q => q.e === 'strike' && q.enemy === e.id), `${kind} на карте ${seed} никого не ударил`);
    if (kind === 'warlord' || kind === 'brood') assert.ok(of(ev, 'strike').length, `${kind} на карте ${seed} без приёма`);
    assert.equal(e.tricks, of(ev, 'strike').length, 'летопись считает приёмы верно');
  }
});
test('приём виден заранее: замах не короче обещанного, место удара за это время не сдвигается', () => {
  for (const kind of LORDS) {
    const { sim, e } = scene(kind);
    let from = null, mark = null, struck = null;
    for (let k = 0; k < 300 && !struck; k++) for (const q of sim.step()) {
      if (q.e !== 'trick') continue;
      if (q.stage === 'omen') { from = k; mark = q.at; assert.deepEqual({ x: e.mark.x, z: e.mark.z }, mark); assert.ok(e.omen > 0); }
      else struck = { ...q, k };
    }
    assert.equal(struck?.stage, 'strike', kind);
    assert.ok((struck.k - from) / 30 >= M.TRICK[kind].omen - 0.05, `${kind}: ${(struck.k - from) / 30}`);
    assert.deepEqual(struck.at, mark);
    assert.ok(struck.hits.length, `${kind} никого не задел`);
    assert.equal(e.mark, null);
  }
});
test('Воевода: войско в ярости идёт быстрее, холод её гасит и не даёт разгореться', () => {
  const { run, army, e } = scene('warlord');
  army[3].chill = 1e9;
  const ev = run(2.2), hit = of(ev, 'strike', e)[0];
  assert.deepEqual([...hit.hits].sort(), army.slice(0, 3).map(q => q.id).sort(), 'замёрзший не в счёт');
  assert.ok(army[0].rage > 3 && army[3].rage === 0);
  army[0].chill = 1;
  run(0.1);
  assert.equal(army[0].rage, 0);
});
test('Праматерь рожает пятерых, очков за них нет', () => {
  const { s, run, e } = scene('brood'), n = s.enemies.length, hit = of(run(2.2), 'strike', e)[0];
  assert.equal(hit.hits.length, M.TRICK.brood.many);
  assert.equal(s.enemies.length, n + 5);
  const was = s.points;
  for (const q of s.enemies) if (q.born) q.hp = 0.01;
  s.meteors.push({ id: 7777, x: e.x, z: e.z, r: 3, left: 0.01, damage: 10 });
  run(0.2);
  assert.ok(!s.enemies.some(q => q.born));
  assert.equal(s.points, was);
});
test('Змей гасит лучи башни: поворотом их не разжечь, а другой кристалл светит', () => {
  const { sim, s, t, run, e } = scene('wyrm');
  run(1);
  const mine = s.crystals.filter(c => c.tower === t.id).map(c => c.id);
  assert.ok(mine.length);
  assert.ok(of(run(1.4), 'strike', e).length && t.mana < 5, `запас ${t.mana}`);
  const dark = s.crystals[mine[0]];
  assert.ok(dark.turning > 4);
  const other = s.crystals.find(c => !mine.includes(c.id));
  sim.act({ do: 'aim', crystal: dark.id, tower: null });
  sim.act({ do: 'aim', crystal: dark.id, tower: t.id });
  assert.ok(dark.turning > 4, 'туда-сюда не разжигает');
  e.trick = 1e9;
  t.mana = 0;
  run(1);
  assert.equal(t.mana, 0);
  assert.ok(sim.act({ do: 'aim', crystal: other.id, tower: t.id }).ok);
  run(1.2);
  assert.ok(t.mana > 1, 'новый луч кормит');
  run(4);
  assert.equal(dark.turning, 0);
});
test('после Змея подсказка ведёт к погасшей башне другой луч', () => {
  const { sim, s, t, run, e } = scene('wyrm');
  while (!of(run(1 / 30), 'strike', e).length);
  s.points = s.store.mana = 0;
  e.trick = 1e9;
  Object.assign(s.enemies[1], { x: t.cell.x + 1.5, z: t.cell.z + 0.5 });
  const h = M.hint(sim);
  assert.deepEqual([h?.why, h?.dim, h?.command?.tower], ['hungry', true, t.id]);
  assert.ok(s.crystals[h.command.crystal].turning <= M.TURN);
  assert.ok(sim.act(h.command).ok);
});
test('Крот: башня молчит шесть секунд и оживает; Глубина бьёт его под землёй и наверху', () => {
  const { t, run, e } = scene('mole');
  t.reload = 0;
  assert.ok(of(run(3), 'strike', e).length && t.numb > 4);
  e.trick = 1e9;
  assert.ok(!run(t.numb - 0.1).some(q => q.e === 'shot'));
  assert.ok(run(2).some(q => q.e === 'shot' && q.tower === t.id));
  const deep = layer => { const q = stage(), d = q.tower('depth', null, undefined, undefined, 1), m = q.put('mole', d.cell.x + 2, d.cell.z + 0.5, { layer, trick: 1e9, prey: layer === 'ground' ? d.id : null }); d.hp = d.maxHp = 1e9; return q.run(1).find(k => k.e === 'hurt' && k.enemy === m.id && k.by === 'depth')?.amount; };
  assert.equal(deep('ground'), deep('under'));
});
test('купол принимает приём Змея и Крота, и летопись его не засчитывает', () => {
  for (const kind of ['wyrm', 'mole']) {
    const { s, t, run, e } = scene(kind);
    s.domes.push({ id: 5555, x: t.cell.x + 0.5, z: t.cell.z + 0.5, r: 2.4, left: 60 });
    const ev = run(3);
    assert.ok(ev.some(q => q.e === 'blocked') && !of(ev, 'strike', e).length, kind);
    assert.equal(t.numb, 0);
    assert.ok(s.crystals.every(c => c.turning <= M.TURN));
    assert.equal(s.stats.bosses[0].tricks, 0);
  }
});
test('сбитый с ног в замахе теряет приём: дрожь, Оковы и Разлом для пеших, Вихрь для Змея', () => {
  const broke = (kind, how) => {
    const q = scene(kind);
    for (let k = 0; k < 90 && !(q.e.omen > 0); k++) q.sim.step();
    assert.ok(q.e.omen > 0, kind);
    how(q);
    const ev = q.run(0.5);
    assert.ok(of(ev, 'broken', q.e).length === 1 && !of(ev, 'strike', q.e).length, kind);
    assert.deepEqual([q.e.omen, q.e.mark], [0, null]);
    assert.ok(q.e.trick > 3, 'готовится заново');
  };
  const quake = q => { q.s.store.mana = 40; assert.ok(q.sim.act({ do: 'cast', spell: 'quake', at: { x: q.e.x, z: q.e.z } }).ok); };
  for (const kind of ['warlord', 'brood', 'mole']) broke(kind, quake);
  broke('warlord', q => q.tower('frost', 'b', q.t.cell.x + 1, q.t.cell.z + 1));
  broke('brood', q => q.tower('depth', 'a', q.t.cell.x + 1, q.t.cell.z + 1));
  broke('wyrm', q => q.tower('gale', null, q.t.cell.x + 1, q.t.cell.z + 1));
});
test('снимок посреди замаха каждого вожака продолжается так же', () => {
  for (const kind of LORDS) {
    const { sim, level, e } = scene(kind);
    for (let k = 0; k < 90 && !(e.omen > 0); k++) sim.step();
    assert.ok(e.omen > 0);
    sim.drain();
    const twin = M.createSim(level, JSON.parse(JSON.stringify(sim.snapshot())));
    for (let k = 0; k < 900; k++) assert.equal(JSON.stringify(sim.step()), JSON.stringify(twin.step()), `${kind}, шаг ${k}`);
    assert.deepEqual(twin.snapshot(), sim.snapshot());
  }
});

test('путь: без выбора третьего уровня нет, чужого пути нет, выбранный не меняется', () => {
  const { sim, tower, s } = stage(), t = tower('spark', null, undefined, undefined, 2);
  assert.match(sim.can({ do: 'upgrade', tower: t.id }).why, /путь/);
  assert.equal(sim.can({ do: 'upgrade', tower: t.id, path: 'c' }).ok, false);
  assert.ok(sim.act({ do: 'upgrade', tower: t.id, path: 'b' }).ok);
  assert.deepEqual([t.level, t.path], [3, 'b']);
  assert.ok(sim.price({ do: 'upgrade', tower: t.id, path: 'a' }) > 0);
  sim.act({ do: 'upgrade', tower: t.id, path: 'a' });
  assert.deepEqual([t.level, t.path], [4, 'b']);
  sim.act({ do: 'sell', tower: t.id });
  assert.deepEqual([s.stats.fallen[0].path, s.stats.fallen[0].end], ['b', 'sold']);
});
test('двенадцать путей: каждый стреляет по-своему', () => {
  const shot = (kind, path, foes, foe = 'infantry') => {
    const q = stage(), t = q.tower(kind, path);
    for (let i = 0; i < foes; i++) q.put(foe, t.cell.x + 2 + (i % 4) * 0.45, t.cell.z + 0.3 + Math.floor(i / 4) * 0.5);
    let ev = [];
    for (let k = 0; k < 90 && !ev.some(e => e.e === 'shot'); k++) ev = q.sim.step();
    return { ...q, t, ev, hits: ev.find(e => e.e === 'shot').hits.length, r: ev.find(e => e.e === 'shot').r };
  };
  assert.deepEqual([null, 'a', 'b'].map(p => shot('spark', p, 12).hits), [5, 9, 2]);
  assert.deepEqual([null, 'a', 'b'].map(p => shot('ray', p, 6).hits), [1, 3, 1]);
  assert.deepEqual([null, 'a', 'b'].map(p => shot('flame', p, 4).s.fires.length), [1, 3, 1]);
  assert.ok(shot('flame', 'b', 4).ev.some(e => e.e === 'hurt') && !shot('flame', null, 4).ev.some(e => e.e === 'hurt' && e.amount > 30));
  assert.ok(shot('frost', 'a', 1).r > shot('frost', null, 1).r && shot('frost', 'b', 1).r < shot('frost', null, 1).r);
  assert.ok(shot('frost', 'b', 1).s.enemies[0].down > 0 && shot('frost', 'a', 1).s.enemies[0].down === 0);
  // Смерч сводит, Шквал разводит и сдвигает латника
  const wide = q => Math.max(...q.s.enemies.map(e => e.x)) - Math.min(...q.s.enemies.map(e => e.x));
  assert.ok(wide(shot('gale', 'a', 4)) < 1.2);
  const move = p => { const q = stage(), t = q.tower('gale', p), e = q.put('armor', t.cell.x - 1.5, t.cell.z + 0.5, { chill: 1e9 }), x = e.x; for (let k = 0; k < 60 && !e.wind; k++) q.sim.step(); return x - e.x; };
  assert.ok(move('b') > 2 * move(null), `${move('b')} ${move(null)}`);
  assert.ok(shot('depth', 'a', 1).s.enemies[0].down > 0);
  const dig = shot('depth', 'b', 1, 'digger');
  assert.ok(dig.ev.some(e => e.e === 'surface' && e.forced) && dig.s.enemies[0].layer === 'ground');
});
test('Игла берёт самого крепкого, обычный Луч — того, кто ближе к замку', () => {
  for (const [path, who] of [['b', 1], [null, 0]]) {
    const q = stage(), t = q.tower('ray', path), a = q.put('infantry', t.cell.x - 1, t.cell.z + 0.5, { hp: 50, maxHp: 50, chill: 1e9 }), b = q.put('siege', t.cell.x + 3, t.cell.z + 0.5, { hp: 90, maxHp: 90 });
    q.run(0.6);
    assert.equal(t.target, [a, b][who].id);
  }
});
test('Смерч и Шквал не перебрасывают врага через воду и утёс: каждый стоит там, откуда есть дорога', () => {
  for (const seed of [2, 5, 7, 9, 11, 17]) for (const path of ['a', 'b']) {
    const { sim, s, level, run } = stage(M.makeLevel(seed)), F = new M.Field(level);
    for (const cell of level.hills.flatMap(h => h.slots).filter(q => sim.route(q)).slice(0, 10)) sim.act({ do: 'build', kind: 'gale', cell });
    for (const t of s.towers) Object.assign(t, { level: 3, path, mana: 1e6, maxMana: 1e6 });
    M.crowd(s, level, 120, 7, 18, ['infantry', 'pack', 'armor']);
    F.build([]);
    s.enemies = s.enemies.filter(e => F.stand(e.x, e.z) && Number.isFinite(F.dist[F.cell(e.x, e.z)]));
    for (let k = 0; k < 20; k++) {
      run(1);
      for (const e of s.enemies) assert.ok(Number.isFinite(F.dist[F.cell(e.x, e.z)]), `карта ${seed}, путь ${path}: ${e.kind} в ${e.x.toFixed(1)} ${e.z.toFixed(1)}`);
    }
  }
});

test('Стужа и Искра: замёрзшего молния бьёт сильнее, первый раз игра отмечает', () => {
  const hit = chill => { const q = stage(), t = q.tower('spark', null), e = q.put('infantry', t.cell.x + 2, t.cell.z + 0.5, { chill }), ev = q.run(3); return { a: ev.find(k => k.e === 'hurt' && k.enemy === e.id).amount, c: ev.filter(k => k.e === 'combo'), n: q.s.stats.combos.shatter }; };
  const cold = hit(1e9), warm = hit(0);
  assert.ok(Math.abs(cold.a / warm.a - M.COMBO.shatter) < 1e-6);
  assert.deepEqual([cold.c[0].kind, cold.c[0].first, cold.c[1].first, warm.c.length, cold.n], ['shatter', true, false, 0, cold.c.length]);
});
test('Пламя и Вихрь: порыв раздувает каждый пожар один раз', () => {
  const q = stage(), t = q.tower('gale', null);
  q.put('infantry', t.cell.x + 2, t.cell.z + 0.5);
  q.s.fires.push({ id: 6000, x: t.cell.x + 2, z: t.cell.z + 0.5, r: 1, left: 50, dps: 1, tower: 0, fanned: false });
  const ev = q.run(6);
  assert.equal(ev.filter(k => k.e === 'combo' && k.kind === 'spread').length, 1);
  assert.ok(Math.abs(q.s.fires[0].r - 1 - M.COMBO.spread.r) < 1e-9);
});
test('Стужа и Луч: трещина бежит по замёрзшим латам рядом, и огонь берёт их почти целиком', () => {
  const q = stage(), t = q.tower('ray', null), cold = { chill: 1e9 }, a = q.put('armor', t.cell.x + 2, t.cell.z + 0.5, cold), b = q.put('armor', t.cell.x + 2.8, t.cell.z + 0.5, cold), far = q.put('armor', t.cell.x + 2, t.cell.z + 9, cold), warm = q.put('armor', t.cell.x + 2.4, t.cell.z + 0.9);
  const ev = q.run(0.6).filter(k => k.e === 'combo');
  assert.deepEqual([ev[0].kind, [...ev[0].hits].sort()], ['crack', [a.id, b.id].sort()]);
  assert.ok(a.crack > 0 && b.crack > 0 && !far.crack && !warm.crack);
  const burn = crack => { const z = stage(), e = z.put('armor', z.c.x + 9, z.c.z, { crack, down: 5 }); z.s.fires.push({ id: 6000, x: e.x, z: e.z, r: 1, left: 9, dps: 10, tower: 0, fanned: false }); return z.run(0.3).find(k => k.e === 'hurt').amount; };
  assert.ok(Math.abs(burn(9) / burn(0) - M.COMBO.crack.armor / M.FOE.armor.flame) < 1e-6);
});

test('стихия земли: одной башне втрое, другой вполовину, на учебной карте ничего', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const l = M.makeLevel(seed), p = Object.values(M.climate(l).power).sort((a, b) => a - b);
    assert.deepEqual(p, [0.5, 1, 1, 1, 1, 3], `карта ${seed}`);
    assert.ok(Object.values(M.climate(M.makeLevel(seed, true)).power).every(v => v === 1));
  }
  const l = M.makeLevel(1), home = Object.entries(M.climate(l).power).find(q => q[1] === 3)[0], dmg = lv => M.createSim(lv).info(home, 3, 0).damage, flat = { ...l, mission: { ...l.mission, lesson: true } };
  assert.ok(Math.abs(dmg(l) / dmg(flat) - 3) < 0.2, 'карточка башни показывает силу с учётом земли');
});

/** Настоящие партии версии 3, снятые посреди боя: лежат в qa/saves и не обновляются. */
const old = name => { const j = JSON.parse(readFileSync(new URL(`../qa/saves/v3-${name}.json`, import.meta.url), 'utf8')); for (const k in j.level.layers) j.level.layers[k] = Uint8Array.from(j.level.layers[k]); return j; };
test('партии версии 3 переводятся и играются: башни прежние, путь дают даром', () => {
  for (const name of ['7-22', '9-24']) {
    const j = old(name);
    assert.equal(j.state.v, 3, `${name}: снимок уже не из версии 3 — нужен старый`);
    const level = M.liftLevel(j.level), up = M.liftState(j.state), sim = M.createSim(level, up), s = sim.state;
    assert.equal(s.v, M.STATE_V);
    assert.deepEqual(s.towers.map(t => [t.id, t.kind, t.level, t.hp, t.maxMana, t.path]), j.state.towers.map(t => [t.id, t.kind, t.level, t.hp, t.maxMana, null]));
    const t = s.towers.find(q => q.level > 2), was = { level: t.level, points: s.points, spent: t.spent };
    assert.ok(t, 'есть башня третьего уровня');
    assert.equal(sim.price({ do: 'upgrade', tower: t.id, path: 'a' }), 0);
    assert.ok(sim.act({ do: 'upgrade', tower: t.id, path: 'a' }).ok);
    assert.deepEqual([t.level, t.path, s.points, t.spent], [was.level, 'a', was.points, was.spent]);
    assert.ok(sim.price({ do: 'upgrade', tower: t.id, path: 'b' }) > 0, 'второй раз не даром');
    assert.ok(M.epilogue(s, level).title);
    // чужая земля старую партию не ослабляет: ни в бою, ни на карточке
    const fresh = M.createSim(level);
    assert.ok(M.TOWER_KINDS.some(k => fresh.power(k) < 1), `${name}: на этой карте нет чужой башни, проверять нечем`);
    for (const k of M.TOWER_KINDS) assert.ok(sim.power(k) >= 1 && sim.info(k, 3).damage >= fresh.info(k, 3).damage, k);
    const n = j.state.wave;
    assert.ok(M.oldWaves(s) >= n - 1 && M.budgetOf(s, n + 1) < 1.35 * M.budgetOf(s, n), 'после перевода волна не прыгает');
    assert.equal(M.budgetOf(s, n + 16), M.budget(n + 16), 'через пятнадцать волн всё как у всех');
    const twin = M.createSim(level, JSON.parse(JSON.stringify(sim.snapshot())));
    for (const q of [s, twin.state]) q.castle.hp = q.castle.maxHp = 1e9;
    for (let k = 0; k < 4000; k++) { if (s.phase === 'calm') { sim.act({ do: 'wave' }); twin.act({ do: 'wave' }); } sim.step(); twin.step(); }
    assert.deepEqual(twin.snapshot(), sim.snapshot());
    assert.ok(s.wave > j.state.wave || s.phase === 'wave');
  }
});
test('60 случайных партий с путями и вожаками: без исключений, всё конечно, каждая кончается', () => {
  const seen = new Set(), paths = new Set();
  for (let seed = 1; seed <= 60; seed++) {
    const sim = M.createSim(M.makeLevel(seed)), s = sim.state, R = rnd(seed * 7), pick = a => a[Math.floor(R() * a.length)], slots = sim.level.hills.flatMap(h => h.slots);
    s.wave = pick([6, 8, 17, 27]);
    s.next = M.planWave(s, sim.level);
    s.points = 2000 * s.wave;
    s.castle.hp = s.castle.maxHp = 1500; // чтобы успеть встретить вожаков
    while (s.phase !== 'over' && s.time < 2400) {
      if (s.tick % 10 === 0) {
        const t = pick(s.towers)?.id ?? 1, cell = R() < 0.7 ? pick(slots) : { x: Math.floor(R() * 48), z: Math.floor(R() * 48) };
        sim.act(pick([{ do: 'build', kind: pick(M.TOWER_KINDS), cell }, { do: 'upgrade', tower: t, path: pick(['a', 'b']) }, { do: 'upgrade', tower: t, path: pick(['a', 'b']) }, { do: 'aim', crystal: Math.floor(R() * 8), tower: R() < 0.1 ? null : t }, { do: 'crystal' }, { do: 'source' }, { do: 'cast', spell: pick(M.SPELL_KINDS), at: s.enemies[0] ?? cell }, s.calm === null || R() < 0.1 ? { do: 'wave' } : { do: 'repair', tower: t }]));
      }
      for (const e of sim.step()) if (e.e === 'trick') seen.add(e.kind + e.stage);
      if (s.tick % 60) continue;
      for (const t of s.towers) { if (t.path) paths.add(t.kind + t.path); assert.ok(t.mana >= -1e-9 && Number.isFinite(t.mana) && Number.isFinite(t.dealt) && t.numb >= 0 && (t.level > 2) === !!t.path); }
      for (const e of s.enemies) assert.ok(Number.isFinite(e.x + e.z + e.hp + e.dir) && e.hp > 0 && (e.omen > 0) === !!e.mark, e.kind);
    }
    assert.equal(s.phase, 'over', `зерно ${seed}, волна ${s.wave}`);
  }
  assert.equal(paths.size, 12);
  for (const k of LORDS) for (const st of ['omen', 'strike']) assert.ok(seen.has(k + st), k + st);
  assert.ok(LORDS.some(k => seen.has(k + 'broken')));
});
test('перед вожаком подсказка говорит, к кому готовиться, и всё, что она советует, выполнимо', () => {
  let said = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const sim = M.createSim(M.makeLevel(seed)), s = sim.state;
    for (let k = 0; s.phase !== 'over' && s.wave < 12 && s.time < 3000; k++) {
      sim.step();
      if (k % 60) continue;
      const h = M.hint(sim), c = h?.command;
      if (h?.lord) { said++; assert.ok(sim.bosses(h.lordAt).includes(h.lord) && h.lordAt - s.wave <= 2 && h.lordAt >= s.next.n); }
      if (c) { assert.ok(sim.can(c).ok, `${h.why} ${sim.can(c).why}`); sim.act(c); } else if (s.phase === 'calm') sim.act({ do: 'wave' });
    }
  }
  assert.ok(said > 6, `сказано ${said}`);
});
