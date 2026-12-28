// Старые сохранения: карта и партия первой итерации переводятся в нынешний вид. Правила карты при этом не меняются.
import { START } from './numbers';
import { LEVEL_V, STATE_V, type Level, type Mission, type State } from './schema';
export const plainMission = (): Mission => ({
  lesson: false,
  startPoints: START.points,
  startCrystals: START.crystals,
  source: 1,
  waves: 1,
  enemyWeights: { infantry: 1, pack: 1, armor: 1 },
  modifiers: [],
});
/** null — карта новее игры или испорчена. */
export function liftLevel(l: Level): Level | null {
  if (!l?.layers?.height || !(l.version <= LEVEL_V)) return null;
  return { ...l, mission: l.mission ?? plainMission(), hills: l.hills.map(h => ({ ...h, crag: h.crag ?? false })) };
}
/** null — партия устарела: карту можно сыграть заново. */
export function liftState(s: State): State | null {
  if (!s?.towers || !(s.v <= STATE_V)) return null;
  return {
    ...s,
    v: STATE_V,
    relays: s.relays ?? [],
    stats: { ...s.stats, relays: s.stats.relays ?? 0 },
    crystals: s.crystals.map(c => ({ ...c, via: c.via ?? [] })),
  };
}
