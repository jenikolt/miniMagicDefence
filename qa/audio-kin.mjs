// Похожесть и форма голосов: начало, хвост, середина спектра и расстояние между звуками, которые нельзя спутать.
// node qa/audio-kin.mjs [--all] [--src=папка/ прежней сборки] — --all печатает форму и ближайших соседей каждого звука
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { SR, decode } from '../tools/audio/dsp.mjs';
import { root } from './audio-kit.mjs';
const src = process.argv.find(a => a.startsWith('--src='))?.slice(6),
  base = src ? path.resolve(src) + '/' : root,
  { clips } = JSON.parse(readFileSync(base + 'assets/audio/clips.json', 'utf8')),
  levels = JSON.parse(readFileSync(base + 'src/audio/levels.json', 'utf8')),
  LOOPS = ['wind', 'crickets', 'hum', 'horde', 'burn', 'water', 'reeds', 'rain', 'ray', 'dig', 'wings', 'thunder', 'fall'],
  raw = {},
  BANDS = 18,
  STEP = Math.round(SR * 0.02),
  N = 1024;
function spectrum(d, c) {
  const e = new Float64Array(BANDS);
  // полосы по трети октавы и шире: 90 Гц … 12 кГц, Гёрцель по трём частотам на полосу
  for (let b = 0; b < BANDS; b++)
    for (const q of [0.2, 0.5, 0.8]) {
      const w = (2 * Math.PI * 90 * 2 ** (((b + q) * 7) / BANDS)) / SR,
        k = 2 * Math.cos(w);
      let s1 = 0,
        s2 = 0;
      for (let i = 0; i < N; i++) {
        const s = (d[c + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)) + k * s1 - s2;
        s2 = s1;
        s1 = s;
      }
      e[b] += s1 * s1 + s2 * s2 - k * s1 * s2;
    }
  return e;
}
const list = [];
for (const [name, o] of Object.entries(clips)) {
  if (LOOPS.includes(name)) continue;
  o.takes.forEach(([at, len], i) => {
    const all = (raw[o.pack] ??= decode(path.join(base, `assets/audio/${o.pack}.mp3`))),
      d = all.slice(Math.round(at * SR), Math.round((at + len) * SR)),
      env = [];
    for (let k = 0; k + 240 < d.length; k += 240) env.push(Math.sqrt(d.subarray(k, k + 240).reduce((s, v) => s + v * v, 0) / 240));
    const top = Math.max(...env),
      ms = (240 / SR) * 1000,
      frames = Array.from({ length: 30 }, (_, f) => spectrum(d, f * STEP)),
      sum = frames.reduce((a, f) => a.map((v, b) => v + f[b]), new Float64Array(BANDS)),
      tot = sum.reduce((a, v) => a + v, 0);
    list.push({
      name,
      i,
      attack: Math.round(env.findIndex(v => v > top * 0.5) * ms),
      tail: Math.round((env.length - 1 - [...env].reverse().findIndex(v => v > top * 0.1)) * ms),
      hz: Math.round(90 * 2 ** ((sum.reduce((a, v, b) => a + v * (b + 0.5), 0) / tot) * (7 / BANDS))),
      // цвет во времени: спектр по шести отрезкам, относительно самого громкого места, пол −36 дБ
      shape: (() => {
        const seg = Array.from({ length: 6 }, (_, q) => frames.slice(q * 5, q * 5 + 5).reduce((a, f) => a.map((v, b) => v + f[b]), new Float64Array(BANDS))),
          m = Math.max(...seg.flatMap(s => [...s]));
        return seg.flatMap(s => [...s].map(v => Math.max(-36, 10 * Math.log10(v / m + 1e-9))));
      })(),
    });
  });
}
const far = (a, b) => Math.sqrt(a.shape.reduce((s, v, i) => s + (v - b.shape[i]) ** 2, 0) / a.shape.length),
  names = [...new Set(list.map(q => q.name))],
  of = n => list.filter(q => q.name === n),
  mean = a => a.reduce((s, v) => s + v, 0) / a.length,
  between = (a, b) => mean(of(a).flatMap(x => of(b).map(y => far(x, y)))),
  /** Спутать нельзя: от этого зависит, что игрок сделает. */
  APART = [
    ['castle', 'boulder', 'broken', 'impact', 'cast_quake'],
    ['rise', 'surface', 'depth', 'gale', 'flame'],
    ['spark', 'flame', 'frost', 'gale', 'depth'],
    ['ward', 'dome_hit', 'shield'],
    ['lock', 'hungry', 'cut', 'ring'],
    ['bell', 'wave'],
    // замах вожака узнают вслепую: ни друг друга, ни рог, ни набат, ни землекопа, ни голодную башню, ни потерю башни он не напоминает
    ['omen_warlord', 'omen_brood', 'omen_wyrm', 'omen_mole', 'wave', 'bell', 'rise', 'surface', 'hungry', 'broken', 'cut', 'castle'],
    ...['warlord', 'brood', 'wyrm', 'mole'].map(k => ['omen', 'trick', 'balk'].map(s => `${s}_${k}`).concat('castle', 'broken', 'surface')),
    ['die_warlord', 'die_brood', 'die_wyrm', 'die_mole', 'castle'],
    ['combo_shatter', 'combo_spread', 'ward', 'dome_hit'],
  ],
  near = [];
for (const a of names) {
  const q = of(a),
    r = names.filter(b => b !== a).map(b => [b, between(a, b)]).sort((x, y) => x[1] - y[1]);
  for (const [b, v] of r) if (a < b) near.push([v, a, b]);
  if (process.argv.includes('--all')) console.log(a.padEnd(13), `дБ ${levels[a]}`.padEnd(9), `начало ${Math.round(mean(q.map(x => x.attack)))} мс, хвост ${Math.round(mean(q.map(x => x.tail)))} мс, ${Math.round(mean(q.map(x => x.hz)))} Гц`.padEnd(42), 'ближе всех', r.slice(0, 3).map(x => `${x[0]} ${x[1].toFixed(1)}`).join(', '));
}
near.sort((a, b) => a[0] - b[0]);
console.log('самые похожие:', near.slice(0, 24).map(([v, a, b]) => `${a}–${b} ${v.toFixed(1)}`).join(', '));
const pairs = APART.flatMap(g => g.flatMap((a, i) => g.slice(i + 1).map(b => [between(a, b), a, b]))).sort((x, y) => x[0] - y[0]),
  bad = pairs.filter(p => p[0] < 5.5);
console.log(bad.length ? `✗ путаются: ${bad.map(p => `${p[1]}–${p[2]} ${p[0].toFixed(1)}`).join(', ')}` : `✓ важное не спутать: ближе всех ${pairs[0][1]}–${pairs[0][2]}, ${pairs[0][0].toFixed(1)}`);
process.exitCode = bad.length ? 1 : 0;
