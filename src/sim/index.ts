// Правила игры: партия, команды, ход времени. Язык — schema.ts, числа — numbers.ts, бой — battle.ts, волны — waves.ts, карта — level.ts.
import * as N from './numbers';
import { Battle } from './battle';
import { planWave, schedule } from './waves';
import { cast, settle } from './spells';
import { noCombos, noFoes, noLast, noSpells, plainFoe, plainTower } from './migrate';
import { bossesOf } from './bosses';
import { freshRoam, learnt, ownLevel } from './roam';
import { MAX_CRYSTALS } from '../core/layout';
import {
  PATH_IDS,
  STATE_V,
  STEP,
  type Command,
  type Enemy,
  type EnemyKind,
  type Level,
  type Path,
  type Result,
  type Sim,
  type SimEvent,
  type State,
  type Tower,
} from './schema';
export { makeLevel } from './level';
export { liftLevel, liftState } from './migrate';
export { bossesOf, host, isBoss } from './bosses';
export { Sight } from './sight';
export { roads, walk } from './roads';
/** Та же карта для кочующего режима или для обычного. */
export const roaming = (l: Level, on = true): Level => {
  const { roam: _, ...mission } = l.mission;
  return { ...l, mission: on ? { ...mission, roam: true } : mission };
};

const no = (why: string): Result => ({ ok: false, why });
const YES: Result = { ok: true };

function fresh(level: Level): State {
  const M = level.mission,
    rate = N.sourceRate(1) * M.source,
    max = N.storeMax(1),
    s: State = {
      v: STATE_V,
      tick: 0,
      time: 0,
      rng: (level.seed * 2654435761 + 77) >>> 0,
      phase: 'calm',
      calm: null,
      wave: 0,
      points: M.startPoints,
      score: 0,
      castle: { hp: N.START.castle, maxHp: N.START.castle },
      source: { level: 1, rate },
      store: { mana: max / 2, max },
      crystals: Array.from({ length: M.startCrystals }, (_, id) => ({ id, tower: null, via: [], turning: 0, flow: 0 })),
      towers: [],
      relays: [],
      enemies: [],
      fires: [],
      domes: [],
      meteors: [],
      lobs: [],
      tide: 0,
      cool: noSpells(),
      queue: [],
      next: { n: 1, groups: [] },
      stats: {
        kills: noFoes(),
        built: 0,
        relays: 0,
        lost: 0,
        aims: 0,
        manaSpent: 0,
        breach: { n: 0, e: 0, s: 0, w: 0 },
        harm: noFoes(),
        last: noLast(),
        broke: noFoes(),
        casts: noSpells(),
        combos: noCombos(),
        fallen: [],
        bosses: [],
        reports: [],
      },
      nextId: 1,
      roam: M.roam ? freshRoam(level) : null,
    };
  s.next = planWave(s, level);
  return s;
}

export function createSim(map: Level, saved?: State): Sim {
  const s: State = saved ? structuredClone(saved) : fresh(map),
    level = s.roam ? ownLevel(map, s) : map,
    b = new Battle(level, s);
  let ev: SimEvent[] = [],
    pend: SimEvent[] = [];
  const find = (id: number) => s.towers.find(t => t.id === id),
    relay = (id: number) => s.relays.find(t => t.id === id),
    post = (id: number) => find(id) ?? relay(id),
    lit = (id: number) => s.crystals.some(c => c.tower === id),
    aim = (crystal: number, tower: number | null, auto: boolean, out: SimEvent[]) => {
      const c = s.crystals[crystal];
      c.tower = tower;
      c.via = tower === null ? [] : (b.sight.route(post(tower)!.cell) ?? []);
      // погашенный Змеем кристалл поворотом не разжечь: свой срок он отбывает, куда бы ни смотрел
      if (c.turning <= N.TURN) c.turning = tower === null ? 0 : N.TURN;
      out.push({ e: 'aimed', crystal, tower, auto });
    },
    /** Сеть изменилась: лучи ищут новый путь; погасшие и осиротевшие подхватывают самую голодную башню без луча. */
    release = (out: SimEvent[]) => {
      for (const c of s.crystals) {
        const to = c.tower === null ? undefined : post(c.tower),
          way = to && b.sight.route(to.cell);
        if (way) {
          c.via = way;
          continue;
        }
        if (to) out.push({ e: 'cut', crystal: c.id, tower: to.id });
        const was = c.tower;
        c.tower = null;
        c.via = [];
        const t = hungriest();
        if (t || was !== null) aim(c.id, t?.id ?? null, true, out);
      }
    },
    hungriest = () => {
      let best: Tower | null = null;
      for (const t of s.towers)
        if (!lit(t.id) && b.sight.route(t.cell) && (!best || +t.hungry - t.mana / t.maxMana > +best.hungry - best.mana / best.maxMana))
          best = t;
      return best;
    },
    wave = (out: SimEvent[]) => {
      const early = s.calm === null ? 0 : N.earlyPoints(s.next.n, s.calm);
      s.wave = s.next.n;
      s.phase = 'wave';
      s.calm = null;
      s.points += early;
      s.score += early;
      s.queue = schedule(s, s.next, level);
      s.stats.last = noLast();
      s.stats.reports.push({ n: s.wave, kills: 0, points: early, castleLost: 0, towersLost: 0, early, seconds: 0, hp: s.castle.hp });
      out.push({ e: 'wave', n: s.wave });
    };

  /** Башне из старой партии путь дают даром. */
  const gifted = (t: Tower, path?: Path) => !!path && t.level > 2 && !t.path;
  function can(k: Command): Result {
    if (s.phase === 'over') return no('Замок пал. Строить больше незачем');
    const pay = () => {
      const lack = price(k) - s.points;
      return lack > 0 ? no(`Не хватает очков: ещё ${Math.ceil(lack)}`) : YES;
    };
    switch (k.do) {
      case 'relay':
      case 'build': {
        const { x, z } = k.cell,
          S = level.size;
        if (x < 0 || z < 0 || x >= S || z >= S) return no('Это уже за краем долины');
        if (level.layers.ground[z * S + x] > 1) return no('Здесь мокро: ни башня, ни призма не устоят');
        const crest = b.sight.crest(k.cell);
        if (crest && k.do === 'build') return no('На темени утёса удержится только призма');
        if (!crest && !level.layers.build[z * S + x])
          return no(
            level.layers.height[z * S + x] ? 'На склоне башня не устоит. Ищите ровную площадку' : 'Слишком близко к замку или к краю',
          );
        if ([...s.towers, ...s.relays].some(t => t.cell.x === x && t.cell.z === z)) return no('Здесь уже занято');
        if (k.do === 'relay' && !b.sight.route(k.cell)) return no('Сюда не доходит луч замка: призме нечего передавать');
        if (level.layers.build[z * S + x] === 1 && s.enemies.some(e => Math.abs(e.x - x - 0.5) < 0.8 && Math.abs(e.z - z - 0.5) < 0.8))
          return no('Здесь враги. Они против стройки');
        return pay();
      }
      case 'sell':
        return post(k.tower) ? YES : no('Этой башни уже нет');
      case 'upgrade': {
        const t = find(k.tower);
        if (!t) return no('Этой башни уже нет');
        if (t.level === 2 && !k.path) return no('Сначала выберите путь башни');
        if (k.path && !PATH_IDS.includes(k.path)) return no('Такого пути у башни нет');
        return pay();
      }
      case 'repair': {
        const t = post(k.tower);
        if (!t) return no('Этой башни уже нет');
        if (t.hp >= t.maxHp) return no('Башня цела');
        if (s.phase === 'wave') return no('Каменщики выходят только в затишье');
        return pay();
      }
      case 'aim': {
        const c = s.crystals[k.crystal];
        if (!c) return no('Такого кристалла нет');
        const to = k.tower === null ? null : post(k.tower);
        if (to === undefined) return no('Этой башни уже нет');
        if (to && !b.sight.route(to.cell)) return no('Луч закрыт утёсом. Поставьте призму, она обведёт луч');
        if (c.tower === k.tower) return no(k.tower === null ? 'Кристалл и так свободен' : 'Луч уже идёт сюда');
        return YES;
      }
      case 'source':
        return pay();
      case 'crystal':
        return s.crystals.length >= MAX_CRYSTALS ? no('На стенах больше нет места') : pay();
      case 'wave':
        return s.phase === 'calm' ? YES : no('Волна уже идёт');
      case 'rise':
        return !s.roam ? no('Этот замок врос в землю') : s.roam.since !== null ? no('Замок уже в воздухе') : pay();
      case 'fly':
        if (!s.roam || s.roam.since === null) return no('Замок ещё на земле: сначала взлёт');
        if (s.roam.lift < 1) return no('Замок ещё поднимается');
        return YES;
      case 'cast': {
        const c = N.SPELL[k.spell];
        if (s.phase !== 'wave') return no('Заклинания берегут для боя');
        if (s.cool[k.spell] > 0) return no(`Ещё не готово: ${Math.ceil(s.cool[k.spell])} с`);
        if (s.store.mana < c.cost) return no(`Мало маны в хранилище: нужно ${c.cost}, есть ${Math.floor(s.store.mana)}`);
        if (k.spell !== 'tide' && (!k.at || k.at.x < 0 || k.at.z < 0 || k.at.x >= level.size || k.at.z >= level.size))
          return no('Выберите место в долине');
        return YES;
      }
    }
  }
  function price(k: Command): number {
    const t = 'tower' in k && k.tower !== null ? post(k.tower) : undefined;
    switch (k.do) {
      case 'build':
        return N.buildCost(k.kind, s.towers.length);
      case 'relay':
        return N.relayCost(s.relays.length);
      case 'upgrade':
        return t && 'kind' in t && !gifted(t, k.path) ? N.upgradeCost(t.kind, t.level) : 0;
      case 'sell':
        return t ? Math.round(t.spent * N.SELL_BACK * (0.3 + (0.7 * t.hp) / t.maxHp)) : 0;
      case 'repair':
        return t ? Math.ceil((1 - t.hp / t.maxHp) * t.spent * 0.35) : 0;
      case 'source':
        return N.sourceCost(s.source.level);
      case 'crystal':
        return N.crystalCost(s.crystals.length);
      case 'rise':
        return N.ROAM.price;
      default:
        return 0;
    }
  }
  function act(k: Command): Result {
    const r = can(k);
    if (!r.ok) return r;
    const cost = price(k);
    switch (k.do) {
      case 'build': {
        const id = s.nextId++,
          max = N.maxMana(k.kind, 1),
          cell = { x: k.cell.x, z: k.cell.z },
          hill = level.layers.build[cell.z * level.size + cell.x] === 2,
          hp = N.maxHp(1, hill);
        s.points -= cost;
        s.towers.push({
          id,
          kind: k.kind,
          cell,
          hill,
          level: 1,
          hp,
          maxHp: hp,
          mana: max / 2,
          maxMana: max,
          reload: 0.4,
          boost: 0,
          hungry: false,
          spent: cost,
          kills: 0,
          target: null,
          heat: 0,
          ...plainTower(),
          since: Math.max(1, s.wave + +(s.phase === 'calm')),
        });
        s.stats.built++;
        pend.push({ e: 'built', tower: id, kind: k.kind });
        b.rebuild();
        const free = s.crystals.find(c => c.tower === null);
        if (free && b.sight.route(cell)) aim(free.id, id, true, pend);
        return { ok: true, id };
      }
      case 'relay': {
        const id = s.nextId++,
          cell = { x: k.cell.x, z: k.cell.z };
        s.points -= cost;
        s.relays.push({
          id,
          cell,
          hill: b.sight.crest(cell) || level.layers.build[cell.z * level.size + cell.x] === 2,
          crest: b.sight.crest(cell),
          hp: b.sight.crest(cell) ? N.CREST.hp : N.RELAY.hp,
          maxHp: b.sight.crest(cell) ? N.CREST.hp : N.RELAY.hp,
          spent: cost,
          feeds: [],
        });
        s.stats.relays++;
        pend.push({ e: 'built', tower: id, kind: 'relay' });
        b.rebuild();
        release(pend);
        return { ok: true, id };
      }
      case 'sell': {
        const t = post(k.tower)!;
        s.points += cost;
        if ('kind' in t) b.bury(t, 'sold');
        s.towers = s.towers.filter(q => q !== t);
        s.relays = s.relays.filter(q => q !== t);
        pend.push({ e: 'gone', tower: t.id, cell: t.cell, kind: 'kind' in t ? t.kind : 'relay', why: 'sold', points: cost });
        b.rebuild();
        release(pend);
        return YES;
      }
      case 'upgrade': {
        const t = find(k.tower)!,
          share = t.hp / t.maxHp;
        s.points -= cost;
        t.spent += cost;
        if (!gifted(t, k.path)) t.level++;
        if (t.level > 2 && !t.path) t.path = k.path ?? null;
        t.maxHp = N.maxHp(t.level, t.hill);
        t.hp = share * t.maxHp;
        const max = N.maxMana(t.kind, t.level, t.path);
        t.mana = Math.max(0, Math.min(max, t.mana + max - t.maxMana));
        t.maxMana = max;
        pend.push({ e: 'upgraded', tower: t.id, path: t.path });
        return YES;
      }
      case 'repair': {
        const t = post(k.tower)!;
        s.points -= cost;
        t.hp = t.maxHp;
        pend.push({ e: 'repaired', tower: t.id });
        return YES;
      }
      case 'aim':
        s.stats.aims++;
        aim(k.crystal, k.tower, false, pend);
        return YES;
      case 'source':
        s.points -= cost;
        s.source.level++;
        s.source.rate = N.sourceRate(s.source.level) * level.mission.source;
        s.store.max = N.storeMax(s.source.level);
        pend.push({ e: 'source' });
        return YES;
      case 'crystal': {
        const id = s.crystals.length;
        s.points -= cost;
        s.crystals.push({ id, tower: null, via: [], turning: 0, flow: 0 });
        pend.push({ e: 'crystal', crystal: id });
        const t = hungriest();
        if (t) aim(id, t.id, true, pend);
        return { ok: true, id };
      }
      case 'cast':
        cast(b, k.spell, k.at, pend);
        return YES;
      case 'rise':
        s.points -= cost;
        b.rise(pend);
        // объявленная волна собрана против стоящего замка: её состав не меняем, перестройка начнётся со следующей
        release(pend);
        return YES;
      case 'fly': {
        const r = s.roam!,
          to = k.to && b.fly!.berth(k.to);
        r.to = to;
        if (to) {
          r.moves++;
          pend.push({ e: 'fly', to: { ...to } });
        }
        return YES;
      }
      case 'wave':
        wave(pend);
        return YES;
    }
  }
  function step() {
    ev = pend;
    pend = [];
    if (s.phase === 'over') return ev;
    s.tick++;
    s.time += STEP;
    const rep = s.stats.reports.at(-1);
    if (s.phase === 'calm' && s.calm !== null && (s.calm -= STEP) <= 0) {
      s.calm = 0;
      wave(ev);
    } else if (s.phase === 'wave' && rep) rep.seconds += STEP;
    let out = 0;
    while (out < s.queue.length && s.queue[out].at <= s.time && s.enemies.length < N.MAX_FOES) {
      const q = s.queue[out++];
      b.spawn(q.kind, q.gate, q.power, ev);
    }
    if (out) s.queue.splice(0, out);
    if (b.fly?.step(ev)) {
      b.rebuild();
      release(ev);
    }
    b.mana();
    b.towers(ev);
    b.fires(ev);
    if (b.foes(ev)) release(ev);
    if (s.castle.hp <= 0) {
      s.castle.hp = 0;
      if (rep) rep.hp = 0;
      s.phase = 'over';
      ev.push({ e: 'fall' });
    } else if (s.phase === 'wave' && !s.queue.length && !s.enemies.length) {
      const r = s.stats.reports.at(-1)!,
        gain = N.wavePoints(s.wave);
      s.points += gain;
      s.score += gain;
      r.points += gain;
      r.hp = s.castle.hp;
      s.phase = 'calm';
      s.calm = N.CALM;
      for (const t of s.towers) t.hungry = false;
      s.next = planWave(s, level);
      ev.push({ e: 'calm', report: { ...r } });
    }
    return ev;
  }
  return {
    level,
    map,
    state: s,
    beam: N.BEAM,
    step,
    act,
    can,
    price,
    drain() {
      const p = pend;
      pend = [];
      return p;
    },
    info: (kind, lv = 1, h = 0, path = null) => N.info(level, kind, lv, h, s.towers.length, path, b.air),
    power: kind => b.air.power[kind],
    bosses: n => bossesOf(level, n),
    sourceRate: lv => N.sourceRate(lv) * level.mission.source,
    berth: at => (b.up ? b.fly!.berth(at) : null),
    learnt: n => learnt(s, level, n),
    route: cell => b.sight.route(cell),
    shadow: () => b.sight.shadow(),
    relayAt: cell => ({ feeds: b.sight.feeds(cell, s.towers), lights: b.sight.lights(cell), crest: b.sight.crest(cell) }),
    relay: N.RELAY,
    crest: N.CREST,
    spell: N.spell,
    settle: (kind, at) => settle(b, kind, at),
    snapshot: () => structuredClone(s),
  };
}

/** Толпа для проб и снимков: n врагов вокруг замка, волна считается идущей. */
export function crowd(s: State, level: Level, n: number, r0 = 6, r1 = 17, kinds: readonly EnemyKind[] = ['infantry', 'pack', 'armor']) {
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996,
      r = r0 + ((i * 0.618) % 1) * (r1 - r0),
      kind = kinds[i % kinds.length],
      hp = N.FOE[kind].hp,
      x = level.castle.x + 0.5 + Math.cos(a) * r,
      z = level.castle.z + 0.5 + Math.sin(a) * r,
      e: Enemy = {
        id: s.nextId++,
        kind,
        ...plainFoe(),
        layer: N.FOE[kind].layer,
        x,
        z,
        dir: Math.atan2(-Math.cos(a), -Math.sin(a)),
        hp,
        maxHp: hp,
        power: 1,
        chill: 0,
        burn: 0,
        act: 'walk',
        prey: null,
        reload: 0,
      };
    if (!level.layers.height[Math.floor(z) * level.size + Math.floor(x)]) s.enemies.push(e);
  }
  s.phase = 'wave';
  s.calm = null;
  if (!s.wave) s.wave = 1;
  if (!s.stats.reports.length) s.stats.reports.push({ n: s.wave, kills: 0, points: 0, castleLost: 0, towersLost: 0, early: 0, seconds: 0, hp: s.castle.hp });
}
