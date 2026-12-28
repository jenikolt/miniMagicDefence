// «Живая карта» на слух, без браузера: призма, обрыв луча, вода, болото, погода. Запускает audio.test.mjs; можно и отдельно: node --test qa/audio-map.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { code, fakeAC, fakeCtx, foe, pack, prism, root, shot, tower } from './audio-kit.mjs';
const A = await import('data:text/javascript;base64,' + Buffer.from(await code()).toString('base64')),
  STEP = 1 / 30,
  packs = Object.fromEntries(Object.entries(A.PACKS).map(([n, { sr }]) => [n, pack(n, sr)])),
  bank = new A.Bank(9);
for (const n in packs) bank.records.put(n, packs[n]);
while (bank.left) bank.step();
function game(setup = () => {}) {
  const ctx = fakeCtx(A.Emitter),
    ac = fakeAC(),
    log = [];
  setup(ctx.sim, ctx);
  const s = new A.Sound(ctx);
  s.bank = bank;
  s.attach(ac);
  const real = s.engine.shot.bind(s.engine);
  s.engine.shot = (n, bus, gain, rate, at, gap) => {
    const ok = real(n, bus, gain, rate, at, gap);
    if (ok) log.push({ n, gain, rate, pan: at?.pan ?? 0, lp: at?.lp ?? 20000, at: ac.currentTime });
    return ok;
  };
  s.level();
  ctx.events.emit('start', { resumed: false });
  return {
    ctx,
    ac,
    s,
    log,
    names: () => log.splice(0).map(x => x.n),
    play(sec, ev = () => [], each = () => {}, dt = STEP) {
      for (let i = 0; i < Math.round(sec / dt); i++) {
        s.on(ev(i), true);
        s.update(dt);
        each(i);
        ac.go(dt);
      }
    },
  };
}
const quiet = ({ state: s }) => ((s.phase = 'calm'), (s.wave = 0)),
  weather = (...m) => sim => (quiet(sim), (sim.level.mission.modifiers = m)),
  /** Залить прямоугольник землёй g. */
  flood = (level, g, x0, z0, w, h) => {
    for (let z = z0; z < z0 + h; z++) for (let x = x0; x < x0 + w; x++) level.layers.ground[z * level.size + x] = g;
  },
  gainOf = l => l.a.g?.gain.value ?? 0;
test('новые наборы записей укладываются в 300 КБ', () => {
  const kb = ['prism', 'wild', 'sky'].reduce((s, n) => s + statSync(`${root}assets/audio/${n}.mp3`).size, 0) / 1024;
  console.log(`# прибавка ${kb.toFixed(0)} КБ`);
  assert.ok(kb < 300, String(kb));
});
test('призма: постройка, гибель и снос звучат своим голосом и один раз', () => {
  const g = game(({ state: s }) => s.relays.push(prism(5, 20, 20)));
  g.s.on([{ e: 'built', tower: 5, kind: 'relay' }], true);
  assert.deepEqual(g.names(), ['relay_up']);
  g.play(2);
  g.names();
  g.s.on([{ e: 'gone', tower: 5, cell: { x: 20, z: 20 }, kind: 'relay', why: 'broken' }], true);
  assert.deepEqual(g.names(), ['relay_down']);
  g.play(2);
  g.names();
  g.s.on([{ e: 'gone', tower: 5, cell: { x: 20, z: 20 }, kind: 'relay', why: 'sold' }], true);
  assert.deepEqual(g.names(), ['relay_off']);
  g.play(2);
  g.names();
  g.s.on([{ e: 'built', tower: 6, kind: 'spark' }], true);
  assert.deepEqual(g.names(), ['built']);
});
test('призма звенит, когда луч впервые прошёл через неё, и больше не звенит', () => {
  const g = game(({ state: s }) => (s.towers.push(tower(1, 'spark', 20, 20)), s.relays.push(prism(5, 24, 18)))),
    [c, d] = g.ctx.sim.state.crystals,
    aim = (q, to, via) => {
      q.tower = to;
      q.via = via;
      q.turning = 0.6;
      g.play(1.5, i => ((q.turning = Math.max(0, 0.6 - i * STEP)), i ? [] : [{ e: 'aimed', crystal: q.id, tower: to, auto: false }]));
      return g.names().filter(n => n !== 'hungry');
    };
  assert.deepEqual(aim(c, 1, [5]), ['turn', 'ring', 'lock']);
  assert.deepEqual(aim(c, 1, [5]), ['turn', 'lock']);
  assert.deepEqual(aim(d, 5, []), ['turn', 'lock']);
  // луч прямо на новую призму: только её звон, без второго поверх
  g.ctx.sim.state.relays.push(prism(6, 28, 18));
  assert.deepEqual(aim(d, 6, []), ['turn', 'ring']);
  // продолженная партия
  g.s.level();
  g.ctx.events.emit('start', { resumed: true });
  g.play(1);
  assert.ok(!g.names().includes('ring'));
});
test('обрыв луча: один звук на пачку, ясный за краем кадра, слышен при полном бое', () => {
  const kinds = ['spark', 'flame', 'frost'],
    g = game(({ state: s }) => {
      kinds.forEach((k, i) => s.towers.push(tower(i + 1, k, 20 + i * 4, 20)));
      s.towers.push(tower(9, 'spark', 2, 44));
      for (let i = 0; i < 200; i++) s.enemies.push(foe(i, 14 + (i % 20), 10 + ((i * 7) % 28)));
    }),
    war = i => [
      shot((i % 3) + 1, kinds[i % 3]),
      { e: 'death', enemy: i, kind: ['infantry', 'pack', 'armor'][i % 3], x: 22, z: 26, power: 1 },
      { e: 'strike', enemy: i, prey: i % 2 ? 'castle' : 1, amount: 1 },
    ];
  let deep = 1;
  g.play(5, war);
  g.names();
  g.play(1, i =>
    i
      ? war(i)
      : [
          ...war(i),
          { e: 'gone', tower: 5, cell: { x: 22, z: 22 }, kind: 'relay', why: 'broken' },
          ...[0, 1].flatMap(c => [
            { e: 'cut', crystal: c, tower: 9 },
            { e: 'aimed', crystal: c, tower: null, auto: true },
          ]),
        ],
    () => (deep = Math.min(deep, g.s.engine.duckMob.v)),
  );
  const cut = g.log.filter(x => x.n === 'cut');
  assert.equal(cut.length, 1);
  assert.ok(cut[0].lp >= 15000 && cut[0].pan < 0 && deep <= 0.4, JSON.stringify([cut[0], deep]));
  assert.equal(g.log.filter(x => x.n === 'relay_down').length, 1);
  assert.equal(g.log.filter(x => x.n === 'turn').length, 0, 'погасший луч не «поворачивается»');
});
test('петли погоды: внутри нет заметных событий, два голоса не сходятся за 10 минут', () => {
  for (const [n, [ra, rb]] of Object.entries(A.RATES)) {
    const p = packs.wild,
      { ch, sr } = A.slice(p, A.shiftOf(p), n, 0),
      d = ch[0],
      w = Math.round(sr * 0.05),
      e = [];
    for (let i = 0; i + w <= d.length; i += w) e.push(A.loud(d.subarray(i, i + w), sr, true));
    const s = [...e].sort((a, b) => a - b),
      mid = s[s.length >> 1],
      out = s.at(-1) - mid;
    // совпадение обеих фаз: вернулась первая петля — где вторая
    const [la, lb] = [d.length / sr / ra, d.length / sr / rb];
    let near = 9;
    for (let t = la; t < 600; t += la) near = Math.min(near, Math.abs(t / lb - Math.round(t / lb)) * lb);
    console.log(`# ${n}: самый громкий миг +${out.toFixed(1)} дБ, расхождение голосов не меньше ${(near * 1000).toFixed(0)} мс`);
    assert.ok(out < 6, `${n}: +${out.toFixed(1)} дБ`);
    assert.ok(near > 0.05, `${n}: ${near}`);
  }
});
test('гроза 10 минут: гром редок, далёк и разный; дождь дышит; птиц и сверчков нет', () => {
  const g = game(weather('storm')),
    rain = [];
  g.play(600, undefined, i => i % 10 === 0 && i > 100 && rain.push(gainOf(g.s.weather.loops.rain)), 0.1);
  const t = g.log.filter(x => x.n === 'thunder'),
    gaps = t.slice(1).map((x, i) => x.at - t[i].at);
  console.log(`# гром: ${t.length} за 10 минут, промежутки ${Math.min(...gaps).toFixed(0)}–${Math.max(...gaps).toFixed(0)} с`);
  assert.ok(t.length >= 5 && t.length <= 16 && t[0].at >= 10, String(t.length));
  assert.ok(Math.min(...gaps) >= 39 && t.every(x => x.lp <= 1600 && x.gain <= 1.1));
  assert.ok(Math.max(...rain) > Math.min(...rain) * 1.6 && Math.min(...rain) > 0.1, 'дождь то сильнее, то слабее');
  assert.ok(!g.log.some(x => ['owl', 'bird'].includes(x.n)) && !g.s.loops.crickets.on);
});
test('засуха: порывы и шорох травы; туман: глухо и без отзвука; обычная карта прежняя', () => {
  const g = game(weather('drought')),
    wind = [],
    reeds = [];
  g.play(120, undefined, i => i > 50 && (wind.push(g.s.loops.wind.g.gain.value), reeds.push(gainOf(g.s.weather.loops.reeds))), 0.1);
  assert.ok(Math.max(...wind) > Math.min(...wind) * 1.6 && Math.max(...reeds) > Math.min(...reeds) * 2);
  const f = game(({ state, level }) => (weather('fog')({ state, level }), state.towers.push(tower(1, 'spark', 24, 24), tower(2, 'spark', 34, 17))));
  f.play(1);
  const { engine } = f.s;
  assert.ok(engine.haze.v <= 1200 && engine.echoMob.v < 0.08);
  f.s.on([shot(1, 'spark')], true);
  f.play(0.2);
  f.s.on([shot(2, 'spark')], true);
  const [a, b] = f.log.filter(x => x.n === 'spark');
  assert.ok(a.lp > 15000 && b.lp < 6000, `середина ${a.lp}, край ${b.lp}`);
  // следующая карта без условий: всё возвращается
  f.ctx.sim.level.mission.modifiers = [];
  f.s.level();
  f.play(1);
  assert.ok(engine.haze.v === 24000 && engine.echoMob.v === 0.16);
  const { rain, water, reeds: r } = f.s.weather.loops;
  assert.ok(!rain.on && !water.on && !r.on);
});
test('вода слышна, когда она в кадре, с её стороны; места опрашиваются редко', () => {
  let seen = true,
    asked = 0;
  const g = game((sim, ctx) => {
      quiet(sim);
      flood(sim.level, 2, 28, 10, 8, 20);
      ctx.stage.sees = () => (asked++, seen);
    }),
    { water, reeds } = g.s.weather.loops;
  g.play(4);
  assert.ok(gainOf(water) > 0.4 && water.b.p.pan.value > 0.3 && !reeds.on, `${gainOf(water)}`);
  assert.ok(asked / 4 <= 200, `проверок в секунду: ${asked / 4}`);
  seen = false;
  g.play(12);
  assert.ok(!water.on, 'вода ушла из кадра');
});
test('болото: пузыри и лягушки редки, в бою лягушки молчат', () => {
  const g = game(sim => (quiet(sim), flood(sim.level, 3, 14, 18, 7, 7)));
  g.play(180, undefined, undefined, 0.1);
  const of = n => g.log.filter(x => x.n === n).length;
  console.log(`# болото за 3 минуты: пузырей ${of('bubble')}, кваканий ${of('frog')}`);
  assert.ok(of('bubble') >= 12 && of('bubble') <= 60 && of('frog') >= 4 && of('frog') <= 60);
  assert.ok(g.s.weather.loops.reeds.on && !g.s.weather.loops.water.on);
  const s = g.ctx.sim.state;
  s.phase = 'wave';
  g.play(5);
  g.log.length = 0;
  g.play(60, undefined, undefined, 0.1);
  assert.equal(of('frog'), 0);
  assert.ok(of('bubble') > 0);
});
test('сто карт с разной погодой не копят источники', () => {
  const g = game();
  for (let i = 0; i < 100; i++) {
    g.ctx.sim.level.mission.modifiers = [['storm'], ['drought', 'fog'], [], ['fog', 'storm']][i % 4];
    g.s.level();
    g.ctx.events.emit('start', { resumed: false });
    g.play(0.5);
  }
  g.ctx.sim.level.mission.modifiers = [];
  g.s.level();
  g.play(15);
  assert.ok(g.ac.all.length < 40, String(g.ac.all.length));
});
