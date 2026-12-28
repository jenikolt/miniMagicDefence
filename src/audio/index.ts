import type { Audio, Ctx } from '../core/types';
import { Sound } from './sound';
/** Звук игры. Всё синтезируется на месте, файлов нет; разбор — docs/AUDIO.md. */
export const createAudio = (ctx: Ctx): Audio => new Sound(ctx);
