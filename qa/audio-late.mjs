// Настоящие поздние бои на слух: ровность, перегруз, слышимость важного, ритм, музыка, повторы. Бои — снимки qa/late.mjs, ход — умелый бот.
// node qa/audio-late.mjs [--list=9:24,7:22] [--sec=30] [--src=папка/ прежней сборки] [--more] [--wav]
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { sounds } from '../tools/bundle.mjs';
import { slot } from '../tools/page.mjs';
import { code, root } from './audio-kit.mjs';
import { STEMS, measure, packs, plans, war } from './audio-war.mjs';
import { LATE } from './late.mjs';
const arg = Object.fromEntries(process.argv.slice(2).map(s => s.replace(/^--/, '').split('='))),
  dir = arg.src ? (arg.src.endsWith('/') ? arg.src : arg.src + '/') : root,
  sec = +(arg.sec ?? 30),
  list = (arg.list ?? LATE).split(',').map(s => s.split(':').map(Number)),
  t0 = Date.now();
const [js, book, free] = await Promise.all([code('iife', 'A', (dir === root ? root : dir[1] === ':' ? dir : root + dir) + 'src', true), plans(list, sec), slot()]);
const data = packs(dir === root ? root : dir[1] === ':' ? dir : root + dir, sounds()),
  /** Важное вперемешку поверх настоящего боя: пробы — отдельным прогоном, чтобы не портить ровность. */
  PROBE = {
    замок: { e: 'strike', enemy: -1, prey: 'castle', amount: 1 },
    поломка: { e: 'gone', tower: 'any', kind: 'spark', why: 'broken', points: 0 },
    голод: { hungry: 1 },
    роет: { rise: 1 },
    вышел: { e: 'surface', enemy: -1, x: 'near', z: 5, forced: false },
    обрыв: { e: 'cut', crystal: 0, tower: 'any' },
  },
  probes = i => Array.from({ length: Math.floor((sec - 3) / 2.7) }, (_, k) => [2 + k * 2.7, Object.keys(PROBE)[(k + i) % 6]]);
let b;
const res = [];
try {
  b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio', '--disable-gpu'] });
  const jobs = book.flatMap((plan, i) => [{ plan, speed: 1 }, { plan, speed: 1 + (i % 2), probes: probes(i) }, ...(i % 4 === 1 ? [{ plan, speed: 2 }] : []), ...(i % 4 === 3 ? [{ plan, speed: 1, phone: true }] : [])]);
  await Promise.all(
    Array.from({ length: Math.min(4, jobs.length) }, async () => {
      const p = await b.newPage();
      p.on('pageerror', e => console.log('ОШИБКА', e.message));
      await p.setContent('<!doctype html>');
      await p.addScriptTag({
        content: `${js};window.A=A;const measure=${measure};window.war=${war};
          window.fill=async few=>{const k=new A.Bank(few,f=>PACKS[f]);await k.records.load();while(k.left)k.step();return k};`,
      });
      await p.evaluate(d => (window.PACKS = d), data);
      for (let j; (j = jobs.shift()); ) {
        const r = await p.evaluate(o => war(o), { ...j, phone: !!j.phone, sec, stems: STEMS, probe: (j.probes ?? []).map(([t, n]) => [t, PROBE[n]]), settings: { sound: 0.8, music: 0.6 }, wav: 'wav' in arg });
        r.id = j.plan.name + (j.speed > 1 ? ' ×2' : '') + (j.phone ? ' телефон' : '') + (j.probes ? ' пробы' : '');
        r.probes = j.probes;
        res.push(r);
      }
    }),
  );
} finally {
  await b?.close();
  free();
}
mkdirSync(root + 'qa/tmp', { recursive: true });
writeFileSync(root + `qa/tmp/audio-late${arg.src ? '-old' : ''}.json`, JSON.stringify(res.map(({ pcm, ...r }) => r)));
// ——— суждение
let bad = 0;
const check = (ok, text) => (ok || bad++, console.log(ok ? '✓' : '✗', text)),
  avg = a => a.reduce((x, y) => x + y, 0) / (a.length || 1),
  at = (a, p) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))],
  sum = (o, keys) => keys.reduce((x, k) => x + (o[k] ?? 0), 0),
  show = (n, f, d = 0) => `${n}: ${war1.map(r => f(r).toFixed(d)).join(' ')}`,
  war1 = res.filter(r => !r.probes),
  /** Кадры, пока идёт волна. */
  wave = (r, a) => a.filter((_, f) => r.phases[Math.min(r.phases.length - 1, Math.floor(f * r.hop * 30))]),
  /** Насколько дорожка выделяется после момента t: четыре лучших кадра из len. */
  heard = (r, stem, t, len = 14) => {
    const f = Math.round(t / r.hop);
    return avg((r.clear[stem] ?? [-60]).slice(Math.max(0, f - 1), f + len).sort((x, y) => y - x).slice(0, 4));
  },
  on = (r, t) => r.phases[Math.round(t * 30)] && r.phases[Math.round(t * 30) + 15],
  share = r => {
    const all = sum(r.energy, Object.keys(r.energy));
    return Object.fromEntries(Object.entries(r.energy).map(([k, v]) => [k, (100 * v) / all]));
  },
  mean = {},
  DEEDS = ['upgraded', 'built', 'built_gale', 'built_ray', 'built_depth', 'relay_up', 'repaired', 'lock', 'turn', 'ring'],
  SHOTS = ['spark', 'flame', 'frost', 'gale', 'depth', 'ray', 'hit', 'horde', 'burn', 'wings', 'dig', 'lob', 'shield', 'ward', 'drink', 'die_infantry', 'die_pack', 'die_armor', 'die_flyer', 'die_digger', 'die_siege', 'die_leech', 'die_shaman'];
for (const r of war1) for (const [k, v] of Object.entries(share(r))) mean[k] = (mean[k] ?? 0) + v / war1.length;
console.log('бои:', war1.map(r => r.id).join(', '));
if ('more' in arg) {
  for (const r of war1) console.log(r.id, JSON.stringify({ peak: r.peak, stolen: r.stolen, most: r.most, voices: r.voices, upd: r.upd, top: r.top, core: r.core, end: r.end, real: r.real }));
  console.log('доля энергии, %:', Object.entries(mean).sort((a, z) => z[1] - a[1]).slice(0, 30).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', '));
}
check(res.every(r => r.peak <= 0.95 && r.clipped < 0.05), show('пик', r => r.peak, 2));
const range = r => at(wave(r, r.loud), 0.95) - at(wave(r, r.loud), 0.5);
check(avg(war1.map(range)) <= 8.6 && Math.max(...war1.map(range)) <= 10.8, `${show('громкие места над серединой волны, дБ', range, 1)}, в среднем ${avg(war1.map(range)).toFixed(1)}`);
const top = Object.entries(mean).sort((a, z) => z[1] - a[1])[0];
check(top[1] <= 10, `ни один звук не забирает бой: больше всех у ${top[0]}, ${top[1].toFixed(0)} %`);
check(sum(mean, DEEDS) <= 18, `постройки, улучшения и повороты лучей — ${sum(mean, DEEDS).toFixed(0)} % звука`);
check(sum(mean, SHOTS) >= 28, `выстрелы, удары и гибель врагов — ${sum(mean, SHOTS).toFixed(0)} % звука`);
const beat = r => {
  const m = wave(r, r.mob);
  let n = 0;
  for (let f = 4; f < m.length; f++) if (m[f] > 15 && m[f] - Math.min(m[f - 2], m[f - 3]) > 5 && m[f - 1] - Math.min(m[f - 3], m[f - 4]) <= 5) n++;
  return n / (m.length * r.hop);
};
check(war1.every(r => beat(r) >= 1.2 && beat(r) <= 4), show('крупных ударов в секунду', beat, 1));
const music = r => (100 * wave(r, r.clear.музыка).filter(v => v > -6).length) / wave(r, r.loud).length;
check(Math.min(...war1.map(music)) >= 38, show('музыка различима, % волны', music));
const loss = r => -avg(r.ducks.filter((_, i) => r.phases[i]).map(d => 20 * Math.log10(d)));
check(Math.max(...war1.map(loss)) <= 2.5, show('бой уступает в среднем, дБ', loss, 1));
for (const n of Object.keys(PROBE)) {
  const v = res.filter(r => r.probes).flatMap(r => r.probes.filter(p => p[1] === n && on(r, p[0])).map(p => heard(r, n, p[0], n === 'голод' ? 26 : 16))).sort((x, y) => x - y);
  check(v.length >= 6 && v[1] >= (n === 'голод' ? 2.5 : 5) && at(v, 0.5) >= 7, `${n}: поверх боя, дБ: ${v.map(x => x.toFixed(0)).join(' ')}`);
}
const mine = res.flatMap(r => r.arrive.filter(t => on(r, t)).map(t => heard(r, 'луч', t)));
check(at(mine, 0.1) >= 2 && at(mine, 0.5) >= 8, `луч дошёл туда, куда его перевёл игрок (${mine.length}): десятая часть тише ${at(mine, 0.1).toFixed(0)} дБ, половина громче ${at(mine, 0.5).toFixed(0)}`);
for (const [n, names, low] of [['глыба', ['boulder'], 5], ['метеор', ['cast_meteor'], 5], ['удар', ['impact'], 5], ['купол', ['cast_dome'], 5], ['прилив', ['cast_tide'], 5]]) {
  // повторы нарочно тише: судим по первому после трёх секунд тишины
  const v = res.flatMap(r => r.log.filter(l => names.includes(l[1]) && on(r, l[0]) && !r.log.some(q => names.includes(q[1]) && q[0] < l[0] && q[0] > l[0] - 3)).map(l => heard(r, n, l[0]))).sort((x, y) => x - y);
  check(v.length > 0 && at(v, 0.1) >= low, `${names[0]}: поверх боя, дБ: ${v.map(x => x.toFixed(0)).join(' ')}`);
}
const twin = res.flatMap(r => r.log.filter((l, i) => r.log.some((q, k) => k < i && l[4] === q[4] && l[0] - q[0] < 0.25)).map(l => l[1])),
  calls = res.reduce((n, r) => n + r.log.length, 0);
check(twin.length / calls < 0.06, `одна и та же запись дважды за четверть секунды: ${((100 * twin.length) / calls).toFixed(1)} % звуков`);
check(res.every(r => r.most <= 26 && r.upd < 0.3), `голосов до ${Math.max(...res.map(r => r.most))}, шаг звука до ${Math.max(...res.map(r => r.upd))} мс`);
console.log(((Date.now() - t0) / 1000).toFixed(0), 'с');
process.exitCode = bad ? 1 : 0;
