// Настоящий тракт в Chrome (OfflineAudioContext): громкость сцен, перегруз, слышен ли удар по замку сквозь бой, выпечка, память, нагрузка.
// node qa/audio-mix.mjs [--wav] — с --wav пишет сцены в qa/tmp/audio-*.wav, чтобы послушать.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { sounds } from '../tools/bundle.mjs';
import { slot } from '../tools/page.mjs';
import { code, fakeCtx, foe, root, shot, tower } from './audio-kit.mjs';
const wav = process.argv.includes('--wav'),
  js = await code('iife', 'A'),
  free = await slot();
let b,
  bad = 0;
const check = (ok, text) => (ok || bad++, console.log(ok ? '✓' : '✗', text));
try {
  b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio', '--disable-gpu'] });
  const p = await b.newPage();
  p.on('pageerror', e => (bad++, console.log('ОШИБКА', e.message)));
  await p.setContent('<!doctype html>');
  await p.addScriptTag({
    content:
      js +
      `;Object.assign(window,{A});${[fakeCtx, tower, foe]
        .map(String)
        .map((s, i) => (i ? `const ${['', 'tower', 'foe'][i]}=${s};` : s))
        .join(';')};const shot=${shot};`,
  });
  // настоящие mp3 через загрузчик игры
  await p.evaluate(
    packs => (window.PACKS = packs),
    Object.fromEntries(sounds().map(f => [f, `data:audio/mpeg;base64,${readFileSync(root + 'assets/' + f).toString('base64')}`])),
  );
  const bake = async slow => {
    const c = await p.context().newCDPSession(p);
    await c.send('Emulation.setCPUThrottlingRate', { rate: slow });
    const r = await p.evaluate(async () => {
      const bank = new A.Bank(9, f => PACKS[f]),
        st = [],
        t0 = performance.now();
      await bank.records.load();
      const load = Math.round(performance.now() - t0);
      while (bank.left) {
        const a = performance.now();
        bank.step();
        st.push(performance.now() - a);
      }
      let mb = 0;
      for (const t of bank.takes.values()) mb += (t.ch.length * t.ch[0].length * 4) / 1048576;
      window.bank = bank;
      return { load, ms: Math.round(performance.now() - t0), worst: +Math.max(...st).toFixed(1), mb: +mb.toFixed(1) };
    });
    await c.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    return r;
  };
  console.log('загрузка записей и выпечка нот, процессор ×4 медленнее', JSON.stringify(await bake(4)));
  console.log('выпечка', JSON.stringify(await bake(1)));
  const scene = (name, sec, o = {}) =>
    p.evaluate(
      async ([name, sec, o]) => {
        const sr = 48000,
          ac = new OfflineAudioContext(2, sr * sec, sr),
          ctx = fakeCtx(A.Emitter),
          s = ctx.sim.state,
          // o.sky — бой третьей итерации: все башни и все враги
          kinds = o.sky ? ['spark', 'flame', 'frost', 'gale', 'depth', 'ray'] : ['spark', 'flame', 'frost'],
          foes = o.sky ? ['infantry', 'pack', 'armor', 'flyer', 'digger', 'siege', 'leech', 'shaman'] : ['infantry'];
        Object.assign(ctx.settings, o.settings);
        if (o.calm) s.phase = 'calm';
        ctx.sim.level.mission.modifiers = o.weather ?? [];
        // o.ground — вода 2 или болото 3 справа от замка
        if (o.ground) for (let z = 12; z < 30; z++) for (let x = 28; x < 34; x++) ctx.sim.level.layers.ground[z * 48 + x] = o.ground;
        if (o.fight) {
          for (let i = 0; i < 9; i++) s.towers.push(tower(i + 1, kinds[i % kinds.length], 18 + ((i * 5) % 13), 18 + ((i * 7) % 13)));
          for (let i = 0; i < 150; i++) s.enemies.push(foe(i, 16 + (i % 17), 14 + ((i * 7) % 20), foes[i % foes.length]));
          s.fires.push({ x: 22, z: 22 }, { x: 27, z: 25 });
          s.castle.hp = o.hp ?? 100;
        }
        if (o.sky) {
          for (let i = 150; i < 200; i++) s.enemies.push(foe(i, 16 + (i % 17), 14 + ((i * 7) % 20), foes[i % 8]));
          s.towers.push(tower(10, 'ray', 26, 21));
          for (const t of s.towers) if (t.kind === 'ray') Object.assign(t, { target: 1, heat: 0.7 });
        }
        // o.rays — столько Лучей жгут в тишине, накал растёт от 0 до 1 за сцену
        for (let i = 0; i < (o.rays ?? 0); i++) s.towers.push(Object.assign(tower(60 + i, 'ray', 20 + i * 3, 24), { target: 1 }));
        const g = new A.Sound(ctx);
        g.bank = window.bank;
        g.attach(ac);
        g.level();
        ctx.events.emit('start', { resumed: false });
        // дождь и порывы — с одного и того же места волны
        g.weather.t = 0;
        if (o.thunder) g.weather.thunder = o.thunder;
        let up = 0,
          max = 0,
          i = 0;
        const here = { x: 22, z: 27 };
        const tick = () => {
          const ev = [],
            t = i / 30;
          if (o.fight) {
            const k = i % 9;
            ev.push(shot(k + 1, kinds[k % kinds.length]));
            if (i % 3 === 0)
              ev.push({ e: 'death', enemy: i, kind: ['infantry', 'pack', 'armor'][(i / 3) % 3], x: 20 + (i % 9), z: 26, power: 1 });
            if (i % 5 === 0) ev.push({ e: 'strike', enemy: i, prey: 1, amount: 1 });
          }
          if (o.sky) {
            if (i % 3 === 1) ev.push({ e: 'death', enemy: 900 + i, kind: foes[((i / 3) | 0) % 8], x: 20 + (i % 9), z: 26, power: 1 });
            if (i % 5 === 1) ev.push({ e: 'ward', enemy: i % 150, broken: true });
            if (i % 24 === 2) ev.push({ e: 'lob', enemy: 5, lob: 1 }, { e: 'down', enemy: 3 });
            if (i % 40 === 9) ev.push({ e: 'shield', enemy: 7, hits: [1] }, { e: 'drink', enemy: 6, crystal: 0 });
          }
          if (o.rays) for (const q of s.towers) q.heat = t / sec;
          for (const [at, e] of o.events ?? [])
            if (i === Math.round(at * 30)) {
              if (e.e === 'fall') s.phase = 'over';
              // землекоп начал рыть вверх — это видно только в состоянии
              if (e.e === 'rise') for (let q = 0; q < e.n; q++) s.enemies.push(Object.assign(foe(5000 + i * 20 + q, 22 + (q % 5), 27, 'digger'), { rise: 3 }));
              // вожак замахнулся: он стоит в замахе, пока длится звук
              else if (e.e === 'omen') {
                s.enemies.push(Object.assign(foe(9000 + i, 24, 28, e.kind), { omen: 1.4, hp: 500 }));
                ev.push({ e: 'trick', enemy: 9000 + i, kind: e.kind, stage: 'omen', at: here, r: 2, hits: [], tower: null });
              } else ev.push(e);
            }
          for (const q of s.enemies) if (q.omen > 0) q.omen -= 1 / 30;
          const a = performance.now();
          g.on(ev, true);
          g.update(1 / 30);
          const d = performance.now() - a;
          up += d;
          if (i > 3) max = Math.max(max, d);
          i++;
        };
        tick();
        for (let k = 1; k < sec * 30 - 1; k++) ac.suspend(k / 30).then(() => (tick(), ac.resume()));
        const t0 = performance.now(),
          r = await ac.startRendering(),
          ms = performance.now() - t0 - up,
          L = r.getChannelData(0),
          R = r.getChannelData(1),
          n = L.length;
        let peak = 0,
          over = 0,
          jump = 0,
          finite = true;
        for (let q = 1; q < n; q++) {
          const v = Math.max(Math.abs(L[q]), Math.abs(R[q]));
          if (!(v < 9)) finite = false;
          if (v > peak) peak = v;
          if (v > 0.9) over++;
          jump = Math.max(jump, Math.abs(L[q] - L[q - 1]));
        }
        // громкость на слух окнами 0.1 с
        const mono = new Float32Array(n);
        for (let q = 0; q < n; q++) mono[q] = (L[q] + R[q]) / 2;
        const win = [];
        for (let q = 0; q + 4800 <= n; q += 4800) win.push(+A.loud(mono.subarray(q, q + 4800), sr, true).toFixed(1));
        let pcm = null;
        if (o.wav) {
          const d = new Int16Array(n * 2);
          for (let q = 0; q < n; q++) ((d[q * 2] = L[q] * 32767), (d[q * 2 + 1] = R[q] * 32767));
          const u = new Uint8Array(d.buffer);
          let t = '';
          for (let q = 0; q < u.length; q += 30000) t += String.fromCharCode(...u.subarray(q, q + 30000));
          pcm = btoa(t);
        }
        const mid = [...win].sort((a, z) => a - z)[win.length >> 1];
        return {
          name,
          peak: +peak.toFixed(2),
          over,
          jump: +jump.toFixed(2),
          finite,
          mid,
          win,
          upd: +(up / i).toFixed(3),
          updMax: +max.toFixed(2),
          core: +((ms / sec / 10) | 0),
          pcm,
        };
      },
      [name, sec, { ...o, wav }],
    );
  const out = {},
    PLAYER = { sound: 0.8, music: 0.6 },
    DRY = { music: 0 },
    CUTS = [2, 4.5, 6, 7.5, 9.5],
    gone = why => ({ e: 'gone', tower: 5, cell: { x: 24, z: 24 }, kind: 'relay', why }),
    here = { x: 22, z: 27 },
    /** Предупреждения и удар в купол: каждое по три раза посреди полного боя. */
    WARNS = [
      ['землекоп роет вверх', { e: 'rise', n: 1 }],
      ['землекоп вышел', { e: 'surface', enemy: 4, ...here, forced: false }],
      ['глыба упала', { e: 'strike', enemy: 5, prey: 2, amount: 7 }],
      ['удар в купол', { e: 'blocked', dome: 1, ...here }],
    ],
    OMENS = ['warlord', 'brood', 'wyrm', 'mole'],
    DOZEN = [
      [4, { e: 'rise', n: 12 }],
      ...Array.from({ length: 12 }, (_, i) => [7, { e: 'surface', enemy: 4 + i, x: 18 + i, z: 27, forced: false }]),
      ...Array.from({ length: 12 }, (_, i) => [10, { e: 'strike', enemy: 5, prey: 1 + (i % 9), amount: 7 }]),
    ],
    SPELLS = [
      ...['meteor', 'quake', 'dome', 'tide'].map(spell => [spell, { e: 'cast', spell, at: here, r: 2 }]),
      ['удар метеора', { e: 'impact', at: here, r: 2, hits: [] }],
    ],
    PRISM = [
      [1, { e: 'built', tower: 5, kind: 'relay' }],
      [3, gone('broken')],
      [5, gone('sold')],
    ];
  for (const [name, sec, o] of [
    ['calm', 24, { calm: true }],
    ['fight', 16, { fight: true, events: [2, 5, 6.5, 8, 11].map(t => [t, { e: 'strike', enemy: 1, prey: 'castle', amount: 1 }]) }],
    [
      'siege',
      14,
      {
        fight: true,
        hp: 20,
        events: [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6].map(t => [t, { e: 'strike', enemy: 1, prey: 'castle', amount: 1 }]),
      },
    ],
    [
      'cut',
      12,
      {
        fight: true,
        events: CUTS.flatMap(t => [
          [t, { e: 'cut', crystal: 0, tower: 1 }],
          [t, { e: 'aimed', crystal: 0, tower: null, auto: true }],
        ]),
      },
    ],
    ['cut-storm', 12, { fight: true, weather: ['storm'], ground: 2, events: CUTS.map(t => [t, { e: 'cut', crystal: 0, tower: 1 }]) }],
    ['sky', 30, { fight: true, sky: true }],
    ['warn', 40, { fight: true, sky: true, events: WARNS.flatMap(([, e], k) => [0, 1, 2].map(q => [2 + k * 3 + q * 12, e])) }],
    ['lords', 40, { fight: true, sky: true, events: OMENS.flatMap((kind, k) => [0, 1, 2].map(q => [2 + k * 3 + q * 12, { e: 'omen', kind }])) }],
    ['dozen', 14, { fight: true, sky: true, events: DOZEN }],
    ['spells', 24, { fight: true, sky: true, events: SPELLS.map(([, e], k) => [2 + k * 3, e]) }],
    ['rays', 12, { rays: 1, settings: DRY }],
    ['rays-many', 12, { rays: 6, settings: DRY }],
    // погода без музыки: сколько она прибавляет к долине
    ['plain', 20, { calm: true, settings: DRY }],
    ['rain', 40, { calm: true, weather: ['storm'], settings: DRY }],
    ['thunder', 14, { calm: true, weather: ['storm'], thunder: 4, settings: DRY }],
    ['drought', 40, { calm: true, weather: ['drought'], settings: DRY }],
    ['fog', 20, { calm: true, weather: ['fog'], settings: DRY }],
    ['river', 20, { calm: true, ground: 2, settings: DRY }],
    ['swamp', 30, { calm: true, ground: 3, settings: DRY }],
    ['prism', 8, { calm: true, settings: DRY, events: PRISM }],
    // громкости по умолчанию: так слышит игрок
    ['calm-player', 24, { calm: true, settings: PLAYER }],
    ['fight-player', 12, { fight: true, settings: PLAYER }],
    [
      'wave',
      8,
      {
        events: [
          [1, { e: 'wave', n: 2 }],
          [5, { e: 'calm' }],
        ],
      },
    ],
    ['fall', 9, { events: [[2, { e: 'fall' }]] }],
    ['music', 24, { calm: true, settings: { sound: 0 } }],
    ['war', 24, { fight: true, hp: 60, settings: { sound: 0 } }],
    ['mute', 3, { fight: true, settings: { sound: 0, music: 0 } }],
  ]) {
    const r = (out[name] = await scene(name, sec, o));
    if (r.pcm) {
      const d = Buffer.from(r.pcm, 'base64'),
        h = Buffer.alloc(44);
      (h.write('RIFF', 0),
        h.writeUInt32LE(36 + d.length, 4),
        h.write('WAVEfmt ', 8),
        h.writeUInt32LE(16, 16),
        h.writeUInt16LE(1, 20),
        h.writeUInt16LE(2, 22));
      (h.writeUInt32LE(48000, 24),
        h.writeUInt32LE(192000, 28),
        h.writeUInt16LE(4, 32),
        h.writeUInt16LE(16, 34),
        h.write('data', 36),
        h.writeUInt32LE(d.length, 40));
      mkdirSync(root + 'qa/tmp', { recursive: true });
      writeFileSync(root + `qa/tmp/audio-${name}.wav`, Buffer.concat([h, d]));
    }
    const { pcm, win, ...brief } = r;
    console.log(JSON.stringify(brief));
    if (process.argv.includes('--win')) console.log(win.join(' '));
    check(r.finite && r.peak <= 0.95, `${name}: пик ${r.peak}`);
  }
  // страница ?test: каждый голос по одному на паузе — слышен, без перегруза и не громче, чем бывает в бою
  const solo = await p.evaluate(async () => {
    const sr = 48000,
      ctx = fakeCtx(A.Emitter),
      probe = new A.Sound(ctx),
      names = probe.voices().flatMap(g => g.items.map(i => i[0])),
      sec = names.length * 2,
      ac = new OfflineAudioContext(2, sr * sec, sr);
    ctx.run.paused = true;
    Object.assign(ctx.settings, { sound: 1, music: 1 });
    probe.bank = window.bank;
    probe.attach(ac);
    probe.level();
    let i = 0;
    const tick = () => {
      if (i % 60 === 0) probe.sample(names[i / 60]);
      probe.update(1 / 30);
      i++;
    };
    tick();
    for (let k = 1; k < sec * 30 - 1; k++) ac.suspend(k / 30).then(() => (tick(), ac.resume()));
    const b = await ac.startRendering(),
      L = b.getChannelData(0);
    return names.map((n, k) => {
      const d = L.subarray((k * 2 + 0.05) * sr, (k * 2 + 1.95) * sr);
      return [n, +A.loud(d, sr).toFixed(1), +d.reduce((m, v) => Math.max(m, Math.abs(v)), 0).toFixed(2)];
    });
  });
  const lost = solo.filter(v => v[1] < -46 || v[2] > 0.95);
  check(!lost.length, `голоса страницы ?test: ${solo.length}, от ${Math.min(...solo.map(v => v[1]))} до ${Math.max(...solo.map(v => v[1]))} дБ${lost.length ? ', не слышны: ' + lost.map(String).join(' ') : ''}`);
  if (process.argv.includes('--win')) console.log(solo.map(v => v.join(' ')).join(', '));
  // удар по замку: самое громкое окно после удара против обычного боя
  const hits = [2, 5, 6.5, 8, 11].map(t => Math.max(...out.fight.win.slice(t * 10, t * 10 + 4)) - out.fight.mid);
  check(Math.min(...hits) >= 4, `удар по замку над боем, дБ: ${hits.map(x => x.toFixed(1)).join(', ')}`);
  for (const n of ['cut', 'cut-storm']) {
    const over = CUTS.map(t => Math.max(...out[n].win.slice(t * 10, t * 10 + 4)) - out[n].mid);
    check(Math.min(...over) >= 4, `${n}: обрыв луча над боем, дБ: ${over.map(x => x.toFixed(1)).join(', ')}`);
  }
  // третья итерация: насколько событие громче своего же боя
  const over = (n, t, len = 8) => Math.max(...out[n].win.slice(t * 10, t * 10 + len)) - out[n].mid;
  // бой сам ходит вверх-вниз: сколько в нём случайного подъёма за такое же время
  // 53 окна, а не 13: по тринадцати эталон сам гулял от 1.1 до 2.6 дБ
  const idle = Array.from({ length: 53 }, (_, i) => over('sky', 1 + i / 2)).sort((a, z) => a - z)[26];
  console.log(`обычный подъём боя за 0.8 с: ${idle.toFixed(1)} дБ`);
  WARNS.forEach(([n], k) => {
    const v = [0, 1, 2].map(q => over('warn', 2 + k * 3 + q * 12));
    // купол стучит часто, он не предупреждение: ему довольно быть слышным
    check(v.reduce((s, x) => s + x, 0) / 3 >= idle + (k < 3 ? 2.5 : 1.5) && Math.min(...v) >= idle + 1, `${n}: над полным боем ${v.map(x => x.toFixed(1)).join(', ')} дБ`);
  });
  OMENS.forEach((n, k) => {
    const v = [0, 1, 2].map(q => over('lords', 2 + k * 3 + q * 12));
    check(v.reduce((s, x) => s + x, 0) / 3 >= idle + 2.5 && Math.min(...v) >= idle + 1, `замах ${n}: над полным боем ${v.map(x => x.toFixed(1)).join(', ')} дБ`);
  });
  ['роют вверх', 'вышли', 'глыбы'].forEach((n, k) => {
    const all = over('dozen', 4 + k * 3, 25),
      one = Math.max(...[0, 1, 2].map(q => over('warn', 2 + k * 3 + q * 12, 25)));
    check(all <= one + 2, `дюжина разом, ${n}: над боем ${all.toFixed(1)} дБ, одиночное предупреждение ${one.toFixed(1)}`);
  });
  SPELLS.forEach(([n], k) => check(over('spells', 2 + k * 3, 14) >= 5, `${n}: над боем ${over('spells', 2 + k * 3, 14).toFixed(1)} дБ`));
  check(Math.abs(out.sky.mid - out.fight.mid) <= 2, `бой с новыми врагами и башнями не громче прежнего: ${(out.sky.mid - out.fight.mid).toFixed(1)} дБ`);
  for (const n of ['rays', 'rays-many']) {
    const w = out[n].win,
      q = (a, z) => w.slice(a, z).reduce((s, x) => s + x, 0) / (z - a),
      step = Math.max(...w.slice(10, -5).map((x, i) => Math.abs(x - w[i + 9])));
    check(q(100, 115) - q(10, 25) >= 2 && step < 4 && q(100, 115) < out.fight.mid, `${n}: с накалом громче на ${(q(100, 115) - q(10, 25)).toFixed(1)} дБ (${q(100, 115).toFixed(1)}), соседние миги расходятся не больше чем на ${step.toFixed(1)} дБ`);
  }
  check(out['cut-storm'].mid - out.fight.mid < 1.5, `гроза и река не прибавляют шума бою: ${(out['cut-storm'].mid - out.fight.mid).toFixed(1)} дБ`);
  // громкость фона: середина, у засухи — порывы
  for (const [n, a, z, q = 0.5] of [
    ['rain', 1.5, 6],
    ['drought', 1.5, 8, 0.9],
    ['river', 0.8, 5],
    ['swamp', 0, 4],
    ['fog', -8, 0],
  ]) {
    const v = [...out[n].win].sort((x, y) => x - y)[Math.floor(out[n].win.length * q)],
      d = v - out.plain.mid;
    check(d >= a && d <= z && v < out.fight.mid - 5, `${n}: к тихой долине ${d.toFixed(1)} дБ`);
  }
  const boom = Math.max(...out.thunder.win.slice(40, 100)) - out.thunder.mid;
  check(boom >= 2 && Math.max(...out.thunder.win) < out.fight.mid, `гром над дождём ${boom.toFixed(1)} дБ, тише боя`);
  for (const [t, n] of [
    [10, 'постройка'],
    [30, 'гибель'],
    [50, 'снос'],
  ]) {
    const d = Math.max(...out.prism.win.slice(t, t + 8)) - out.prism.mid;
    check(d >= 10, `призма, ${n}: над долиной ${d.toFixed(1)} дБ`);
  }
  const lift = out['fight-player'].mid - out['calm-player'].mid;
  check(lift >= 7, `при громкостях по умолчанию бой громче покоя на ${lift.toFixed(1)} дБ`);
  check(out.fight.mid <= -18, `бой не давит: ${out.fight.mid} дБ`);
  check(Math.max(...out.wave.win.slice(10, 38)) - out.calm.mid >= 10, 'рог слышен над долиной');
  check(Math.max(...out.fall.win.slice(40, 48)) > out.fight.mid + 6, 'удар падения громче боя');
  check(out.mute.peak === 0, 'обе громкости 0 — полная тишина');
  check(out.music.peak > 0.01 && out.war.peak > 0.02, 'музыка играет при выключенных звуках');
} finally {
  await b?.close();
  free();
}
process.exitCode = bad ? 1 : 0;
