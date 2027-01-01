// Общее для проверок звука: сборка src/audio для node, поддельный Web Audio с ручными часами, поддельная игра.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
export const root = fileURLToPath(new URL('..', import.meta.url));
/** src — откуда брать код: прежняя сборка для сравнения лежит отдельной папкой. sim — добавить правила. */
export async function code(format = 'esm', globalName, src = root + 'src', sim = false) {
  const r = await build({
    stdin: {
      contents: `export * from './audio/bank';export * from './audio/dsp';export * from './audio/instruments';export * from './audio/music';export * from './audio/engine';export * from './audio/sound';export * from './audio/records';export * from './audio/weather';export * from './audio/sky';export * from './audio/ways';export * from './audio/lords';export { Emitter } from './core/events';${sim ? `export { createSim } from './sim/index';` : ''}`,
      resolveDir: src,
    },
    bundle: true, target: 'node20', loader: { '.wasm': 'binary' },
    write: false,
    format,
    globalName,
    logLevel: 'error',
  });
  return r.outputFiles[0].text;
}
/** Набор записей, декодированный ffmpeg: то же, что decodeAudioData в браузере. late — лишняя тишина кодека, отсчётов. */
export function pack(name, sr, late = 0) {
  const ch = name === 'air' ? 2 : 1,
    b = execFileSync(
      'ffmpeg',
      ['-v', 'error', '-i', `${root}assets/audio/${name}.mp3`, '-ac', String(ch), '-ar', String(sr), '-f', 'f32le', '-'],
      {
        maxBuffer: 1 << 28,
      },
    ),
    x = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)),
    n = x.length / ch + late,
    d = Array.from({ length: ch }, (_, c) => Float32Array.from({ length: n }, (_, i) => (i < late ? 0 : x[(i - late) * ch + c])));
  return { numberOfChannels: ch, sampleRate: sr, length: n, getChannelData: c => d[c] };
}
/** Поддельный контекст: считает живые источники и ходит по ручным часам. */
export function fakeAC() {
  const timers = [],
    all = [];
  let made = 0;
  const param = v => ({
      value: v,
      setValueAtTime(x) {
        this.value = x;
      },
      setTargetAtTime(x) {
        this.value = x;
      },
      cancelScheduledValues() {},
    }),
    node = (o = {}) => (
      made++,
      {
        to: [],
        connect(n) {
          this.to.push(n);
          return n;
        },
        disconnect() {
          this.to = [];
        },
        ...o,
      }
    ),
    ac = {
      currentTime: 0,
      sampleRate: 48000,
      destination: node(),
      createGain: () => node({ gain: param(1) }),
      createBiquadFilter: () => node({ frequency: param(350), Q: param(1), type: '' }),
      createStereoPanner: () => node({ pan: param(0) }),
      createConvolver: () => node({ buffer: null }),
      createWaveShaper: () => node({ curve: null }),
      createDynamicsCompressor: () => node({ threshold: param(0), knee: param(0), ratio: param(0), attack: param(0), release: param(0) }),
      createBuffer: (c, n, sr) => {
        const d = Array.from({ length: c }, () => new Float32Array(n));
        return {
          duration: n / sr,
          length: n,
          sampleRate: sr,
          getChannelData: i => d[i],
          copyToChannel(x, i) {
            d[i].set(x);
          },
        };
      },
      createBufferSource: () => {
        const s = node({
          buffer: null,
          loop: false,
          playbackRate: param(1),
          onended: null,
          from: Infinity,
          till: Infinity,
          done: false,
          start(t = 0) {
            this.from = t;
            if (!this.loop) this.till = t + this.buffer.duration / this.playbackRate.value;
            all.push(this);
          },
          stop(t = ac.currentTime) {
            this.till = Math.min(this.till, t);
          },
        });
        return s;
      },
      /** Перевести часы и закончить доигравшее. */
      go(dt) {
        ac.currentTime += dt;
        for (let i = all.length - 1; i >= 0; i--)
          if (all[i].till <= ac.currentTime) {
            const [s] = all.splice(i, 1);
            s.done = true;
            s.onended?.();
          }
      },
      all,
      timers,
      get made() {
        return made;
      },
    };
  return ac;
}
/** Поддельная игра: замок в середине, экран 1280×720, башни по требованию. Работает и в node, и в браузере. */
export function fakeCtx(Emitter) {
  const size = 48,
    cell = (x, z) => ({ x, z }),
    state = {
      phase: 'wave',
      wave: 4,
      calm: null,
      castle: { hp: 100, maxHp: 100 },
      source: { level: 1, rate: 10 },
      store: { mana: 20, max: 40 },
      crystals: [0, 1, 2].map(id => ({ id, tower: null, via: [], turning: 0, flow: 0 })),
      towers: [],
      relays: [],
      enemies: [],
      fires: [],
      domes: [],
      meteors: [],
      lobs: [],
      tide: 0,
      queue: [],
    };
  const level = {
    size,
    castle: cell(24, 24),
    layers: { height: new Uint8Array(size * size), ground: new Uint8Array(size * size) },
    gates: [{ cell: cell(47, 24), side: 'e' }],
    mission: { modifiers: [] },
  };
  return {
    qa: false,
    quality: { mobile: false, level: 2 },
    events: new Emitter(),
    settings: { calm: false, sound: 1, music: 1 },
    assets: { url: p => globalThis.PACKS?.[p] ?? p },
    run: { paused: false, speed: 1 },
    sim: { level, state },
    stage: { project: (x, y, z) => ({ x: 640 + (x - z) * 40, y: 360 + (x + z - 48) * 20 - y * 24 }), sees: () => true },
  };
}
export const tower = (id, kind, x, z) => ({ id, kind, cell: { x, z }, level: 1, hungry: false, boost: 0, target: null, heat: 0 });
export const prism = (id, x, z) => ({ id, cell: { x, z }, crest: false, hp: 30, maxHp: 30, feeds: [] });
export const foe = (id, x, z, kind = 'infantry') => ({
  id,
  kind,
  x,
  z,
  power: 1,
  layer: kind === 'flyer' ? 'air' : kind === 'digger' ? 'under' : 'ground',
  rise: 0,
  ward: 0,
});
export const shot = (tower, kind) => ({ e: 'shot', tower, kind, level: 1, boost: 0, hits: [], at: { x: 24, z: 24 }, r: 1 });
