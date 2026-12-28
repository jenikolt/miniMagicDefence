// Портрет врага из атласа спрайтов: первый кадр шага, вполоборота.
import meta from '../../assets/sprites/enemies.json';
import type { Ctx } from '../core/types';
import type { EnemyKind } from '../sim/schema';
export function thumb(ctx: Ctx, kind: EnemyKind) {
  const c = document.createElement('canvas'),
    S = meta.size,
    k = (meta.kinds as Record<string, { base: number }>)[kind] ?? { base: 0 },
    i = k.base + meta.cols,
    im = ctx.assets.texture('enemies')?.image as CanvasImageSource | undefined;
  c.width = 44;
  c.height = 40;
  c.className = 'thumb';
  if (im) c.getContext('2d')!.drawImage(im, (i % meta.cols) * S + 10, Math.floor(i / meta.cols) * S + 14, 44, 40, 0, 0, 44, 40);
  return c;
}
