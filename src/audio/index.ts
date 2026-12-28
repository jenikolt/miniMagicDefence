import type { Audio, Ctx } from '../core/types';
/** Пустышка до прихода звукорежиссёра. */
export function createAudio(_: Ctx): Audio {
  return { unlock() {}, volume: { sound: 1, music: 1 } };
}
