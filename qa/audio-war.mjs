// Настоящий поздний бой через настоящий тракт звука: запись хода умелого бота (node) и прогон с замером (страница Chrome).
// Каждый важный звук идёт ещё и отдельной дорожкой мимо предела громкости: видно, слышен ли он поверх остального.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { BOTS, makeBot, rules } from './bots.mjs';
import { lateText } from './late.mjs';
const LORDS = ['warlord', 'brood', 'wyrm', 'mole'],
  LAYER = { warlord: 'ground', brood: 'ground', wyrm: 'air', mole: 'under' };
/** Снимок прежних версий поднимается до нынешней. Если вожака в нём нет, ставим своего у замка, а башням с третьего уровня даём пути. */
function lift(M, text, i) {
  const j = JSON.parse(text),
    level = M.liftLevel(j.level),
    s = j.state,
    c = level.castle;
  if (!s.towers.some(t => t.path)) s.towers.filter(t => t.level >= 3).forEach((t, q) => (t.path = 'ab'[(q + i) % 2]));
  if (!s.enemies.some(e => LORDS.includes(e.kind))) {
    const kind = LORDS[i % 4],
      // встанет там, где уже идёт кто-то из своих, в стороне от замка
      by = s.enemies.map(e => [Math.abs(Math.hypot(e.x - c.x, e.z - c.z) - 7), e]).sort((a, b) => a[0] - b[0])[0]?.[1],
      hp = M.FOE[kind].hp * 6;
    s.enemies.push({ id: s.nextId++, kind, layer: LAYER[kind], x: by?.x ?? c.x + 7, z: by?.z ?? c.z, dir: 0, hp, maxHp: hp, power: 2, chill: 0, burn: 0, act: 'walk', prey: null, reload: 0, trick: 2 + i });
  }
  return JSON.stringify({ ...j, level, state: M.liftState(s) });
}
/** Команды бота по шагам: страница повторит их и получит тот же бой. */
export async function plans(list, seconds) {
  const file = await rules(`audio-rules-${process.pid}`),
    M = await import(pathToFileURL(file).href);
  return list.map(([seed, wave], i) => {
    const text = lift(M, lateText(seed, wave), i),
      j = JSON.parse(text);
    for (const k in j.level.layers) j.level.layers[k] = Uint8Array.from(j.level.layers[k]);
    const sim = M.createSim(j.level, j.state),
      act = sim.act.bind(sim),
      cmds = [],
      /** Идёт ли волна на каждом шаге: пробы ставим только туда. */
      waves = [];
    let n = 0;
    sim.act = c => {
      const r = act(c);
      if (r.ok) cmds.push([n, structuredClone(c)]);
      return r;
    };
    const think = makeBot(M, sim, BOTS.разумный, seed);
    for (; n < seconds * 60; n++) {
      think();
      sim.step();
      waves.push(sim.state.phase === 'wave');
    }
    return { name: `${seed}:${wave}`, text, cmds, waves };
  });
}
/** Дорожки отдельных звуков. Прочее — в общей. */
export const STEMS = {
  замок: ['castle'],
  набат: ['bell'],
  поломка: ['broken', 'relay_down'],
  голод: ['hungry'],
  роет: ['rise'],
  вышел: ['surface'],
  глыба: ['boulder'],
  метеор: ['cast_meteor'],
  удар: ['impact'],
  дрожь: ['cast_quake'],
  купол: ['cast_dome'],
  прилив: ['cast_tide'],
  'удар в купол': ['dome_hit'],
  луч: ['lock', 'ring'],
  обрыв: ['cut'],
  волна: ['wave'],
  замах: LORDS.map(k => 'omen_' + k),
  приём: LORDS.map(k => 'trick_' + k),
  сочетание: ['combo_shatter', 'combo_spread', 'combo_crack'],
};
export const packs = (dir, files) => Object.fromEntries(files.map(f => [f, `data:audio/mpeg;base64,${readFileSync(dir + 'assets/' + f).toString('base64')}`]));
/** Выполняется на странице: A — сборка звука с правилами. Возвращает измерения и, если просят, звук. */
export async function war({ plan, sec, speed, phone, stems, probe, wav, settings, seed, bad }) {
  // одна и та же случайность в каждом прогоне
  let r = seed ?? 7;
  Math.random = () => {
    r = (r + 0x6d2b79f5) | 0;
    let t = Math.imul(r ^ (r >>> 15), 1 | r);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const sr = 48000,
    names = Object.keys(stems),
    CH = 3 + 2 + names.length,
    ac = new OfflineAudioContext(CH, sr * sec, sr),
    W = phone ? 390 : 1280,
    H = phone ? 844 : 720;
  ac.destination.channelInterpretation = 'discrete';
  // весь граф — чтобы найти шины, не заглядывая в код
  const graph = new Map(),
    link = AudioNode.prototype.connect,
    merge = new ChannelMergerNode(ac, { numberOfInputs: CH }),
    main = ac.createChannelSplitter(2);
  link.call(main, merge, 0, 0);
  link.call(main, merge, 1, 1);
  link.call(merge, ac.destination);
  AudioNode.prototype.connect = function (to, ...rest) {
    if (this.context !== ac) return link.call(this, to, ...rest);
    if (to === ac.destination) return link.call(this, main), to;
    if (to instanceof AudioNode) graph.set(this, [...(graph.get(this) ?? []), to]);
    // всё, что входит в предел громкости: дорожка 2
    if (to instanceof DynamicsCompressorNode) link.call(this, merge, 0, 2);
    return link.call(this, to, ...rest);
  };
  try {
    const j = JSON.parse(plan.text),
      level = j.level;
    for (const k in level.layers) level.layers[k] = Uint8Array.from(level.layers[k]);
    const sim = A.createSim(level, j.state),
      s = sim.state,
      c = level.castle,
      // камера игры: замок посередине (src/core/stage.ts, масштаб первого показа)
      q = Math.SQRT1_2,
      px = phone ? (2 * 40) / Math.SQRT2 / 3 : (2 * 40) / Math.SQRT2,
      U = (x, z) => (x - z) * q,
      V = (x, y, z) => -0.5 * q * (x + z) + 0.8660254 * y,
      u0 = U(c.x + 0.5, c.z + 0.5),
      v0 = V(c.x + 0.5, 1, c.z + 0.5),
      ctx = {
        qa: false,
        quality: { mobile: phone, level: phone ? 1 : 2 },
        events: new A.Emitter(),
        settings: { calm: false, ...settings },
        assets: { url: p => p },
        run: { paused: false, speed },
        sim,
        stage: {
          project: (x, y, z) => ({ x: W / 2 + (U(x, z) - u0) * px, y: H / 2 - (V(x, y, z) - v0) * px }),
          sees: (x, z, pad = 1) => Math.abs(U(x, z) - u0) < W / 2 / px + pad && V(x, 0, z) - v0 < H / 2 / px + pad && V(x, 0, z) - v0 > -H / 2 / px - pad - 2,
        },
      },
      g = new A.Sound(ctx);
    window.innerWidth = W;
    window.innerHeight = H;
    g.bank = await window.fill(phone ? 3 : 9);
    g.attach(ac);
    // неправильная сборка (--bad): бой не уступает замаху, замах тише, удар по замку под замахом глохнет
    if (bad === 'ровно') {
      g.lords.v = { ...g.lords.v, urgent() {} };
      g.lords.e = { duck() {}, bow() {}, yield() {}, stop: (...a) => g.engine.stop(...a) };
    }
    if (bad) {
      const was = g.engine.shot.bind(g.engine);
      g.engine.shot = (n, bus, gain, ...a) => was(n, bus, gain * (bad === 'тихо' && n.startsWith('omen_') ? 0.35 : bad === 'молчит' && n === 'castle' && window.lord ? 0.25 : 1), ...a);
    }
    const e = g.engine,
      vol = settings.sound ** 1.6,
      put = i => {
        const n = ac.createGain();
        n.gain.value = vol;
        link.call(n, merge, 0, i);
        return n;
      },
      // бой после уступок и музыка: дорожки 3 и 4
      mob = graph.get(e.bus.mob)[0];
    link.call(mob, put(3));
    for (const [n, to] of graph) if (n === e.music) for (const quiet of to) for (const score of graph.get(quiet)) link.call(score, merge, 0, 4);
    const taps = {};
    names.forEach((n, i) => {
      for (const k of stems[n]) taps[k] = [n, put(5 + i)];
    });
    // журнал: что попросили, что сыграло, что отняли
    const log = [],
      lost = {},
      asked = {},
      energy = {},
      seen = new Map(),
      power = b => {
        if (!seen.has(b)) seen.set(b, 10 ** (A.loud(b.getChannelData(0), b.sampleRate, true) / 10) * (b.length / b.sampleRate));
        return seen.get(b);
      },
      /** Какая часть энергии записи прозвучит, если движок гасит её через brief секунд (тот же спад, что в engine.shot). */
      kept = (b, rate, brief) => {
        if (!brief || brief + 0.6 >= b.duration / rate) return 1;
        const d = b.getChannelData(0),
          step = b.sampleRate * rate;
        let all = 0,
          got = 0;
        for (let i = 0; i < d.length; i++) {
          const q = d[i] ** 2,
            late = i / step - brief;
          all += q;
          got += late > 0.6 ? 0 : q * Math.exp(-20 * Math.max(0, late));
        }
        return got / all;
      },
      shot = e.shot.bind(e),
      hush = e.hush.bind(e);
    let t = 0,
      stolen = 0,
      most = 0,
      sum = 0;
    e.hush = v => (stolen++, (v.cut = t), hush(v));
    e.shot = (name, bus, gain, rate, at, gap, brief) => {
      asked[name] = (asked[name] ?? 0) + 1;
      const ok = shot(name, bus, gain, rate, at, gap, brief);
      if (!ok) return (lost[name] = (lost[name] ?? 0) + 1), ok;
      const v = [...e.voices].at(-1),
        level = v.g.gain.value,
        b = v.src.buffer;
      if (taps[name]) link.call(v.g, taps[name][1]);
      const duck = bus === 'mob' ? (e.duckMob?.v || 1) * e.bus.mob.gain.value : bus === 'amb' ? e.bus.amb.gain.value : 1;
      energy[name] = (energy[name] ?? 0) + ((power(b) * kept(b, rate, brief)) / rate) * (level * duck) ** 2;
      log.push([+t.toFixed(3), name, +(20 * Math.log10(level)).toFixed(1), b.duration, seen.size && [...seen.keys()].indexOf(b)]);
      return ok;
    };
    // петли: сила в каждом кадре
    const loops = [];
    for (const l of [...Object.values(g.loops), ...Object.values(g.weather.loops).flatMap(p => [p.a, p.b]), g.sky.rays.plain, ...g.sky.rays.fan.all, g.sky.rays.needle, g.sky.dig, g.sky.wings]) {
      const set = l.set.bind(l),
        o = { name: l.name, bus: l.bus, k: 0 };
      l.set = (level, ...a) => (l.src && level && !o.p && (o.p = power(l.src.buffer) / l.src.buffer.duration), (o.k = level), set(level, ...a));
      loops.push(o);
    }
    g.level();
    ctx.events.emit('start', { resumed: true });
    let i = 0,
      n = 0,
      cmd = 0,
      up = 0,
      top = 0;
    const near = () => s.towers.reduce((a, w) => (Math.hypot(w.cell.x - c.x, w.cell.z - c.z) < Math.hypot(a.cell.x - c.x, a.cell.z - c.z) ? w : a), s.towers[0]),
      real = {},
      foes = [],
      ducks = [],
      turned = new Set(),
      arrive = [],
      phases = [],
      tick = () => {
        t = i / 30;
        const a0 = performance.now();
        let cost = 0;
        for (let k = 0; k < speed; k++) {
          for (; cmd < plan.cmds.length && plan.cmds[cmd][0] === n; cmd++) {
            const w = plan.cmds[cmd][1];
            sim.act(w);
            if (w.do === 'aim' && w.tower !== null) turned.add(w.crystal);
          }
          const ev = sim.step().slice();
          n++;
          for (const x of ev) real[x.e] = (real[x.e] ?? 0) + 1;
          for (const [at, x] of k ? [] : probe)
            if (Math.round(at * 30) === i) {
              if (x.rise) {
                const m = s.enemies.find(y => y.kind === 'digger') ?? s.enemies[0] ?? { power: 1, hp: 9, maxHp: 9 };
                // землекоп роет вверх у стены: виден только в состоянии
                if (m) window.fake = { ...m, id: 1e6 + i, kind: 'digger', layer: 'under', x: c.x + 5, z: c.z + 5, rise: 3 };
              } else if (x.omen) {
                // вожак в замахе живёт в состоянии до самого приёма, как в правилах
                const m = s.enemies[0] ?? { x: c.x + 5, z: c.z + 5 },
                  kind = x.omen;
                window.lord = { ...m, id: 2e6 + i, kind, power: 2, hp: 900, maxHp: 900, layer: 'ground', down: 0, rise: 0, x: c.x + 5, z: c.z + 5, omen: x.last };
                ev.push({ e: 'trick', enemy: window.lord.id, kind, stage: 'omen', at: { x: c.x + 3, z: c.z + 3 }, r: 2, hits: [], tower: null });
              } else if (x.hungry) {
                for (const w of s.towers) g.asked.set(w.id, -99);
                g.complain = 0;
                window.need = i + 75;
              } else ev.push(x.tower === 'any' ? { ...x, tower: near().id, cell: near().cell } : x.x === 'near' ? { ...x, x: c.x + 5, z: c.z + 5 } : x);
            }
          const keep = window.fake;
          const lord = window.lord;
          if (lord && (lord.omen -= 1 / 30) <= 0) {
            ev.push({ e: 'trick', enemy: lord.id, kind: lord.kind, stage: 'strike', at: { x: c.x + 3, z: c.z + 3 }, r: 2, hits: [], tower: null });
            lord.omen = 0;
          }
          if (lord) s.enemies.push(lord);
          if (keep) s.enemies.push(keep);
          const b0 = performance.now();
          g.on(ev, true);
          cost += performance.now() - b0;
          if (keep) s.enemies.pop();
          if (lord) s.enemies.pop();
        }
        // луч, который переставил игрок, дошёл
        for (const w of s.crystals)
          if (turned.has(w.id) && w.turning <= 0) {
            turned.delete(w.id);
            if (w.tower !== null) arrive.push(+t.toFixed(3));
          }
        const keep = window.fake,
          who = near(),
          was = who?.hungry,
          lord = window.lord?.omen > 0 ? window.lord : (window.lord = null);
        if (lord) s.enemies.push(lord);
        if (keep) s.enemies.push(keep);
        if (who && window.need > i) who.hungry = true;
        const b0 = performance.now();
        g.update(1 / 30);
        cost += performance.now() - b0;
        if (who) who.hungry = was;
        if (keep) s.enemies.pop();
        if (lord) s.enemies.pop();
        window.fake = null;
        up += cost;
        if (i > 3) top = Math.max(top, cost);
        ducks.push(+(e.duckMob?.v || 1).toFixed(2));
        phases.push(s.phase === 'wave' ? 1 : 0);
        most = Math.max(most, e.voices.size);
        sum += e.voices.size;
        for (const o of loops) if (o.p) energy[o.name] = (energy[o.name] ?? 0) + (o.p * (o.k * e.bus[o.bus].gain.value) ** 2) / 30;
        if (i % 30 === 0) foes.push(s.enemies.length);
        i++;
      };
    let fail = null;
    window.need = -1;
    window.fake = window.lord = null;
    tick();
    for (let k = 1; k < sec * 30 - 1; k++) ac.suspend(k / 30).then(() => {
        try {
          if (!fail) tick();
        } catch (e) {
          fail = e;
        }
        ac.resume();
      });
    const t0 = performance.now(),
      out = await ac.startRendering(),
      core = (performance.now() - t0 - up) / sec / 10;
    if (fail) throw fail;
    return { ...measure(out, names, sr, sec), name: plan.name, log, asked, lost, stolen, most, voices: +(sum / i).toFixed(1), energy, real, foes, ducks, phases, arrive, upd: +(up / i).toFixed(3), top: +top.toFixed(1), core: +core.toFixed(1), end: s.phase, pcm: wav ? pcm(out) : null };
  } finally {
    AudioNode.prototype.connect = link;
  }
  function pcm(b) {
    const L = b.getChannelData(0),
      R = b.getChannelData(1),
      d = new Int16Array(L.length * 2);
    for (let i = 0; i < L.length; i++) ((d[i * 2] = L[i] * 32767), (d[i * 2 + 1] = R[i] * 32767));
    const u = new Uint8Array(d.buffer);
    let t = '';
    for (let i = 0; i < u.length; i += 30000) t += String.fromCharCode(...u.subarray(i, i + 30000));
    return btoa(t);
  }
}
/** Выполняется на странице: разбор дорожек. Полосы — по пол-октавы от 110 Гц до 10 кГц, кадры по 50 мс. */
export function measure(b, names, sr, sec) {
  const N = 4096,
    HOP = 2400,
    F = 1 + Math.floor((b.length - N) / HOP),
    edges = Array.from({ length: 14 }, (_, i) => 110 * 2 ** (i / 2)),
    B = edges.length - 1,
    win = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((6.283185 * i) / N)),
    cos = Float32Array.from({ length: N / 2 }, (_, i) => Math.cos((6.283185 * i) / N)),
    sin = Float32Array.from({ length: N / 2 }, (_, i) => Math.sin((6.283185 * i) / N)),
    re = new Float32Array(N),
    im = new Float32Array(N),
    // слух: низ тише, 2–5 кГц громче
    ear = edges.slice(0, B).map((f, i) => {
      const m = (f * edges[i + 1]) ** 0.5,
        a = m * m;
      return (148693636 * a * a) ** 2 / ((a + 424.36) ** 2 * (a + 11599.29) * (a + 544496.41) * (a + 148693636) ** 2);
    }),
    /** Два настоящих сигнала одним преобразованием. */
    fft = (x, y, at) => {
      for (let i = 0, j = 0; i < N; i++) {
        re[j] = x[at + i] * win[i];
        im[j] = y ? y[at + i] * win[i] : 0;
        let m = N >> 1;
        while (m >= 1 && j & m) ((j ^= m), (m >>= 1));
        j |= m;
      }
      for (let L = 2; L <= N; L <<= 1)
        for (let i = 0, h = L >> 1, st = N / L; i < N; i += L)
          for (let k = 0; k < h; k++) {
            const p = i + k,
              q = p + h,
              c = cos[k * st],
              s = -sin[k * st],
              tr = re[q] * c - im[q] * s,
              ti = re[q] * s + im[q] * c;
            re[q] = re[p] - tr;
            im[q] = im[p] - ti;
            re[p] += tr;
            im[p] += ti;
          }
    },
    bands = (x, y) => {
      const a = new Float32Array(F * B),
        z = y && new Float32Array(F * B);
      for (let f = 0; f < F; f++) {
        fft(x, y, f * HOP);
        for (let k = 0; k < B; k++) {
          let p = 0,
            q = 0;
          for (let i = Math.ceil((edges[k] * N) / sr), e = (edges[k + 1] * N) / sr; i < e; i++) {
            const m = N - i,
              ar = (re[i] + re[m]) / 2,
              ai = (im[i] - im[m]) / 2,
              br = (im[i] + im[m]) / 2,
              bi = (re[m] - re[i]) / 2;
            p += ar * ar + ai * ai;
            q += br * br + bi * bi;
          }
          a[f * B + k] = p * ear[k];
          if (z) z[f * B + k] = q * ear[k];
        }
      }
      return [a, z];
    },
    L = b.getChannelData(0),
    R = b.getChannelData(1),
    mono = new Float32Array(L.length);
  let peak = 0,
    over = 0;
  for (let i = 0; i < L.length; i++) {
    mono[i] = (L[i] + R[i]) / 2;
    const v = Math.max(Math.abs(L[i]), Math.abs(R[i]));
    if (v > peak) peak = v;
    if (v > 0.72) over++;
  }
  const DRY = b.getChannelData(2),
    [out, dry] = bands(mono, DRY),
    level = {},
    clear = {};
  // дорожка против всего остального: две лучшие полосы, дБ; тишина — −60
  for (const [n, c] of [['бой', 3], ['музыка', 4], ...names.map((n, i) => [n, 5 + i])]) {
    const x = b.getChannelData(c),
      rest = DRY.map((v, i) => v - x[i]);
    if (!x.some(v => v > 1e-4 || v < -1e-4)) {
      clear[n] = null;
      continue;
    }
    const [own, other] = bands(x, rest);
    level[n] = own;
    clear[n] = Array.from({ length: F }, (_, f) => {
      const r = [];
      let all = 0;
      for (let k = 0; k < B; k++) all += own[f * B + k];
      if (all < 1e-7) return -60;
      // полоса, где у самого звука почти ничего нет, не считается; +0.01 — порог тишины комнаты
      for (let k = 0; k < B; k++) if (own[f * B + k] > all * 0.08) r.push(own[f * B + k] / (other[f * B + k] + 0.01));
      r.sort((x, y) => y - x);
      return +(10 * Math.log10((r[0] + (r[1] ?? r[0])) / 2 + 1e-6)).toFixed(1);
    });
  }
  const db = v => 10 * Math.log10(v + 1e-9),
    flat = a => Array.from({ length: F }, (_, f) => a.subarray(f * B, f * B + B).reduce((s, v) => s + v, 0)),
    round = a => a.map(v => +db(v).toFixed(1));
  // насколько предел прижимает общий звук: разница входа и выхода
  return {
    peak: +peak.toFixed(2),
    clipped: +((over / L.length) * 100).toFixed(3),
    loud: round(flat(out)),
    dry: round(flat(dry)),
    mob: round(flat(level.бой)),
    music: round(flat(level.музыка)),
    clear,
    bands: Array.from({ length: B }, (_, k) => {
      const v = Array.from({ length: F }, (_, f) => out[f * B + k]).sort((x, y) => x - y),
        at = p => db(v[Math.floor(F * p)]);
      return { hz: Math.round(edges[k] * 1.19), share: v.reduce((x, y) => x + y, 0), lo: +at(0.1).toFixed(1), mid: +at(0.5).toFixed(1), hi: +at(0.95).toFixed(1) };
    }),
    hop: HOP / sr,
  };
}
