// Выстрелы башен: каждая бьёт по-своему. Цель выбирает Battle.towers, здесь — что с ней происходит.
import * as N from './numbers';
import { STEP, type Enemy, type SimEvent, type Tower } from './schema';
import type { Battle } from './battle';

export function shoot(b: Battle, t: Tower, target: Enemy, ev: SimEvent[]) {
  const { s } = b,
    base = N.KIND[t.kind].damage * (t.kind === 'frost' ? N.frostK(t.level) : N.damageK(t.level)) * (1 + N.BOOST.damage * t.boost),
    lv = Math.min(t.level, 3) - 1,
    hits: number[] = [],
    at = { x: target.x, z: target.z },
    shot = { e: 'shot' as const, tower: t.id, kind: t.kind, level: t.level, boost: t.boost, hits, at, r: 0.4 },
    reaches = N.REACHES[t.kind],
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
      for (let n = N.chain(t.level); n > 0 && cur; n--) {
        hits.push(cur.id);
        const f = N.FOE[cur.kind].spark,
          wet = cur.layer === 'ground' && b.wet(cur.x, cur.z) ? N.WET.spark : 1;
        b.hurt(cur, base * k * b.air.spark * wet * (f + Math.max(0, 1 - f) * N.BOOST.pierce * t.boost), t, 'spark', ev);
        k *= N.CHAIN.fade;
        let best: Enemy | null = null,
          low = N.CHAIN_JUMP * N.CHAIN_JUMP;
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
      shot.r = N.FIRE.r + N.FIRE.rStep * lv;
      s.fires.push({
        id: s.nextId++,
        x: at.x,
        z: at.z,
        r: shot.r,
        left: N.FIRE.left * b.air.fire * (b.wet(at.x, at.z) ? N.WET.fire : 1),
        dps: base,
        tower: t.id,
      });
      around(shot.r, () => {});
      return;
    }
    case 'frost': {
      shot.r = N.FROST.r + N.FROST.rStep * lv + 0.4 * t.boost;
      const chill = N.FROST.chill + N.FROST.chillStep * lv + 0.6 * t.boost;
      around(shot.r, e => {
        e.chill = Math.max(e.chill, chill * (e.layer === 'ground' && b.wet(e.x, e.z) ? N.WET.chill : 1));
        b.hurt(e, base, t, 'frost', ev);
      });
      return;
    }
    case 'gale': {
      shot.r = N.GALE.r + N.GALE.rStep * lv + 0.3 * t.boost;
      const x = t.cell.x + 0.5,
        z = t.cell.z + 0.5;
      around(shot.r, e => {
        const airborne = e.layer === 'air';
        // кого порыв только что сдвинул, тот какое-то время упирается: ветром толпу не удержать
        if (e.wind <= 0) {
          const dx = e.x - x,
            dz = e.z - z,
            l = Math.hypot(dx, dz) || 1,
            push = N.GALE.push * (1 + 0.25 * lv + 0.4 * t.boost) * (1 - N.FOE[e.kind].weight);
          e.wind = N.GALE.brace;
          b.shove(e, (dx / l) * push, (dz / l) * push);
          if (airborne) {
            e.layer = 'ground';
            e.prey = null;
            e.down = N.GALE.down + N.GALE.downStep * lv;
            e.wind += e.down;
            ev.push({ e: 'down', enemy: e.id });
          }
        }
        b.hurt(e, base * (airborne ? N.GALE.air : 1), t, 'gale', ev);
      });
      return;
    }
    case 'ray': {
      if (t.target !== target.id) {
        t.target = target.id;
        t.heat = 0;
        t.reload += N.RAY.turn;
      }
      hits.push(target.id);
      b.hurt(target, base * (1 + (N.RAY.hot - 1) * t.heat), t, 'ray', ev);
      t.heat = Math.min(1, t.heat + 1 / (N.RAY.warm * N.KIND.ray.rate));
      return;
    }
    case 'depth': {
      at.x = t.cell.x + 0.5;
      at.z = t.cell.z + 0.5;
      shot.r = b.range(t);
      around(shot.r, e => b.hurt(e, base * (e.layer === 'under' ? 1 : N.DEPTH.ground), t, 'depth', ev));
    }
  }
}
/** Луч остывает, когда жечь некого. */
export function cool(t: Tower) {
  if (t.kind !== 'ray') return;
  t.target = null;
  t.heat = Math.max(0, t.heat - STEP);
}
