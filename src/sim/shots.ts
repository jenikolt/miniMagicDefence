// Выстрелы башен: каждая бьёт по-своему. Цель выбирает Battle.towers, здесь — что с ней происходит.
import * as N from './numbers';
import { STEP, type Enemy, type SimEvent, type Tower } from './schema';
import { surface } from './minds';
import { isBoss } from './bosses';
import type { Battle } from './battle';

/** Закован в латы: Искра и огонь его почти не берут. */
const plated = (e: Enemy) => N.FOE[e.kind].spark <= 0.5 && N.FOE[e.kind].layer === 'ground';

export function shoot(b: Battle, t: Tower, target: Enemy, ev: SimEvent[]) {
  const { s } = b,
    w = N.wayOf(t.kind, t.path),
    base = N.KIND[t.kind].damage * w.damage * b.air.power[t.kind] * (t.kind === 'frost' ? N.frostK(t.level) : N.damageK(t.level)) * (1 + N.BOOST.damage * t.boost),
    lv = Math.min(t.level, 3) - 1,
    hits: number[] = [],
    at = { x: target.x, z: target.z },
    shot = { e: 'shot' as const, tower: t.id, kind: t.kind, path: t.path, level: t.level, boost: t.boost, hits, at, r: 0.4 },
    reaches = N.REACHES[t.kind],
    /** Сбить с ног того, кто не успел упереться; вожака — ненадолго. */
    fell = (e: Enemy, sec: number) => {
      if (e.wind > 0 || e.layer !== 'ground' || sec <= 0) return;
      e.down = Math.max(e.down, sec * (isBoss(e.kind) ? N.BOSS.hold : 1));
      e.wind = N.GALE.brace + e.down;
      t.aided++;
    },
    /** Все, кого башня достаёт в круге. */
    around = (r: number, f: (e: Enemy) => void) => {
      for (const e of s.enemies)
        if (e.hp > 0 && reaches.includes(e.layer) && (e.x - at.x) ** 2 + (e.z - at.z) ** 2 <= r * r) {
          hits.push(e.id);
          f(e);
        }
    };
  ev.push(shot);
  switch (t.kind) {
    case 'spark': {
      let cur: Enemy | null = target,
        k = 1;
      const ice: number[] = [],
        jump = N.CHAIN_JUMP + w.jump;
      for (let n = N.chain(t.level) + w.chain; n > 0 && cur; n--) {
        hits.push(cur.id);
        const f = b.soak(cur, Math.max(w.armor, N.FOE[cur.kind].spark)),
          wet = cur.layer === 'ground' && b.wet(cur.x, cur.z) ? N.WET.spark : 1;
        if (cur.chill > 0) ice.push(cur.id);
        b.hurt(cur, base * k * b.air.spark * Math.max(wet, cur.chill > 0 ? N.COMBO.shatter : 1) * (f + Math.max(0, 1 - f) * N.BOOST.pierce * t.boost), t, 'spark', ev);
        // через замёрзшего молния проходит, не слабея
        if (cur.chill <= 0 || N.COMBO.shatter <= 1) k *= w.fade || N.CHAIN.fade;
        let best: Enemy | null = null,
          low = jump * jump;
        for (const e of s.enemies) {
          if (e.hp <= 0 || e.layer === 'under' || hits.includes(e.id)) continue;
          const d = (e.x - cur.x) ** 2 + (e.z - cur.z) ** 2;
          if (d < low) {
            low = d;
            best = e;
          }
        }
        cur = best;
      }
      if (ice.length) b.combo('shatter', at, 0.5, ice, ev);
      return;
    }
    case 'flame': {
      // огонь ложится чуть впереди идущего
      if (target.act === 'walk' && target.down <= 0) {
        const lead = b.speed(target) * 0.7,
          x = at.x + Math.sin(target.dir) * lead,
          z = at.z + Math.cos(target.dir) * lead;
        if (b.field.stand(x, z)) {
          at.x = x;
          at.z = z;
        }
      }
      shot.r = N.FIRE.r + N.FIRE.rStep * lv + w.r;
      // Река: полоса пожаров навстречу идущему
      for (let i = 0; i < w.trail; i++) {
        const x = at.x + Math.sin(target.dir) * i * shot.r * 1.1,
          z = at.z + Math.cos(target.dir) * i * shot.r * 1.1;
        if (i && !b.field.stand(x, z)) break;
        s.fires.push({
          id: s.nextId++,
          x,
          z,
          r: shot.r,
          left: N.FIRE.left * w.left * b.air.fire * (b.wet(x, z) ? N.WET.fire : 1),
          dps: base,
          tower: t.id,
          fanned: false,
        });
      }
      // Жерло: взрыв бьёт сразу
      around(shot.r, e => {
        if (w.blast) b.hurt(e, base * w.blast * b.soak(e, Math.max(w.armor, N.FOE[e.kind].flame)), t, 'flame', ev);
      });
      return;
    }
    case 'frost': {
      shot.r = N.FROST.r + N.FROST.rStep * lv + 0.4 * t.boost + w.r;
      // стихия земли у Стужи — не в уроне, а в том, сколько держится холод
      const land = b.air.power.frost,
        chill = (N.FROST.chill + N.FROST.chillStep * lv + 0.6 * t.boost + w.chill) * land;
      around(shot.r, e => {
        // задержан один раз: Оковами или холодом
        const was = t.aided;
        fell(e, w.hold * land);
        if (e.chill <= 0 && t.aided === was) t.aided++;
        e.chill = Math.max(e.chill, chill * (e.layer === 'ground' && b.wet(e.x, e.z) ? N.WET.chill : 1));
        b.hurt(e, base, t, 'frost', ev);
      });
      return;
    }
    case 'gale': {
      shot.r = N.GALE.r + N.GALE.rStep * lv + 0.3 * t.boost + w.r;
      const x = t.cell.x + 0.5,
        z = t.cell.z + 0.5;
      around(shot.r, e => {
        const airborne = e.layer === 'air';
        // кого порыв только что сдвинул, тот какое-то время упирается: ветром толпу не удержать
        if (e.wind <= 0) {
          // Смерч стягивает к середине порыва, обычный ветер гонит от башни
          const dx = w.pull ? at.x - e.x : e.x - x,
            dz = w.pull ? at.z - e.z : e.z - z,
            l = Math.hypot(dx, dz) || 1,
            force = N.GALE.push * w.push * (1 + 0.25 * lv + 0.4 * t.boost) * (1 - N.FOE[e.kind].weight * w.grip),
            push = w.pull ? Math.min(l, force * 1.5) : force;
          t.aided++;
          e.wind = N.GALE.brace;
          b.shove(e, (dx / l) * push, (dz / l) * push);
          if (airborne) {
            e.layer = 'ground';
            e.prey = null;
            e.down = (N.GALE.down + N.GALE.downStep * lv + w.down) * (isBoss(e.kind) ? N.BOSS.hold : 1);
            e.wind += e.down;
            ev.push({ e: 'down', enemy: e.id });
          }
        }
        b.hurt(e, base * (airborne ? N.GALE.air * w.air : 1), t, 'gale', ev);
      });
      // порыв раздувает пожары, которых касается
      let fanned = 0;
      for (const f of s.fires) {
        if (f.fanned || Math.hypot(f.x - at.x, f.z - at.z) > shot.r + f.r * 0.5) continue;
        f.fanned = true;
        f.r += N.COMBO.spread.r;
        f.left += N.COMBO.spread.left;
        fanned++;
      }
      if (fanned) b.combo('spread', at, shot.r, hits, ev);
      return;
    }
    case 'ray': {
      if (t.target !== target.id) {
        t.target = target.id;
        t.heat = 0;
        // на своей земле Луч и цель меняет быстрее: иначе лишняя сила уходила бы в уже убитых
        t.reload += (N.RAY.turn + w.turn) / b.air.power.ray;
      }
      const burnt = [target];
      if (w.targets > 1) {
        const r2 = b.range(t) ** 2,
          x = t.cell.x + 0.5,
          z = t.cell.z + 0.5;
        // Веер: ещё ближайшие к главной цели
        burnt.push(
          ...s.enemies
            .filter(e => e !== target && e.hp > 0 && reaches.includes(e.layer) && (e.x - x) ** 2 + (e.z - z) ** 2 <= r2)
            .map(e => ({ e, d: (e.x - at.x) ** 2 + (e.z - at.z) ** 2 }))
            .sort((p, q) => p.d - q.d || p.e.id - q.e.id)
            .slice(0, w.targets - 1)
            .map(q => q.e),
        );
      }
      const split: number[] = [];
      for (const e of burnt) {
        hits.push(e.id);
        // трещина бежит по замёрзшим латам рядом
        if (e.chill > 0 && plated(e) && e.crack < N.COMBO.crack.left - 0.5)
          for (const q of s.enemies)
            if (q.hp > 0 && q.chill > 0 && plated(q) && (q.x - e.x) ** 2 + (q.z - e.z) ** 2 <= N.COMBO.crack.r ** 2) {
              if (q.crack <= 0) split.push(q.id);
              q.crack = N.COMBO.crack.left;
            }
        b.hurt(e, base * (1 + ((w.hot || N.RAY.hot) - 1) * t.heat) * (e.crack > 0 ? N.COMBO.crack.ray : 1), t, 'ray', ev);
      }
      if (split.length) b.combo('crack', at, N.COMBO.crack.r, split, ev);
      t.heat = Math.min(1, t.heat + 1 / (N.RAY.warm * N.KIND.ray.rate));
      return;
    }
    case 'depth': {
      at.x = t.cell.x + 0.5;
      at.z = t.cell.z + 0.5;
      shot.r = b.range(t);
      around(shot.r, e => {
        const under = e.layer === 'under';
        // Гул бьёт в полную силу и тех, кто лежит сбитый: выброшенный землекоп не уходит от него
        b.hurt(e, base * (under || e.kind === 'mole' || (w.eject && e.down > 0) ? 1 : w.ground || N.DEPTH.ground), t, 'depth', ev);
        if (e.hp <= 0) return;
        if (under && w.eject && !isBoss(e.kind)) {
          surface(b, e, true, ev);
          e.down = N.QUAKE.down;
          t.aided++;
        } else if (!under) fell(e, w.stun);
      });
    }
  }
}
/** Луч остывает, когда жечь некого. */
export function cool(t: Tower) {
  if (t.kind !== 'ray') return;
  t.target = null;
  t.heat = Math.max(0, t.heat - STEP);
}
