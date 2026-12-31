// Звук без браузера (нужен ffmpeg): записи, характер ключевых голосов, лимиты, пауза, музыка, петли. Настоящий тракт — в qa/audio-mix.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { code, fakeAC, fakeCtx, foe, pack, shot, tower } from './audio-kit.mjs';
import './audio-lords.mjs';
import './audio-map.mjs';
import './audio-sky.mjs';
import './audio-voices.mjs';
const A = await import('data:text/javascript;base64,' + Buffer.from(await code()).toString('base64')),
  STEP = 1 / 30,
  run = g => {
    for (;;) {
      const r = g.next();
      if (r.done) return r.value;
    }
  },
  packs = Object.fromEntries(Object.entries(A.PACKS).map(([n, { sr }]) => [n, pack(n, sr)])),
  /** Звук таким, каким его услышит игра; у петли — канал c. */
  take = (n, i = 0, c = 0) => {
    const p = packs[A.CLIPS[n].pack],
      { ch, sr } = A.slice(p, A.shiftOf(p), n, i);
    return { d: ch[c], sr, ch };
  },
  LOOPS = ['wind', 'crickets', 'hum', 'horde', 'burn', 'water', 'reeds', 'rain', 'ray', 'dig', 'wings'],
  SHOTS = Object.keys(A.LEVELS).filter(n => !LOOPS.includes(n)),
  kinds = n => A.CLIPS[n].takes.length,
  peak = d => d.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
/** Мощность по частотам: сетка по 6 %, окна Ханна. */
function spectrum({ d, sr }, n = 4096) {
  const out = [];
  for (let f = 50; f < Math.min(12000, sr * 0.45); f *= 1.06) {
    const c = 2 * Math.cos((2 * Math.PI * f) / sr);
    let e = 0;
    for (let at = 0; at < Math.max(1, d.length - n / 2); at += n) {
      let a = 0,
        b = 0;
      for (let i = 0; i < n; i++) {
        const y = (d[at + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n)) + c * a - b;
        b = a;
        a = y;
      }
      e += a * a + b * b - c * a * b;
    }
    out.push([f, e * f]);
  }
  return out;
}
/** Середина спектра на слух, Гц: среднее в октавах. */
const centre = t => {
  const s = spectrum(t),
    e = s.reduce((a, [, p]) => a + p, 0);
  return 2 ** (s.reduce((a, [f, p]) => a + Math.log2(f) * p, 0) / e);
};
/** Звонкость: доля энергии в пяти самых сильных полосах. */
const tonal = t => {
  const s = spectrum(t).map(x => x[1]),
    e = s.reduce((a, b) => a + b);
  return (
    s
      .sort((a, b) => b - a)
      .slice(0, 5)
      .reduce((a, b) => a + b) / e
  );
};
const bank = (() => {
  const b = new A.Bank(9);
  for (const n in packs) b.records.put(n, packs[n]);
  while (b.left) b.step();
  return b;
})();
function game(setup = () => {}) {
  const ctx = fakeCtx(A.Emitter),
    ac = fakeAC();
  setup(ctx);
  const s = new A.Sound(ctx);
  s.bank = bank;
  s.attach(ac);
  s.level();
  ctx.events.emit('start', { resumed: false });
  return {
    ctx,
    ac,
    s,
    /** sec секунд; ev(i) — события шага. */
    play(sec, ev = () => [], each = () => {}) {
      for (let i = 0; i < Math.round(sec / STEP); i++) {
        s.on(ev(i), true);
        s.update(STEP);
        each(i);
        ac.go(STEP);
      }
    },
  };
}
test('записи: не молчат, без перегруза, начало мгновенное, края без щелчка, громкость как задумана', () => {
  assert.deepEqual(Object.keys(A.CLIPS).sort(), Object.keys(A.LEVELS).sort());
  for (const n of SHOTS)
    for (let i = 0; i < kinds(n); i++) {
      const { d, sr } = take(n, i),
        p = peak(d);
      assert.ok(d.every(Number.isFinite), `${n}: NaN`);
      assert.ok(p > 0.005 && p < 0.98, `${n}: пик ${p}`);
      assert.ok(Math.abs(d[0]) < p * 0.12 && Math.abs(d.at(-1)) < p * 0.01, `${n} ${i}: край ${d[0] / p} ${d.at(-1) / p}`);
      assert.ok(peak(d.subarray(-Math.round(sr * 0.01))) < p * 0.09, `${n}: хвост оборван`);
      assert.ok(Math.abs(A.loud(d, sr) - A.LEVELS[n]) < 1.5, `${n}: громкость ${A.loud(d, sr).toFixed(1)}`);
      // нажатие и удар слышны сразу; плавно входят только те, кому положено
      const first = d.findIndex(x => Math.abs(x) > p * 0.1) / sr;
      if (!['turn', 'source', 'fall', 'owl', 'bird', 'wave', 'calm', 'thunder', 'frog', 'bubble', 'gale', 'lob', 'down', 'takeoff', 'cast_meteor', 'gale_a', 'gale_b', 'combo_spread', 'lord_brood', 'lord_wyrm'].includes(n))
        assert.ok(first < 0.012, `${n} ${i}: тишина в начале ${first}`);
    }
});
test('ноты музыки: края и громкость', () => {
  for (const [n, o] of Object.entries(A.INSTRUMENTS)) {
    const { d, sr } = run(A.cook(o, A.seedOf(n))),
      p = peak(d);
    assert.ok(p > 0.005 && p < 0.93 && Math.abs(d[0]) < p * 0.02 && Math.abs(d.at(-1)) < p * 0.002, n);
    assert.ok(Math.abs(A.loud(d, sr) - o.lv) < 2.5, n);
  }
});
test('петли бесшовны: стык не резче самой записи, громкость по обе стороны одна', () => {
  for (const n of LOOPS) {
    const { ch, sr } = take(n);
    assert.equal(ch.length, ['wind', 'crickets'].includes(n) ? 2 : 1, n);
    for (const d of ch) {
      const p = peak(d),
        rms = (a, z) => Math.sqrt(d.subarray(a, z).reduce((s, x) => s + x * x, 0) / (z - a));
      assert.ok(p > 0.003 && p < 0.9, `${n}: пик ${p}`);
      // вторая разность ловит и скачок, и излом
      const at = i => d[(i + d.length) % d.length],
        kink = i => Math.abs(at(i + 1) - 2 * at(i) + at(i - 1)),
        // ход под землёй состоит из шагов: с чем сравнивать, ищем по всей петле
        near = Array.from({ length: n === 'dig' ? d.length - 20 : 2000 }, (_, i) => kink(i + 10)).sort((x, y) => y - x);
      assert.ok(Math.max(kink(-1), kink(0)) <= near[0] * 1.2, `${n}: стык ${kink(0)} при ${near[0]}`);
      // в сверчках и топоте громкость ходит сама
      if (['wind', 'hum', 'burn', 'water', 'reeds', 'rain', 'ray', 'dig'].includes(n)) {
        const w = Math.round(sr * 0.4),
          k = 20 * Math.log10(rms(0, w) / rms(d.length - w, d.length));
        assert.ok(Math.abs(k) < 4, `${n}: перепад на стыке ${k.toFixed(1)} дБ`);
      }
    }
    const l = ch.reduce((s, d) => s + A.loud(d, sr, true), 0) / ch.length;
    assert.ok(Math.abs(l - A.LEVELS[n]) < 1.5, `${n}: громкость ${l.toFixed(1)}`);
  }
});
test('лишняя тишина декодера не сдвигает звуки', () => {
  for (const late of [576, 1105, 2257]) {
    const p = pack('ui', A.PACKS.ui.sr, late),
      a = A.slice(p, A.shiftOf(p), 'lock', 0).ch[0],
      b = take('lock').d;
    assert.ok(
      a.every((x, i) => x === b[i]),
      String(late),
    );
  }
});
test('варианты частых звуков различаются', () => {
  for (const n of SHOTS)
    for (let i = 1; i < kinds(n); i++) {
      const a = take(n, 0).d,
        b = take(n, i).d;
      let e = 0,
        q = 0;
      for (let k = 0; k < a.length; k++) {
        e += (a[k] - (b[k] ?? 0)) ** 2;
        q += a[k] ** 2;
      }
      assert.ok(e > q * 0.05, n);
    }
  for (const n of ['spark', 'flame', 'frost', 'die_infantry', 'die_pack', 'die_armor', 'hit', 'tap']) assert.ok(kinds(n) >= 4, n);
});
test('искра, пламя и стужа узнаются: разная высота и разная звонкость', () => {
  const row = n => Array.from({ length: kinds(n) }, (_, i) => take(n, i)),
    f = Object.fromEntries(['spark', 'flame', 'frost'].map(n => [n, row(n).map(t => ({ c: centre(t), t: tonal(t) }))]));
  for (const [n, l] of Object.entries(f)) console.log('#', n, l.map(x => `${x.c.toFixed(0)} Гц / ${x.t.toFixed(2)}`).join(', '));
  assert.ok(Math.max(...f.flame.map(x => x.c)) * 2 < Math.min(...f.spark.map(x => x.c)), 'пламя на октаву ниже искры');
  assert.ok(Math.max(...f.spark.map(x => x.t)) < Math.min(...f.frost.map(x => x.t)), 'стужа звонче искры');
  assert.ok(Math.max(...f.spark.map(x => x.c)) < Math.min(...f.frost.map(x => x.c)), 'стужа выше искры');
});
test('громкость: замок громче выстрелов, частое тише редкого, фон ниже всего', () => {
  const lv = n => A.LEVELS[n];
  for (const n of ['spark', 'flame', 'frost', 'die_infantry', 'die_pack', 'die_armor']) {
    assert.ok(lv('castle') - lv(n) >= 10, n);
    assert.ok(lv('wave') - lv(n) >= 8, n);
  }
  assert.ok(lv('hungry') < lv('hit') && lv('hungry') > lv('hum'));
  for (const n of ['wind', 'crickets', 'hum', 'water', 'reeds', 'rain', 'frog', 'bubble']) assert.ok(lv(n) <= -38, n);
  // новое не громче такого же старого
  for (const [n, old] of Object.entries({ relay_up: 'built', relay_down: 'broken', relay_off: 'sold', ring: 'lock', cut: 'broken', blocked: 'deny' }))
    assert.ok(lv(n) <= lv(old), `${n} громче ${old}`);
  assert.ok(lv('cut') - lv('spark') >= 7 && lv('thunder') <= lv('die_pack'));
});
test('загрузка: наборы по порядку, недоступный не мешает остальным и скачивается при следующей партии', async () => {
  const keep = { fetch: globalThis.fetch, ctx: globalThis.OfflineAudioContext, warn: console.warn },
    asked = [];
  let down = true;
  globalThis.fetch = async u => {
    asked.push(u);
    return { ok: !(down && u.includes('fight')), status: 404, arrayBuffer: async () => u };
  };
  globalThis.OfflineAudioContext = class {
    async decodeAudioData(u) {
      return packs[u.match(/audio\/(\w+)\.mp3/)[1]];
    }
  };
  console.warn = () => {};
  try {
    const b = new A.Bank(3, p => 'x/' + p),
      ac = fakeAC(),
      drain = () => {
        while (b.left) b.step();
      };
    assert.equal(b.shot(ac, 'spark'), null);
    await b.records.load();
    drain();
    assert.deepEqual(
      asked.map(u => u.match(/^x\/audio\/(\w+)\.mp3$/)[1]),
      ['ui', 'air', 'fight', 'play', 'beds', 'prism', 'wild', 'sky', 'towers', 'spells', 'foes', 'ways', 'lords'],
    );
    assert.ok(b.shot(ac, 'tap') && b.one(ac, 'wind') && b.shot(ac, 'fall'));
    assert.equal(b.shot(ac, 'spark'), null);
    down = false;
    await b.records.load();
    drain();
    assert.equal(asked.length, 14);
    assert.ok(b.shot(ac, 'spark'));
  } finally {
    Object.assign(globalThis, { fetch: keep.fetch, OfflineAudioContext: keep.ctx });
    console.warn = keep.warn;
  }
});
test('30 выстрелов в секунду: каждого вида не больше трёх, всего не больше предела, узлы не копятся', () => {
  const towers = ['spark', 'flame', 'frost'],
    g = game(({ sim: { state: s } }) => {
      towers.forEach((k, i) => s.towers.push(tower(i + 1, k, 20 + i * 4, 20)));
      for (let i = 0; i < 200; i++) s.enemies.push(foe(i, 14 + (i % 20), 10 + ((i * 7) % 28)));
    });
  let most = 0,
    nodes = 0;
  const played = {},
    blows = [];
  const shotOf = g.s.engine.shot.bind(g.s.engine);
  g.s.engine.shot = (n, ...a) => {
    const ok = shotOf(n, ...a);
    if (ok) played[n] = (played[n] ?? 0) + 1;
    if (ok && n === 'castle') blows.push(g.ac.currentTime);
    return ok;
  };
  g.play(
    20,
    i => {
      const k = i % 3;
      return [
        shot(k + 1, towers[k]),
        { e: 'death', enemy: i, kind: ['infantry', 'pack', 'armor'][k], x: 22, z: 26, power: 1 },
        { e: 'strike', enemy: i, prey: i % 2 ? 'castle' : 1, amount: 1 },
      ];
    },
    i => {
      const by = {};
      for (const v of g.s.engine.voices) by[v.name] = (by[v.name] ?? 0) + 1;
      for (const n in by) assert.ok(by[n] <= 3, `${n}: ${by[n]}`);
      most = Math.max(most, g.s.engine.voices.size);
      if (i === 300) nodes = g.ac.all.length;
    },
  );
  console.log('# сыграно за 20 с', JSON.stringify(played), 'голосов до', most);
  assert.ok(most <= 26, String(most));
  for (const k of towers) assert.ok(played[k] > 40, `${k} пропал: ${played[k]}`);
  // было «больше двадцати за 20 с»: удар шёл ровно раз в полсекунды и глушил бой. Теперь осада бьёт реже нарочно, важно другое: нет долгой тишины
  const still = Math.max(...blows.map((t, i) => t - (blows[i - 1] ?? 0)), 20 - blows.at(-1));
  assert.ok(still <= 1.3 && blows.length >= 15, `замок молчал ${still.toFixed(2)} с, ударов ${blows.length}`);
  assert.ok(g.ac.all.length < nodes + 12, `источники копятся: ${nodes} → ${g.ac.all.length}`);
  g.play(4);
  assert.equal(g.s.engine.voices.size, 0);
});
test('одиночный удар по замку не теряется: ни после прежнего, ни под заклинаниями, ни при потере башни в полном бою', () => {
  const towers = ['spark', 'flame', 'frost'];
  let worst = 0;
  for (let round = 0; round < 60; round++) {
    const g = game(({ sim: { state: s } }) => towers.forEach((k, i) => s.towers.push(tower(i + 1, k, 20 + i * 4, 20)))),
      blows = [],
      shotOf = g.s.engine.shot.bind(g.s.engine),
      at = 60 + round,
      hit = { e: 'strike', enemy: 1, prey: 'castle', amount: 1 };
    g.s.engine.shot = (n, ...a) => {
      const ok = shotOf(n, ...a);
      if (ok && n === 'castle') blows.push(g.ac.currentTime);
      return ok;
    };
    g.play(5, i => [
      ...[1, 2, 3].map(k => shot(k, towers[k - 1])),
      ...(i === 40 || i === at ? [hit] : []),
      ...(i % 20 === round % 20 ? [{ e: 'cast', spell: ['meteor', 'quake', 'dome', 'tide'][round % 4], at: { x: 22, z: 26 }, r: 2 }] : []),
      ...(i % 17 === round % 17 ? [{ e: 'cut', crystal: 0, tower: 1 }] : []),
    ]);
    const heard = blows.find(t => t >= at / 30 - 1e-6);
    assert.ok(heard !== undefined, `круг ${round}: удар пропал`);
    worst = Math.max(worst, heard - at / 30);
  }
  console.log(`# одиночный удар по замку ждал не дольше ${worst.toFixed(2)} с`);
  assert.ok(worst <= 1.3, `ждал ${worst.toFixed(2)} с`);
});
test('пауза: бой смолкает, фон и решения звучат', () => {
  const g = game(({ sim: { state: s } }) => {
    s.towers.push(tower(1, 'flame', 20, 20));
    for (let i = 0; i < 40; i++) s.enemies.push(foe(i, 26, 26));
  });
  g.play(3, () => [shot(1, 'flame')]);
  assert.ok(g.s.engine.count('flame') > 0 && g.s.loops.horde.on);
  g.ctx.run.paused = true;
  g.play(0.1);
  assert.equal(g.s.engine.count('flame'), 0);
  g.play(4);
  assert.ok(!g.s.loops.horde.on, 'топот стих');
  assert.ok(g.s.loops.wind.on, 'ветер звучит');
  g.s.on([{ e: 'built', tower: 1 }], false);
  assert.equal(g.s.engine.count('built'), 1);
});
test('на заставке показательный бой молчит, долина и спокойная музыка звучат', () => {
  const g = game(({ sim: { state: s } }) => {
    s.towers.push(tower(1, 'flame', 20, 20));
    for (let i = 0; i < 40; i++) s.enemies.push(foe(i, 26, 26));
  });
  g.s.level();
  g.play(6, () => [shot(1, 'flame'), { e: 'strike', enemy: 1, prey: 'castle', amount: 1 }]);
  assert.equal(g.s.engine.voices.size, 0);
  assert.equal(g.s.threat, 0);
  assert.ok(!g.s.loops.horde.on && g.s.loops.wind.on && g.s.music.live.size > 0);
});
test('починка слышна и на паузе, тише постройки', () => {
  const g = game(({ sim: { state: s } }) => s.towers.push(tower(1, 'spark', 20, 20)));
  g.ctx.run.paused = true;
  g.s.on([{ e: 'repaired', tower: 1 }], false);
  assert.equal(g.s.engine.count('repaired'), 1);
  assert.ok(A.LEVELS.repaired < A.LEVELS.built);
});
test('голодная башня жалуется раз в несколько секунд; мигание нужды не считается', () => {
  const g = game(({ sim: { state: s } }) => s.towers.push(tower(1, 'spark', 20, 20), tower(2, 'frost', 28, 28))),
    [a, b] = g.ctx.sim.state.towers;
  let n = 0;
  const real = g.s.engine.shot.bind(g.s.engine);
  g.s.engine.shot = (x, ...r) => (x === 'hungry' && n++, real(x, ...r));
  g.play(6, i => ((a.hungry = i % 6 < 3), []));
  assert.equal(n, 0);
  a.hungry = b.hungry = true;
  g.play(20);
  assert.ok(n >= 4 && n <= 7, String(n));
});
test('луч: поворот, потом звон; второй луч на ту же башню — выше', () => {
  const g = game(({ sim: { state: s } }) => s.towers.push(tower(1, 'spark', 20, 20))),
    { crystals } = g.ctx.sim.state,
    log = [],
    real = g.s.engine.shot.bind(g.s.engine);
  g.s.engine.shot = (n, b, gain, rate, ...r) => (
    ['turn', 'lock'].includes(n) && log.push([n, rate, g.ac.currentTime]),
    real(n, b, gain, rate, ...r)
  );
  for (const c of [crystals[0], crystals[1]]) {
    c.tower = 1;
    c.turning = 0.6;
    g.play(1, i => ((c.turning = Math.max(0, 0.6 - i * STEP)), i ? [] : [{ e: 'aimed', crystal: c.id, tower: 1, auto: false }]));
  }
  assert.deepEqual(
    log.map(x => x[0]),
    ['turn', 'lock', 'turn', 'lock'],
  );
  assert.ok(Math.abs(log[1][2] - log[0][2] - 0.6) < 0.1);
  assert.ok(log[3][1] > log[1][1] * 1.2);
});
test('музыка: в покое светлая и с тишиной, угроза приводит низ и бубен', () => {
  let x = 1;
  const r = () => (x = (x * 16807) % 2147483647) / 2147483647,
    bars = (t, w) => Array.from({ length: 16 }, (_, i) => A.compose(i, t, w, r));
  const calm = bars(0, 1),
    wave = bars(0.3, 5),
    siege = bars(0.9, 5),
    count = (l, i) => l.flat().filter(h => h.i === i).length;
  assert.ok(
    calm.slice(-4).every(b => !b.length),
    'тишина',
  );
  assert.equal(count(calm, 'drum') + count(calm, 'low'), 0);
  assert.ok(count(wave, 'drum') > 0 && count(siege, 'drum') > count(wave, 'drum') * 2);
  assert.ok(count(siege, 'harp') < count(calm, 'harp') * 1.1);
  for (const h of [...calm, ...wave, ...siege].flat()) assert.ok(h.at >= 0 && h.at < A.BEATS && h.g > 0 && h.g < 0.6);
});
test('угроза растёт от врагов у замка и от его ран', () => {
  const {
      sim: { state: s, level },
    } = fakeCtx(A.Emitter),
    t = () => A.threatOf(s, level),
    empty = t();
  for (let i = 0; i < 20; i++) s.enemies.push(foe(i, 40, 40));
  const far = t();
  for (const e of s.enemies) e.x = e.z = 27;
  const near = t();
  s.castle.hp = 20;
  const hurt = t();
  assert.ok(empty <= far && far < near && near < hurt && hurt <= 1, [empty, far, near, hurt].join());
  s.phase = 'calm';
  assert.equal(t(), 0);
});
test('падение замка: звучит около пяти секунд, музыка молчит, пауза его не рвёт, новая партия — рвёт', () => {
  const { d, sr } = take('fall'),
    sec = d.length / sr;
  assert.ok(sec > 4.4 && sec < 5.5, String(sec));
  const g = game();
  g.play(8);
  assert.ok(g.s.music.live.size > 0);
  g.ctx.sim.state.phase = 'over';
  g.play(2, i => (i ? [] : [{ e: 'fall' }]));
  g.ctx.run.paused = true;
  g.play(1);
  assert.equal(g.s.engine.count('fall'), 1);
  assert.equal(g.s.music.live.size, 0);
  g.s.level();
  assert.equal(g.s.engine.count('fall'), 0);
});
test('каждая партия возвращает узлы: сто перезапусков не копят источники', () => {
  const g = game();
  for (let i = 0; i < 100; i++) {
    g.s.level();
    g.ctx.events.emit('start', { resumed: false });
    g.play(0.5, () => [{ e: 'wave', n: 1 }]);
  }
  g.play(6);
  assert.ok(g.ac.all.length < 40, String(g.ac.all.length));
});
test('iOS: до касания контекста нет, в фоне спит, настройки действуют сразу', () => {
  const on = {},
    states = [];
  const doc = { hidden: false, addEventListener: (n, f) => (on[n] = f) };
  class AC {
    constructor() {
      Object.assign(this, Object.getOwnPropertyDescriptors({}), fakeAC());
      this.state = 'suspended';
      states.push(this);
    }
    resume() {
      this.state = 'running';
      return Promise.resolve();
    }
    suspend() {
      this.state = 'suspended';
      return Promise.resolve();
    }
  }
  const keep = { window: globalThis.window, document: globalThis.document, add: globalThis.addEventListener };
  Object.assign(globalThis, { window: { AudioContext: AC }, document: doc, addEventListener: (n, f) => (on[n] = f) });
  try {
    const ctx = fakeCtx(A.Emitter),
      s = new A.Sound(ctx);
    s.bank = bank;
    s.on([shot(1, 'spark')], true);
    s.update(STEP);
    assert.equal(states.length, 0);
    on.pointerup();
    on.pointerup();
    assert.equal(states.length, 1);
    const [ac] = states;
    assert.equal(ac.state, 'running');
    doc.hidden = true;
    on.visibilitychange();
    assert.equal(ac.state, 'suspended');
    doc.hidden = false;
    on.visibilitychange();
    assert.equal(ac.state, 'running');
    s.volume.sound = 0;
    ctx.settings.music = 0;
    for (let i = 0; i < 30; i++) s.update(STEP);
    assert.equal(ac.state, 'suspended');
    ctx.settings.sound = 0.5;
    s.update(STEP);
    assert.equal(ac.state, 'running');
  } finally {
    Object.assign(globalThis, { window: keep.window, document: keep.document, addEventListener: keep.add });
  }
});
