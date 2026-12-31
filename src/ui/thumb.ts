// Портрет врага из атласа спрайтов: первый кадр шага, вполоборота.
import foes from '../../assets/sprites/enemies.json';
import lords from '../../assets/sprites/bosses.json';
import type { Ctx } from '../core/types';
import { isBoss } from '../sim/bosses';
import type { EnemyKind } from '../sim/schema';
/** whole — во весь рост, для справочника; иначе по пояс, чтобы читался в мелкой метке. */
export function thumb(ctx: Ctx, kind: EnemyKind, whole = false) {
  const boss = isBoss(kind),
    meta = boss ? lords : foes,
    c = document.createElement('canvas'),
    S = meta.size,
    k = (meta.kinds as Record<string, { base: number }>)[kind] ?? { base: 0 },
    i = k.base + meta.cols,
    im = ctx.assets.texture(boss ? 'bosses' : 'enemies')?.image as CanvasImageSource | undefined;
  // вожака и в мелкой метке показываем целиком: узнают его по силуэту
  const [x, y, w, h] = boss ? [2, 2, S - 4, S - 4] : whole ? [10, 8, 46, 54] : [10, 14, 44, 40];
  c.width = w;
  c.height = h;
  c.className = boss ? 'thumb boss' : 'thumb';
  if (im) c.getContext('2d')!.drawImage(im, (i % meta.cols) * S + x, Math.floor(i / meta.cols) * S + y, w, h, 0, 0, w, h);
  return c;
}
