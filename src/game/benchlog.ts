// Файл замера со страницы ?test: игрок скачивает его сам, никуда не отправляется. Разбирает node qa/benchlog.mjs файл
import type { Ctx } from '../core/types';
/** Кадр: длина, правила, части, отрисовка (мс), врагов, вызовов отрисовки. */
export type Row = [number, number, number, number, number, number];
export interface Run {
  fight: string;
  result: string;
  /** Сколько раз замер прерывали: пауза, меню, другое приложение. */
  breaks: number;
  frames: Row[];
  /** [секунда замера, мс видеокарты]. */
  gpu: [number, number][];
  /** Цена каждого прохода последнего кадра, мс (core/probe.ts). */
  passes: Record<string, number>;
}
export function logText(ctx: Ctx, runs: Run[]) {
  const gl = ctx.stage.renderer.getContext(),
    card = gl.getExtension('WEBGL_debug_renderer_info'),
    n = navigator as Navigator & { deviceMemory?: number };
  return JSON.stringify({
    log: 'miniMagicDefence ?test',
    v: 1,
    when: new Date().toISOString(),
    build: document.querySelector<HTMLScriptElement>('script[src*="app.js"]')?.src.split('h=')[1] ?? 'dev',
    browser: n.userAgent,
    card: String(gl.getParameter(card ? card.UNMASKED_RENDERER_WEBGL : gl.RENDERER)),
    cores: n.hardwareConcurrency,
    memory: n.deviceMemory ?? null,
    screen: [innerWidth, innerHeight, devicePixelRatio],
    canvas: [gl.drawingBufferWidth, gl.drawingBufferHeight],
    pixel: ctx.stage.pixel,
    quality: ctx.quality.level,
    calm: ctx.settings.calm,
    gpuClock: ctx.gpu.able,
    row: ['кадр', 'правила', 'части', 'отрисовка', 'врагов', 'вызовов'],
    runs,
  });
}
/** Текстовый файл, а не .json: такой телефон даёт и сохранить, и отправить в любое приложение. */
const file = (text: string) => new File([text], `oborona-test-${new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-')}.txt`, { type: 'text/plain' });
export const canShare = () => !!navigator.canShare?.({ files: [file('')] });
export function saveLog(text: string) {
  const f = file(text),
    a = document.createElement('a');
  a.href = URL.createObjectURL(f);
  a.download = f.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
/** Отказ в окне «Поделиться» — не ошибка. */
export const shareLog = (text: string) => navigator.share({ files: [file(text)] }).catch(() => {});
