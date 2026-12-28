import type { Ctx, UI } from '../core/types';
export function createUI(_: Ctx): UI {
  return { loading() {}, ready() {}, update() {} };
}
