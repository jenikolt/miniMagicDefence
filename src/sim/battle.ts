// Ход боя: мана, башни, пожары, враги. Всё меняет только State; порядок обхода постоянный, поэтому партия повторяется точно.
import * as N from './numbers';
import { Field } from './field';
import { Sight } from './sight';
import { wade } from './roads';
import { Burrow } from './burrow';
import { cool, shoot } from './shots';
import { aimSiege, atWall, dig, fly, leech, lob, sink, ward } from './minds';
import { spells } from './spells';
import { plainFoe } from './migrate';
import { balk, isBoss, trick } from './bosses';
import { climateOf } from './waves';
import { Flight, learnt, spears } from './roam';
import {
  STEP,
  type Enemy,
  type Fire,
  type Level,
  type Relay,
  type EnemyKind,
  type SimEvent,
  type SpellKind,
  type State,
  type Tower,
  type TowerKind,
  type ComboKind,
  type Deed,
} from './schema';

/** Сколько врагов сразу бьют одну башню: остальные проходят мимо. */
const MOB = 6;

export class Battle {
  field: Field;
  /** Только в кочующем режиме. */
  readonly fly: Flight | null;
  /** Середина замка. */
  readonly mid: { x: number; z: number };
  readonly sight: Sight;
  readonly burrow: Burrow;
  private head: Int16Array;
  private link = new Int16Array(1024);
  private mob = new Map<number, number>();
  private byId = new Map<number, Tower>();
  /** Всё, что можно сломать: башни и ретрансляторы. */
  readonly posts = new Map<number, Tower | Relay>();
  private feed: number[] = [];
  private effs: number[] = [];
  /** Раздача призмы: места башен в State.towers, ближние первыми. */
  private hand = new Map<number, number[]>();
  readonly air: N.Climate;
  /** Сколько маны в секунду пожиратели тянут из каждого луча. */
  private sip = new Float64Array(16);
  constructor(
    readonly level: Level,
    readonly s: State,
  ) {
    this.field = new Field(level);
    this.sight = new Sight(level);
    this.burrow = new Burrow(level);
    this.air = climateOf(level, s);
    this.head = new Int16Array(level.size * level.size);
    this.mid = s.roam ?? { x: level.castle.x + 0.5, z: level.castle.z + 0.5 };
    this.fly = s.roam ? new Flight(this, s.roam) : null;
    if (this.up) {
      this.burrow.free();
      this.fly!.thaw();
    }
    this.rebuild();
  }
  rebuild() {
    const { towers, relays } = this.s;
    this.field.build([...towers, ...relays], true, !this.up);
    if (this.up) this.fly!.chase();
    this.sight.build(relays);
    this.byId.clear();
    this.posts.clear();
    for (const t of towers) {
      this.byId.set(t.id, t);
      this.posts.set(t.id, t);
    }
    this.hand.clear();
    for (const r of relays) {
      this.posts.set(r.id, r);
      this.hand.set(
        r.id,
        this.sight.feeds(r.cell, towers).map(id => towers.findIndex(t => t.id === id)),
      );
    }
  }
  /** Замок в воздухе. */
  get up() {
    return this.fly !== null && this.fly.up;
  }
  /** Замок оторвался: двор под ним теперь проходим. */
  rise(ev: SimEvent[]) {
    this.fly!.rise(ev);
    this.field = new Field(this.level);
    this.burrow.free();
    this.rebuild();
  }
  tower(id: number) {
    return this.byId.get(id);
  }
  heightAt(t: Tower) {
    return this.level.layers.height[t.cell.z * this.level.size + t.cell.x];
  }
  range(t: Tower) {
    return N.reach(t.kind, t.level, N.lift(this.level, this.heightAt(t)), t.path);
  }
  /** Башни не стало: её дела остаются в летописи. Помним сорок самых славных. */
  bury(t: Tower, end: Deed['end']) {
    const { id, kind, path, level, cell, since, kills, dealt, aided, bosses } = t,
      list = this.s.stats.fallen;
    list.push({ id, kind, path, level, cell, since, until: this.s.wave, kills, dealt, aided, bosses, end });
    if (list.length > 40) list.splice(list.reduce((m, q, i) => (q.dealt + q.aided * 20 < list[m].dealt + list[m].aided * 20 ? i : m), 0), 1);
  }
  /** Сочетание стихий сработало. */
  combo(kind: ComboKind, at: { x: number; z: number }, r: number, hits: number[], ev: SimEvent[]) {
    const n = this.s.stats.combos;
    ev.push({ e: 'combo', kind, at, r, hits, first: !n[kind]++ });
  }

  // ——— мана
  mana() {
    const { s, feed, effs, sip } = this,
      { towers, crystals, store } = s,
      // в полёте источник держит сам замок: лучам достаётся меньше
      tide = (s.tide > 0 ? N.TIDE.k : 1) * (this.fly?.moving ? N.ROAM.beam : 1),
      beam = N.BEAM * tide;
    sip.fill(0);
    for (const e of s.enemies) if (e.beam !== null && e.prey === 'beam') sip[e.beam] = Math.min(beam, sip[e.beam] + N.LEECH.drink);
    // доля маны, дошедшая через ретрансляторы
    const keep = (hops: number) => Math.pow(1 - N.RELAY.loss, hops),
      // раздача ретрансляторов: сколько достанется каждой башне и сколько на это уйдёт у источника
      extra = new Float64Array(towers.length),
      // сколько маны в секунду башне обещает темя: вместе с лучом замка это уже второй луч
      peak = new Float64Array(towers.length);
    let want = 0;
    for (const r of s.relays) {
      let power = 0,
        eff = 1,
        rays = 0;
      // темя утёса: своя мана, источник её не тратит
      const gift = r.crest ? N.CREST.gift * STEP : 0;
      power += gift;
      for (const c of crystals)
        if (c.tower === r.id && c.turning <= 0) {
          eff = keep(c.via.length + 1);
          power += (beam - sip[c.id]) * N.RELAY.draw * STEP * eff;
          rays++;
        }
      const idx = rays || gift ? this.hand.get(r.id)! : [],
        room = idx.map(i => Math.min(power, Math.max(0, towers[i].maxMana - towers[i].mana - extra[i]))),
        all = room.reduce((a, b) => a + b, 0),
        k = all > power ? power / all : 1,
        flow = (gift || s.source.rate * STEP + store.mana > 0 ? 1 : 0) * k;
      r.feeds = idx.map((i, j) => {
        const tower = towers[i].id,
          was = r.feeds.find(f => f.tower === tower)?.flow ?? 0;
        return { tower, flow: was + ((room[j] * flow) / STEP - was) * 0.2 };
      });
      idx.forEach((i, j) => {
        extra[i] += room[j] * k;
        if (gift) peak[i] += N.CREST.gift / idx.length;
      });
      const spent = Math.max(0, (Math.min(all, power) || 0) - gift) / eff;
      want += spent;
      for (const c of crystals) if (c.tower === r.id) c.flow += ((c.turning > 0 || !rays ? 0 : spent / rays / STEP) - c.flow) * 0.2;
    }
    const passed = want;
    // 1. сколько каждая башня готова принять
    feed.length = effs.length = 0;
    for (const t of towers) {
      let beams = 0,
        eff = 1;
      for (const c of crystals)
        if (c.tower === t.id && c.turning <= 0) {
          beams += 1 - sip[c.id] / beam;
          eff = keep(c.via.length);
        }
      feed.push(beams);
      effs.push(eff);
      want += Math.min(beams * beam * STEP * eff, Math.max(0, t.maxMana - t.mana - extra[effs.length - 1])) / eff;
    }
    for (const c of crystals) if (c.turning > 0) c.turning = Math.max(0, c.turning - STEP);
    // выпитое пожирателями источник тоже отдаёт
    let drunk = 0;
    for (const c of crystals) if (c.tower !== null && c.turning <= 0) drunk += sip[c.id] * STEP;
    want += drunk;
    // 2. источник, потом хранилище, потом все слабеют поровну
    let left = s.source.rate * STEP * tide;
    const have = left + store.mana,
      k = want > have ? have / want : 1;
    left -= (passed + drunk) * k;
    for (let i = 0; i < towers.length; i++) {
      const t = towers[i],
        beams = feed[i],
        eff = effs[i],
        give = Math.min(beams * beam * STEP * eff, Math.max(0, t.maxMana - t.mana - extra[i])) * k;
      t.mana = Math.min(t.maxMana, t.mana + give + extra[i] * k);
      left -= give / eff;
      s.stats.manaSpent += give + extra[i] * k;
      // второй луч: всё, что сверх обычного расхода, — в силу
      const goal =
        beams * tide > 1 || (beams && peak[i])
          ? Math.min(1, Math.max(0, ((beams * beam * eff * k + peak[i]) / N.drain(t.kind, t.level, t.path) - 1) / N.BOOST.need))
          : 0;
      t.boost += Math.max(-1.5 * STEP, Math.min(1.5 * STEP, goal - t.boost));
      const each = beams ? give / eff / beams / STEP : 0;
      for (const c of crystals) if (c.tower === t.id) c.flow += ((c.turning > 0 ? 0 : each) - c.flow) * 0.2;
    }
    for (const c of crystals) if (c.tower === null) c.flow *= 0.8;
    // прилив идёт только в лучи: копить его нельзя
    if (left > 0 && tide > 1) left = Math.max(0, left - s.source.rate * STEP * (tide - 1));
    // 3. в затишье источник понемногу наполняет и башни без лучей
    if (s.phase === 'calm' && left > 0)
      for (const t of towers) {
        const give = Math.max(
          0,
          Math.min(left, t.maxMana * N.CALM_FILL.part - t.mana, ((t.maxMana * N.CALM_FILL.part) / N.CALM_FILL.time) * STEP),
        );
        t.mana += give;
        left -= give;
      }
    // 4. остаток в хранилище, через край — в стены
    store.mana += left;
    if (store.mana > store.max) {
      if (s.castle.hp > 0) s.castle.hp = Math.min(s.castle.maxHp, s.castle.hp + (store.mana - store.max) * N.MEND);
      store.mana = store.max;
    }
    if (store.mana < 0) store.mana = 0;
  }

  // ——— башни
  towers(ev: SimEvent[]) {
    const { s, field } = this,
      { enemies } = s,
      { x: cx, z: cz } = this.mid;
    for (const t of s.towers) {
      if (t.numb > 0) {
        t.numb = Math.max(0, t.numb - STEP);
        cool(t);
        continue;
      }
      t.reload = Math.max(0, t.reload - STEP * (1 + N.BOOST.rate * t.boost));
      if (t.reload > 0) continue;
      // цель — кто ближе к замку; Стужа сначала тех, кто ещё не замёрз
      const r = this.range(t),
        r2 = r * r,
        x = t.cell.x + 0.5,
        z = t.cell.z + 0.5;
      const can = N.REACHES[t.kind];
      let best: Enemy | null = null,
        low = Infinity;
      for (const e of enemies) {
        if (e.hp <= 0 || !can.includes(e.layer)) continue;
        const dx = e.x - x,
          dz = e.z - z;
        if (dx * dx + dz * dz > r2) continue;
        const i = field.cell(e.x, e.z);
        let d = i < 0 || !isFinite(field.dist[i]) ? 4 * Math.hypot(e.x - cx, e.z - cz) : field.dist[i];
        if (t.kind === 'frost') d += e.chill * 200;
        // Вихрь ждёт летунов, Глубина — тех, кто под землёй, Луч не бросает начатого
        else if (t.kind === 'gale' && e.layer !== 'air') d += 500;
        else if (t.kind === 'depth' && e.layer !== 'under') d += 500;
        // Игла выбирает самого крепкого, обычный Луч и Веер — кто ближе к замку, с поправкой на здоровье
        else if (t.kind === 'ray') d = e.id === t.target ? -Infinity : t.path === 'b' ? -e.hp : d - e.hp * 0.2;
        if (d < low) {
          low = d;
          best = e;
        }
      }
      if (!best) {
        t.hungry = false;
        cool(t);
        continue;
      }
      const cost = N.shotCost(t);
      if (t.mana < cost) {
        t.hungry = true;
        continue;
      }
      t.hungry = false;
      t.mana -= cost;
      t.reload = 1 / (N.KIND[t.kind].rate * N.wayOf(t.kind, t.path).rate);
      shoot(this, t, best, ev);
    }
  }
  hurt(e: Enemy, amount: number, t: Tower | undefined, by: TowerKind | SpellKind | 'ice', ev: SimEvent[]) {
    if (e.hp <= 0) return;
    if (e.ward > 0) {
      const took = Math.min(e.ward, amount);
      e.ward -= took;
      amount -= took;
      ev.push({ e: 'ward', enemy: e.id, broken: e.ward <= 0 });
      if (amount <= 0) return;
    }
    if (t) t.dealt += Math.min(amount, e.hp);
    e.hp -= amount;
    ev.push({ e: 'hurt', enemy: e.id, by, amount });
    if (e.hp > 0) return;
    const { s } = this,
      points = e.born ? 0 : t || by !== 'spark' ? Math.round(N.FOE[e.kind].points * Math.pow(e.power, N.BOUNTY.grow) * (by === 'ice' ? N.ICE.points : 1)) : 0, // за погибших о стену не платят
      rep = s.stats.reports.at(-1);
    s.points += points;
    s.score += points;
    s.stats.kills[e.kind]++;
    if (t) t.kills++;
    const tale = isBoss(e.kind) ? s.stats.bosses.find(q => q.id === e.id) : undefined;
    if (tale) {
      tale.by = t || by !== 'spark' ? by : 'wall';
      tale.tower = t?.id ?? null;
      if (t) t.bosses++;
    }
    if (rep) {
      rep.kills++;
      rep.points += points;
    }
    ev.push({ e: 'death', enemy: e.id, kind: e.kind, x: e.x, z: e.z, dir: e.dir, power: e.power, by, points, layer: e.layer });
  }

  // ——— пожары: урон каждому раз в пять шагов
  fires(ev: SimEvent[]) {
    const { s } = this,
      { fires } = s;
    let n = 0;
    for (const f of fires) if ((f.left -= STEP) > 0) fires[n++] = f;
    fires.length = n;
    if (!n) return;
    for (const e of s.enemies) {
      if ((e.id + s.tick) % 5 || e.hp <= 0 || e.layer !== 'ground') continue;
      let top: Fire | null = null,
        sum = 0;
      for (const f of fires) {
        const dx = e.x - f.x,
          dz = e.z - f.z;
        if (dx * dx + dz * dz > f.r * f.r) continue;
        sum += f.dps;
        if (!top || f.dps > top.dps) top = f;
      }
      if (!top) continue;
      e.burn = 0.5;
      this.hurt(e, (top.dps + (sum - top.dps) * N.FIRE.rest) * this.soak(e, N.FOE[e.kind].flame) * STEP * 5, this.byId.get(top.tower), 'flame', ev);
    }
  }

  // ——— враги
  /** Какая доля урона проходит: в расколотые латы — почти вся. */
  soak(e: Enemy, k: number) {
    return e.crack > 0 ? Math.max(k, N.COMBO.crack.armor) : k;
  }
  /** Болото и брод замедляют. */
  wade(e: Enemy) {
    return wade(this.level.layers.ground[this.field.cell(e.x, e.z)]);
  }
  wet(x: number, z: number) {
    return this.level.layers.ground[this.field.cell(x, z)] > 2;
  }
  speed(e: Enemy) {
    return (
      N.FOE[e.kind].speed * (e.chill > 0 ? N.FROST.slow : e.rage > 0 ? N.RAGE.speed : 1) * (e.layer === 'ground' ? this.wade(e) : 1) * (0.94 + 0.12 * N.own(e.id * 7))
    );
  }
  spawn(kind: Enemy['kind'], gate: number, power: number, ev: SimEvent[]) {
    const { s, level } = this,
      { cell, side } = level.gates[gate],
      f = N.FOE[kind],
      along = (N.roll(s) - 0.5) * 3.6,
      flat = side === 'n' || side === 's',
      x = cell.x + 0.5 + (flat ? along : 0),
      z = cell.z + 0.5 + (flat ? 0 : along),
      ok = f.layer === 'air' || this.field.stand(x, z),
      hp = f.hp * power,
      e: Enemy = {
        id: s.nextId++,
        kind,
        ...plainFoe(),
        spear: !!this.fly && spears(kind, s.nextId - 1, learnt(s, level, s.wave)),
        from: side,
        layer: f.layer,
        x: ok ? x : cell.x + 0.5,
        z: ok ? z : cell.z + 0.5,
        dir: Math.atan2(level.castle.x - cell.x, level.castle.z - cell.z),
        hp,
        maxHp: hp,
        power,
        chill: 0,
        burn: 0,
        act: 'walk',
        prey: null,
        reload: 0,
      };
    if (isBoss(kind)) {
      e.trick = N.TRICK[kind].first;
      s.stats.bosses.push({ id: e.id, kind, wave: s.wave, by: null, tower: null, broke: 0, harm: 0, tricks: 0 });
    }
    s.enemies.push(e);
    ev.push({ e: 'spawn', enemy: e.id, gate });
  }
  foes(ev: SimEvent[]) {
    const { s, field, head, mob, level, up } = this,
      { enemies } = s,
      S = level.size,
      { x: cx, z: cz } = this.mid;
    if (this.link.length < enemies.length) this.link = new Int16Array(enemies.length * 2);
    const link = this.link;
    head.fill(-1);
    mob.clear();
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i],
        c = field.cell(e.x, e.z);
      if (typeof e.prey === 'number') mob.set(e.prey, (mob.get(e.prey) ?? 0) + 1);
      // толкаются только те, кто идёт по земле
      if (c < 0 || e.layer !== 'ground') {
        link[i] = -1;
        continue;
      }
      link[i] = head[c];
      head[c] = i;
    }
    this.broke = spells(this, ev);
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.hp <= 0) continue;
      const f = N.FOE[e.kind];
      if (e.chill > 0) e.chill = Math.max(0, e.chill - STEP);
      if (e.burn > 0) e.burn = Math.max(0, e.burn - STEP);
      if (e.wind > 0) e.wind = Math.max(0, e.wind - STEP);
      if (e.rage > 0) e.rage = e.chill > 0 ? 0 : Math.max(0, e.rage - STEP);
      if (e.crack > 0) e.crack = Math.max(0, e.crack - STEP);
      if (e.down > 0) {
        // лежит оглушённый; летун потом поднимется. Сбитый вожак теряет замах
        e.act = 'walk';
        if (e.omen > 0) balk(e, ev);
        if ((e.down = Math.max(0, e.down - STEP)) === 0 && f.layer === 'air' && e.layer === 'ground') {
          e.layer = 'air';
          ev.push({ e: 'takeoff', enemy: e.id });
        }
        continue;
      }
      if (e.kind === 'shaman') ward(this, e, ev);
      if (isBoss(e.kind)) {
        if (trick(this, e, ev)) {
          e.act = 'cast';
          if (e.mark) this.turn(e, e.mark.x - e.x, e.mark.z - e.z);
          continue;
        }
        if (e.act === 'cast') e.act = 'walk';
      }
      if (e.layer === 'air') {
        fly(this, e, ev);
        continue;
      }
      if (e.layer === 'under') {
        dig(this, e, ev);
        continue;
      }
      const c = field.cell(e.x, e.z);
      if (typeof e.prey === 'number' && !this.posts.has(e.prey)) e.prey = null;
      // кого бить: стену, башню на дороге, башню рядом (стая мимо не задерживается)
      if (e.kind === 'siege') aimSiege(this, e);
      else if (up) this.fly!.mark(e);
      else if (atWall(this, e)) e.prey = 'castle';
      else if (e.prey === 'castle') e.prey = null;
      if (f.layer === 'under' && sink(this, e, ev)) continue;
      if (e.kind === 'leech' && e.prey !== 'castle' && typeof e.prey !== 'number' && leech(this, e, ev)) continue;
      if (e.prey === null && c >= 0) {
        const way = field.next[c] >= 0 ? field.tower[field.next[c]] : 0,
          side = e.kind === 'pack' || !this.air.alert ? 0 : field.near[c],
          id = way || (side && e.kind !== 'siege' && (mob.get(side) ?? 0) < MOB ? side : 0);
        if (id) {
          e.prey = id;
          mob.set(id, (mob.get(id) ?? 0) + 1);
        }
      }
      if (e.prey !== null) {
        this.strike(e, ev);
      } else {
        e.act = 'walk';
        const to = c >= 0 ? field.aim[c] : -1;
        let dx = cx - e.x,
          dz = cz - e.z;
        if (to < 0 && up) {
          const q = this.fly!.spot(e);
          dx = q.x - e.x;
          dz = q.z - e.z;
          // дошёл: топчется на своём месте
          if (Math.abs(dx) + Math.abs(dz) < 0.3) dx = dz = 0;
        }
        if (to >= 0) {
          dx = (to % S) + 0.15 + 0.7 * N.own(e.id) - e.x;
          dz = ((to / S) | 0) + 0.15 + 0.7 * N.own(e.id * 3) - e.z;
        }
        const l = Math.hypot(dx, dz) || 1,
          v = (this.speed(e) * STEP) / l;
        if (dx || dz) this.turn(e, dx, dz);
        this.move(e, dx * v, dz * v);
      }
      if (((e.id + s.tick) & 1) === 0 && c >= 0) this.spread(e, i, head, link, f.size);
    }
    const broke = this.broke;
    if (broke) {
      for (const p of [...s.towers, ...s.relays]) {
        if (this.posts.has(p.id)) continue;
        const points = Math.round(p.spent * (p.hill ? N.WRECK.back : N.WRECK.field));
        s.points += points;
        if ('kind' in p) this.bury(p, 'broken');
        ev.push({ e: 'gone', tower: p.id, cell: p.cell, kind: 'kind' in p ? p.kind : 'relay', why: 'broken', points });
      }
      s.towers = s.towers.filter(t => this.posts.has(t.id));
      s.relays = s.relays.filter(r => this.posts.has(r.id));
      this.rebuild();
    }
    let n = 0;
    for (const e of enemies) if (e.hp > 0) enemies[n++] = e;
    enemies.length = n;
    return broke;
  }
  private broke = false;
  /** Стоит и бьёт того, кого выбрал (prey). */
  strike(e: Enemy, ev: SimEvent[]) {
    const { mid } = this,
      f = N.FOE[e.kind],
      spear = e.spear && e.prey === 'castle' && this.up,
      every = spear ? N.SPEAR.every : f.every,
      t = typeof e.prey === 'number' ? this.posts.get(e.prey)! : null;
    if (e.act === 'walk') {
      e.act = 'hit';
      e.reload = every * 0.5;
    }
    this.turn(e, (t ? t.cell.x + 0.5 : mid.x) - e.x, (t ? t.cell.z + 0.5 : mid.z) - e.z);
    e.reload -= STEP * (e.chill > 0 ? 0.6 : e.rage > 0 ? N.RAGE.hit : 1);
    if (e.reload > 0) return;
    e.reload += every;
    const amount = (spear ? N.SPEAR.hit : f.hit) * (t ? Math.pow(e.power, 0.9) : Math.sqrt(e.power) * N.WALL.k);
    if (e.kind === 'siege' || spear) lob(this, e, amount, ev);
    else if (this.land(e.id, e.kind, e.prey as number | 'castle', amount, e.x, e.z, ev)) this.broke = true;
    // замок огрызается на каждого, кто бьёт стену, хоть издали: осада не бывает вечной
    if (!t && this.s.castle.hp > 0) this.hurt(e, N.WALL_BITE * every, undefined, 'spark', ev);
  }
  /** Удар дошёл до постройки или стены, если его не принял купол. true — постройка сломана. */
  land(enemy: number, kind: EnemyKind, prey: number | 'castle', amount: number, x: number, z: number, ev: SimEvent[]) {
    const { s } = this,
      rep = s.stats.reports.at(-1),
      t = prey === 'castle' ? null : this.posts.get(prey),
      { x: cx, z: cz } = this.mid;
    if (prey !== 'castle' && !t) return false;
    const px = t ? t.cell.x + 0.5 : x,
      pz = t ? t.cell.z + 0.5 : z,
      dome = s.domes.find(d => Math.hypot(d.x - px, d.z - pz) <= d.r);
    if (dome) {
      ev.push({ e: 'blocked', dome: dome.id, x: px, z: pz });
      return false;
    }
    ev.push({ e: 'strike', enemy, prey, amount });
    if (t) {
      t.hp -= amount;
      if (t.hp > 0) return false;
      s.stats.lost++;
      s.stats.broke[kind]++;
      const tale = isBoss(kind) && s.stats.bosses.find(q => q.id === enemy);
      if (tale) tale.broke++;
      if (rep) rep.towersLost++;
      this.byId.delete(t.id);
      this.posts.delete(t.id);
      return true;
    }
    if (this.fly && (amount = this.fly.guard(amount, ev)) <= 0) return false;
    const lost = Math.min(amount, s.castle.hp),
      dx = cx - x,
      dz = cz - z;
    s.castle.hp -= lost;
    if (rep) rep.castleLost += lost;
    s.stats.harm[kind] += lost;
    const tale = isBoss(kind) && s.stats.bosses.find(q => q.id === enemy);
    if (tale) tale.harm += lost;
    s.stats.last.harm[kind] += lost;
    const side = Math.abs(dx) > Math.abs(dz) ? (dx < 0 ? 'e' : 'w') : dz < 0 ? 's' : 'n';
    s.stats.breach[side] += lost;
    s.stats.last.breach[side] += lost;
    const from = s.enemies.find(q => q.id === enemy)?.from;
    if (from) (s.stats.last.came[kind] ??= { n: 0, e: 0, s: 0, w: 0 })[from] += lost;
    return false;
  }
  /** Сдвинуть до ближайшей преграды: через воду, обрыв и башню по земле не перебросить. Летуна — всегда. */
  shove(e: Enemy, dx: number, dz: number) {
    const S = this.level.size - 1;
    if (e.layer === 'air') {
      e.x = Math.max(1, Math.min(S, e.x + dx));
      e.z = Math.max(1, Math.min(S, e.z + dz));
      return;
    }
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.3));
    let k = 0;
    while (k < n && this.field.stand(e.x + dx / n, e.z + dz / n)) {
      e.x += dx / n;
      e.z += dz / n;
      k++;
    }
    if (k && e.prey !== null) e.prey = e.beam = null;
  }
  turn(e: Enemy, dx: number, dz: number) {
    let d = Math.atan2(dx, dz) - e.dir;
    if (d > Math.PI) d -= Math.PI * 2;
    else if (d < -Math.PI) d += Math.PI * 2;
    e.dir += d * 0.25;
    if (e.dir > Math.PI) e.dir -= Math.PI * 2;
    else if (e.dir < -Math.PI) e.dir += Math.PI * 2;
  }
  private move(e: Enemy, dx: number, dz: number) {
    const { field } = this;
    if (field.stand(e.x + dx, e.z + dz)) {
      e.x += dx;
      e.z += dz;
    } else if (Math.abs(dx) > 1e-4 && field.stand(e.x + dx, e.z)) e.x += dx;
    else if (Math.abs(dz) > 1e-4 && field.stand(e.x, e.z + dz)) e.z += dz;
    else {
      // упёрся в угол: к середине своей клетки, оттуда путь открыт
      const l = Math.hypot(dx, dz),
        ax = (e.x | 0) + 0.5 - e.x,
        az = (e.z | 0) + 0.5 - e.z,
        k = Math.min(1, l / (Math.hypot(ax, az) || 1));
      e.x += ax * k;
      e.z += az * k;
    }
  }
  /** Соседи слегка расталкиваются: смотрим не больше восьми в четырёх ближних клетках. */
  private spread(e: Enemy, me: number, head: Int16Array, link: Int16Array, size: number) {
    const S = this.level.size,
      { enemies } = this.s,
      x0 = (e.x - 0.5) | 0,
      z0 = (e.z - 0.5) | 0;
    let px = 0,
      pz = 0,
      n = 0;
    for (let z = z0; z <= z0 + 1; z++)
      for (let x = x0; x <= x0 + 1; x++) {
        if (x < 0 || z < 0 || x >= S || z >= S) continue;
        for (let j = head[z * S + x]; j >= 0 && n < 8; j = link[j]) {
          if (j === me) continue;
          n++;
          const q = enemies[j],
            dx = e.x - q.x,
            dz = e.z - q.z,
            d = Math.hypot(dx, dz);
          if (d >= size) continue;
          const k = (size - d) / size;
          if (d < 1e-3) px += e.id < q.id ? k : -k;
          else {
            px += (dx / d) * k;
            pz += (dz / d) * k;
          }
        }
      }
    if (!px && !pz) return;
    const ring = this.up && e.prey === 'castle';
    if (ring) {
      // вокруг летящего замка тесноту разводят по кольцу: вбок, туда, где свободнее, а не к замку и от него
      const rx = e.x - this.mid.x,
        rz = e.z - this.mid.z,
        r = Math.hypot(rx, rz) || 1,
        side = (px * -rz + pz * rx) / r,
        turn = Math.abs(side) > 0.02 ? side : e.id & 1 ? 0.3 : -0.3;
      px = px * 0.4 + (-rz / r) * turn * 2;
      pz = pz * 0.4 + (rx / r) * turn * 2;
    }
    const l = Math.hypot(px, pz);
    if (l < 0.05) return;
    const v = Math.min(1, l) * (ring ? 0.045 : e.act === 'hit' ? 0.012 : 0.03),
      x = e.x + (px / l) * v,
      z = e.z + (pz / l) * v;
    if (this.field.stand(x, z)) {
      e.x = x;
      e.z = z;
    }
  }
}
