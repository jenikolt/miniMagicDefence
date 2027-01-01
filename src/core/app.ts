import * as THREE from 'three';
import type { Ctx, Events, Part, Sim, SimEvent } from './types';
import { STEP, type EnemyKind } from '../sim/schema';
import { Emitter } from './events';
import { Stage, pickQuality } from './stage';
import { GpuClock } from './gpu';
import { probe } from './probe';
import { Assets } from './assets';
import { loadSettings } from './settings';
import { stubArt, stubAudio, stubEntities, stubFx, stubWorld } from './stubs';
import { active, tick } from './anim';
import { createArt, Post } from '../art';
import { createWorld } from '../world';
import { createEntities } from '../entities';
import { createFx } from '../fx';
import { createAudio } from '../audio';
import { createUI } from '../ui';
import { createGame } from '../game';
import { createSim, liftState, makeLevel, makeWild, crowd } from '../sim';

export async function boot(canvas: HTMLCanvasElement) {
  const params = new URLSearchParams(location.search),
    qa = params.has('qa'),
    quality = pickQuality(),
    stage = new Stage(canvas, quality, qa),
    assets = new Assets();
  document.body.classList.toggle('qa', qa);
  let shadows = 3;
  const perf = { sim: 0, parts: 0, draw: 0, frames: 0 },
    gpu = new GpuClock(stage.renderer.getContext() as WebGL2RenderingContext);
  const parts: { name: string; part: Part }[] = [],
    failed = new Set<string>(),
    guard = (name: string, f: () => void) => {
      try {
        f();
      } catch (e) {
        if (!failed.has(name)) console.error('Модуль', name, e);
        failed.add(name);
      }
    },
    give = (ev: readonly SimEvent[], stepped: boolean) => {
      for (const { name, part } of parts) if (part.on) guard(name, () => part.on!(ev, stepped));
    };
  const ctx = {
    stage,
    quality,
    load: perf,
    gpu,
    probe: () => probe(stage, post.passes, ctx.art.knobs),
    assets,
    events: new Emitter<Events>(),
    run: { paused: true, speed: 1 },
    alpha: 0,
    settings: loadSettings(),
    qa,
    shadowsDirty: () => void (shadows = Math.max(shadows, 1)),
    use(sim: Sim) {
      ctx.sim = sim;
      ctx.alpha = 0;
      acc = 0;
      stage.level = sim.level;
      for (const { name, part } of parts) if (part.level) guard(name, () => part.level!(sim.map));
      shadows = 2;
    },
    flush() {
      const ev = ctx.sim.drain();
      if (ev.length) give(ev, false);
    },
  } as unknown as Ctx;
  let acc = 0;
  ctx.sim = createSim(makeLevel(7));
  stage.level = ctx.sim.level;
  const ui = (ctx.ui = createUI(ctx));
  await Promise.all([
    assets.load(k => ui.loading(k * 0.7)),
    // надписям нужен шрифт; без него ждём не дольше 2 с
    Promise.race([
      Promise.all(['700 20px Handjet', '400 20px "Press Start 2P"', '600 16px "Sofia Sans Semi Condensed"'].map(f => document.fonts.load(f, 'Мана 7'))),
      new Promise(r => setTimeout(r, 2000)),
    ]).catch(() => {}),
  ]);
  const add = async <T extends Part>(name: string, make: (c: Ctx) => T, stub: () => T) => {
    let part: T;
    try {
      part = make(ctx);
    } catch (e) {
      console.error('Модуль', name, 'не собрался:', e);
      part = stub();
    }
    parts.push({ name, part });
    ui.loading(0.7 + 0.04 * parts.length);
    await new Promise(r => setTimeout(r));
    return part;
  };
  ctx.art = await add('art', createArt, stubArt);
  ctx.mats = ctx.art.mats;
  ctx.flashes = ctx.art.flashes;
  ctx.marks = ctx.art.marks;
  assets.bind(ctx.mats);
  ctx.world = await add('world', createWorld, stubWorld);
  ctx.entities = await add('entities', createEntities, stubEntities);
  ctx.fx = await add('fx', createFx, stubFx);
  ctx.audio = await add('audio', createAudio, stubAudio);
  const game = await add('game', createGame, () => ({ busy: () => false }) as ReturnType<typeof createGame>);
  const post = new Post(stage, quality);
  stage.onResize = (w, h) => post.resize(w, h);

  let time = 0;
  function step(dt: number) {
    time += dt;
    tick(dt);
    let gone = 0;
    const t0 = performance.now();
    if (!ctx.run.paused) {
      gone = Math.min(dt, 0.1) * ctx.run.speed;
      acc += gone;
      while (acc >= STEP && !ctx.run.paused) {
        acc -= STEP;
        give(ctx.sim.step(), true);
      }
      ctx.alpha = acc / STEP;
    } else ctx.flush();
    const t1 = performance.now();
    stage.steady = ctx.settings.calm;
    stage.place(dt, time);
    for (const { name, part } of parts) if (part.update) guard(name, () => part.update!(dt, time, gone));
    ui.update(dt);
    perf.sim += t1 - t0;
    perf.parts += performance.now() - t1;
  }
  const draw = () => {
    const t = performance.now();
    if (shadows > 0) {
      stage.renderer.shadowMap.needsUpdate = true;
      shadows--;
    }
    stage.renderer.info.reset();
    gpu.begin();
    post.render();
    gpu.end();
    perf.draw += performance.now() - t;
    perf.frames++;
  };
  // цикл: в игре — каждый кадр экрана до 110 Гц, выше — через один (120 → 60, 144 → 72); 30 на спокойной паузе, стоп в фоне
  let raf = 0,
    prev = 0;
  function loop(now: number) {
    raf = requestAnimationFrame(loop);
    const gap = now - prev,
      want = !ctx.run.paused || active() || game.busy() ? 9 : 30.5;
    if (gap < want) return;
    prev = now;
    step(Math.min(0.1, gap / 1000));
    draw();
  }
  const go = () => {
    cancelAnimationFrame(raf);
    prev = performance.now();
    if (!document.hidden && !(qa && !params.has('live'))) raf = requestAnimationFrame(loop);
  };
  document.addEventListener('visibilitychange', go);
  canvas.addEventListener('webglcontextlost', e => {
    e.preventDefault();
    cancelAnimationFrame(raf);
  });
  canvas.addEventListener('webglcontextrestored', () => {
    shadows = 3;
    go();
  });
  (window as any).__mmd = {
    ctx,
    stage,
    parts,
    game,
    perf,
    THREE,
    makeLevel,
    makeWild,
    createSim,
    liftState,
    crowd: (s: Sim, n: number, kinds?: EnemyKind[]) => crowd(s.state, s.level, n, 6, 17, kinds),
    tick: step,
    draw,
    /** n шагов по dt и один кадр. */
    step(dt = 1 / 30, n = 1, shade = true) {
      for (let i = 0; i < n; i++) step(dt);
      if (shade) shadows = Math.max(shadows, 1);
      draw();
      const { render, programs } = stage.renderer.info;
      return { calls: render.calls, tris: render.triangles, programs: programs?.length };
    },
  };
  ctx.use(ctx.sim);
  // первый шаг расставляет всё по местам, прогрев идёт в ту же цель, что и кадр
  step(0.03);
  stage.renderer.setRenderTarget(post.target);
  const warm = stage.renderer.compileAsync(stage.scene, stage.camera);
  stage.renderer.setRenderTarget(null);
  await Promise.race([Promise.all([warm, ctx.art.ready]), new Promise(r => setTimeout(r, 9000))]).catch(e => console.warn('Прогрев шейдеров', e));
  // снимок земли снимается на экране загрузки, а не в первом кадре игры
  step(0);
  draw();
  ui.loading(1);
  ui.ready();
  go();
  document.body.dataset.ready = 'true';
}
