import type { Ctx, Part } from '../core/types';
export function createGame(_: Ctx): Part & { busy(): boolean } {
  return { busy: () => false };
}
