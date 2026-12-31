// Вожаки, пути башен и сочетания на слух, без браузера. Запускает audio.test.mjs; можно и отдельно: node --test qa/audio-lords.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { code, fakeAC, fakeCtx, foe, pack, root, shot, tower } from './audio-kit.mjs';
const A = await import('data:text/javascript;base64,' + Buffer.from(await code()).toString('base64')),
  STEP = 1 / 30,
  LORDS = ['warlord', 'brood', 'wyrm', 'mole'],
  WAYS = ['spark', 'flame', 'frost', 'gale', 'depth'],
  bank = new A.Bank(9),
  packs = Object.fromEntries(Object.entries(A.PACKS).map(([n, { sr }]) => [n, pack(n, sr)])),
  takes = n =>
    A.CLIPS[n].takes.map((_, i) => {
      const p = packs[A.CLIPS[n].pack],
        { ch, sr } = A.slice(p, A.shiftOf(p), n, i);
      return { d: ch[0], sr };
    });
for (const n in packs) bank.records.put(n, packs[n]);
while (bank.left) bank.step();
function game(setup = () => {}, resumed = false) {
  const ctx = fakeCtx(A.Emitter),
    ac = fakeAC(),
    log = [],
    ducks = [];
  setup(ctx.sim.state, ctx);
  const s = new A.Sound(ctx);
  s.bank = bank;
  s.attach(ac);
  const real = s.engine.shot.bind(s.engine),
    duck = s.engine.duck.bind(s.engine);
  s.engine.shot = (n, bus, gain, rate, at, ...o) => {
    const ok = real(n, bus, gain, rate, at, ...o);
    if (ok) log.push({ n, bus, gain: gain * (at?.gain ?? 1), pan: at?.pan ?? 0, lp: at?.lp ?? 20000, at: ac.currentTime });
    return ok;
  };
  s.engine.duck = (sec, deep) => (ducks.push([sec, deep]), duck(sec, deep));
  s.level();
  ctx.events.emit('start', { resumed });
  const g = {
    ctx,
    ac,
    s,
    log,
    ducks,
    st: ctx.sim.state,
    of: n => log.filter(x => x.n === n),
    playing: n => [...s.engine.voices].some(v => v.name === n),
    play(sec, ev = () => [], each = () => {}) {
      for (let i = 0; i < Math.round(sec / STEP); i++) {
        s.on(ev(i), true);
        s.update(STEP);
        each(i);
        ac.go(STEP);
      }
    },
    one: e => {
      log.length = 0;
      s.on([e], true);
      return log.map(x => x.n);
    },
  };
  return g;
}
const lord = (id, kind, x = 28, z = 26) => Object.assign(foe(id, x, z, kind), { layer: kind === 'wyrm' ? 'air' : 'ground', hp: 500, omen: 0 }),
  trick = (enemy, kind, stage) => ({ e: 'trick', enemy, kind, stage, at: { x: 26, z: 26 }, r: 2, hits: [], tower: null }),
  death = (enemy, kind) => ({ e: 'death', enemy, kind, x: 26, z: 26, power: 3, layer: 'ground' });
test('прибавка пятой итерации — не больше 350 КБ, отдельными наборами в конце очереди', () => {
  const kb = ['ways', 'lords'].reduce((s, n) => s + statSync(`${root}assets/audio/${n}.mp3`).size, 0) / 1024;
  console.log(`# прибавка ${kb.toFixed(0)} КБ`);
  assert.ok(kb <= 350, String(kb));
  assert.deepEqual(Object.keys(A.PACKS).slice(-2), ['ways', 'lords']);
});
test('вожак: выход, замах, приём, срыв и гибель — своим голосом, на шине решений, каждый один раз', () => {
  for (const k of LORDS) {
    const g = game(s => s.enemies.push(lord(1, k)));
    assert.deepEqual(g.one({ e: 'spawn', enemy: 1, gate: 0 }), ['lord_' + k]);
    g.play(3);
    const q = g.st.enemies[0];
    q.omen = 1.5;
    assert.deepEqual(g.one(trick(1, k, 'omen')), ['omen_' + k]);
    assert.ok(g.log[0].bus === 'main' && g.log[0].gain > 0.85 && g.log[0].lp >= 15000, JSON.stringify(g.log[0]));
    g.play(0.8);
    assert.equal(g.of('omen_' + k).length, 1, 'состояние не повторяет событие');
    q.omen = 0;
    assert.deepEqual(g.one(trick(1, k, 'strike')), ['trick_' + k]);
    assert.ok(!g.playing('omen_' + k), 'приём обрывает замах');
    g.play(2);
    q.omen = 1.5;
    g.one(trick(1, k, 'omen'));
    q.omen = 0;
    assert.deepEqual(g.one(trick(1, k, 'broken')), ['balk_' + k]);
    g.play(2);
    // рядом с гибелью рядового: вожак не попадает под общий предел
    g.log.length = 0;
    g.s.on([death(50, 'infantry'), death(1, k)], true);
    assert.deepEqual(g.log.map(x => x.n), ['die_infantry', 'die_' + k]);
  }
});
test('обычный враг темы не получает; двое вожаков представляются по очереди', () => {
  const g = game(s => s.enemies.push(foe(1, 30, 20), lord(2, 'wyrm'), lord(3, 'mole')));
  assert.deepEqual(g.one({ e: 'spawn', enemy: 1, gate: 0 }), []);
  g.log.length = 0;
  g.s.on([2, 3].map(enemy => ({ e: 'spawn', enemy, gate: 0 })), true);
  g.play(4);
  const [a, b] = [g.of('lord_wyrm'), g.of('lord_mole')];
  assert.ok(a.length === 1 && b.length === 1 && b[0].at - a[0].at >= 1.8, JSON.stringify([a, b]));
});
test('замах молчит на паузе и предупреждает заново; в продолженной партии — тоже; купол и смерть его обрывают', () => {
  const g = game(s => s.enemies.push(Object.assign(lord(1, 'mole'), { omen: 1.8 })), true);
  g.play(0.2);
  assert.equal(g.of('omen_mole').length, 1, 'продолженная партия');
  g.ctx.run.paused = true;
  g.play(0.3);
  assert.ok(!g.playing('omen_mole'), 'пауза');
  g.ctx.run.paused = false;
  g.play(0.2);
  assert.equal(g.of('omen_mole').length, 2, 'после паузы');
  // купол принял приём: события strike не будет
  g.st.enemies[0].omen = 0;
  g.play(0.1);
  assert.ok(!g.playing('omen_mole'));
  g.st.enemies[0].omen = 1.8;
  g.play(0.2);
  g.st.enemies.length = 0;
  g.play(0.1);
  assert.ok(!g.playing('omen_mole'), 'вожака нет');
});
test('порядок важности: под замахом поломка, землекоп, заклинание и жалоба тише, удар по замку — нет', () => {
  const g = game(s => (s.enemies.push(lord(1, 'brood')), s.towers.push(tower(5, 'spark', 22, 22)))),
    gone = { e: 'gone', tower: 5, cell: { x: 22, z: 22 }, kind: 'spark', why: 'broken' },
    others = [gone, { e: 'surface', enemy: 9, x: 24, z: 28, forced: false }, { e: 'cast', spell: 'tide', at: { x: 24, z: 24 }, r: 2 }];
  for (const e of others) {
    const calm = (g.one(e), g.log[0].gain);
    g.play(6);
    g.st.enemies[0].omen = 1.4;
    g.one(trick(1, 'brood', 'omen'));
    g.play(0.1);
    g.one(e);
    assert.ok(g.log[0].gain < calm * 0.88, `${e.e}: ${g.log[0].gain} против ${calm}`);
    g.st.enemies[0].omen = 0;
    g.play(6);
  }
  const hit = { e: 'strike', enemy: 3, prey: 'castle', amount: 1 };
  g.one(hit);
  const own = g.log[0].gain;
  g.play(6);
  g.st.enemies[0].omen = 1.4;
  g.s.on([trick(1, 'brood', 'omen')], true);
  g.play(0.2);
  g.log.length = 0;
  g.play(1, i => (i ? [] : [hit]));
  const [c] = g.of('castle');
  assert.ok(c && c.gain > own * 0.88, 'удар по замку под замахом в полную силу');
});
test('громкость: замах тише удара по замку и не тише поломки; всё новое на своём месте', () => {
  const lv = n => A.LEVELS[n];
  for (const k of LORDS) {
    const o = lv('omen_' + k);
    assert.ok(o <= lv('castle') - 2 && o >= lv('broken'), k);
    for (const p of ['lord_', 'trick_', 'die_']) assert.ok(lv(p + k) <= o && lv(p + k) >= lv('spark') + 5, p + k);
    assert.ok(lv('balk_' + k) < o - 2, k);
    assert.ok(A.CLIPS['omen_' + k].takes.length >= 2);
  }
  for (const k of WAYS) for (const p of 'ab') assert.ok(Math.abs(lv(`${k}_${p}`) - lv(k)) <= 1, k + p);
  for (const c of ['shatter', 'spread', 'crack']) assert.ok(lv('combo_' + c) <= lv('hit') - 1, c);
});
test('замах слышен сразу: за 0.35 с набирает силу и держит её до приёма', () => {
  for (const k of LORDS)
    for (const { d, sr } of takes('omen_' + k)) {
      const w = Math.round(sr * 0.05),
        e = Array.from({ length: Math.floor(d.length / w) }, (_, i) => A.loud(d.subarray(i * w, i * w + w), sr)),
        top = Math.max(...e),
        early = Math.max(...e.slice(0, 7)),
        // без провалов: ни в одной четверти секунды замах не пропадает
        still = Math.min(...Array.from({ length: e.length - 6 }, (_, i) => Math.max(...e.slice(i, i + 5))));
      console.log(`# замах ${k}: ${(d.length / sr).toFixed(2)} с, за 0.35 с до ${(early - top).toFixed(1)} дБ, тише всего ${(still - top).toFixed(1)}`);
      assert.ok(early >= top - 3.5 && still >= top - 9, k);
      // правила держат замах 1.4–2 с: звук не короче и не намного длиннее
      assert.ok(d.length / sr >= 1.35 && d.length / sr <= 2.05, k);
    }
});
/** Доля энергии по третям октавы. */
function spectrum({ d, sr }) {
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
const centre = n => {
  const l = takes(n).map(t => {
    const s = spectrum(t),
      e = s.reduce((a, x) => a + x[1], 0);
    return s.reduce((a, [f, p]) => a + Math.log2(f) * p, 0) / e;
  });
  return 2 ** (l.reduce((a, x) => a + x, 0) / l.length);
};
test('путь слышен и остаётся своей стихией: ближе к своей башне, чем к чужим, но не она', () => {
  const base = Object.fromEntries(WAYS.map(k => [k, centre(k)]));
  for (const k of WAYS)
    for (const p of 'ab') {
      const n = `${k}_${p}`,
        c = centre(n),
        far = q => Math.abs(Math.log2(c / base[q])),
        len = x => takes(x).reduce((s, t) => s + t.d.length / t.sr, 0) / takes(x).length;
      console.log(`# ${n}: ${c.toFixed(0)} Гц, ${len(n).toFixed(2)} с (обычная ${base[k].toFixed(0)} Гц, ${len(k).toFixed(2)} с)`);
      assert.ok(WAYS.every(q => q === k || far(q) > far(k)), `${n} похож на чужую стихию: ${c}`);
      assert.ok(A.CLIPS[n].takes.length >= 3);
    }
});
test('выстрел пути звучит своей записью; три одинаковых голоса — на весь вид башни', () => {
  const g = game(s => WAYS.forEach((k, i) => [null, 'a', 'b'].forEach((path, q) => s.towers.push(Object.assign(tower(i * 3 + q + 1, k, 18 + i * 3, 20 + q * 3), { path }))))),
    fire = i => {
      const t = g.st.towers[i % 15];
      return { ...shot(t.id, t.kind), path: t.path };
    };
  for (let i = 0; i < 15; i++) {
    const t = g.st.towers[i];
    assert.deepEqual(g.one(fire(i)), [t.path ? `${t.kind}_${t.path}` : t.kind]);
    g.play(1.2);
  }
  const most = {};
  g.log.length = 0;
  // у каждой башни свой темп, как в бою: иначе одна и та же всегда приходит второй
  const next = g.st.towers.map((_, i) => 0.1 * i);
  g.play(30, i => g.st.towers.flatMap((_, q) => (i * STEP < next[q] ? [] : ((next[q] += 0.7 + 0.083 * q), [fire(q)]))), () => {
    const by = {};
    for (const v of g.s.engine.voices) by[A.family(v.name)] = (by[A.family(v.name)] ?? 0) + 1;
    for (const k of WAYS) most[k] = Math.max(most[k] ?? 0, by[k] ?? 0);
  });
  console.log('# голосов на вид башни не больше', JSON.stringify(most));
  for (const k of WAYS) assert.ok(most[k] <= 3 && most[k] >= 1, k);
  for (const k of WAYS) for (const p of ['', '_a', '_b']) assert.ok(g.of(k + p).length > 5, `${k + p}: ${g.of(k + p).length}`);
});
test('Веер и Игла: у каждого пути Луча свой голос, у Иглы накал поднимает вдвое выше', () => {
  const g = game(s => ['a', 'b', null].forEach((path, i) => s.towers.push(Object.assign(tower(i + 1, 'ray', 20 + i * 4, 24), { path })))),
    { rays } = g.s.sky,
    [a, b, p] = g.st.towers,
    speed = l => l.src.playbackRate.value;
  b.target = 1;
  g.play(1);
  assert.ok(rays.needle.on && !rays.fan.on && !rays.plain.on);
  const low = speed(rays.needle);
  b.heat = 1;
  g.play(1);
  assert.ok(Math.abs(Math.log2(speed(rays.needle) / low) - 14 / 12) < 0.05);
  a.target = p.target = 1;
  g.play(1);
  assert.ok(rays.fan.on && rays.plain.on && rays.fan.all.length === 2);
  assert.ok(Math.abs(speed(rays.fan.all[0]) - speed(rays.fan.all[1])) > 0.2, 'трезвучие, а не одна нота');
  g.ctx.run.paused = true;
  g.play(1.2);
  assert.ok(!rays.fan.on && !rays.plain.on && !rays.needle.on, 'пауза');
});
test('сочетания: каждое не чаще раза в полсекунды, бой под ними не глохнет, первое в партии громче', () => {
  const g = game(),
    combo = (kind, first = false) => ({ e: 'combo', kind, at: { x: 24, z: 26 }, r: 1, hits: [], first });
  g.play(10, () => ['shatter', 'spread', 'crack'].map(k => combo(k)));
  for (const k of ['shatter', 'spread', 'crack']) {
    const l = g.of('combo_' + k);
    assert.ok(l.length >= 12 && l.length <= 20, `${k}: ${l.length}`);
    assert.ok(l.every((x, i) => !i || x.at - l[i - 1].at >= 0.499) && l.every(x => x.bus === 'mob'), k);
  }
  assert.equal(g.ducks.length, 0);
  const mean = first => {
    let s = 0;
    for (let i = 0; i < 40; i++) {
      const h = game();
      h.one(combo('crack', first));
      s += h.log[0].gain / 40;
    }
    return s;
  };
  assert.ok(mean(true) > mean(false) * 1.3);
});
test('путь выбран: старше обычного «улучшено» — длиннее и выше, но и только', () => {
  const g = game(s => s.towers.push(tower(1, 'spark', 22, 22)));
  assert.deepEqual(g.one({ e: 'upgraded', tower: 1, path: null }), ['upgraded']);
  g.play(3);
  assert.deepEqual(g.one({ e: 'upgraded', tower: 1, path: 'a' }), ['upgraded_way']);
  assert.ok(A.LEVELS.upgraded_way > A.LEVELS.upgraded && A.LEVELS.upgraded_way <= A.LEVELS.source);
});
test('музыка: пока вожак жив, темнее и плотнее; погиб — отпускает', () => {
  const r = () => 0.5,
    count = lord => [0, 1, 2, 3].reduce((n, b) => n + A.compose(b, 0.6, 10, r, lord).filter(h => h.dark).length, 0);
  assert.ok(count(true) >= count(false) * 1.8, `${count(true)} против ${count(false)}`);
  const g = game(s => s.enemies.push(lord(1, 'warlord', 46, 24)));
  g.play(6);
  assert.ok(g.s.lords.alive && g.s.threat > 0.5, String(g.s.threat));
  g.st.enemies.length = 0;
  g.play(12);
  assert.ok(!g.s.lords.alive && g.s.threat < 0.3, String(g.s.threat));
});
test('записи вожаков и путей: лицензия CC0 проверена в сведениях датасета, автор назван', () => {
  const md = readFileSync(root + 'assets/audio/SOURCES.md', 'utf8');
  for (const a of ['NaturesTemper', 'Mewsel', 'Grigore', 'pnthr', 'syrvive', 'waxsocks', 'inseedee', 'Bini_trns', 'corkscr3w', 'ecfike']) assert.ok(md.includes(a), a);
});
