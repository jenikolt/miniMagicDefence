// Старые сохранения: карта и партия первой итерации переводятся в нынешний вид. Правила карты при этом не меняются.
import { START } from './numbers';
import { CRAG, LEVEL_V, STATE_V, type Cell, type Hill, type Level, type Mission, type State } from './schema';
export const evenly = (): Mission['enemyWeights'] => ({ infantry: 1, pack: 1, armor: 1, flyer: 1, digger: 1, siege: 1, leech: 1, shaman: 1 });
/** Темя утёса: клетка вершины, ближе всех к её середине. */
export function crestOf(cells: Cell[], height: Uint8Array, size: number): Cell | null {
  const top = cells.filter(c => height[c.z * size + c.x] >= CRAG),
    x = top.reduce((n, c) => n + c.x, 0) / top.length,
    z = top.reduce((n, c) => n + c.z, 0) / top.length;
  return top.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0] ?? null;
}
export const plainMission = (): Mission => ({
  lesson: false,
  startPoints: START.points,
  startCrystals: START.crystals,
  source: 1,
  waves: 1,
  enemyWeights: evenly(),
  modifiers: [],
});
/** null — карта новее игры или испорчена. */
export function liftLevel(l: Level): Level | null {
  if (!l?.layers?.height || !(l.version <= LEVEL_V)) return null;
  const m = l.mission ?? plainMission(),
    hill = (h: Hill): Hill => ({ ...h, crag: h.crag ?? false, crest: h.crest ?? (h.crag ? crestOf(h.cells, l.layers.height, l.size) : null) });
  return { ...l, mission: { ...m, enemyWeights: { ...evenly(), ...m.enemyWeights } }, hills: l.hills.map(hill) };
}
/** Поля врага, которых не было до третьей итерации. */
export const plainFoe = () => ({
  layer: 'ground' as const, ward: 0, down: 0, wind: 0, goal: null, rise: 0, beam: null, fed: 0,
  rage: 0, crack: 0, from: null, born: false, spear: false, trick: 0, omen: 0, mark: null,
});
/** Поля башни, которых не было до пятой. */
export const plainTower = () => ({ path: null, numb: 0, since: 0, dealt: 0, aided: 0, bosses: 0 });
export const noFoes = () => ({ infantry: 0, pack: 0, armor: 0, flyer: 0, digger: 0, siege: 0, leech: 0, shaman: 0, warlord: 0, brood: 0, wyrm: 0, mole: 0 });
/** Кто и откуда бил замок за идущую волну. */
export const noLast = () => ({ harm: noFoes(), breach: { n: 0, e: 0, s: 0, w: 0 }, came: {} });
export const noCombos = () => ({ shatter: 0, spread: 0, crack: 0 });
export const noSpells = () => ({ meteor: 0, quake: 0, dome: 0, tide: 0 });
/** null — партия устарела: карту можно сыграть заново. */
export function liftState(s: State): State | null {
  if (!s?.towers || !(s.v <= STATE_V)) return null;
  return {
    ...s,
    v: STATE_V,
    towers: s.towers.map(t => ({ ...plainTower(), ...t, target: t.target ?? null, heat: t.heat ?? 0 })),
    relays: (s.relays ?? []).map(r => ({ ...r, crest: r.crest ?? false })),
    enemies: s.enemies.map(e => ({ ...e, ...plainFoe(), ...e })),
    fires: s.fires.map(f => ({ ...f, fanned: f.fanned ?? false })),
    domes: s.domes ?? [],
    meteors: s.meteors ?? [],
    lobs: (s.lobs ?? []).map(l => ({ ...l, thrown: l.thrown ?? 'siege' })),
    tide: s.tide ?? 0,
    cool: s.cool ?? noSpells(),
    stats: {
      ...s.stats,
      relays: s.stats.relays ?? 0,
      kills: { ...noFoes(), ...s.stats.kills },
      harm: { ...noFoes(), ...s.stats.harm },
      last: { ...noLast(), ...s.stats.last },
      broke: { ...noFoes(), ...s.stats.broke },
      casts: s.stats.casts ?? noSpells(),
      combos: { ...noCombos(), ...s.stats.combos },
      fallen: s.stats.fallen ?? [],
      bosses: s.stats.bosses ?? [],
      // здоровье замка в прежних партиях не записывали: −1 — не знаем
      reports: s.stats.reports.map(r => ({ ...r, hp: r.hp ?? -1 })),
    },
    crystals: s.crystals.map(c => ({ ...c, via: c.via ?? [] })),
    roam: s.roam ?? null,
  };
}
