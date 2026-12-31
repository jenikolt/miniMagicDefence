// Настоящие поздние бои на слух: ровность, перегруз, слышимость важного, ритм, музыка, повторы. Бои — снимки qa/late.mjs, ход — умелый бот.
// node qa/audio-late.mjs [--list=9:24,7:22] [--sec=30] [--src=папка/ прежней сборки] [--more] [--wav] [--seed=1 — другие случайности]
// --bad=ровно|тихо|молчит — нарочно неправильная сборка: бой не уступает замаху; замах тише на 9 дБ; под замахом глохнет удар по замку. Строки о замахе обязаны упасть.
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
  /** Замах каждого вожака: сам, вместе с ударом по замку и вместе с поломкой башни. Последние — через четверть секунды. */
  OMEN = [
    ['warlord', 1.4],
    ['brood', 1.4],
    ['wyrm', 1.6],
    ['mole', 2],
  ],
  WITH = [null, 'замок', 'поломка'],
  KIND = Object.keys(PROBE),
  /** Проб каждого вида, какие бы бои ни выбрали: не набралось за один проход — те же бои ещё раз, в другие мгновения. */
  ENOUGH = 8;
/** Пробы стоят только внутри волны, виды идут по кругу через все бои: их поровну. */
function trials() {
  const jobs = [];
  let n = 0;
  for (let pass = 0; pass < 12 && n < ENOUGH * KIND.length; pass++)
    book.forEach((plan, i) => {
      const speed = 1 + ((i + pass) % 2),
        wave = t => plan.waves[Math.round(t * 30) * speed] && plan.waves[Math.round(t * 30 + 95) * speed],
        probes = [];
      for (let t = 2 + pass * 0.9; t < sec - 3.2; t += 2.7) if (wave(t)) probes.push([t, KIND[n++ % KIND.length]]);
      if (probes.length) jobs.push({ plan, speed, probes, seed: 7 + pass });
    });
  return jobs;
}
let b;
const res = [];
/** Отдельные прогоны с замахами: по три на бой, вожаки и спутники чередуются. */
function omens() {
  const jobs = [];
  let n = 0;
  for (let pass = 0; pass < 14 && n < 36; pass++)
    book.forEach((plan, i) => {
      const speed = 1 + ((i + pass) % 2),
        wave = t => plan.waves[Math.round(t * 30) * speed] && plan.waves[Math.round(t * 30 + 75) * speed],
        probes = [],
        swings = [];
      for (let t = 1.5 + pass * 0.8; t < sec - 3; t += 4.1)
        if (wave(t)) {
          const k = n % 4,
            mate = WITH[Math.floor(n / 4) % 3];
          n++;
          swings.push([t, OMEN[k][0], mate]);
          probes.push([t, { omen: OMEN[k][0], last: OMEN[k][1] }]);
          if (mate) probes.push([t + 0.25, PROBE[mate]]);
        }
      if (swings.length) jobs.push({ plan, speed, probes: [], raw: probes, swings, seed: 31 + pass });
    });
  return jobs;
}
if (arg.bad && !['ровно', 'тихо', 'молчит'].includes(arg.bad)) throw new Error('--bad=ровно|тихо|молчит');
try {
  b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio', '--disable-gpu'] });
  const jobs = book.flatMap((plan, i) => [{ plan, speed: 1 }, ...(i % 4 === 1 ? [{ plan, speed: 2 }] : []), ...(i % 4 === 3 ? [{ plan, speed: 1, phone: true }] : [])]).concat(trials(), omens());
  await Promise.all(
    Array.from({ length: Math.min(4, jobs.length) }, async () => {
      const p = await b.newPage();
      p.on('pageerror', e => console.log('ОШИБКА', e.stack.slice(0, 700)));
      await p.setContent('<!doctype html>');
      await p.addScriptTag({
        content: `${js};window.A=A;const measure=${measure};window.war=${war};
          window.fill=async few=>{const k=new A.Bank(few,f=>PACKS[f]);await k.records.load();while(k.left)k.step();return k};`,
      });
      await p.evaluate(d => (window.PACKS = d), data);
      for (let j; (j = jobs.shift()); ) {
        const r = await p.evaluate(o => war(o), { ...j, seed: (j.seed ?? 7) + 100 * (arg.seed ?? 0), phone: !!j.phone, sec, stems: STEMS, probe: j.raw ?? (j.probes ?? []).map(([t, n]) => [t, PROBE[n]]), bad: arg.bad, settings: { sound: 0.8, music: 0.6 }, wav: 'wav' in arg });
        r.id = j.plan.name + (j.speed > 1 ? ' ×2' : '') + (j.phone ? ' телефон' : '') + (j.swings ? ' замахи' : j.probes ? ' пробы' : '');
        r.probes = j.probes;
        r.swings = j.swings ?? [];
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
  /** Бои, где правда стреляют: в почти пустом бою ровность и ритм мерить не на чем. */
  hot = war1.filter(r => (r.real.shot ?? 0) >= sec),
  /** Кадры, пока идёт волна. */
  wave = (r, a) => a.filter((_, f) => r.phases[Math.min(r.phases.length - 1, Math.floor(f * r.hop * 30))]),
  /** Насколько дорожка выделяется после момента t: четыре лучших кадра из len. */
  heard = (r, stem, t, len = 14) => {
    const f = Math.round(t / r.hop);
    if (f >= r.loud.length || !r.clear[stem]) return -60;
    return avg(r.clear[stem].slice(Math.max(0, f - 1), f + len).sort((x, y) => y - x).slice(0, 4));
  },
  on = (r, t) => r.phases[Math.round(t * 30)] && r.phases[Math.round(t * 30) + 15],
  share = r => {
    const all = sum(r.energy, Object.keys(r.energy));
    return Object.fromEntries(Object.entries(r.energy).map(([k, v]) => [k, (100 * v) / all]));
  },
  mean = {},
  DEEDS = ['upgraded', 'built', 'built_gale', 'built_ray', 'built_depth', 'relay_up', 'repaired', 'upgraded_way', 'lock', 'turn', 'ring'],
  SHOTS = ['spark', 'flame', 'frost', 'gale', 'depth', 'ray', 'hit', 'horde', 'burn', 'wings', 'dig', 'lob', 'shield', 'ward', 'drink', 'die_infantry', 'die_pack', 'die_armor', 'die_flyer', 'die_digger', 'die_siege', 'die_leech', 'die_shaman'].concat(['spark', 'flame', 'frost', 'gale', 'depth'].flatMap(k => [k + '_a', k + '_b']), ['combo_shatter', 'combo_spread', 'combo_crack']);
for (const r of war1) for (const [k, v] of Object.entries(share(r))) mean[k] = (mean[k] ?? 0) + v / war1.length;
console.log('бои:', war1.map(r => r.id + (hot.includes(r) ? '' : ' (затишье)')).join(', '));
if ('more' in arg) {
  for (const r of war1) console.log(r.id, JSON.stringify({ peak: r.peak, stolen: r.stolen, most: r.most, voices: r.voices, upd: r.upd, top: r.top, core: r.core, end: r.end, real: r.real }));
  console.log('доля энергии, %:', Object.entries(mean).sort((a, z) => z[1] - a[1]).slice(0, 30).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', '));
}
check(res.every(r => r.peak <= 0.95 && r.clipped < 0.05), show('пик', r => r.peak, 2));
const range = r => at(wave(r, r.loud), 0.95) - at(wave(r, r.loud), 0.5);
check(avg(hot.map(range)) <= 8.6 && Math.max(...hot.map(range)) <= 10.8, `${show('громкие места над серединой волны, дБ', range, 1)}, в среднем ${avg(hot.map(range)).toFixed(1)}`);
const top = Object.entries(mean).sort((a, z) => z[1] - a[1])[0];
check(top[1] <= 10, `в среднем по боям ни один звук не забирает бой: больше всех у ${top[0]}, ${top[1].toFixed(0)} %`);
check(sum(mean, DEEDS) <= 18, `постройки, улучшения и повороты лучей — ${sum(mean, DEEDS).toFixed(0)} % звука`);
check(sum(mean, SHOTS) >= 28, `выстрелы, удары и гибель врагов — ${sum(mean, SHOTS).toFixed(0)} % звука`);
const beat = r => {
  const m = wave(r, r.mob);
  let n = 0;
  for (let f = 4; f < m.length; f++) if (m[f] > 15 && m[f] - Math.min(m[f - 2], m[f - 3]) > 5 && m[f - 1] - Math.min(m[f - 3], m[f - 4]) <= 5) n++;
  return n / (m.length * r.hop);
};
check(hot.every(r => beat(r) >= 1.2 && beat(r) <= 4), show('крупных ударов в секунду', beat, 1));
const music = r => (100 * wave(r, r.clear.музыка).filter(v => v > -6).length) / wave(r, r.loud).length;
check(Math.min(...war1.map(music)) >= 38, show('музыка различима, % волны', music));
const loss = r => -avg(r.ducks.filter((_, i) => r.phases[i]).map(d => 20 * Math.log10(d)));
check(Math.max(...war1.map(loss)) <= 2.5, show('бой уступает в среднем, дБ', loss, 1));
/** Мгновение не накрыто голосом вожака: он важнее всего, кроме удара по замку. */
const VOICE = /^(omen|trick|lord|die)_(warlord|brood|wyrm|mole)$/,
  bare = (r, t) => !r.log.some(l => VOICE.test(l[1]) && l[0] > t - 1.6 && l[0] < t + 0.5);
/** Жалоба ждёт 0.7 с нужды и пережидает рёв заклинания, удар по замку сливается со следующим: судим по мигу, когда звук прозвучал. Не прозвучал в срок — провал. */
const LATE_BY = { голод: ['hungry', 3], замок: ['castle', 1.1] },
  sounded = (r, n, t) => (LATE_BY[n] ? (r.log.find(l => l[1] === LATE_BY[n][0] && l[0] >= t - 0.01 && l[0] < t + LATE_BY[n][1])?.[0] ?? 1e3) : t);
for (const n of KIND) {
  const all = res.filter(r => r.probes).flatMap(r => r.probes.filter(p => p[1] === n && on(r, p[0])).map(p => [heard(r, n, sounded(r, n, p[0]), 16), n === 'замок' || bare(r, p[0])])),
    v = all.map(x => x[0]).sort((x, y) => x - y),
    under = all.filter(x => !x[1]).length;
  // под голосом вожака помельче довольно быть различимым: 2 дБ; удару по замку поблажки нет
  const low = n === 'голод' ? 2.5 : 5;
  check(v.length >= ENOUGH && all.every(([x, own]) => x >= (own ? low : 2)) && at(v, 0.5) >= 7, `${n}: худшая из ${v.length} проб ${v[0]?.toFixed(1)} дБ (каждая не тише ${low}${under ? `, под вожаком 2 — таких ${under}` : ''}), середина ${at(v, 0.5)?.toFixed(0)}: ${v.map(x => x.toFixed(0)).join(' ')}`);
}
// не только пробы: каждый настоящий удар по замку, который прозвучал в этих боях
const blows = res.flatMap(r => r.log.filter(l => l[1] === 'castle' && on(r, l[0])).map(l => heard(r, 'замок', l[0], 10))).sort((x, y) => x - y);
check(!blows.length || blows[0] >= 5, blows.length ? `все удары по замку, ${blows.length}: самый тихий ${blows[0].toFixed(1)} дБ (каждый не тише 5), середина ${at(blows, 0.5).toFixed(0)}` : 'ударов по замку в этих боях нет');
// замах: судим по первым 0.6 с — столько нужно, чтобы понять и ответить
const swings = res.flatMap(r => (r.swings ?? []).filter(p => on(r, p[0])).map(([t, kind, mate]) => ({ r, t, kind, mate, own: heard(r, 'замах', t, 12) })));
for (const [k] of OMEN) {
  const v = swings.filter(x => x.kind === k).map(x => x.own).sort((x, y) => x - y);
  check(v.length >= 6 && v[0] >= 5 && at(v, 0.5) >= 8, `замах ${k}: худшая из ${v.length} проб ${v[0]?.toFixed(1)} дБ (каждая не тише 5), середина ${at(v, 0.5)?.toFixed(0)}: ${v.map(x => x.toFixed(0)).join(' ')}`);
}
for (const mate of ['замок', 'поломка']) {
  const v = swings.filter(x => x.mate === mate).map(x => heard(x.r, mate, sounded(x.r, mate, x.t + 0.25), 16)).sort((x, y) => x - y),
    low = mate === 'замок' ? 5 : 2;
  check(v.length >= 6 && v[0] >= low, `${mate} во время замаха: худшая из ${v.length} проб ${v[0]?.toFixed(1)} дБ (каждая не тише ${low}): ${v.map(x => x.toFixed(0)).join(' ')}`);
}
// замахи и приёмы самих правил
for (const [n, pre, low] of [['замах', 'omen_', 5], ['приём', 'trick_', 4]]) {
  const v = war1.flatMap(r => r.log.filter(l => l[1].startsWith(pre) && on(r, l[0]) && !(pre === 'omen_' && r.log.some(q => q[1].startsWith('balk_') && q[0] >= l[0] && q[0] < l[0] + 0.6))).map(l => heard(r, n, l[0], 12))).sort((x, y) => x - y);
  check(v.length > 2 && v[0] >= low, `${n} по правилам, ${v.length}: самый тихий ${v[0]?.toFixed(1)} дБ (каждый не тише ${low}), середина ${at(v, 0.5)?.toFixed(0)}`);
}
const signs = war1.flatMap(r => ['combo_shatter', 'combo_spread', 'combo_crack'].map(k => r.log.filter(l => l[1] === k).map(l => l[0]))),
  near = Math.min(...signs.flatMap(l => l.slice(1).map((t, i) => t - l[i])));
check(signs.flat().length > 20 && near >= 0.49, `сочетаний ${signs.flat().length}, одно и то же не чаще ${near.toFixed(2)} с, ${sum(mean, ['combo_shatter', 'combo_spread', 'combo_crack']).toFixed(1)} % звука`);
const mine = res.flatMap(r => r.arrive.filter(t => on(r, t) && bare(r, t)).map(t => heard(r, 'луч', t)));
check(at(mine, 0.1) >= 2 && at(mine, 0.5) >= 8, `луч дошёл туда, куда его перевёл игрок (${mine.length}): девять из десяти громче ${at(mine, 0.1).toFixed(1)} дБ, половина громче ${at(mine, 0.5).toFixed(0)}, самый тихий ${Math.min(...mine).toFixed(1)}`);
for (const [n, names, low] of [['глыба', ['boulder'], 5], ['метеор', ['cast_meteor'], 5], ['удар', ['impact'], 5], ['купол', ['cast_dome'], 5], ['прилив', ['cast_tide'], 5]]) {
  // повторы нарочно тише: судим по первому после трёх секунд тишины
  const v = res.flatMap(r => r.log.filter(l => names.includes(l[1]) && on(r, l[0]) && bare(r, l[0]) && !r.log.some(q => names.includes(q[1]) && q[0] < l[0] && q[0] > l[0] - 3)).map(l => heard(r, n, l[0]))).sort((x, y) => x - y);
  if (!v.length) {
    console.log(`· ${n}: в этих боях не было`);
    continue;
  }
  check(at(v, 0.1) >= low, `${n}: девять из десяти не тише ${low} дБ — ${at(v, 0.1)?.toFixed(1)}, самый тихий ${v[0]?.toFixed(1)}: ${v.map(x => x.toFixed(0)).join(' ')}`);
}
const twin = res.flatMap(r => r.log.filter((l, i) => r.log.some((q, k) => k < i && l[4] === q[4] && l[0] - q[0] < 0.25)).map(l => l[1])),
  calls = res.reduce((n, r) => n + r.log.length, 0);
check(twin.length / calls < 0.06, `одна и та же запись дважды за четверть секунды: ${((100 * twin.length) / calls).toFixed(1)} % звуков`);
check(res.every(r => r.most <= 26 && r.upd < 0.3), `голосов до ${Math.max(...res.map(r => r.most))}, шаг звука до ${Math.max(...res.map(r => r.upd))} мс`);
console.log(((Date.now() - t0) / 1000).toFixed(0), 'с');
process.exitCode = bad ? 1 : 0;
