// Ход игры: заставка с показательным боем, партия, пауза, сохранение, падение замка.
import type { Ctx, Part, Sim } from '../core/types';
import type { Stage } from '../core/stage';
import type { Shell } from '../ui';
import { bindInput } from '../core/input';
import { createSim, makeLevel } from '../sim';
import { createHud } from '../ui/hud';
import { btn, el, fmt } from '../ui/dom';
import { Play } from './play';
import { best, load, record, save, wipe, type Saved } from './save';
import { epilogue } from './content';
export function createGame(ctx: Ctx): Part & { busy(): boolean; begin(seed?: number): void; play: Play } {
  const stage = ctx.stage as Stage,
    ui = ctx.ui as Shell,
    play = new Play(ctx),
    input = bindInput(stage, play);
  let started = false,
    /** Пауза игрока; окна ставят свою. */
    held = false,
    since = 0,
    fallen = -1,
    drift = 0,
    saved: Saved | null = null;
  const hud = createHud(ctx, ui, play, {
    wave: () => {
      if (play.do({ do: 'wave' }).ok) held = false;
    },
    pause: () => hold(!held),
    speed: () => {
      ctx.run.speed = ctx.run.speed === 1 ? 2 : 1;
      ctx.events.emit('ui', 'tap');
    },
    menu: () => {
      ctx.events.emit('ui', 'open');
      ui.settings([keep(btn('Как играть', () => ui.help(), '')), btn('Закончить и выйти', () => leave(), 'quiet')]);
    },
    zoom: d => input.zoom(d),
  });
  const keep = (b: HTMLButtonElement) => ((b.dataset.keep = ''), b);
  ui.hud = dt => {
    if (started) hud.update(dt);
  };
  function hold(v: boolean) {
    held = v;
    ctx.events.emit('ui', 'tap');
    ctx.events.emit('pause', v);
  }
  play.onKey = c => {
    if (c === 'Space') hold(!held);
    else if (c === 'KeyN') play.s.phase === 'calm' && play.do({ do: 'wave' });
    else if (c === 'Equal' || c === 'Minus') input.zoom(c === 'Equal' ? 1 : -1);
    else if (c === 'KeyX') ctx.run.speed = ctx.run.speed === 1 ? 2 : 1;
    else return false;
    return true;
  };
  const keepSafe = (now = false) => {
    since = 0;
    if (started && fallen < 0 && ctx.sim.state.phase !== 'over') void save(ctx.sim.level, ctx.sim.snapshot(), now);
  };
  function run(sim: Sim, resumed: boolean) {
    started = true;
    held = false;
    fallen = -1;
    ctx.run.speed = 1;
    play.reset();
    play.enabled = true;
    ctx.use(sim);
    const m = sim.level.castle;
    stage.look(m.x + 0.5, m.z + 0.5, 1);
    hud.reset();
    ui.hideTitle();
    document.body.classList.remove('fallen');
    ctx.events.emit('start', { resumed });
    // в бой возвращаемся на паузе: сначала осмотреться
    if (resumed && sim.state.phase === 'wave') held = true;
    void navigator.storage?.persist?.().catch(() => false);
    keepSafe();
  }
  const begin = (seed = Math.floor(Math.random() * 1e6) + 1) => run(createSim(makeLevel(seed)), false);
  function leave() {
    keepSafe(true);
    started = false;
    play.enabled = false;
    play.reset();
    saved = ctx.sim.state.phase === 'over' ? null : { level: ctx.sim.level, state: ctx.sim.snapshot() };
    demo();
  }
  /** За заставкой идёт бой на готовой карте. */
  function demo() {
    const sim = createSim(makeLevel(7)),
      m = sim.level.castle,
      s = sim.state;
    s.points = 5000;
    sim.level.hills
      .flatMap(h => h.slots.slice(0, 1))
      .sort((a, b) => Math.hypot(a.x - m.x, a.z - m.z) - Math.hypot(b.x - m.x, b.z - m.z))
      .slice(0, 5)
      .forEach((cell, i) => {
        sim.act({ do: 'build', kind: (['spark', 'flame', 'frost'] as const)[i % 3], cell });
      });
    s.castle.hp = s.castle.maxHp = 1e9;
    for (let i = 0; i < 4; i++) {
      sim.act({ do: 'wave' });
      for (let k = 0; k < 9000 && s.phase === 'wave' && i < 3; k++) sim.step();
    }
    for (let k = 0; k < 500; k++) sim.step();
    ctx.use(sim);
    document.body.classList.remove('fallen');
    ui.title({
      resume: saved && { wave: saved.state.wave },
      best: best(),
      on: w => {
        ctx.audio.unlock();
        if (w === 'resume' && saved) run(createSim(saved.level, saved.state), true);
        else begin();
      },
    });
  }
  function ending() {
    const s = ctx.sim.state,
      e = epilogue(s),
      won = record({ wave: s.wave, score: s.score }),
      time = `${Math.floor(s.time / 60)}:${String(Math.floor(s.time % 60)).padStart(2, '0')}`,
      seed = ctx.sim.level.seed,
      cell = (v: string, n: string) => el('div', '', el('b', '', v), el('small', '', n)),
      m = ui.modal(
        'end',
        el('h2', '', e.title),
        el('p', 'why', e.why),
        el('div', 'sums', cell(String(s.wave), 'волна'), cell(time, 'продержались'), cell(fmt(s.score), won ? 'очков, рекорд' : 'очков')),
        e.lines.length ? el('ul', '', ...e.lines.map(l => el('li', '', l))) : null,
        e.advice ? el('p', 'advice', e.advice) : null,
        el(
          'div',
          'acts',
          btn('Новая карта', () => (m.close(), begin())),
          btn('Та же карта', () => (m.close(), begin(seed)), ''),
        ),
      );
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return;
    keepSafe(true);
    if (started && ctx.sim.state.phase === 'wave') held = true;
  });
  addEventListener('pagehide', () => keepSafe(true));
  document.addEventListener('pointerdown', () => ctx.audio.unlock(), { capture: true });
  document.addEventListener('keydown', () => ctx.audio.unlock(), { capture: true });
  void load()
    .then(s => (saved = s))
    .finally(() => started || demo());
  return {
    play,
    begin,
    busy: () => input.busy(),
    on(events) {
      if (!started) return;
      hud.on(events);
      for (const e of events)
        if (e.e === 'calm') keepSafe();
        else if (e.e === 'fall') {
          fallen = 0;
          play.reset();
          play.enabled = false;
          document.body.classList.add('fallen');
          ctx.events.emit('over', null);
          void wipe();
        }
    },
    update(dt) {
      input.update(dt);
      if (!started) {
        // заставка: камера медленно ходит вокруг замка
        drift += dt;
        const m = ctx.sim.level.castle;
        // на снимках (bare) камерой управляет съёмка
        if (!document.body.classList.contains('bare')) stage.look(m.x + 0.5 + Math.sin(drift * 0.05) * 5, m.z + 0.5 + Math.cos(drift * 0.04) * 4, innerWidth > innerHeight ? 1 : -3);
        if (ctx.sim.state.phase === 'calm') ctx.sim.act({ do: 'wave' });
      } else if ((since += dt) > 10) keepSafe();
      play.update(dt);
      if (fallen >= 0 && (fallen += dt) > 5.5) {
        fallen = -1;
        started = false;
        saved = null;
        ending();
      }
      if (started || !document.body.classList.contains('bare')) ctx.run.paused = started ? (held || ui.open) && fallen < 0 : ui.open;
    },
  };
}
