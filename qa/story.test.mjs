// Слова и летопись: каждая фраза после падения замка сверяется с независимым счётом событий step(). node --test qa/story.test.mjs
// Партии идут в потоках: pool() из bots.mjs зовёт отсюда job(). Тесты — только в главном потоке.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import path from 'node:path';
import { rmSync } from 'node:fs';
import { isMainThread } from 'node:worker_threads';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { pool, makeBot, BOTS } from './bots.mjs';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

/** Правила вместе с летописью и советником. */
async function words(outfile) {
  const contents = ['sim/index', 'sim/schema', 'sim/numbers', 'game/content', 'sim/hint', 'sim/face', 'sim/masts', 'sim/aid', 'sim/bosses', 'sim/sight', 'sim/field', 'game/chronicle', 'game/advice'].map(f => `export * from './src/${f}.ts';`).join('') + `export { partial, CULPRIT } from './src/game/content-end.ts';`;
  await esbuild.build({ stdin: { contents, resolveDir: ROOT, loader: 'ts' }, outfile, bundle: true, format: 'esm', platform: 'node', target: 'node20', loader: { '.wasm': 'binary' }, logLevel: 'error' });
}
const near = (a, b, eps = 1e-3) => Math.abs(a - b) <= eps + 1e-6 * Math.abs(b);

/** Второй счёт партии: только события шага и то, что видно на поле. Счётчиков State не читает. */
function ledger(M, sim) {
  const s = sim.state, foes = new Map(), towers = new Map(), waves = [], bosses = new Map();
  let wave = s.wave, calm = s.phase === 'calm', who = null, slack = 0, aimed = new Set();
  const seen = () => { for (const e of s.enemies) if (!foes.has(e.id)) { foes.set(e.id, e); if (M.isBoss(e.kind)) bosses.set(e.id, { id: e.id, kind: e.kind, wave, by: null, tower: null, broke: 0, harm: 0, tricks: 0 }); } },
    row = id => towers.get(id) ?? towers.set(id, { id, kind: null, since: 0, dealt: 0, kills: 0, shots: 0, end: 'stands', until: 0 }).get(id),
    flame = { dealt: 0, kills: 0 }, sides = new Map();
  seen();
  for (const t of s.towers) Object.assign(row(t.id), { kind: t.kind, kills: t.kills });
  return {
    towers, waves, bosses, flame, slack: () => slack,
    read(ev, hpBefore) {
      seen();
      let wall = 0, mine = false;
      const now = waves.at(-1);
      for (const e of ev) {
        if (e.e === 'spawn') sides.set(e.enemy, sim.level.gates[e.gate].side);
        if (e.e === 'wave') { wave = e.n; calm = false; waves.push({ n: e.n, lost: 0, towers: 0, hp: null, kills: 0, by: {}, from: {} }); }
        else if (e.e === 'calm') { calm = true; waves.at(-1).hp = s.castle.hp; }
        else if (e.e === 'fall') waves.at(-1).hp = 0;
        else if (e.e === 'built' && e.kind !== 'relay') Object.assign(row(e.tower), { kind: e.kind, since: calm ? wave + 1 : wave });
        else if (e.e === 'gone') { if (e.why === 'broken') waves.at(-1).towers++; if (e.kind !== 'relay') Object.assign(row(e.tower), { end: e.why, until: wave }); }
        else if (e.e === 'upgraded' && e.path) row(e.tower).path = e.path;
        else if (e.e === 'shot') { who = e.tower; aimed = new Set(e.hits); row(who).shots += e.hits.length; }
        else if (e.e === 'lob' || e.e === 'blocked') who = 'wall';
        else if (e.e === 'strike') {
          who = 'wall';
          const b = bosses.get(e.enemy);
          if (e.prey === 'castle') { const took = Math.max(0, Math.min(e.amount, hpBefore + 1 - wall)); wall += took; waves.at(-1).lost += took; const f = foes.get(e.enemy)?.kind; waves.at(-1).by[f] = (waves.at(-1).by[f] ?? 0) + took; const g = sides.get(e.enemy) ?? '?'; (waves.at(-1).from[f] ??= {})[g] = (waves.at(-1).from[f][g] ?? 0) + took; if (b) b.harm += took; }
          else if (b && ev.some(g => g.e === 'gone' && g.tower === e.prey && g.why === 'broken') && ev.filter(g => g.e === 'strike' && g.prey === e.prey).at(-1) === e) b.broke++;
        } else if (e.e === 'trick' && e.stage === 'strike') bosses.get(e.enemy).tricks++;
        else if (e.e === 'hurt' || e.e === 'death') {
          const f = foes.get(e.enemy), over = e.e === 'hurt' && f && f.hp < 0 && ev.filter(q => q.e === 'hurt' && q.enemy === e.enemy).at(-1) === e ? -f.hp : 0;
          if (!f && e.e === 'hurt') slack += e.amount;
          // удар башни — только по тем, кого она назвала в своём выстреле, и по разу; остальное — разряд стены
          if (e.e === 'hurt') mine = aimed.delete(e.enemy);
          const to = e.by === 'flame' ? flame : M.TOWER_KINDS.includes(e.by) && who !== 'wall' && mine ? row(who) : null;
          if (e.e === 'hurt') { if (to) to.dealt += e.amount - over; }
          else {
            if (to) to.kills++;
            waves.at(-1).kills++;
            const b = bosses.get(e.enemy);
            if (b) Object.assign(b, { by: to || !M.TOWER_KINDS.includes(e.by) ? e.by : 'wall', tower: to && to !== flame ? who : null });
          }
        }
      }
      seen();
    },
  };
}
const num = t => (t.match(/\d+/g) ?? []).map(Number);

/** Летопись и итог против второго счёта. Возвращает список несовпадений. */
function audit(M, sim, book, old = false) {
  const s = sim.state, c = M.chronicle(s, sim.level), e = M.epilogue(s, sim.level), bad = [], say = (t, a, b) => bad.push(`${t}: ${JSON.stringify(a)} вместо ${JSON.stringify(b)}`), same = (t, a, b, eps) => (typeof b === 'number' ? near(a, b, eps) : a === b) || say(t, a, b),
    all = [...s.towers.map(t => ({ ...t, end: 'stands', until: s.wave })), ...s.stats.fallen], total = all.reduce((n, t) => n + t.dealt, 0), flames = all.filter(t => t.kind === 'flame');
  // кто добил замок: по последней волне второго счёта; «не нашлось» — только если подходящей не было и среди только что сломанных
  const blows = Object.entries(book.waves.at(-1).by).sort((a, b) => b[1] - a[1]), named = Object.keys(M.CULPRIT).find(k => e.why.includes(M.CULPRIT[k].broke)), until = +(/сломали на (\d+)-й/.exec(e.why)?.[1] ?? 0);
  if (named && blows.length && blows[0][1] - (book.waves.at(-1).by[named] ?? 0) > 0.01) say('кто добил', named, blows[0][0]);
  if (named && /не нашлось|сломали на/.test(e.why)) {
    const fit = t => M.CULPRIT[named].replies.some(r => r.use === t.kind && (!r.path || r.path === (t.path ?? null))), broken = [...book.towers.values()].filter(t => t.end === 'broken' && t.until >= s.wave - 1 && fit(t));
    if (!old) same('когда сломали подходящую башню', until, broken.length ? Math.max(...broken.map(t => t.until)) : 0);
  }
  // названному врагу — сторона, с которой он пришёл; зверята Праматери входа не имеют, осадный мог погибнуть раньше камня
  const way = Object.entries(M.FROM).find(([, t]) => e.why.includes(t))?.[0], from = named && book.waves.at(-1).from[named];
  if (from && way && !from['?'] && named !== 'siege' && Math.max(...Object.values(from)) - (from[way] ?? 0) > 0.01) say('откуда пришёл', way, from);
  // столбики
  const bars = c.bars.slice(-book.waves.length);
  if (!old) same('число столбиков', c.bars.length, book.waves.length);
  book.waves.forEach((w, i) => {
    const b = bars[i], last = i === book.waves.length - 1;
    same('номер волны', b.n, w.n);
    if (!old || i) { same(`волна ${w.n}: здоровье`, b.hp, w.hp); same(`волна ${w.n}: снято`, b.lost, w.lost, last ? 1.01 : 1e-3); same(`волна ${w.n}: построек`, b.towers, w.towers); }
    same(`волна ${w.n}: вожаки`, b.bosses.join(), [...book.bosses.values()].filter(q => q.wave === w.n).map(q => q.kind).join());
  });
  if (c.bars.filter(b => b.note === 'last').length !== 1 || c.bars.at(-1).note !== 'last') say('последняя', c.bars.at(-1).note, 'last');
  // башни: у всех, кроме Пламени, счёт поштучный; пожары — общей суммой: горит и земля, чья башня уже сломана
  for (const t of all) {
    const q = book.towers.get(t.id);
    if (!q) { say('неизвестная башня', t.id, null); continue; }
    same(`башня ${t.id}: вид`, t.kind, q.kind);
    same(`башня ${t.id}: с волны`, t.since, q.since);
    same(`башня ${t.id}: судьба`, t.end, q.end);
    if (t.end !== 'stands') same(`башня ${t.id}: до волны`, t.until, q.until);
    if (t.kind !== 'flame') { if (!old) same(`башня ${t.id}: урон`, t.dealt, q.dealt, 0.01 + book.slack()); same(`башня ${t.id}: победы`, t.kills, q.kills); if (t.aided > q.shots) say(`башня ${t.id}: задержано`, t.aided, `не больше ${q.shots}`); }
  }
  if (!old) {
    const sum = f => flames.reduce((n, t) => n + f(t), 0), whole = flames.every(t => t.end === 'stands');
    if (whole ? !near(sum(t => t.dealt), book.flame.dealt, 0.01 + book.slack()) : sum(t => t.dealt) > book.flame.dealt + 0.01 + book.slack()) say('урон Пламени', sum(t => t.dealt), book.flame.dealt);
    if (whole ? sum(t => t.kills) !== book.flame.kills : sum(t => t.kills) > book.flame.kills) say('победы Пламени', sum(t => t.kills), book.flame.kills);
    same('всего башен', all.length + 0, Math.min(book.towers.size, s.towers.length + 40));
  }
  // отличившиеся: числа из самих фраз
  const of = id => ({ ...all.find(t => t.id === id), ...(all.find(t => t.id === id)?.kind === 'flame' ? {} : { dealt: book.towers.get(id)?.dealt, kills: book.towers.get(id)?.kills }) }), top = f => Math.max(...all.map(t => f(of(t.id))));
  if (new Set(c.heroes.map(h => h.id)).size !== c.heroes.length || c.heroes.length > 3) say('героев', c.heroes.map(h => h.id), 'до трёх разных');
  for (const h of c.heroes) {
    const t = of(h.id), n = num(h.deed), prey = [...book.bosses.values()].filter(b => b.tower === h.id || (b.by === 'flame' && t.kind === 'flame' && s.stats.bosses.find(q => q.id === b.id)?.tower === h.id)), pct = Math.round((100 * t.dealt) / total);
    if (h.level !== t.level || h.cell.x !== t.cell.x || h.path !== t.path || h.end !== book.towers.get(h.id)?.end) say(`герой ${h.id}`, h, t);
    if (h.fame === 'force') { if (!near(t.dealt, top(q => q.dealt), 0.1)) say('главная сила', t.dealt, top(q => q.dealt)); same('доля урона', n[0], pct); same('сила: счёт', n[1], prey.length || t.kills); }
    else if (h.fame === 'slayer') { if (!prey.length || !prey.slice(0, 2).every(b => h.deed.includes(`${M.BOSSES[b.kind].short}, волна ${b.wave}`))) say('добила вожака', h.deed, prey); }
    else if (h.fame === 'hold') { same('задержала', n[0], t.aided); same('больше всех', t.aided, Math.max(...all.map(q => q.aided))); if (t.aided < 15) say('ничтожное', t.aided, 15); }
    else if (h.fame === 'lost') { same('сломана на волне', n[0], book.towers.get(h.id).until); same('доля урона', n[1], pct); if (h.end !== 'broken') say('потеря', h.end, 'broken'); }
    else if (h.fame === 'kills') { same('победы', n[0], t.kills); if (!old && t.kills < top(q => q.kills)) say('больше всех побед', t.kills, top(q => q.kills)); }
    else if (h.fame === 'first') { same('победы', n[0], t.kills); same('с первой волны', book.towers.get(h.id).since, 1); same('до конца', h.end, 'stands'); }
    if (/(^|\D)0 (%|раз)|: 0/.test(h.deed)) say('похвала за нулевое', h.deed, '');
  }
  // вожаки
  const lords = [...book.bosses.values()];
  same('вожаков', c.lords.length, lords.length);
  c.lords.forEach((l, i) => {
    const b = lords[i], t = b?.tower === null ? null : all.find(q => q.id === b?.tower);
    if (!b) return;
    same('вожак', `${l.kind} ${l.wave} ${l.slain}`, `${b.kind} ${b.wave} ${b.by !== null}`);
    const has = (w, n) => (n ? l.text.includes(`${w}: ${n}`) : !l.text.includes(w)) || say(`вожак ${b.kind}`, l.text, `${w}: ${n}`);
    has('сломано построек', b.broke);
    if (Math.abs((b.harm % 1) - 0.5) > 0.01 && b.wave !== s.wave) has('снято со стены', Math.round(b.harm) * +(b.harm >= 1));
    const tricks = l.text.match(new RegExp(`${M.BOSSES[b.kind].did} (\\d+)`))?.[1] ?? 0;
    same(`приёмов у ${b.kind}`, +tricks, b.tricks);
    const how = b.by === null ? /дожила? до падения/ : b.by === 'wall' ? /у самой стены/ : M.SPELLS[b.by] ? new RegExp(M.SPELLS[b.by].name) : t ? new RegExp(t.path ? M.PATHS[t.kind][t.path].name : M.TOWERS[t.kind].name) : /башни|пожаре/;
    if (!how.test(l.text)) say(`конец ${b.kind}`, l.text, String(how));
  });
  // ход обороны
  const hit = book.waves.find(w => w.lost > 0), lostAll = s.enemies.length + s.queue.length;
  if (!old) for (const t of c.story) {
    const n = num(t);
    if (/никто не тронул|Первый удар/.test(t)) same('первый удар', n[0], hit?.n);
    else if (/Тяжелее всего/.test(t)) { const w = book.waves.slice(0, -1).reduce((a, q) => (q.lost > a.lost ? q : a)); same('самая тяжёлая', n[0], w.n); same('снято', n[1], w.lost, 0.51); }
    else if (/построек/.test(t)) same('построек', n[1], Math.max(...book.waves.map(w => w.towers)));
    else if (/последней/.test(t)) { same('последняя', n[0], s.wave); same('врагов', n[1] ?? 0, lostAll); }
  }
  // строки итога
  const kills = book.waves.reduce((n, w) => n + w.kills, 0), line = e.lines.find(l => /рассыпалось/.test(l));
  if (!old && line) same('всего побед', num(line)[0], kills);
  if (!old) same('сломано', num(e.lines.find(l => /Построек сломано/.test(l)) ?? '0')[0], book.waves.reduce((n, w) => n + w.towers, 0));
  // сами слова
  const lim = [[e.title, 40], [e.why, 190], [e.advice, 170], ...e.lines.map(t => [t, 90]), ...c.story.map(t => [t, 70]), ...c.heroes.flatMap(h => [[h.title, 45], [h.deed, 70]]), ...c.lords.map(l => [l.text, 110])];
  for (const [t, n] of lim) if (!t || t.length > n || /undefined|NaN|null|Infinity|\{|\s{2}|^\s|\s$|\.\.|\s[.,;:]/.test(t)) say('фраза', t, `до ${n} знаков`);
  const lines = [...e.lines, ...c.story, ...c.heroes.flatMap(h => [h.title, h.deed]), ...c.lords.map(l => `${l.wave} ${l.kind} ${l.text}`)];
  if (new Set(lines).size !== lines.length) say('повтор', lines.filter((l, i) => lines.indexOf(l) !== i), []);
  bad.push(...wrongLand(M, sim.level, e.advice));
  return { bad, c, e };
}
const NAMES = { spark: /Искр/, flame: /Плам|Жерл/, frost: /Стуж/, ray: /Луч(?!и\b)/, gale: /Вихр/, depth: /Глубин/ };
/** Совет не зовёт башню, которой мешает земля: назвать её можно, только сказав, что здесь она слабее. */
function wrongLand(M, level, text) {
  return M.homeOf(level).weak.filter(k => text.split(/(?<=[.:]) /).some(t => NAMES[k].test(t) && !/слабее|Одной башней|в год стай/i.test(t))).map(k => `земля мешает башне ${k}, а совет зовёт: ${text}`);
}
const stop = 5400;
/** Партия бота со вторым счётом; old — с восьмой волны продолжаем как сохранение третьей версии. */
export async function job(_, j) {
  const M = await import(j.file);
  let sim = M.createSim(M.makeLevel(j.seed, !!j.lesson)), think = makeBot(M, sim, BOTS[j.name], j.seed), book = ledger(M, sim), R = j.seed * 7 + 3;
  const tips = new Set(), late = [];
  let steps = 0, had = 0;
  while (sim.state.phase !== 'over' && sim.state.time < stop) {
    const s = sim.state;
    if (j.old && !had && s.phase === 'calm' && s.wave === 8) {
      had = 1;
      sim = M.createSim(sim.level, M.liftState(third(sim.snapshot())));
      think = makeBot(M, sim, BOTS[j.name], j.seed);
      book = ledger(M, sim);
      for (const r of sim.state.stats.reports) if (r.hp !== -1) late.push('здоровье выдумано');
      continue;
    }
    think();
    // сносим лишнее: летопись помнит и снесённых
    if (j.sell && s.phase === 'wave' && s.tick % 1500 === 0 && s.towers.length > 5) { R = (R * 1103515245 + 12345) & 0x7fffffff; sim.act({ do: 'sell', tower: s.towers[R % s.towers.length].id }); }
    if (j.tips && s.tick % 60 === 0) {
      const a = M.advise({ sim });
      if (a) {
        tips.add(`${a.goal}|${a.hint}`);
        if (a.command && !sim.can(a.command).ok) late.push(`совет невыполним: ${a.goal} — ${sim.can(a.command).why}`);
        if (a.point === 'upgrade' && a.command?.do === 'upgrade') { const t = s.towers.find(t => t.id === a.tower); if (t.level === 2 && !a.path) late.push('развилка без пути'); }
      }
    }
    const hp = sim.state.castle.hp;
    book.read(sim.step(), hp);
    steps++;
  }
  const r = audit(M, sim, book, !!j.old);
  let caught = null;
  if (j.fake) caught = FAKES.filter(([, , need]) => !need || need(sim.state)).map(([name, spoil]) => { const q = { ...sim, state: structuredClone(sim.state) }; spoil(q.state); return [name, audit(M, q, book).bad.length]; });
  return { ...j, wave: sim.state.wave, over: sim.state.phase === 'over', partial: M.partial(sim.state), bad: [...r.bad, ...late], heroes: r.c.heroes, story: r.c.story, lords: r.c.lords, end: r.e, tips: [...tips], caught, combos: sim.state.stats.combos };
}
/** Партия такой, какой её писала третья версия: ни путей, ни дел, ни вожаков. */
function third(s) {
  for (const t of s.towers) for (const k of ['path', 'numb', 'since', 'dealt', 'aided', 'bosses']) delete t[k];
  for (const k of ['combos', 'fallen', 'bosses']) delete s.stats[k];
  for (const r of s.stats.reports) delete r.hp;
  for (const o of [s.stats.kills, s.stats.harm, s.stats.broke]) for (const k of ['warlord', 'brood', 'wyrm', 'mole']) delete o[k];
  return { ...s, v: 3 };
}
/** Подмены: каждую проверка обязана заметить. */
const best = s => s.towers.reduce((a, t) => (t.dealt > a.dealt && t.kind !== 'flame' ? t : a), s.towers.find(t => t.kind !== 'flame') ?? s.towers[0]);
const FAKES = [
  ['победа, которой не было', s => best(s).kills++, s => s.towers.some(t => t.kind !== 'flame')],
  ['лишний урон', s => (best(s).dealt *= 1.02), s => s.towers.some(t => t.kind !== 'flame' && t.dealt > 100)],
  ['здоровье после третьей волны', s => (s.stats.reports[2].hp -= 1)],
  ['снято со стены', s => (s.stats.reports.at(-2).castleLost += 2)],
  ['построек за волну', s => s.stats.reports.at(-1).towersLost++],
  ['забытая башня', s => s.stats.fallen.pop(), s => s.stats.fallen.length > 0],
  ['сломана, а не снесена', s => (s.stats.fallen[0].end = s.stats.fallen[0].end === 'sold' ? 'broken' : 'sold'), s => s.stats.fallen.length > 0],
  ['вожак убит другим', s => (s.stats.bosses[0].by = s.stats.bosses[0].by === 'wall' ? 'meteor' : 'wall'), s => s.stats.bosses.length > 0],
  ['лишний приём вожака', s => s.stats.bosses[0].tricks++, s => s.stats.bosses.length > 0],
  ['вожак не той волны', s => (s.stats.bosses[0].wave = 9), s => s.stats.bosses.length > 0],
];

if (isMainThread && process.env.NODE_TEST_CONTEXT !== undefined || (isMainThread && process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))) {
  const out = path.join(ROOT, `qa/tmp/story-${process.pid}.mjs`), file = pathToFileURL(out).href;
  await words(out);
  const M = await import(file);
  after(() => rmSync(out, { force: true }));
  const names = ['разумный', 'новичок', 'по_подсказкам', 'без_улучшений', 'медленный', 'только_холмы', 'без_луча', 'без_рук'],
    from = +(process.env.STORY_FROM ?? 7001),
    jobs = [
      ...Array.from({ length: 40 }, (_, i) => ({ name: names[i % names.length], seed: from + i, sell: i % 4 === 1, tips: i % 2 === 0, fake: i % 8 === 0 })),
      ...Array.from({ length: 4 }, (_, i) => ({ name: 'новичок', seed: from + 50 + i, lesson: true, tips: true })),
      ...Array.from({ length: 8 }, (_, i) => ({ name: names[(i * 2) % 6], seed: from + 60 + i, old: true, tips: true })),
    ].map(j => ({ ...j, file, mod: import.meta.url })),
    games = pool(jobs);

  test('летопись и итог сходятся со счётом событий: 40 обычных партий и 4 учебных', async () => {
    const r = (await games).filter(g => !g.old);
    for (const g of r) assert.deepEqual(g.bad, [], `${g.name}, карта ${g.seed}, волна ${g.wave}`);
    assert.equal(r.length, 44);
    assert.ok(r.filter(g => g.over).length > 40, 'партии доиграны');
    const fame = new Set(r.flatMap(g => g.heroes.map(h => h.fame)));
    assert.ok(fame.size >= 5, `званий встретилось ${[...fame]}`);
    assert.ok(r.filter(g => g.lords.length).length > 15, 'вожаки были');
    if (process.env.STORY_SHOW) for (const g of r) console.log(`\n${g.name} ${g.seed}\n ${g.end.title}. ${g.end.why}\n > ${g.end.advice}\n ${g.end.lines.join('\n ')}\n * ${g.story.join('\n * ')}\n ${g.heroes.map(h => `${h.title} — ${h.deed}; ур. ${h.level}, ${h.end}`).join('\n ')}\n ${g.lords.map(l => `${l.kind} волна ${l.wave}: ${l.text}`).join('\n ')}`);
    if (process.env.STORY_SHOW) console.log([...new Set(r.flatMap(g => g.tips))].join('\n'));
  });
  test('подмена числа заметна: каждую из десяти проверка ловит', async () => {
    const tried = {};
    for (const g of (await games).filter(g => g.caught)) for (const [name, n] of g.caught) { assert.ok(n > 0, `не замечено: ${name}, карта ${g.seed}`); tried[name] = 1; }
    assert.equal(Object.keys(tried).length, FAKES.length, Object.keys(tried).join());
  });
  test('партия третьей версии: летопись не выдумывает прошлого', async () => {
    for (const g of (await games).filter(g => g.old && g.wave > 8)) {
      assert.ok(g.partial, 'помечена неполной');
      assert.deepEqual(g.bad, [], `${g.name}, карта ${g.seed}`);
      for (const h of g.heroes) assert.ok(['kills', 'slayer'].includes(h.fame) && !/%|первой волны/.test(h.title + h.deed), h.deed);
    }
  });
  test('советы: выполнимы, коротки, без пустых мест', async () => {
    const tips = [...new Set((await games).flatMap(g => g.tips))];
    assert.ok(tips.length > 40, `разных советов ${tips.length}`);
    for (const t of tips) { const [a, b] = t.split('|'); assert.ok(a.length > 8 && a.length <= 62 && b.length <= 125 && !/undefined|NaN|null|\s{2}/.test(t), t); }
    assert.ok(tips.some(t => /два пути/.test(t)) && tips.some(t => /Через волну придёт/.test(t)), 'о пути и вожаке сказано');
  });
  test('пути, сочетания и вожаки: коротко, без чисел', () => {
    const digits = /\d|вдвое|втрое|трёх|троих|девят|полтора/, all = [];
    for (const k of M.TOWER_KINDS) for (const p of M.PATH_IDS) {
      const w = M.PATHS[k][p];
      all.push(w.name, w.about, w.good);
      assert.ok(w.about.length <= 45 && w.good.length <= 25 && w.name.length <= 14 && !digits.test(w.about + w.good), JSON.stringify(w));
      assert.ok(!/[А-ЯЁ]/.test(w.about.slice(1)), 'интерфейс пишет about и со строчной');
    }
    assert.equal(new Set(all).size, all.length);
    for (const k of M.COMBO_KINDS) assert.ok(!digits.test(M.COMBOS[k].about) && !/[А-ЯЁ]/.test(M.COMBOS[k].about.slice(1)) && M.COMBOS[k].about.length < 70);
    for (const k of M.BOSS_KINDS) assert.ok(`${M.ENEMIES[k].about}. Чем бить: ${M.ENEMIES[k].answer}.`.length <= 150 && M.BOSSES[k].towers.length);
  });
  test('карточка карты: хозяин долины и стихия земли из данных, до четырёх строк по 70 знаков', () => {
    for (let seed = 1; seed <= 400; seed++) {
      const l = M.makeLevel(seed), notes = M.mapNotes(l), text = notes.map(n => n.text).join('\n'), { strong, weak } = M.homeOf(l), h = M.host(l);
      assert.ok(notes.length <= 4 && notes.every(n => n.text.length <= 70), text);
      assert.ok(text.includes(M.BOSSES[h].short) && notes.some(n => n.icon === h), text);
      const home = notes.find(n => n.text === M.homeNote(l));
      if (strong.length + weak.length) { assert.ok(home, text); for (const k of strong.slice(0, 1)) assert.match(home.text, new RegExp(`сильнее [^,]*${M.TOWERS[k].name}|сильнее ${M.TOWERS[k].name}`)); }
      for (const n of notes) if (n !== home && !M.MODIFIERS[n.icon] && n.icon !== 'swamp') assert.deepEqual(wrongLand(M, l, n.text), []);
    }
    const even = M.climate(M.makeLevel(1, true));
    assert.ok(M.TOWER_KINDS.every(k => even.power[k] === 1) && M.homeNote(M.makeLevel(1, true)) === '');
  });
  test('совет после падения не зовёт туда, где земля мешает: все земли, виновники и составы', () => {
    const seen = new Set();
    for (let seed = 1; seed <= 40; seed++) {
      const sim = M.createSim(M.makeLevel(seed)), s = sim.state, slots = sim.level.hills.flatMap(h => h.slots).filter(c => sim.route(c)).slice(0, 7);
      s.points = 1e5;
      slots.forEach(cell => sim.act({ do: 'build', kind: 'spark', cell }));
      Object.assign(s, { wave: 14, phase: 'over' });
      s.stats.breach.n = s.stats.last.breach.n = 90;
      s.stats.casts.meteor = 1;
      for (const foe of M.ALL_KINDS) for (const mix of [['spark'], ['flame'], ['frost', 'ray'], ['ray', 'gale', 'depth'], [...M.TOWER_KINDS]]) for (const aims of [0, 90]) {
        for (const k of M.ALL_KINDS) s.stats.harm[k] = s.stats.last.harm[k] = k === foe ? 90 : 2; s.stats.last.came = { [foe]: { n: 90, e: 0, s: 0, w: 0 } };
        s.towers.forEach((t, i) => (t.kind = mix[i % mix.length]));
        s.stats.aims = aims;
        const e = M.epilogue(s, sim.level);
        assert.deepEqual(wrongLand(M, sim.level, e.advice), [], `карта ${seed}, ${foe}, ${mix}`);
        assert.ok(e.why.length < 190 && e.advice.length <= 170 && !/undefined|NaN/.test(e.why + e.advice), `${e.why} ${e.advice}`);
        seen.add(e.advice);
      }
    }
    assert.ok(seen.size > 25, `разных советов ${seen.size}`);
  });
  test('уроки пути и вожака: приходят после прежних, выполняются советом и кончаются', () => {
    const [way, boss] = ['path', 'boss'].map(id => M.LESSONS.find(l => l.id === id));
    let ways = 0, foils = 0;
    for (let seed = 1; seed <= 24; seed++) {
      const level = M.makeLevel(seed, seed % 3 === 0), sim = M.createSim(level), s = sim.state;
      s.points = 5000;
      for (const c of level.hills.flatMap(h => h.slots).filter(c => sim.route(c)).slice(0, 5)) sim.act({ do: 'build', kind: 'flame', cell: c });
      assert.ok(!way.ready(s, level) && !boss.ready(s, level));
      sim.act({ do: 'upgrade', tower: s.towers[0].id });
      s.wave = 5;
      s.next.n = 6;
      s.calm = 20;
      assert.ok(way.ready(s, level) && !way.done(s, level));
      const a = M.advise({ sim });
      assert.ok(a.point === 'upgrade' && a.path && a.tower === s.towers[0].id && a.command.path === a.path, JSON.stringify(a));
      const said = way.say(s, level);
      assert.ok(said.goal.length < 62 && /развилк/.test(said.goal));
      assert.ok(sim.act(a.command).ok && way.done(s, level) && !way.ready(s, level));
      ways++;
      s.wave = 8;
      s.next.n = 9;
      s.relays.length = 0;
      assert.ok(boss.ready(s, level) && !boss.done(s, level), `карта ${seed}`);
      const w = boss.say(s, level);
      assert.ok(w.goal.includes(M.ENEMIES[M.host(level)].name) && w.goal.length < 62 && w.hint.length < 100, w.goal + w.hint);
      const b = M.advise({ sim });
      if (b?.point === 'slot' && b.goal === w.goal) { assert.equal(b.hint, w.hint); assert.ok(sim.act(b.command).ok && boss.done(s, level)); foils++; }
      assert.ok((s.wave = 10) && boss.done(s, level) && !boss.ready(s, level));
      assert.ok((s.wave = 15) && way.done({ ...s, towers: [] }, level));
    }
    assert.ok(ways === 24 && foils > 20, `${ways} ${foils}`);
  });
}
