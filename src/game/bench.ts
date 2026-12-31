// Проверка на своём устройстве, страница ?test: настоящий поздний бой с замером кадров и все голоса игры по одному.
// Партии, карты и рекорды игрока не трогает.
import type { Ctx, Level, Sim } from '../core/types';
import type { State } from '../sim/schema';
import type { Shell } from '../ui';
import { createSim, liftState } from '../sim';
import { btn, el, esc, fmt, plural } from '../ui/dom';
import { canShare, logText, saveLog, shareLog, type Row, type Run } from './benchlog';
/** Снимки готовит qa/late.mjs --bench: партии умелого бота в самой гуще. */
const FIGHTS = [
    ['bench/9-24.json', 'Волна 24, утёсы и железный поход'],
    ['bench/7-22.json', 'Волна 22, долина в грозу'],
  ] as const,
  SECONDS = 25,
  /** Столько миллисекунд не меряем после начала боя и после каждого перерыва: мир ещё собирается. */
  WARM = 1000;
export function openFight(j: { level: Level; state: State }): Sim {
  const l = { ...j.level, layers: { ...j.level.layers } };
  for (const k in l.layers) (l.layers as any)[k] = Uint8Array.from((l.layers as any)[k]);
  // снимок мог остаться от прошлой версии правил
  return createSim(l, liftState(j.state)!);
}
export interface Score {
  /** Кадров в секунду, миллисекунды обычного (середина) и плохого (5 % худших) кадра, самый долгий. */
  fps: number;
  mid: number;
  bad: number;
  worst: number;
  /** Доля процессора в среднем кадре, мс: остальное — видеокарта и ожидание экрана. */
  cpu: number;
  /** Видеокарта, мс на кадр; null — браузер её часы не отдаёт. */
  gpu: number | null;
  /** Больше всего врагов на карте. */
  foes: number;
}
export function verdict(s: Score) {
  if (s.fps >= 50 && s.bad <= 34) return 'Плавно, запас есть.';
  // 50 мс — ровно три обновления экрана в 60 Гц: на глаз это ещё не тормоза, проверено на телефоне пользователя
  if (s.fps >= 30 && s.bad <= 70) return 'Играть можно, но в гуще боя кадры редеют.';
  return 'Тяжело: на этом устройстве поздние волны тормозят.';
}
export function createBench(ctx: Ctx, ui: Shell, fight: (s: Sim) => void, quit: () => void) {
  const runs: Run[] = [];
  let rows: Row[] = [],
    gpu: Run['gpu'] = [],
    breaks = 0,
    old = { sim: 0, parts: 0, draw: 0 };
  /** Замер копит только живой бой: пауза, окно и уход со страницы не в счёт. */
  let on = false,
    prev = 0,
    warm = 0,
    spent = 0,
    foes = 0,
    name = '',
    last = '';
  async function go(file: string, title: string, b: HTMLButtonElement, close: () => void) {
    b.disabled = true;
    try {
      const sim = openFight(await (await fetch(ctx.assets.url(file))).json());
      close();
      name = title;
      rows = [];
      gpu = [];
      foes = prev = spent = breaks = 0;
      ctx.gpu.done.length = 0;
      ctx.gpu.on = true;
      warm = WARM;
      on = true;
      fight(sim);
    } catch {
      b.textContent = 'Не загрузилось: нужна сеть';
    }
  }
  function page() {
    const voices = ctx.audio.voices?.() ?? [],
      m = ui.modal(
        'bench',
        el('h2', '', 'Проверка на этом устройстве'),
        el(
          'div',
          'scroll',
          last ? el('p', 'result', last) : el('p', '', `Каждый бой идёт ${SECONDS} секунд сам, со звуком. Потом здесь появится, сколько вышло кадров в секунду. Ваши партии останутся как были.`),
          ...(runs.length
            ? [
                el('p', '', `Подробный замер ${runs.length > 1 ? 'всех боёв' : 'боя'} по кадрам, с моделью видеокарты и версией браузера. Сам он никуда не уходит.`),
                btn('Скачать замер файлом', () => saveLog(logText(ctx, runs))),
                canShare() ? btn('Отправить файл…', () => void shareLog(logText(ctx, runs))) : null,
              ].filter(q => q !== null)
            : []),
          ...FIGHTS.map(([f, t]) => {
            const b = btn(t, () => void go(f, t, b, () => m.close()));
            return b;
          }),
          ...voices.flatMap(g => [el('h3', '', g.group), el('div', 'voices', ...g.items.map(([id, label]) => btn(label, () => ctx.audio.sample?.(id), '')))]),
        ),
        esc(btn('К игре', () => (m.close(), quit()), 'quiet')),
      );
  }
  const rest = () => {
      if (on && prev) breaks++;
      prev = 0;
      warm = WARM;
    },
    end = () => (on = ctx.gpu.on = false);
  document.addEventListener('visibilitychange', rest);
  return {
    page,
    get running() {
      return on;
    },
    /** Вышли из боя через меню: замера не будет. */
    stop: end,
    /** Каждый кадр боя; now — настоящие часы, still — бой стоит. */
    frame(now: number, still: boolean) {
      if (!on) return;
      const c = ctx.sim.state.castle;
      // замок не падёт: меряем бой, а не оборону
      c.hp = c.maxHp;
      if (still || document.hidden) return void rest();
      const gap = prev ? now - prev : 0,
        { sim, parts, draw } = ctx.load,
        was = old;
      prev = now;
      old = { sim, parts, draw };
      foes = Math.max(foes, ctx.sim.state.enemies.length);
      if (warm > 0) return void ((warm -= gap), (ctx.gpu.done.length = 0));
      const r = (v: number) => Math.round(v * 10) / 10;
      rows.push([r(gap), r(sim - was.sim), r(parts - was.parts), r(draw - was.draw), ctx.sim.state.enemies.length, ctx.stage.renderer.info.render.calls]);
      for (const [at, ms] of ctx.gpu.done.splice(0)) gpu.push([r((spent + gap + at - now) / 1000), r(ms)]);
      if ((spent += gap) < SECONDS * 1000) return;
      end();
      const gaps = rows.map(q => q[0]).sort((a, b) => a - b),
        n = gaps.length || 1,
        at = (k: number) => gaps[Math.min(n - 1, Math.floor(n * k))] ?? 0,
        s: Score = { fps: (1000 * n) / (gaps.reduce((a, b) => a + b, 0) || 1), mid: at(0.5), bad: at(0.95), worst: gaps[n - 1] ?? 0, cpu: rows.reduce((a, q) => a + q[1] + q[2] + q[3], 0) / n, gpu: gpu.length ? gpu.reduce((a, q) => a + q[1], 0) / gpu.length : null, foes };
      last = `${name}: ${fmt(s.fps)} ${plural(Math.round(s.fps), 'кадр', 'кадра', 'кадров')} в секунду. Обычный кадр ${fmt(s.mid)} мс, пять худших из ста — от ${fmt(s.bad)} мс, самый долгий ${fmt(s.worst)} мс. Процессор занят ${fmt(s.cpu, 1)} мс на кадр${s.gpu === null ? '' : `, видеокарта ${fmt(s.gpu, 1)}`}. Врагов до ${s.foes}, экран ${innerWidth}×${innerHeight}×${devicePixelRatio}. ${verdict(s)}`;
      runs.push({ fight: name, result: last, breaks, frames: rows, gpu, passes: ctx.probe() });
      page();
    },
  };
}
