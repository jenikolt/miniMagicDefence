// Ход боя: мана, башни, пожары, враги. Всё меняет только State; порядок обхода постоянный, поэтому партия повторяется точно.
import * as N from './numbers';
import { Field } from './field';
import { Sight } from './sight';
import { wade } from './roads';
import {
  CASTLE,
  STEP,
  type Enemy,
  type Fire,
  type Level,
  type Relay,
  type SimEvent,
  type State,
  type Tower,
  type TowerKind,
} from './schema';

const WALL = CASTLE / 2;
/** Сколько врагов сразу бьют одну башню: остальные проходят мимо. */
const MOB = 6;

export class Battle {
  readonly field: Field;
  readonly sight: Sight;
  private head: Int16Array;
  private link = new Int16Array(1024);
  private mob = new Map<number, number>();
  private byId = new Map<number, Tower>();
  /** Всё, что можно сломать: башни и ретрансляторы. */
  private posts = new Map<number, Tower | Relay>();
  private feed: number[] = [];
  private effs: number[] = [];
  /** Раздача призмы: места башен в State.towers, ближние первыми. */
  private hand = new Map<number, number[]>();
  private readonly air: N.Climate;
  constructor(
    readonly level: Level,
    readonly s: State,
  ) {
    this.field = new Field(level);
    this.sight = new Sight(level);
    this.air = N.climate(level);
    this.head = new Int16Array(level.size * level.size);
    this.rebuild();
  }
  rebuild() {
    const { towers, relays } = this.s;
    this.field.build([...towers, ...relays]);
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
  tower(id: number) {
    return this.byId.get(id);
  }
  heightAt(t: Tower) {
    return this.level.layers.height[t.cell.z * this.level.size + t.cell.x];
  }
  range(t: Tower) {
    return N.reach(t.kind, t.level, this.air.high ? this.heightAt(t) : 0);
  }

  // ——— мана
  mana() {
    const { s, feed, effs } = this,
      { towers, crystals, store } = s;
    // доля маны, дошедшая через ретрансляторы
    const keep = (hops: number) => Math.pow(1 - N.RELAY.loss, hops),
      // раздача ретрансляторов: сколько достанется каждой башне и сколько на это уйдёт у источника
      extra = new Float64Array(towers.length);
    let want = 0;
    for (const r of s.relays) {
      let power = 0,
        eff = 1,
        rays = 0;
      for (const c of crystals)
        if (c.tower === r.id && c.turning <= 0) {
          eff = keep(c.via.length + 1);
          power += N.BEAM * N.RELAY.draw * STEP * eff;
          rays++;
        }
      const idx = rays ? this.hand.get(r.id)! : [],
        room = idx.map(i => Math.min(power, Math.max(0, towers[i].maxMana - towers[i].mana - extra[i]))),
        all = room.reduce((a, b) => a + b, 0),
        k = all > power ? power / all : 1,
        flow = (s.source.rate * STEP + store.mana > 0 ? 1 : 0) * k;
      r.feeds = idx.map((i, j) => {
        const tower = towers[i].id,
          was = r.feeds.find(f => f.tower === tower)?.flow ?? 0;
        return { tower, flow: was + ((room[j] * flow) / STEP - was) * 0.2 };
      });
      idx.forEach((i, j) => (extra[i] += room[j] * k));
      const spent = (Math.min(all, power) || 0) / eff;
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
          beams++;
          eff = keep(c.via.length);
        }
      feed.push(beams);
      effs.push(eff);
      want += Math.min(beams * N.BEAM * STEP * eff, Math.max(0, t.maxMana - t.mana - extra[effs.length - 1])) / eff;
    }
    for (const c of crystals) if (c.turning > 0) c.turning = Math.max(0, c.turning - STEP);
    // 2. источник, потом хранилище, потом все слабеют поровну
    let left = s.source.rate * STEP;
    const have = left + store.mana,
      k = want > have ? have / want : 1;
    left -= passed * k;
    for (let i = 0; i < towers.length; i++) {
      const t = towers[i],
        beams = feed[i],
        eff = effs[i],
        give = Math.min(beams * N.BEAM * STEP * eff, Math.max(0, t.maxMana - t.mana - extra[i])) * k;
      t.mana = Math.min(t.maxMana, t.mana + give + extra[i] * k);
      left -= give / eff;
      s.stats.manaSpent += give + extra[i] * k;
      // второй луч: всё, что сверх обычного расхода, — в силу
      const goal = beams > 1 ? Math.min(1, Math.max(0, ((beams * N.BEAM * eff * k) / N.drain(t.kind, t.level) - 1) / N.BOOST.need)) : 0;
      t.boost += Math.max(-1.5 * STEP, Math.min(1.5 * STEP, goal - t.boost));
      const each = beams ? give / eff / beams / STEP : 0;
      for (const c of crystals) if (c.tower === t.id) c.flow += ((c.turning > 0 ? 0 : each) - c.flow) * 0.2;
    }
    for (const c of crystals) if (c.tower === null) c.flow *= 0.8;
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
      { enemies } = s;
    for (const t of s.towers) {
      t.reload = Math.max(0, t.reload - STEP * (1 + N.BOOST.rate * t.boost));
      if (t.reload > 0) continue;
      // цель — кто ближе к замку; Стужа сначала тех, кто ещё не замёрз
      const r = this.range(t),
        r2 = r * r,
        x = t.cell.x + 0.5,
        z = t.cell.z + 0.5;
      let best: Enemy | null = null,
        low = Infinity;
      for (const e of enemies) {
        if (e.hp <= 0) continue;
        const dx = e.x - x,
          dz = e.z - z;
        if (dx * dx + dz * dz > r2) continue;
        const i = field.cell(e.x, e.z);
        let d = i < 0 ? 1e4 : field.dist[i];
        if (t.kind === 'frost') d += e.chill * 200;
        if (d < low) {
          low = d;
          best = e;
        }
      }
      if (!best) {
        t.hungry = false;
        continue;
      }
      const cost = N.shotCost(t);
      if (t.mana < cost) {
        t.hungry = true;
        continue;
      }
      t.hungry = false;
      t.mana -= cost;
      t.reload = 1 / N.KIND[t.kind].rate;
      this.shoot(t, best, ev);
    }
  }
  private shoot(t: Tower, target: Enemy, ev: SimEvent[]) {
    const { s } = this,
      dmg = N.KIND[t.kind].damage * (t.kind === 'frost' ? N.frostK(t.level) : N.damageK(t.level)) * (1 + N.BOOST.damage * t.boost),
      lv = Math.min(t.level, 3) - 1,
      hits: number[] = [],
      at = { x: target.x, z: target.z },
      shot: SimEvent = { e: 'shot', tower: t.id, kind: t.kind, level: t.level, boost: t.boost, hits, at, r: 0.4 };
    ev.push(shot);
    if (t.kind === 'spark') {
      let cur: Enemy | null = target,
        k = 1;
      for (let n = N.chain(t.level); n > 0 && cur; n--) {
        hits.push(cur.id);
        const f = N.FOE[cur.kind].spark;
        this.hurt(
          cur,
          dmg * k * this.air.spark * (this.wet(cur.x, cur.z) ? N.WET.spark : 1) * (f + (1 - f) * 0.6 * t.boost),
          t,
          'spark',
          ev,
        );
        k *= N.CHAIN_FADE;
        let best: Enemy | null = null,
          low = N.CHAIN_JUMP * N.CHAIN_JUMP;
        for (const e of s.enemies) {
          if (e.hp <= 0 || hits.includes(e.id)) continue;
          const d = (e.x - cur.x) ** 2 + (e.z - cur.z) ** 2;
          if (d < low) {
            low = d;
            best = e;
          }
        }
        cur = best;
      }
    } else if (t.kind === 'flame') {
      // огонь ложится чуть впереди идущего
      if (target.act === 'walk') {
        const lead = this.speed(target) * 0.7,
          x = at.x + Math.sin(target.dir) * lead,
          z = at.z + Math.cos(target.dir) * lead;
        if (this.field.stand(x, z)) {
          at.x = x;
          at.z = z;
        }
      }
      shot.r = N.FIRE.r + N.FIRE.rStep * lv;
      s.fires.push({
        id: s.nextId++,
        x: at.x,
        z: at.z,
        r: shot.r,
        left: N.FIRE.left * this.air.fire * (this.wet(at.x, at.z) ? N.WET.fire : 1),
        dps: dmg,
        tower: t.id,
      });
      for (const e of s.enemies) if (e.hp > 0 && (e.x - at.x) ** 2 + (e.z - at.z) ** 2 < shot.r * shot.r) hits.push(e.id);
    } else {
      shot.r = N.FROST.r + N.FROST.rStep * lv + 0.4 * t.boost;
      const chill = N.FROST.chill + N.FROST.chillStep * lv + 0.6 * t.boost;
      for (const e of s.enemies) {
        if (e.hp <= 0 || (e.x - at.x) ** 2 + (e.z - at.z) ** 2 > shot.r * shot.r) continue;
        hits.push(e.id);
        e.chill = Math.max(e.chill, chill * (this.wet(e.x, e.z) ? N.WET.chill : 1));
        this.hurt(e, dmg, t, 'frost', ev);
      }
    }
  }
  private hurt(e: Enemy, amount: number, t: Tower | undefined, by: TowerKind, ev: SimEvent[]) {
    if (e.hp <= 0) return;
    e.hp -= amount;
    ev.push({ e: 'hurt', enemy: e.id, by, amount });
    if (e.hp > 0) return;
    const { s } = this,
      points = t || by === 'flame' ? Math.round(N.FOE[e.kind].points * Math.sqrt(e.power)) : 0, // за погибших о стену не платят
      rep = s.stats.reports.at(-1);
    s.points += points;
    s.score += points;
    s.stats.kills[e.kind]++;
    if (t) t.kills++;
    if (rep) {
      rep.kills++;
      rep.points += points;
    }
    ev.push({ e: 'death', enemy: e.id, kind: e.kind, x: e.x, z: e.z, dir: e.dir, power: e.power, by, points });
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
      if ((e.id + s.tick) % 5 || e.hp <= 0) continue;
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
      this.hurt(e, (top.dps + (sum - top.dps) * N.FIRE.rest) * N.FOE[e.kind].flame * STEP * 5, this.byId.get(top.tower), 'flame', ev);
    }
  }

  // ——— враги
  /** Болото и брод замедляют. */
  private wade(e: Enemy) {
    return wade(this.level.layers.ground[this.field.cell(e.x, e.z)]);
  }
  private wet(x: number, z: number) {
    return this.level.layers.ground[this.field.cell(x, z)] > 2;
  }
  speed(e: Enemy) {
    return N.FOE[e.kind].speed * (e.chill > 0 ? N.FROST.slow : 1) * this.wade(e) * (0.94 + 0.12 * N.own(e.id * 7));
  }
  spawn(kind: Enemy['kind'], gate: number, power: number, ev: SimEvent[]) {
    const { s, level } = this,
      { cell, side } = level.gates[gate],
      f = N.FOE[kind],
      along = (N.roll(s) - 0.5) * 3.6,
      flat = side === 'n' || side === 's',
      x = cell.x + 0.5 + (flat ? along : 0),
      z = cell.z + 0.5 + (flat ? 0 : along),
      ok = this.field.stand(x, z),
      hp = f.hp * power,
      e: Enemy = {
        id: s.nextId++,
        kind,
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
    s.enemies.push(e);
    ev.push({ e: 'spawn', enemy: e.id, gate });
  }
  foes(ev: SimEvent[]) {
    const { s, field, head, mob, level } = this,
      { enemies } = s,
      S = level.size,
      cx = level.castle.x + 0.5,
      cz = level.castle.z + 0.5;
    if (this.link.length < enemies.length) this.link = new Int16Array(enemies.length * 2);
    const link = this.link;
    head.fill(-1);
    mob.clear();
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i],
        c = field.cell(e.x, e.z);
      if (typeof e.prey === 'number') mob.set(e.prey, (mob.get(e.prey) ?? 0) + 1);
      if (c < 0) {
        link[i] = -1;
        continue;
      }
      link[i] = head[c];
      head[c] = i;
    }
    let broke = false;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.hp <= 0) continue;
      const f = N.FOE[e.kind],
        slow = e.chill > 0 ? 0.6 : 1;
      if (e.chill > 0) e.chill = Math.max(0, e.chill - STEP);
      if (e.burn > 0) e.burn = Math.max(0, e.burn - STEP);
      const c = field.cell(e.x, e.z);
      if (typeof e.prey === 'number' && !this.posts.has(e.prey)) e.prey = null;
      // кого бить: стену, башню на дороге, башню рядом (стая мимо не задерживается)
      const far = Math.max(Math.abs(e.x - cx), Math.abs(e.z - cz));
      if (far <= WALL + 0.5 + N.own(e.id) * 0.8) e.prey = 'castle';
      else if (e.prey === 'castle') e.prey = null;
      if (e.prey === null && c >= 0) {
        const way = field.next[c] >= 0 ? field.tower[field.next[c]] : 0,
          side = e.kind === 'pack' || !this.air.alert ? 0 : field.near[c],
          id = way || (side && (mob.get(side) ?? 0) < MOB ? side : 0);
        if (id) {
          e.prey = id;
          mob.set(id, (mob.get(id) ?? 0) + 1);
        }
      }
      if (e.prey !== null) {
        const t = e.prey === 'castle' ? null : this.posts.get(e.prey)!,
          dx = (t ? t.cell.x + 0.5 : cx) - e.x,
          dz = (t ? t.cell.z + 0.5 : cz) - e.z;
        if (e.act === 'walk') {
          e.act = 'hit';
          e.reload = f.every * 0.5;
        }
        this.turn(e, dx, dz);
        e.reload -= STEP * slow;
        if (e.reload <= 0) {
          e.reload += f.every;
          const amount = f.hit * Math.pow(e.power, t ? 0.9 : 0.5),
            rep = s.stats.reports.at(-1);
          ev.push({ e: 'strike', enemy: e.id, prey: e.prey, amount });
          if (t) {
            t.hp -= amount;
            if (t.hp <= 0) {
              s.stats.lost++;
              if (rep) rep.towersLost++;
              this.byId.delete(t.id);
              this.posts.delete(t.id);
              broke = true;
            }
          } else if (s.castle.hp > 0) {
            const lost = Math.min(amount, s.castle.hp);
            s.castle.hp -= lost;
            if (rep) rep.castleLost += lost;
            this.hurt(e, N.WALL_BITE * f.every, undefined, 'spark', ev);
            s.stats.breach[Math.abs(dx) > Math.abs(dz) ? (dx < 0 ? 'e' : 'w') : dz < 0 ? 's' : 'n'] += lost;
          }
        }
      } else {
        e.act = 'walk';
        const to = c >= 0 ? field.aim[c] : -1;
        let dx = cx - e.x,
          dz = cz - e.z;
        if (to >= 0) {
          dx = (to % S) + 0.15 + 0.7 * N.own(e.id) - e.x;
          dz = ((to / S) | 0) + 0.15 + 0.7 * N.own(e.id * 3) - e.z;
        }
        const l = Math.hypot(dx, dz) || 1,
          v = (this.speed(e) * STEP) / l;
        this.turn(e, dx, dz);
        this.move(e, dx * v, dz * v);
      }
      if (((e.id + s.tick) & 1) === 0 && c >= 0) this.spread(e, i, head, link, f.size);
    }
    if (broke) {
      for (const t of s.towers) if (!this.byId.has(t.id)) ev.push({ e: 'gone', tower: t.id, cell: t.cell, kind: t.kind, why: 'broken' });
      for (const r of s.relays) if (!this.posts.has(r.id)) ev.push({ e: 'gone', tower: r.id, cell: r.cell, kind: 'relay', why: 'broken' });
      s.towers = s.towers.filter(t => this.posts.has(t.id));
      s.relays = s.relays.filter(r => this.posts.has(r.id));
      this.rebuild();
    }
    let n = 0;
    for (const e of enemies) if (e.hp > 0) enemies[n++] = e;
    enemies.length = n;
    return broke;
  }
  private turn(e: Enemy, dx: number, dz: number) {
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
    const l = Math.hypot(px, pz);
    if (l < 0.05) return;
    const v = Math.min(1, l) * (e.act === 'hit' ? 0.012 : 0.03),
      x = e.x + (px / l) * v,
      z = e.z + (pz / l) * v;
    if (this.field.stand(x, z)) {
      e.x = x;
      e.z = z;
    }
  }
}
