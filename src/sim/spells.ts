// Заклинания замка: цена — мана хранилища. Метеор летит, купол стоит, прилив течёт — всё это лежит в State и переживает сохранение.
import * as N from './numbers';
import { STEP, type SimEvent, type SpellKind } from './schema';
import type { Battle } from './battle';
import { surface } from './minds';

/** Куда ляжет заклинание: купол притягивается к постройке, иначе к ближней точке стены. */
export function settle(b: Battle, kind: SpellKind, at: { x: number; z: number }) {
  if (kind !== 'dome') return at;
  let best = at,
    low = 3;
  for (const p of b.posts.values()) {
    const d = Math.hypot(p.cell.x + 0.5 - at.x, p.cell.z + 0.5 - at.z);
    if (d < low) {
      low = d;
      best = { x: p.cell.x + 0.5, z: p.cell.z + 0.5 };
    }
  }
  return best;
}
export function cast(b: Battle, kind: SpellKind, to: { x: number; z: number } | undefined, ev: SimEvent[]) {
  const { s, level } = b,
    { cost, cool, r } = N.SPELL[kind],
    at = settle(b, kind, to ?? { x: level.castle.x + 0.5, z: level.castle.z + 0.5 });
  s.store.mana -= cost;
  s.cool[kind] = cool;
  s.stats.casts[kind]++;
  ev.push({ e: 'cast', spell: kind, at, r });
  if (kind === 'meteor') s.meteors.push({ id: s.nextId++, ...at, r, left: N.METEOR.fly, damage: N.meteorDamage(s.source.level) });
  else if (kind === 'dome') s.domes.push({ id: s.nextId++, ...at, r, left: N.DOME.left });
  else if (kind === 'tide') s.tide = N.TIDE.left;
  else
    for (const e of s.enemies) {
      if (e.hp <= 0 || e.layer === 'air' || Math.hypot(e.x - at.x, e.z - at.z) > r) continue;
      const under = e.layer === 'under';
      if (under) {
        surface(b, e, true, ev);
        e.down = N.QUAKE.down;
      } else e.down = Math.max(e.down, N.QUAKE.stun);
      b.hurt(e, N.quakeDamage(s.source.level, under), undefined, 'quake', ev);
    }
}
/** Ход всего, что летит и стоит. true — что-то сломано осадным снарядом. */
export function spells(b: Battle, ev: SimEvent[]) {
  const { s } = b;
  for (const k of Object.keys(s.cool) as SpellKind[]) s.cool[k] = Math.max(0, s.cool[k] - STEP);
  s.tide = Math.max(0, s.tide - STEP);
  if (s.domes.length) s.domes = s.domes.filter(d => (d.left -= STEP) > 0);
  if (s.meteors.length)
    s.meteors = s.meteors.filter(m => {
      if ((m.left -= STEP) > 0) return true;
      const hits: number[] = [];
      for (const e of s.enemies) {
        const d = Math.hypot(e.x - m.x, e.z - m.z);
        if (e.hp <= 0 || e.layer === 'under' || d > m.r) continue;
        hits.push(e.id);
        b.hurt(e, m.damage * (1 - (0.4 * d) / m.r), undefined, 'meteor', ev);
      }
      ev.push({ e: 'impact', at: { x: m.x, z: m.z }, r: m.r, hits });
      return false;
    });
  let broke = false;
  if (s.lobs.length)
    s.lobs = s.lobs.filter(l => {
      if ((l.left -= STEP) > 0) return true;
      broke = b.land(l.enemy, l.thrown, l.prey, l.amount, l.x, l.z, ev) || broke;
      return false;
    });
  return broke;
}
