// Портрет врага из атласа спрайтов: первый кадр шага, вполоборота.
import meta from '../../assets/sprites/enemies.json';
import type { Ctx } from '../core/types';
import type { EnemyKind } from '../sim/schema';
/** whole — во весь рост, для справочника; иначе по пояс, чтобы читался в мелкой метке. */
export function thumb(ctx: Ctx, kind: EnemyKind, whole = false) {
  const c = document.createElement('canvas'),
    S = meta.size,
    k = (meta.kinds as Record<string, { base: number }>)[kind] ?? { base: 0 },
    i = k.base + meta.cols,
    im = ctx.assets.texture('enemies')?.image as CanvasImageSource | undefined;
  const [y, w, h] = whole ? [8, 46, 54] : [14, 44, 40];
  c.width = w;
  c.height = h;
  c.className = 'thumb';
  if (im) c.getContext('2d')!.drawImage(im, (i % meta.cols) * S + 10, Math.floor(i / meta.cols) * S + y, w, h, 0, 0, w, h);
  return c;
}
