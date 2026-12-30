// «Небо и глубина» на слух, без браузера: Луч, предупреждения, заклинания, особые враги. Запускает audio.test.mjs; можно и отдельно: node --test qa/audio-sky.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { code, fakeAC, fakeCtx, foe, pack, prism, root, shot, tower } from './audio-kit.mjs';
const A = await import('data:text/javascript;base64,' + Buffer.from(await code()).toString('base64')),
  STEP = 1 / 30,
  packs = Object.fromEntries(Object.entries(A.PACKS).map(([n, { sr }]) => [n, pack(n, sr)])),
  bank = new A.Bank(9),
  TOWERS = ['spark', 'flame', 'frost', 'ray', 'gale', 'depth'],
  FOES = ['infantry', 'pack', 'armor', 'flyer', 'digger', 'siege', 'leech', 'shaman'],
  takes = n => {
    const { pack: q, takes: l } = A.CLIPS[n],
      p = packs[q];
    return l.map((_, i) => {
      const { ch, sr } = A.slice(p, A.shiftOf(p), n, i);
      return { d: ch[0], sr };
    });
  };
for (const n in packs) bank.records.put(n, packs[n]);
while (bank.left) bank.step();
function game(setup = () => {}) {
  const ctx = fakeCtx(A.Emitter),
    ac = fakeAC(),
    log = [];
  setup(ctx.sim.state, ctx);
  const s = new A.Sound(ctx);
  s.bank = bank;
  s.attach(ac);
  const real = s.engine.shot.bind(s.engine);
  s.engine.shot = (n, bus, gain, rate, at, gap) => {
    const ok = real(n, bus, gain, rate, at, gap);
    if (ok) log.push({ n, bus, gain: gain * (at?.gain ?? 1), rate, pan: at?.pan ?? 0, lp: at?.lp ?? 20000, at: ac.currentTime });
    return ok;
  };
  s.level();
  ctx.events.emit('start', { resumed: false });
  const g = {
    ctx,
    ac,
    s,
    log,
    st: ctx.sim.state,
    names: () => log.splice(0).map(x => x.n),
    of: n => log.filter(x => x.n === n),
    play(sec, ev = () => [], each = () => {}) {
      for (let i = 0; i < Math.round(sec / STEP); i++) {
        s.on(ev(i), true);
        s.update(STEP);
        each(i);
        ac.go(STEP);
      }
    },
    /** Одно событие в тишине: что прозвучало. */
    one(...e) {
      g.play(3);
      g.names();
      s.on(e, true);
      return g.names();
    },
  };
  return g;
}
/** Доля энергии и середина спектра — грубо, по полосам в треть октавы. */
function bands({ d, sr }) {
  const out = [];
  for (let f = 80; f < 9000; f *= 1.12) {
    const c = 2 * Math.cos((2 * Math.PI * f) / sr);
    let e = 0;
    for (let at = 0; at < Math.max(1, d.length - 1024); at += 2048) {
      let a = 0,
        b = 0;
      for (let i = 0; i < 2048; i++) {
        const y = (d[at + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / 2048)) + c * a - b;
        b = a;
        a = y;
      }
      e += a * a + b * b - c * a * b;
    }
    out.push([f, e * f]);
  }
  return out;
}
const centre = t => {
    const s = bands(t),
      e = s.reduce((a, x) => a + x[1], 0);
    return 2 ** (s.reduce((a, [f, p]) => a + Math.log2(f) * p, 0) / e);
  },
  mean = l => Math.exp(l.reduce((a, x) => a + Math.log(x), 0) / l.length);
test('прибавка третьей итерации — не больше 350 КБ', () => {
  const kb = ['towers', 'spells', 'foes'].reduce((s, n) => s + statSync(`${root}assets/audio/${n}.mp3`).size, 0) / 1024;
  console.log(`# прибавка ${kb.toFixed(0)} КБ`);
  assert.ok(kb <= 350, String(kb));
});
test('записи-источники: имена не повторяются, у каждого звука есть строка в SOURCES.md', () => {
  // повтор имени молча подменил бы запись в старом звуке
  const names = [...readFileSync(root + 'tools/audio/sources.mjs', 'utf8').matchAll(/^\s+(\w+): \[/gm)].map(m => m[1]),
    twice = names.filter((n, i) => names.indexOf(n) !== i),
    md = readFileSync(root + 'assets/audio/SOURCES.md', 'utf8');
  assert.ok(names.length > 70);
  assert.deepEqual(twice, []);
  for (const n in A.CLIPS) assert.match(md, new RegExp(`^\\| \`${n}\` \\| (?!undefined).+ \\| \\[`, 'm'), n);
});
test('шесть башен узнаются: порыв между пламенем и искрой и без щелчка, удар Глубины ниже всех', () => {
  const f = Object.fromEntries(['spark', 'flame', 'gale', 'depth'].map(n => [n, mean(takes(n).map(centre))])),
    /** Доля секунды до половины пика: искра бьёт сразу, порыв налетает. */
    rise = n =>
      Math.min(
        ...takes(n).map(({ d, sr }) => {
          const p = d.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
          return d.findIndex(x => Math.abs(x) > p * 0.5) / sr;
        }),
      );
  console.log('#', Object.entries(f).map(([n, x]) => `${n} ${x.toFixed(0)} Гц`).join(', '), `порыв нарастает ${(rise('gale') * 1000).toFixed(0)} мс`);
  assert.ok(f.depth * 1.5 < f.flame && f.flame * 1.8 < f.gale && f.gale * 1.4 < f.spark, JSON.stringify(f));
  assert.ok(rise('gale') > 0.015 && rise('depth') < 0.02);
  assert.ok(A.CLIPS.gale.takes.length >= 4 && A.CLIPS.depth.takes.length >= 4);
});
test('громкость: заклинания крупнее башен, предупреждения над боем, гибель тише всего важного', () => {
  const lv = n => A.LEVELS[n],
    shots = Math.max(...TOWERS.filter(n => n !== 'ray').map(lv));
  for (const n of ['cast_meteor', 'impact', 'cast_quake', 'cast_dome', 'cast_tide']) {
    assert.ok(lv(n) >= shots + 5, n);
    assert.ok(takes(n).every(t => t.d.length / t.sr > 0.9), `${n} короче секунды`);
    assert.ok(lv(n) <= lv('castle'), `${n} громче удара по замку`);
  }
  for (const n of ['rise', 'surface', 'boulder']) assert.ok(lv(n) >= shots + 3 && lv(n) <= lv('castle') - 2, n);
  for (const n of FOES) {
    assert.ok(lv('castle') - lv('die_' + n) >= 10, n);
    assert.ok(A.CLIPS['die_' + n].takes.length >= 3, n);
  }
  for (const n of ['built_gale', 'built_ray', 'built_depth', 'crest']) assert.ok(lv(n) <= lv('built'), n);
  for (const n of ['ray', 'dig', 'wings']) assert.ok(lv(n) <= lv('horde'), n);
});
test('предупреждения слышны и в телефоне: ниже 350 Гц остаётся не всё', () => {
  for (const n of ['rise', 'surface', 'boulder', 'dome_hit', 'impact', 'cast_quake']) {
    const drop = takes(n).map(({ d, sr }) => {
      const h = Math.exp((-2 * Math.PI * 350) / sr),
        o = Float32Array.from(d);
      for (let q = 0; q < 3; q++) {
        let y = 0,
          px = 0;
        for (let i = 0; i < o.length; i++) {
          const x = o[i];
          y = h * (y + x - px);
          px = x;
          o[i] = y;
        }
      }
      return A.loud(d, sr) - A.loud(o, sr);
    });
    console.log(`# ${n}: без низа тише на ${drop.map(x => x.toFixed(1)).join(', ')} дБ`);
    assert.ok(Math.max(...drop) < (['impact', 'cast_quake'].includes(n) ? 9 : 7.5), `${n}: ${drop}`);
  }
});
test('Луч: один ровный голос на все башни, громче и выше с накалом; на паузе, без цели и без маны молчит', () => {
  const g = game(s => [18, 22, 26, 30].forEach((x, i) => s.towers.push(tower(i + 1, 'ray', x, 24)))),
    { ray } = g.s.sky,
    fire = () => g.st.towers.map(t => shot(t.id, 'ray')),
    now = () => [ray.g?.gain.value ?? 0, ray.src?.playbackRate.value ?? 0];
  g.play(1, i => (i % 6 ? [] : fire()));
  assert.ok(!ray.on, 'никто не жжёт — молчит');
  const [t] = g.st.towers;
  t.target = 5;
  g.play(1, i => (i % 6 ? [] : [shot(1, 'ray')]));
  const cold = now();
  t.heat = 1;
  g.play(1, i => (i % 6 ? [] : [shot(1, 'ray')]));
  const hot = now();
  assert.ok(hot[0] > cold[0] * 1.8 && hot[1] > cold[1] * 1.4 && hot[1] < 1.6, JSON.stringify([cold, hot]));
  for (const q of g.st.towers) Object.assign(q, { target: 5, heat: 1 });
  g.play(1, i => (i % 6 ? [] : fire()));
  assert.ok(now()[0] < hot[0] * 1.6 && g.ac.all.filter(s => s.loop && s.buffer === ray.src.buffer).length === 1, 'четыре башни — один голос');
  assert.equal(g.log.filter(x => TOWERS.includes(x.n)).length, 0, 'отдельных выстрелов нет');
  g.ctx.run.paused = true;
  g.play(1.2);
  assert.ok(!ray.on, 'пауза');
  g.ctx.run.paused = false;
  g.play(0.5);
  assert.ok(ray.on);
  for (const q of g.st.towers) q.hungry = true;
  g.play(1.2);
  assert.ok(!ray.on, 'без маны не жжёт');
});
test('петля Луча ровная: внутри нет ни толчков, ни провалов', () => {
  const [{ d, sr }] = takes('ray'),
    w = Math.round(sr * 0.1),
    e = [];
  for (let i = 0; i + w <= d.length; i += w) e.push(A.loud(d.subarray(i, i + w), sr, true));
  const s = [...e].sort((a, b) => a - b),
    [lo, hi] = [s[Math.floor(s.length * 0.03)], s.at(-1)];
  console.log(`# луч: размах ${(hi - lo).toFixed(1)} дБ`);
  assert.ok(hi - lo < 4, `${hi - lo}`);
});
test('землекоп: предупреждение в начале подъёма, один раз; в продолженной партии — снова', () => {
  const g = game(s => s.enemies.push(foe(7, 30, 20, 'digger')));
  g.play(1);
  assert.equal(g.of('rise').length, 0);
  assert.ok(g.s.sky.dig.on, 'ход под землёй слышен');
  g.st.enemies[0].rise = 3;
  g.play(2.9);
  assert.equal(g.of('rise').length, 1);
  assert.ok(g.of('rise')[0].at < 1.1 && g.of('rise')[0].pan > 0.1 && g.of('rise')[0].bus === 'main');
  g.s.level();
  g.ctx.events.emit('start', { resumed: true });
  g.log.length = 0;
  g.play(0.5);
  assert.equal(g.of('rise').length, 1, 'после перезагрузки');
  g.ctx.run.paused = true;
  g.st.enemies.push(Object.assign(foe(8, 20, 20, 'digger'), { rise: 3 }));
  g.play(1);
  assert.equal(g.of('rise').length, 1, 'на паузе молчит');
  g.ctx.run.paused = false;
  g.play(0.2);
  assert.equal(g.of('rise').length, 2, 'после паузы — сразу');
});
/** Полный бой: 200 врагов всех видов, десять башен всех видов. */
const crowd = s => {
    for (let i = 0; i < 10; i++) s.towers.push(Object.assign(tower(i + 1, TOWERS[i % 6], 19 + ((i * 5) % 11), 19 + ((i * 7) % 11)), { target: i % 6 === 3 ? 1 : null, heat: 0.8 }));
    for (let i = 0; i < 200; i++) s.enemies.push(foe(i + 100, 14 + (i % 20), 10 + ((i * 7) % 28), FOES[i % 8]));
  },
  battle = i => [
    shot((i % 10) + 1, TOWERS[(i % 10) % 6]),
    { e: 'death', enemy: 9000 + i, kind: FOES[i % 8], x: 22, z: 26, power: 1, layer: 'ground' },
    { e: 'strike', enemy: 100 + ((i * 8) % 200), prey: i % 3 ? 1 : 'castle', amount: 1 },
    { e: 'ward', enemy: 100 + (i % 200), broken: i % 2 === 0 },
    ...(i % 9 ? [] : [{ e: 'down', enemy: 103 }]),
    ...(i % 15 ? [] : [{ e: 'lob', enemy: 105, lob: 1 }, { e: 'shield', enemy: 107, hits: [100] }, { e: 'drink', enemy: 106, crystal: 0 }]),
  ];
test('предупреждения пробиваются сквозь полный бой; дюжина разом — не дюжина звуков', () => {
  const g = game(crowd);
  let voices = 0,
    fresh = 1000;
  g.play(6, battle, () => (voices = Math.max(voices, g.s.engine.voices.size)));
  // поодиночке, раз в три секунды: слышно каждое
  for (const [n, start] of Object.entries({
    rise: () => (g.st.enemies.push(Object.assign(foe(++fresh, 20, 28, 'digger'), { rise: 3 })), []),
    surface: () => [{ e: 'surface', enemy: 104, x: 20, z: 28, forced: false }],
    boulder: () => [{ e: 'strike', enemy: 105, prey: 2, amount: 7 }],
  })) {
    g.log.length = 0;
    for (let k = 0; k < 4; k++) g.play(3, i => [...battle(i), ...(i === 5 ? start() : [])]);
    const l = g.of(n);
    assert.equal(l.length, 4, `${n}: ${l.length} из 4`);
    assert.ok(Math.min(...l.map(x => x.gain)) > 0.6 && l.every(x => x.lp >= 4000 && x.bus === 'main'), `${n}: ${l.map(x => x.gain.toFixed(2))}`);
    // дюжина в одном шаге и ещё дюжина вразнобой за три секунды
    g.play(6, battle);
    g.log.length = 0;
    g.play(1.5, i => [...battle(i), ...(i ? [] : Array.from({ length: 12 }, start).flat())]);
    assert.equal(g.of(n).length, 1, `${n}: разом ${g.of(n).length}`);
    g.play(6, battle);
    g.log.length = 0;
    g.play(4, i => [...battle(i), ...(i % 8 || i > 90 ? [] : start())]);
    const many = g.of(n);
    console.log(`# ${n}: дюжина за 3 с — ${many.length}, сила ${many.map(x => x.gain.toFixed(2)).join(' ')}`);
    assert.ok(many.length >= 3 && many.length <= 8 && many.at(-1).gain < many[0].gain * 0.75, `${n}: ${many.length}`);
  }
  assert.ok(voices <= 26, String(voices));
});
test('из пачки предупреждений звучит то, что ближе к замку; выброшенный дрожью — тише', () => {
  const g = game();
  g.s.on([[8, 8], [30, 22], [44, 40]].map(([x, z], i) => ({ e: 'surface', enemy: i, x, z, forced: false })), true);
  assert.equal(g.of('surface').length, 1);
  assert.ok(Math.abs(g.of('surface')[0].pan - (((30 - 22) * 40) / 640) * 0.65) < 0.02, String(g.of('surface')[0].pan));
  const own = g.of('surface')[0].gain;
  g.play(8);
  g.log.length = 0;
  g.s.on([{ e: 'surface', enemy: 9, x: 30, z: 22, forced: true }], true);
  assert.ok(g.of('surface')[0].gain < own * 0.8);
});
test('купол под градом ударов: первый ясный, дальше тише и не чаще пяти в секунду', () => {
  const g = game();
  g.play(4, () => [1, 2, 3].map(() => ({ e: 'blocked', dome: 1, x: 24, z: 28 })));
  const l = g.of('dome_hit');
  assert.ok(l.length > 8 && l.length <= 20, String(l.length));
  assert.ok(l.at(-1).gain < l[0].gain * 0.65, `${l[0].gain} → ${l.at(-1).gain}`);
});
test('снаряд осадного: глыба по башне вместо удара, по замку — вместе с ним; помнит погибшего и пережитую перезагрузку', () => {
  const g = game(s => (s.towers.push(tower(1, 'spark', 20, 20)), s.lobs.push({ id: 3, enemy: 50, x0: 30, z0: 30 })));
  assert.deepEqual(g.one({ e: 'strike', enemy: 50, prey: 1, amount: 7 }), ['boulder'], 'снаряд из сохранения');
  assert.deepEqual(g.one({ e: 'strike', enemy: 51, prey: 1, amount: 1 }), ['hit'], 'обычный удар');
  assert.deepEqual(g.one({ e: 'lob', enemy: 52, lob: 3 }), ['lob']);
  assert.deepEqual(g.one({ e: 'strike', enemy: 52, prey: 'castle', amount: 7 }).sort(), ['boulder', 'castle']);
});
test('каждое событие третьей итерации звучит своим голосом и один раз', () => {
  const g = game(s => {
      s.enemies.push(...FOES.map((k, i) => foe(i + 1, 26, 26, k)));
      s.towers.push(tower(20, 'gale', 20, 20), tower(21, 'ray', 22, 20), tower(22, 'depth', 24, 20));
      s.relays.push(Object.assign(prism(23, 28, 20), { crest: true }), prism(24, 30, 20));
    }),
    at = { x: 26, z: 26 },
    die = kind => ({ e: 'death', enemy: 99, kind, x: 26, z: 26, power: 1, layer: 'ground' });
  for (const [want, e] of [
    [['gale'], shot(20, 'gale')],
    [[], shot(21, 'ray')],
    [['depth'], shot(22, 'depth')],
    [['built_gale'], { e: 'built', tower: 20, kind: 'gale' }],
    [['built_ray'], { e: 'built', tower: 21, kind: 'ray' }],
    [['built_depth'], { e: 'built', tower: 22, kind: 'depth' }],
    [['crest'], { e: 'built', tower: 23, kind: 'relay' }],
    [['relay_up'], { e: 'built', tower: 24, kind: 'relay' }],
    ...['meteor', 'quake', 'dome', 'tide'].map(spell => [['cast_' + spell], { e: 'cast', spell, at, r: 2 }]),
    [['impact'], { e: 'impact', at, r: 2, hits: [] }],
    [['dome_hit'], { e: 'blocked', dome: 1, ...at }],
    [['surface'], { e: 'surface', enemy: 5, ...at, forced: false }],
    [['burrow'], { e: 'burrow', enemy: 5, ...at }],
    [['lob'], { e: 'lob', enemy: 6, lob: 1 }],
    [['drink'], { e: 'drink', enemy: 7, crystal: 0 }],
    [['sated'], { e: 'sated', enemy: 7 }],
    [['shield'], { e: 'shield', enemy: 8, hits: [1] }],
    [[], { e: 'ward', enemy: 1, broken: false }],
    [['ward'], { e: 'ward', enemy: 1, broken: true }],
    [['down'], { e: 'down', enemy: 4 }],
    [['takeoff'], { e: 'takeoff', enemy: 4 }],
    ...FOES.map(k => [['die_' + k], die(k)]),
  ])
    assert.deepEqual(g.one(e), want, JSON.stringify(e));
  assert.ok(g.s.sky.wings.on, 'крылья');
});
test('щит шамана и купол не спутать: щит вдвое короче и на октаву выше', () => {
  const [w, h] = ['ward', 'dome_hit'].map(n => ({ c: mean(takes(n).map(centre)), s: mean(takes(n).map(t => t.d.length / t.sr)) }));
  console.log(`# щит ${w.c.toFixed(0)} Гц ${w.s.toFixed(2)} с, купол ${h.c.toFixed(0)} Гц ${h.s.toFixed(2)} с`);
  assert.ok(w.c > h.c * 2 && h.s > w.s * 2);
  // купол глух и звонок сразу: есть и низ, и чистая нота выше 500 Гц
  for (const t of takes('dome_hit')) {
    const b = bands(t),
      sum = (a, z) => b.filter(([f]) => f >= a && f < z).reduce((s, x) => s + x[1], 0),
      all = sum(0, 1e5);
    assert.ok(sum(0, 450) > all * 0.1 && sum(500, 9000) > all * 0.1, `низ ${(sum(0, 450) / all).toFixed(2)}, звон ${(sum(500, 9000) / all).toFixed(2)}`);
  }
});
test('полный бой 60 с и сто партий: голосов не больше предела, источники не копятся, прежние звуки не пропали', () => {
  const g = game(crowd);
  let most = 0;
  g.play(20, battle, () => {
    const by = {};
    for (const v of g.s.engine.voices) by[v.name] = (by[v.name] ?? 0) + 1;
    for (const n in by) assert.ok(by[n] <= 3, `${n}: ${by[n]}`);
    most = Math.max(most, g.s.engine.voices.size);
  });
  const had = g.ac.all.length;
  g.play(40, battle);
  assert.ok(most <= 26 && g.ac.all.length < had + 12, `${most}, ${had} → ${g.ac.all.length}`);
  const n = Object.fromEntries([...TOWERS, 'castle', 'hit'].map(k => [k, g.of(k).length]));
  console.log('# за минуту', JSON.stringify(n), 'голосов до', most);
  for (const k of TOWERS) if (k !== 'ray') assert.ok(n[k] > 60, `${k}: ${n[k]}`);
  assert.ok(n.castle > 60);
  for (let i = 0; i < 100; i++) {
    g.s.level();
    g.ctx.events.emit('start', { resumed: false });
    g.play(0.2, battle);
  }
  g.st.enemies.length = g.st.towers.length = 0;
  g.s.level();
  g.play(12);
  assert.ok(g.ac.all.length < 40 && !g.s.sky.ray.on && !g.s.sky.wings.on && !g.s.sky.dig.on, String(g.ac.all.length));
});
