// Карта по зерну. Замысел — level-plan.ts, матрицы — level-carve.ts, годность — level-check.ts.
import { rng } from '../core/anim';
import { carve } from './level-carve';
import { faults } from './level-check';
import { faceOfSeed, missionOf, planOf } from './level-plan';
import { wildFaults, wildPlan } from './level-wild';
import type { Level } from './schema';
export { LAYERS } from './level-carve';
export { faults } from './level-check';
export { traits, type Face, type Traits } from './face';
/** Запасная карта: заведомо годное зерно, проверено тестом. */
const SPARE = 2,
  TRIES = 20;
/** Поле для замка, который летает: своя долина на то же зерно, с тем же лицом и условиями. */
function wild(seed: number, k: number) {
  const S = rng((seed * 7919 + 13) >>> 0),
    face = faceOfSeed(S),
    mission = { ...missionOf(S, face, false), roam: true },
    R = rng((seed * 6101 + k * 104729 + 977) >>> 0);
  return { l: carve(seed, wildPlan(R, face, mission), R), face };
}
export function makeWild(seed: number): Level {
  for (let k = 0; k < TRIES; k++) {
    const { l, face } = wild(seed, k);
    if (!wildFaults(l, face).length) return l;
  }
  for (let k = 0; ; k++) {
    const { l, face } = wild(SPARE, k);
    if (!wildFaults(l, face).length) return Object.assign(l, { seed, fallback: true });
  }
}
export function trialWild(seed: number, k: number) {
  const { l, face } = wild(seed, k);
  return { face, l, bad: [...new Set(wildFaults(l, face))] };
}
function attempt(seed: number, k: number, lesson: boolean) {
  const S = rng((seed * 7919 + 13) >>> 0),
    face = lesson ? 'open' : faceOfSeed(S),
    mission = missionOf(S, face, lesson),
    R = rng((seed * 7919 + k * 104729 + 131) >>> 0);
  return { l: carve(seed, planOf(R, face, lesson, mission), R), face };
}
/** Карта по зерну. Не прошла проверку — следующая попытка с тем же лицом, после двадцати — запасная. */
export function makeLevel(seed: number, lesson = false): Level {
  for (let k = 0; k < TRIES; k++) {
    const { l, face } = attempt(seed, k, lesson);
    if (!faults(l, face).length) return l;
  }
  return spare(seed, lesson);
}
export function spare(seed: number, lesson = false): Level {
  for (let k = 0; ; k++) {
    const { l, face } = attempt(SPARE, k, lesson);
    if (!faults(l, face).length) return Object.assign(l, { seed, fallback: true });
  }
}
/** Для проверок: что не так с одной попыткой. */
export function trial(seed: number, k: number, lesson = false) {
  const { l, face } = attempt(seed, k, lesson);
  return { face, bad: [...new Set(faults(l, face))] };
}
