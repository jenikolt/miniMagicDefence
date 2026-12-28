import type { Audio, Ctx } from '../core/types';
import { Sound } from './sound';
/** Звук игры. Эффекты и фон — записи из assets/audio, музыка синтезируется на месте; разбор — docs/AUDIO.md. */
export const createAudio = (ctx: Ctx): Audio => new Sound(ctx);
