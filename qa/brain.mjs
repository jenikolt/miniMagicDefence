// Как думает бот: что строить, куда светить, когда колдовать. Партии и замеры — qa/bots.mjs.
// aim: none — лучи ставятся только сами; calm — игрок расставляет их в затишье; battle — ещё и во время волны
// react — секунд между решениями в бою, за раз переносится один луч; two — умеет сводить два луча
// kinds — вкус к башням (0 — не строит), поверх него бот смотрит, кто идёт; magic — с какой пользы колдует, 0 — не колдует
const ALL = { spark: 1, flame: 1, frost: 1, ray: 1, gale: 1, depth: 1 }, but = k => ({ ...ALL, [k]: 0 }), only = k => ({ [k]: 1 });
const BASE = { aim: 'battle', react: 1.5, two: true, upgrades: true, economy: true, place: 'mix', kinds: ALL, magic: 1, blunder: 0, prisms: 1, split: false };
export const BOTS = {
  разумный: {},
  медленный: { react: 4 },
  // луч переносит не чаще раза в 9 секунд, но на заклинания смотрит раз в 3
  ленивый: { react: 9, glance: 3 },
  наугад: { random: true },
  без_боя: { aim: 'calm' },
  без_рук: { aim: 'none' },
  // лучи только кнопкой «Лучи к врагам», раз в столько секунд
  кнопка: { aim: 'calm', rally: 5 },
  кнопка_8: { aim: 'calm', rally: 8 },
  кнопка_20: { aim: 'calm', rally: 20 },
  кнопка_редко: { aim: 'calm', rally: 15 },
  один_луч: { two: false },
  всегда_два: { pair: true },
  новичок: { react: 5, blunder: 0.4, novice: true, magic: 1.5 },
  по_подсказкам: { hinted: true },
  без_улучшений: { upgrades: false, economy: false },
  без_заклинаний: { magic: 0 },
  без_искры: { kinds: but('spark') },
  без_пламени: { kinds: but('flame') },
  без_стужи: { kinds: but('frost') },
  без_луча: { kinds: but('ray') },
  без_вихря: { kinds: but('gale') },
  без_глубины: { kinds: but('depth') },
  только_искра: { kinds: only('spark') },
  только_пламя: { kinds: only('flame') },
  только_стужа: { kinds: only('frost') },
  только_луч: { kinds: only('ray') },
  только_вихрь: { kinds: only('gale') },
  только_глубина: { kinds: only('depth') },
  только_поле: { place: 'field' },
  только_холмы: { place: 'hill' },
  без_призм: { prisms: 0 },
  раздача: { prisms: 2, split: true },
};
export function rnd(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const CLOSED = 'Луч закрыт утёсом. Поставьте призму, она обведёт луч';

export function makeBot(M, sim, opt, seed) {
  // делает только то, что советует игра (src/sim/hint.ts), по одному действию в две секунды
  if (opt.hinted) {
    let clock = 0;
    // «без призм»: игра не знает ни одного места для них — ни темени, ни тени
    if (opt.prisms === 0) {
      for (const h of sim.level.hills) h.crest = null;
      M.shade(sim.level).masts.length = 0;
    }
    return () => {
      if ((clock += M.STEP) < 2) return;
      clock = 0;
      const h = M.hint(sim);
      if (h?.command) sim.act(h.command);
      else if (sim.state.phase === 'calm') sim.act({ do: 'wave' });
    };
  }
  const o = { ...BASE, ...opt },
    { level, state: s } = sim,
    S = level.size,
    R = rnd(seed * 31 + 7),
    c = level.castle,
    F = new M.Field(level);
  F.build([]);
  // клетки дорог от каждого входа и прямые для летунов и землекопов
  const routes = level.gates.map(g => {
      const out = [];
      for (let k = g.cell.z * S + g.cell.x; k >= 0; k = F.next[k]) out.push({ x: (k % S) + 0.5, z: ((k / S) | 0) + 0.5 });
      return out;
    }),
    lines = level.gates.map(({ cell: g }) => {
      const n = Math.round(Math.hypot(g.x - c.x, g.z - c.z)) - 2;
      return Array.from({ length: n }, (_, i) => ({ x: g.x + 0.5 + ((c.x - g.x) * i) / n, z: g.z + 0.5 + ((c.z - g.z) * i) / n }));
    }),
    hillAt = q => level.layers.height[q.z * S + q.x],
    cover = (cell, range, g, kind) => (M.STRAIGHT[kind] ? lines : routes)[g].reduce((a, p) => a + (Math.hypot(p.x - cell.x - 0.5, p.z - cell.z - 0.5) <= range ? 1 : 0), 0),
    slots = level.hills.flatMap(h => h.slots),
    crests = o.prisms ? level.hills.filter(h => h.crest).map(h => h.crest) : [],
    isCrest = q => crests.some(k => k.x === q.x && k.z === q.z),
    sight = new M.Sight(level),
    lift = h => M.lift(level, h),
    field = [], masts = [...crests];
  // замок улетел: дороги, прямые и места в поле считаем от нового места
  let seat = { x: c.x, z: c.z };
  function settle() {
    if (s.roam?.since == null || Math.hypot(c.x - seat.x, c.z - seat.z) < 3) return;
    seat = { x: c.x, z: c.z };
    const now = new M.Field(level);
    now.build([]);
    level.gates.forEach(({ cell: g }, i) => {
      const n = Math.max(1, Math.round(Math.hypot(g.x - c.x, g.z - c.z)) - 2), out = [];
      lines[i] = Array.from({ length: n }, (_, k) => ({ x: g.x + 0.5 + ((c.x - g.x) * k) / n, z: g.z + 0.5 + ((c.z - g.z) * k) / n }));
      for (let k = g.z * S + g.x; k >= 0 && isFinite(now.dist[k]); k = now.next[k]) out.push({ x: (k % S) + 0.5, z: ((k / S) | 0) + 0.5 });
      routes[i] = out.length > 3 ? out : lines[i];
    });
    field.length = 0;
    roadside();
  }
  // в поле — у дорог, но не на них, в 5–9 клетках от замка
  const roadside = () => { for (const r of routes)
    for (const p of r) {
      const d = Math.hypot(p.x - c.x - 0.5, p.z - c.z - 0.5);
      if (d < 5 || d > 10) continue;
      for (const [a, b] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) {
        const q = { x: Math.floor(p.x + a), z: Math.floor(p.z + b) };
        if (level.layers.build[q.z * S + q.x] === 1 && level.layers.moveCost[q.z * S + q.x] !== 2 && !field.some(f => f.x === q.x && f.z === q.z)) field.push(q);
      }
    } };
  roadside();
  // места призм внизу: на свету, не на дороге, 4–14 клеток от замка
  if (o.prisms) for (let z = 3; z < S - 3; z++) for (let x = 3; x < S - 3; x++) {
    const d = Math.hypot(x - c.x, z - c.z);
    if (d > 4.5 && d < 14 && level.layers.build[z * S + x] && (x + z) % 2 === 0 && sight.clear(c, { x, z }) && !routes.some(r => r.some(p => Math.hypot(p.x - x - 0.5, p.z - z - 0.5) < 2.2))) masts.push({ x, z });
  }
  const dark = slots.filter(q => !sight.clear(c, q)), dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const taken = q => [...s.towers, ...s.relays].some(t => t.cell.x === q.x && t.cell.z === q.z),
    rangeOf = t => M.reach(t.kind, t.level, lift(hillAt(t.cell)), t.path),
    heatAhead = t => s.next.groups.reduce((a, g) => a + (cover(t.cell, rangeOf(t), g.gate, t.kind) * g.count * M.FOE[g.kind].hp * g.power * M.fitOf(t, g.kind)) / 100, 0);

  function placeNow(kind) {
    const pool = (o.place === 'field' ? field : o.place === 'hill' ? slots : [...slots, ...field]).filter(q => !taken(q) && sim.route(q));
    if (!pool.length) return null;
    // сторона, которую прикрываем хуже всех, важнее
    const strength = routes.map((_, g) => 1 + s.towers.reduce((a, t) => a + cover(t.cell, rangeOf(t), g, t.kind) * t.level, 0));
    let best = null, top = -1;
    for (const q of pool) {
      const h = hillAt(q), far = dist(q, c),
        v = routes.reduce((a, _, g) => a + cover(q, M.reach(kind, 1, lift(h)), g, kind) / strength[g], 0) * (h ? 1 : 0.55) * (o.zone === 'near' ? (far < 9.5 ? 3 : 1) : o.zone === 'far' ? (far > 11 ? 3 : 1) : 1) * (s.relays.some(r => r.crest && sim.crest.reach >= dist(r.cell, q)) ? 1.2 : 1) * (o.blunder ? 1 + R() * 2 : 1);
      if (v > top) { top = v; best = q; }
    }
    return top > 0 ? best : null;
  }
  /** Лучшее место призмы: темя утёса, осветить закрытые места или кормить трёх соседей. */
  function mastNow() {
    sight.build(s.relays);
    let best = null, top = 0;
    const lonely = dark.filter(q => !taken(q) && !sim.route(q)),
      fed = new Set(s.relays.flatMap(r => sight.feeds(r.cell, s.towers)));
    for (const q of masts) {
      const crest = isCrest(q);
      if (taken(q) || (!crest && s.relays.filter(r => !r.crest).length >= o.prisms)) continue;
      const lights = lonely.filter(d => dist(d, q) <= (crest ? sim.crest.reach : sim.relay.reach) && sight.clear(q, d)).length,
        feeds = sight.feeds(q, s.towers).filter(id => !fed.has(id)).length,
        v = lights * (crest ? 0.5 : 1.2) + (crest ? 2 * feeds : feeds >= 3 ? 1.5 : 0);
      if (v > top) { top = v; best = q; }
    }
    return top > 1 ? { cell: best, v: top } : null;
  }
  /** mix — постоянные доли видов, кто бы ни шёл: берём вид, который сильнее всего отстал от своей доли. */
  function lag() {
    const all = Object.values(o.mix).reduce((a, b) => a + b, 0);
    return Object.entries(o.mix).map(([k, w]) => [(w / all) * (s.towers.length + 1) - s.towers.filter(t => t.kind === k).length, k]).sort((a, b) => b[0] - a[0])[0][1];
  }
  /** Путь: заданный стилем, наугад у новичка, иначе по тем, кто ходит. */
  const pathOf = t => o.paths?.[t.kind] ?? (o.novice ? (R() < 0.5 ? 'a' : 'b') : M.bestPath(sim, t));
  function shop() {
    for (let guard = 0; guard < 40; guard++) {
      const wants = [], n = s.towers.length, beams = s.crystals.length;
      for (const t of [...s.towers, ...s.relays]) if (t.hp < t.maxHp * 0.6 && s.phase === 'calm') wants.push([0, { do: 'repair', tower: t.id }]);
      const kind = o.mix ? lag() : M.lackKind(sim, o.novice ? Object.fromEntries(M.TOWER_KINDS.map(k => [k, 0.4 + 1.6 * R()])) : o.kinds), cell = n < 26 ? placeNow(kind) : null, build = cell && { do: 'build', kind, cell };
      if (n < 4) { if (build) wants.push([0, build]); }
      else {
        if (build) wants.push([sim.price(build) * (o.w?.build ?? 1) * (n < beams * 1.6 ? 0.6 : n < beams * 2.4 ? 1.1 : 2.2), build]);
        if (o.prisms && n >= (o.mastAt ?? 0)) {
          const m = mastNow();
          if (m) wants.push([sim.price({ do: 'relay', cell: m.cell }) * ((o.mastW ?? 3.2) / m.v), { do: 'relay', cell: m.cell }]);
        }
        if (o.economy) {
          const need = beams * sim.beam;
          wants.push([sim.price({ do: 'source' }) * (o.w?.eco ?? 1) * (s.source.rate < need * 0.85 ? 0.45 : s.source.rate < need * 1.05 ? 1 : 3), { do: 'source' }]);
          if (beams < 8) wants.push([sim.price({ do: 'crystal' }) * (o.w?.gem ?? 1) * (n > beams * 1.4 ? 0.5 : 1), { do: 'crystal' }]);
        }
        if (o.upgrades) {
          const use = M.useOf(sim);
          for (const t of s.towers) {
            const fit = use(t), forge = t.level > 2 ? 1.7 : 1;
            wants.push([(sim.price({ do: 'upgrade', tower: t.id }) * (o.w?.up ?? 1) * forge * 0.8) / Math.max(0.3, fit) / (0.6 + Math.min(1, routes.reduce((a, _, g) => a + cover(t.cell, rangeOf(t), g, t.kind), 0) / 10)), { do: 'upgrade', tower: t.id, ...(t.level === 2 ? { path: pathOf(t) } : {}) }]);
          }
        }
      }
      if (!wants.length) return;
      if (o.novice) for (const w of wants) w[0] *= 0.4 + R() * 2.2;
      wants.sort((a, b) => a[0] - b[0]);
      const r = sim.act(wants[0][1]);
      if (!r.ok) return; // копим на лучшее
      if (o.novice && R() < 0.2) return;
    }
  }
  /** Сколько лучей кому: сначала по одному самым нужным, потом вторые. */
  function wish(heat) {
    const want = new Map(), order = s.towers.map(t => [heat(t), t]).filter(q => q[0] > 0).sort((a, b) => b[0] - a[0]);
    let left = s.crystals.length;
    if (o.pair) for (const [, t] of order) { if (left < 2) break; want.set(t.id, 2); left -= 2; }
    else {
      for (const [, t] of order) if (left > 0) { want.set(t.id, 1); left--; }
      if (o.two) for (const [, t] of order) if (left > 0) { want.set(t.id, (want.get(t.id) ?? 0) + 1); left--; }
    }
    return { want };
  }
  /** С призмами: каждый следующий луч туда, где от него больше пользы. */
  function share(heat) {
    sight.build(s.relays);
    const want = new Map(), hot = s.towers.map(t => ({ id: t.id, h: heat(t) ** 0.5, got: 0, need: M.drain(t.kind, t.level, t.path) })).filter(q => q.h > 0),
      hubs = s.relays.map(r => ({ id: r.id, crest: r.crest, to: sight.feeds(r.cell, s.towers).map(id => hot.find(q => q.id === id)).filter(Boolean) })).filter(q => q.to.length);
    // темя кормит само
    for (const r of hubs) if (r.crest) for (const q of r.to) q.got += sim.crest.gift / r.to.length;
    // источник не бездонный: луч на призму берёт вдвое больше
    let left = s.source.rate + s.store.mana / 10;
    for (let k = s.crystals.length; k > 0; k--) {
      let best = null, top = 0;
      const gain = (q, m) => q.h * Math.min(1, Math.max(0, q.need - q.got) / q.need, m / q.need);
      const one = Math.max(0.4, Math.min(sim.beam, left)), two = Math.max(0.4, Math.min(sim.beam * sim.relay.draw, left));
      for (const q of hot) {
        const v = gain(q, one) + (o.two && q.got >= q.need * 0.9 ? q.h * 0.15 : 0);
        if (v > top) { top = v; best = { id: q.id, on: () => { q.got += sim.beam; left -= one; } }; }
      }
      for (const r of hubs) {
        const m = (two * (1 - sim.relay.loss)) / r.to.length, v = r.to.reduce((a, q) => a + gain(q, m), 0);
        if (v > top) { top = v; best = { id: r.id, on: () => { r.to.forEach(q => (q.got += m)); left -= two; } }; }
      }
      if (!best) break;
      best.on();
      want.set(best.id, (want.get(best.id) ?? 0) + 1);
    }
    return { want };
  }
  function redirect(heat, moves) {
    if (o.blunder && R() < o.blunder) return;
    if (o.random) {
      const k = s.crystals[Math.floor(R() * s.crystals.length)], t = s.towers[Math.floor(R() * s.towers.length)];
      if (k && t) sim.act({ do: 'aim', crystal: k.id, tower: t.id });
      return;
    }
    const { want } = (s.relays.length && o.split) ? share(heat) : wish(heat);
    for (; moves > 0; moves--) {
      // погашенный Змеем кристалл не светит: башне нужен другой
      const lit = k => k.turning <= M.TURN, has = id => s.crystals.filter(k => k.tower === id && lit(k)).length;
      let need = null;
      for (const [id, n] of want) if (has(id) < n && sim.can({ do: 'aim', crystal: 0, tower: id }).why !== CLOSED) { need = id; break; }
      if (need === null) return;
      const spare = s.crystals.find(k => k.tower === null && lit(k)) ?? s.crystals.find(k => lit(k) && has(k.tower) > (want.get(k.tower) ?? 0));
      if (!spare) return;
      sim.act({ do: 'aim', crystal: spare.id, tower: need });
    }
  }
  // что видно на экране: враги, которых башня достаёт, и те, кто на подходе
  const hot = t => {
    const r = rangeOf(t), x = t.cell.x + 0.5, z = t.cell.z + 0.5, can = M.REACHES[t.kind];
    let v = 0;
    for (const e of s.enemies) {
      const d = Math.hypot(e.x - x, e.z - z);
      if (d > r + 1.2 || !can.includes(e.layer)) continue;
      v += (d <= r ? 1 : 0.5) * Math.sqrt(e.hp + e.ward) * (e.layer === 'under' ? 1.5 : M.fitOf(t, e.kind));
    }
    return v ? Math.min(v, 60) * M.damageK(t.level) * (1.25 - (0.25 * t.mana) / t.maxMana) : 0;
  };
  let clock = 0, shopped = -1;
  return Object.assign(think, { shop, place: placeNow, ready: () => redirect(heatAhead, 20) });
  function magic() {
    if (!o.magic || (o.blunder && R() < o.blunder)) return false;
    const a = M.bestCast(sim, o.magic, o.spells);
    return !!a && sim.act(a.command).ok;
  }
  function think() {
    clock += M.STEP;
    settle();
    if (s.phase === 'calm') {
      if (shopped !== s.wave) {
        shopped = s.wave;
        shop();
        if (o.aim !== 'none') redirect(heatAhead, 20);
        if (s.calm === null) sim.act({ do: 'wave' });
      }
      return;
    }
    if (o.rally && s.phase === 'wave' && s.tick % Math.round(o.rally * 30) === 0) for (const q of M.rally(sim)) sim.act({ do: 'aim', ...q });
    if (o.glance && s.phase === 'wave' && s.tick % (o.glance * 30) === 0) magic();
    if (clock < o.react) return;
    clock = 0;
    if (s.phase !== 'wave') return;
    // за одно решение — одно дело: луч или заклинание
    if (!o.glance && magic()) return;
    if (o.aim === 'battle') redirect(hot, 1);
    if (!o.novice && !o.frozen) shop();
  }
}
