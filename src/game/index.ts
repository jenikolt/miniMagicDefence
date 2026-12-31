// Ход игры: заставка с показательным боем, партия, пауза, сохранение, падение замка.
import type { Ctx, Level, Part, Sim } from '../core/types';
import type { Stage } from '../core/stage';
import type { Shell } from '../ui';
import { bindInput } from '../core/input';
import { createSim, makeLevel } from '../sim';
import { createHud } from '../ui/hud';
import { btn, el, fmt } from '../ui/dom';
import { Play } from './play';
import { Vault, mapId, mute, taught, type Best, type Game } from './vault';
import { chooser, clock, confirm, library, notesOf } from '../ui/maps';
import { epilogue, mapName } from './content';
import { createBench } from './bench';
export function createGame(ctx: Ctx): Part & { busy(): boolean; begin(seed?: number, lesson?: boolean): void; play: Play } {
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
    /** Уже сказали, что браузер не сохраняет. */
    warned = false,
    /** Бой страницы ?test: ничего не сохраняет, не стирает и не идёт в рекорд. */
    trial = false;
  const vault = new Vault();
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
      const l = ctx.sim.level,
        star = btn(vault.has(mapId(l)) ? 'Карта сохранена' : 'Сохранить карту', () => void keepMap(l, star), '');
      star.disabled = vault.has(mapId(l));
      // пробный бой страницы ?test не сохраняется: ни карту, ни партию не обещаем
      ui.settings([keep(el('details', 'about', el('summary', '', mapName(l)), el('ul', 'notes', ...notesOf(l)))), ...(trial ? [] : [keep(star)]), keep(btn('Как играть', () => ui.help(), '')), keep(btn('Справочник', () => ui.guide(), '')), btn(trial ? 'Прервать проверку' : 'Выйти, партия сохранится', () => leave(), 'quiet')]);
    },
    zoom: d => input.zoom(d),
    taught: () => taught.set(),
  });
  const keep = <T extends HTMLElement>(b: T) => ((b.dataset.keep = ''), b);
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
    else if (c === 'KeyH') ui.guide();
    else if (c === 'KeyX') ctx.run.speed = ctx.run.speed === 1 ? 2 : 1;
    else return false;
    return true;
  };
  const keepSafe = (now = false) => {
    since = 0;
    const s = ctx.sim.state;
    // нетронутую карту в список не кладём
    if (!started || trial || fallen >= 0 || s.phase === 'over' || !(s.wave || s.stats.built || s.stats.relays)) return;
    void vault.save(ctx.sim.level, ctx.sim.snapshot(), now).then(ok => {
      if (ok || warned || now) return;
      warned = true;
      play.say('Браузер не даёт сохранять: партия живёт, пока открыта страница', true);
    });
  };
  function run(sim: Sim, resumed: boolean, test = false) {
    started = true;
    trial = mute.on = test;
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
    if (resumed && !test && sim.state.phase === 'wave') held = true;
    if (test) return;
    void navigator.storage?.persist?.().catch(() => false);
    keepSafe();
  }
  async function keepMap(l: Level, b: HTMLButtonElement, best: Best | null = null) {
    b.disabled = true;
    b.textContent = (await vault.keep(l, best)) ? 'Карта сохранена' : 'Браузер не сохранил';
    ctx.events.emit('ui', 'pick');
  }
  const roll = () => Math.floor(Math.random() * 1e6) + 1,
    fresh = (l: Level) => run(createSim(l), false),
    /** Сразу партия на карте с этим зерном: снимки и проверки. */
    begin = (seed = roll(), lesson = false) => fresh(makeLevel(seed, lesson));
  /** Начатую на этой карте партию молча не стираем. */
  function start(l: Level, cancel: () => void) {
    const old = vault.games.find(g => g.id === mapId(l) && g.state);
    if (!old) return fresh(l);
    cancel();
    confirm(ui, 'Начать заново?', `На этой карте уже есть партия${old.state!.wave ? `, волна ${old.state!.wave}` : ''}. Новая займёт её место.`, 'Начать заново', () => fresh(l));
  }
  const pick = (cancel: () => void) => chooser(ui, { level: makeLevel(roll()), best: null, next: () => makeLevel(roll()), play: l => start(l, cancel), cancel }),
    replay = (l: Level, best: Best | null, cancel: () => void) => chooser(ui, { level: l, best, next: null, play: q => start(q, cancel), cancel }),
    resume = (g: Game) => run(createSim(g.level, g.state!), true),
    /** Первая партия — на учебной карте. */
    newGame = (cancel: () => void) => (taught.get() || vault.games.length || vault.maps.length ? pick(cancel) : begin(undefined, true)),
    shelf = (cancel: () => void) =>
      library(ui, () => ({
        games: vault.games,
        maps: vault.maps,
        resume,
        replay: (l, best) => replay(l, best, cancel),
        dropGame: g => vault.dropGame(g.id),
        dropMap: q => vault.dropMap(q.id),
        lesson: () => begin(undefined, true),
        cancel,
      }));
  function leave() {
    keepSafe(true);
    started = trial = mute.on = false;
    bench.stop();
    play.enabled = false;
    play.reset();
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
    title();
  }
  function title() {
    const g = vault.games.find(g => g.state);
    ui.title({
      resume: g ? { wave: g.state!.wave, name: mapName(g.level) } : null,
      best: vault.best(),
      shelf: vault.games.length + vault.maps.length > 0,
      on: w => {
        ctx.audio.unlock();
        if (w === 'resume' && g) resume(g);
        else if (w === 'shelf') shelf(title);
        else newGame(title);
      },
    });
  }
  const bench = createBench(
    ctx,
    ui,
    s => run(s, true, true),
    () => demo(),
  );
  function ending() {
    const s = ctx.sim.state,
      e = epilogue(s, ctx.sim.level),
      level = ctx.sim.level,
      mine: Best = { wave: s.wave, score: s.score, time: s.time },
      won = vault.record(level, mine),
      // после окна итога под ним снова заставка
      home = () => demo(),
      cell = (v: string, n: string) => el('div', '', el('b', '', v), el('small', '', n)),
      star = btn(vault.has(mapId(level)) ? 'Карта сохранена' : 'Сохранить карту', () => void keepMap(level, star, mine), ''),
      m = ui.modal(
        'end',
        el('p', 'place', mapName(level)),
        el('h2', '', e.title),
        el('p', 'why', e.why),
        el('div', 'sums', cell(String(s.wave), 'волна'), cell(clock(s.time), 'продержались'), cell(fmt(s.score), won.all ? 'очков, рекорд' : won.map ? 'очков, рекорд карты' : 'очков')),
        e.lines.length ? el('ul', '', ...e.lines.map(l => el('li', '', l))) : null,
        won.was ? el('p', 'was', `Прежний рекорд этой карты: волна ${won.was.wave}, ${fmt(won.was.score)} очков`) : null,
        e.advice ? el('p', 'advice', e.advice) : null,
        el(
          'div',
          'acts',
          btn('Новая карта', () => (m.close(), home(), pick(() => {}))),
          btn('Та же карта', () => (m.close(), fresh(level)), ''),
          star,
          btn('В начало', () => (m.close(), home()), 'quiet'),
        ),
      );
    star.disabled = vault.has(mapId(level));
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return;
    keepSafe(true);
    if (started && !trial && ctx.sim.state.phase === 'wave') held = true;
  });
  addEventListener('pagehide', () => keepSafe(true));
  document.addEventListener('pointerdown', () => ctx.audio.unlock(), { capture: true });
  document.addEventListener('keydown', () => ctx.audio.unlock(), { capture: true });
  void vault
    .load()
    .catch(() => {})
    .finally(() => started || (demo(), new URLSearchParams(location.search).has('test') && bench.page()));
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
          if (!trial) void vault.dropGame(mapId(ctx.sim.level));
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
      if (trial && bench.running) bench.frame(performance.now(), held || ui.open);
      if (trial && started && !bench.running) {
        trial = mute.on = started = play.enabled = false;
        play.reset();
      }
      if (fallen >= 0 && (fallen += dt) > 5.5) {
        fallen = -1;
        started = false;
        ending();
      }
      if (started || !document.body.classList.contains('bare')) ctx.run.paused = started ? (held || ui.open) && fallen < 0 : ui.open;
    },
  };
}
