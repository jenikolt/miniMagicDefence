// Разбор партий, которые прислали игроки («Партия файлом»): кто как играл и на чём пал. Файлы никуда не уходят.
// node qa/parcels.mjs файл.txt [ещё файлы или папка] [--waves] — строка на партию, потом сводка; --waves — ещё и здоровье замка по волнам
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { rules } from './bots.mjs';
const M = await import(pathToFileURL(await rules('gd-parcels')).href),
  args = process.argv.slice(2),
  files = args.filter(a => !a.startsWith('--')).flatMap(f => (statSync(f).isDirectory() ? readdirSync(f).map(n => path.join(f, n)) : [f]));
if (!files.length) (console.log('Укажите файлы партий или папку с ними'), process.exit(1));
const open = l => M.liftLevel({ ...l, layers: Object.fromEntries(Object.entries(l.layers).map(([k, v]) => [k, Uint8Array.from(Buffer.from(v, 'base64'))])) }),
  sum = {}, add = (k, n = 1) => (sum[k] = (sum[k] ?? 0) + n), waves = [];
let bad = 0;
for (const f of files) {
  try {
    const p = JSON.parse(readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));
    if (p.game !== 'mini-magic-defence') throw new Error('не файл «Обороны»');
    const level = open(p.level), s = p.state && M.liftState(p.state), name = path.basename(f);
    if (!level) throw new Error('карта новее игры');
    if (!s) { console.log(`${name}: карта ${level.seed}, «${M.mapName(level)}»${p.best ? `, рекорд — волна ${p.best.wave}` : ''}`); continue; }
    const all = [...s.towers, ...s.stats.fallen], by = {};
    for (const t of all) by[t.kind + (t.path ?? '')] = (by[t.kind + (t.path ?? '')] ?? 0) + 1;
    const min = Math.round(s.time / 60), harm = Object.entries(s.stats.harm).sort((a, b) => b[1] - a[1])[0];
    console.log(`${name}: ${s.phase === 'over' ? 'пала' : 'идёт'}, волна ${s.wave}, ${min} мин, карта ${level.seed} (${M.traits(level).face}), сборка ${p.build}`);
    console.log(`   башни ${Object.entries(by).sort((a, b) => b[1] - a[1]).map(q => q.join('×')).join(' ')}; призм ${s.stats.relays}, перебросок ${s.stats.aims}, заклинаний ${Object.values(s.stats.casts).reduce((a, b) => a + b, 0)}, сочетаний ${Object.values(s.stats.combos).reduce((a, b) => a + b, 0)}; ломал стену: ${harm[1] ? harm[0] : 'никто'}; вожаки: ${s.stats.bosses.map(b => `${b.kind}@${b.wave}→${b.by ?? 'жив'}`).join(' ') || 'не было'}`);
    if (args.includes('--waves')) console.log('   ' + s.stats.reports.map(r => `${r.n}:${r.hp}`).join(' '));
    if (s.phase === 'over') waves.push(s.wave);
    for (const k of Object.keys(by)) add(k, by[k]);
  } catch (e) { bad++; console.log(`${path.basename(f)}: НЕ ПРОЧИТАН — ${e.message}`); }
}
waves.sort((a, b) => a - b);
if (waves.length) console.log(`\nпало партий ${waves.length}: медиана волны ${waves[waves.length >> 1]}, от ${waves[0]} до ${waves.at(-1)}`);
if (Object.keys(sum).length) console.log('башен всего:', Object.entries(sum).sort((a, b) => b[1] - a[1]).map(q => q.join(' ')).join(', '));
process.exitCode = bad ? 1 : 0;
