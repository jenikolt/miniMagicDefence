// Панель боя: состояние сверху, действия снизу, подписи у входов и стрелки у края экрана.
import type { Ctx } from '../core/types';
import type { Play } from '../game/play';
import type { Cell, EnemyKind, SimEvent, TowerKind } from '../sim/schema';
import { isBoss } from '../sim/bosses';
import { bestPath } from '../sim/aid';
import { BOSSES, COMBOS, ENEMIES, FROM, LESSONS, RELAY, forked, TOWERS, type Lesson } from '../game/content';
import { groundY } from '../core/layout';
import type { Shell } from './index';
import { btn, el, flag, fmt, html, text } from './dom';
import { icon } from './icons';
import { thumb } from './thumb';
import { createTray } from './tray';
import { advise, type Advice } from '../game/advice';
import { bestKind } from '../sim/hint';
import { bestMast } from '../sim/masts';
import { known, prismKnown } from '../game/vault';
import { ROAM } from '../sim/numbers';
export const NEXT_WAVE = 'Начать волну';
const next = (e: HTMLElement, on: boolean) => {
    if ((e.dataset.next !== undefined) !== on) {
      if (on) e.dataset.next = '';
      else delete e.dataset.next;
    }
  };
export function createHud(ctx: Ctx, ui: Shell, play: Play, act: { wave(): void; pause(): void; speed(): void; menu(): void; zoom(d: number): void; taught(): void }) {
  const root = html(
    'div',
    'hud',
    `<header><div class="stat"><span id="h-wave"></span><span id="h-hp" title="Здоровье замка">${icon('heart')}<b></b><em id="h-field" title="Защитное поле" hidden></em><i><u></u></i></span><span id="h-pts" title="Кошелёк">${icon('coin')}<b></b></span></div>
     <button type="button" id="h-mana" title="Источник и кристаллы">${icon('mana')}<span class="flow"><b></b><small></small></span><span class="store"><i><u></u></i><small></small></span></button>
     <div id="lords"></div><nav></nav></header><p id="goal" role="status"><b></b><small></small></p><div id="marks"></div><div id="toast" role="alert"></div><footer><div id="gems" role="group" aria-label="Кристаллы замка"></div><div id="dock"><div id="tray"></div><div id="spells" role="group" aria-label="Заклинания"></div></div></footer>`,
  );
  ui.root.prepend(root);
  const q = <T extends HTMLElement = HTMLElement>(s: string) => root.querySelector(s) as T,
    nav = q('nav'),
    tray = q('#tray'),
    dock = q('#dock'),
    marks = q('#marks'),
    toast = q('#toast'),
    goal = q('#goal'),
    gems = q('#gems'),
    ib = (n: string, label: string, on: () => void) => {
      const b = html('button', '', icon(n)) as HTMLButtonElement;
      b.type = 'button';
      b.title = label;
      b.setAttribute('aria-label', label);
      b.onclick = on;
      nav.append(b);
      return b;
    },
    pause = ib('pause', 'Пауза (пробел)', act.pause),
    speed = ib('fast', 'Скорость ×2', act.speed);
  ib('menu', 'Меню', act.menu);
  q('#h-mana').onclick = () => play.select('castle');
  // ——— кнопка волны
  const go = btn('', act.wave, 'go');
  go.id = 'go';
  go.innerHTML = `<b></b><small></small>`;
  dock.append(go);
  interface Mark {
    e: HTMLElement;
    arrow: HTMLElement;
    x: number;
    y: number;
    z: number;
    left: number;
    edge: boolean;
    /** Где стоит на экране: середина и половины сторон. */
    at: { x: number; y: number; w: number; h: number };
  }
  const list = new Map<string, Mark>(),
    helm = html('button', 'gem', icon('wing')) as HTMLButtonElement;
  helm.type = 'button';
  helm.id = 'helm';
  helm.title = helm.ariaLabel = 'Вести замок (G)';
  helm.hidden = true;
  q('footer').append(helm);
  const muster = html('button', 'gem', icon('rally') + '<b></b>') as HTMLButtonElement;
  muster.type = 'button';
  muster.id = 'rally';
  muster.title = muster.ariaLabel = 'Лучи к врагам (V)';
  muster.hidden = true;
  muster.onclick = () => play.rally();
  q('footer').append(muster);
  // a tick later: opening the card changes the panel height
  let seek = 0;
  play.lead = () => {
    play.select('castle');
    seek = play.sel === 'castle' ? 2 : 0;
  };
  helm.onclick = () => play.lead();
  function mark(id: string, cls: string, body: () => (Node | string)[], x: number, y: number, z: number, left = 1e9, edge = true) {
    let m = list.get(id);
    if (!m) {
      const arrow = el('i', 'arrow'),
        e = el('div', 'mark ' + cls, arrow, ...body());
      marks.append(e);
      list.set(id, (m = { e, arrow, x, y, z, left, edge, at: { x: -999, y: -999, w: 0, h: 0 } }));
    }
    Object.assign(m, { x, y, z, left });
    return m;
  }
  function unmark(prefix: string) {
    for (const [k, m] of list)
      if (k.startsWith(prefix)) {
        m.e.remove();
        list.delete(k);
      }
  }
  /** Свободное от панелей место. На низком экране кристаллы стоят столбцом слева от карточек. */
  function room() {
    const g = gems.getBoundingClientRect(),
      d = q('#dock').getBoundingClientRect().top,
      beside = g.bottom > d;
    return { top: goal.getBoundingClientRect().bottom + 14, bottom: (beside ? d : Math.min(d, g.top)) - 18, left: beside ? g.right : 0 };
  }
  /** Видна ли клетка и не под панелью ли она. */
  function seen(c: Cell) {
    const q = ctx.stage.project(c.x + 0.5, groundY(ctx.sim.level, c.x + 0.5, c.z + 0.5), c.z + 0.5),
      f = room();
    return q.x > f.left + 30 && q.x < innerWidth - 30 && q.y > f.top + 20 && q.y < f.bottom - 20;
  }
  /** Первая башня: ближайшая к замку площадка на экране, чтобы не искать её за краем. */
  function nearSeen() {
    const { castle: m, hills } = ctx.sim.level,
      d = (c: Cell) => Math.hypot(c.x - m.x, c.z - m.z);
    return hills.flatMap(h => h.slots).filter(c => ctx.sim.route(c) && seen(c)).sort((a, b) => d(a) - d(b))[0] ?? null;
  }
  /** Показать место карты посередине свободного места, а не под панелью. */
  function show(x: number, y: number, z: number) {
    const { top, bottom } = room();
    ctx.stage.look(x, z, y, (top + bottom) / 2);
  }
  function placeMarks(dt: number) {
    const { top, bottom, left } = room();
    for (const [k, m] of list) {
      if ((m.left -= dt) <= 0) {
        m.e.remove();
        list.delete(k);
        continue;
      }
      const p = ctx.stage.project(m.x, m.y, m.z),
        w = k === 'home' || k.startsWith('point') ? 40 : Math.max(24, m.e.offsetWidth / 2 + (k.startsWith('squad') ? 26 : 10)),
        x = Math.min(innerWidth - w, Math.max(left + w, p.x)),
        // у меток отрядов есть высота: строка на каждый вид врага
        tall = k.startsWith('squad') ? 40 : k.startsWith('gate') ? 22 * (m.e.children.length - 1) : k.startsWith('point') ? 24 : 0,
        low = !(helm.hidden && muster.hidden) && x + w > innerWidth - (helm.hidden || muster.hidden ? 64 : 122) ? bottom - 48 : bottom,
        y0 = Math.min(low - tall, Math.max(top + tall, p.y)),
        // стрелка к месту за краем экрана не ложится на подпись входа: встаёт под ней, а внизу экрана — над ней
        g = (k === 'home' || k.startsWith('point')) && (p.x !== x || p.y !== y0) ? [...list].find(([n, o]) => n.startsWith('gate') && !o.e.hidden && Math.abs(o.at.x - x) < o.at.w + 24 && Math.abs(o.at.y - y0) < o.at.h + 26)?.[1].at : null,
        y = !g ? y0 : g.y + g.h + 28 < bottom - tall ? g.y + g.h + 28 : g.y - g.h - 28,
        // рамка дальше этого от цели уже показывает на соседа: тогда стрелка
        off = Math.hypot(x - p.x, y - p.y) > (k.startsWith('point') ? 16 : 24);
      m.at = { x, y, w: w - 10, h: tall + 22 };
      m.e.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`;
      if (k.startsWith('point')) play.wishAt = off ? null : { x, y };
      m.e.hidden = off && !m.edge;
      flag(m.e, 'off', off);
      if (off) m.arrow.style.transform = `rotate(${Math.atan2(p.y - y, p.x - x)}rad)`;
    }
  }
  const panel = createTray(ctx, play, root, tray, q('#spells'));
  // ——— кристаллы
  function chips() {
    const cs = play.s.crystals;
    while (gems.children.length > cs.length) gems.lastElementChild!.remove();
    cs.forEach((c, i) => {
      let b = gems.children[i] as HTMLButtonElement | undefined;
      if (!b) {
        b = html('button', 'gem', `${icon('mana')}<span></span>`) as HTMLButtonElement;
        b.type = 'button';
        b.onclick = () => play.select({ crystal: cs[i] ? play.s.crystals[i].id : 0 });
        gems.append(b);
      }
      const r = play.relay(c.tower),
        t = play.tower(c.tower) ?? (r && { kind: 'relay' as const, hungry: false }),
        k = t ? t.kind + (t.hungry ? '!' : '') : '';
      if (b.dataset.k !== k) {
        b.dataset.k = k;
        b.lastElementChild!.innerHTML = t ? icon(t.kind) : '';
        b.title = t ? `Кристалл ${i + 1}: ${t.kind === 'relay' ? RELAY.name : TOWERS[t.kind].name}` : `Кристалл ${i + 1} свободен`;
        b.setAttribute('aria-label', b.title);
        flag(b, 'free', !t);
      }
      flag(b, 'on', play.gem?.id === c.id || play.pulling === c.id);
    });
  }
  let iced = false;
  function aloft() {
    const r = play.s.roam;
    helm.hidden = r?.since == null;
    muster.hidden = play.s.phase === 'over' || play.s.crystals.length < 3 || play.s.towers.length < 3;
    const wait = Math.ceil(play.rallyLeft());
    flag(muster, 'cool', wait > 0);
    text(muster.lastElementChild!, wait > 0 ? String(wait) : '');
    if (!muster.hidden && !lesson && play.s.phase === 'wave' && play.s.wave > 2 && toastLeft < 0 && !known.has('rally')) {
      known.add('rally');
      say('Новая кнопка справа: все лучи сразу к башням, рядом с которыми враги');
    }
    if (!r || helm.hidden) return;
    flag(helm, 'on', play.sel === 'castle');
    const c = ctx.entities.castle(),
      near = seen({ x: Math.floor(c.x), z: Math.floor(c.z) });
    if (!near) mark('home', 'home', () => [html('span', '', icon('heart'))], c.x, c.y + 1.6, c.z, 0.3);
    if (seek > 0 && --seek === 0 && !near) show(c.x, c.y + 1, c.z);
    if (!iced && r.ice.some(q => q.solid)) {
      iced = true;
      say('Вода под замком замёрзла: по льду придут враги. Улетите — лёд растает');
    }
  }
  let plan = -1;
  const met = new Set<EnemyKind>();
  /** Кто подписан у входа. Подпись касания не ловит: башня под ней и перетаскивание карты важнее. */
  const squad = new Map<string, EnemyKind[]>();
  play.who = (x, y) => {
    for (const [id, kinds] of squad)
      for (const e of list.get(id)?.e.querySelectorAll(':scope > span') ?? []) {
        const r = e.getBoundingClientRect();
        if (x >= r.left - 4 && x <= r.right + 4 && y >= r.top - 4 && y <= r.bottom + 4) return () => ui.guide(kinds);
      }
    return null;
  };
  function gates() {
    const s = play.s,
      show = s.phase === 'calm' ? s.next.n : 0;
    squads();
    // пока отряд не вышел, подпись у входа остаётся
    if (!show && s.phase === 'wave' && !s.enemies.length) return;
    if (show === plan) return;
    plan = show;
    unmark('gate');
    if (!show) return;
    const by = new Map<number, Map<EnemyKind, number>>();
    for (const g of s.next.groups) {
      const m = by.get(g.gate) ?? new Map<EnemyKind, number>();
      m.set(g.kind, (m.get(g.kind) ?? 0) + g.count);
      by.set(g.gate, m);
    }
    for (const [g, m] of by) {
      const gate = ctx.sim.level.gates[g],
        n = ctx.sim.level.size / 2,
        // подпись чуть внутри карты, чтобы не лежала на тумане
        x = gate.cell.x + Math.sign(n - gate.cell.x) * 2.5 * +(Math.abs(n - gate.cell.x) > 3) + 0.5,
        z = gate.cell.z + Math.sign(n - gate.cell.z) * 2.5 * +(Math.abs(n - gate.cell.z) > 3) + 0.5;
      // касание отряда: кто это и чем его бить
      mark('gate' + g, 'gate', () => [...m].sort((a, b) => +isBoss(b[0]) - +isBoss(a[0])).map(([k, c]) => el('span', isBoss(k) ? 'lead' : '', thumb(ctx, k), el('b', '', isBoss(k) ? BOSSES[k].short : '×' + c))), x, 0.6, z);
      squad.set('gate' + g, [...m.keys()]);
    }
  }
  /** Отряды по входам: где передние и сколько всего. */
  let fronts: { gate: number; n: number }[] = [];
  /** Откуда идут: одна-две стороны словами, больше — «отовсюду». */
  const ways = () => {
    const from = [...new Set(fronts.map(f => FROM[ctx.sim.level.gates[f.gate].side]))];
    return from.length > 2 ? 'отовсюду' : from.join(' и ');
  };
  function squads() {
    const s = play.s,
      { gates, castle: m } = ctx.sim.level,
      by = gates.map((_, gate) => ({ gate, n: 0, x: 0, z: 0, d: 1e9 }));
    if (s.phase === 'wave')
      for (const e of s.enemies) {
        const side = by.reduce((a, b) => (Math.hypot(gates[b.gate].cell.x - e.x, gates[b.gate].cell.z - e.z) < Math.hypot(gates[a.gate].cell.x - e.x, gates[a.gate].cell.z - e.z) ? b : a)),
          d = Math.hypot(e.x - m.x - 0.5, e.z - m.z - 0.5);
        side.n++;
        if (d < side.d) Object.assign(side, { x: e.x, z: e.z, d });
      }
    fronts = by.filter(g => g.n);
    for (const g of by) {
      const p = g.n ? ctx.stage.project(g.x, 0.6, g.z) : null;
      if (!p || (p.x > 0 && p.y > 0 && p.x < innerWidth && p.y < innerHeight)) unmark('squad' + g.gate);
      else text(mark('squad' + g.gate, 'gate squad', () => [el('span', '', el('b'))], g.x, 0.6, g.z).e.querySelector('b')!, String(g.n));
    }
  }
  /** Землекоп вот-вот выйдет за краем экрана: метка у края. На экране место выхода рисуют эффекты. */
  function exits() {
    const c = ctx.sim.level.castle,
      by = new Map<string, Cell>();
    for (const e of play.s.enemies) if (e.layer === 'under' && e.goal && (e.rise > 0 || Math.hypot(e.x - e.goal.x - 0.5, e.z - e.goal.z - 0.5) < 5)) by.set(`${e.goal.x},${e.goal.z}`, e.goal);
    for (const [k, g] of [...by].sort((a, b) => Math.hypot(a[1].x - c.x, a[1].z - c.z) - Math.hypot(b[1].x - c.x, b[1].z - c.z)).slice(0, 3))
      if (!seen(g)) mark('exit' + k, 'alarm', () => [html('span', '', icon('digger'))], g.x + 0.5, 0.4, g.z + 0.5, 0.5);
  }
  // ——— вожак: здоровье сверху, замах мигает; касание подводит к нему камеру
  const lords = q('#lords');
  function chiefs() {
    const on = play.s.enemies.filter(e => isBoss(e.kind)).slice(0, 2);
    while (lords.children.length > on.length) lords.lastElementChild!.remove();
    on.forEach((e, i) => {
      let b = lords.children[i] as HTMLButtonElement | undefined;
      if (!b) {
        b = html('button', 'lord', '<span></span><b></b><i><u></u></i>') as HTMLButtonElement;
        b.type = 'button';
        lords.append(b);
      }
      if (b.dataset.id !== String(e.id)) {
        b.dataset.id = String(e.id);
        b.firstElementChild!.innerHTML = icon(e.kind);
        text(b.children[1], ENEMIES[e.kind].name);
        b.title = b.ariaLabel = `Вожак: ${ENEMIES[e.kind].name}. Показать`;
        b.onclick = () => {
          const o = play.s.enemies.find(o => o.id === e.id);
          if (o) show(o.x, 0.6, o.z);
        };
      }
      bar(b.querySelector('u')!, e.hp / e.maxHp);
      flag(b, 'omen', e.omen > 0);
      if (e.omen > 0 && e.mark && !seen({ x: Math.floor(e.mark.x), z: Math.floor(e.mark.z) })) mark('omen' + e.id, 'alarm', () => [html('span', '', icon(e.kind))], e.mark.x, 0.6, e.mark.z, 0.5);
    });
  }
  const bossNear = (s = play.s) => s.next.groups.find(g => isBoss(g.kind))?.kind ?? null;
  /** Новый враг: показать и сказать, чем бить. */
  let metWave = 0,
    metLeft = 0;
  function meet() {
    const s = play.s;
    if (s.phase !== 'calm') return null;
    // вожака объявляем каждый раз, даже знакомого
    const lord = bossNear();
    if (lord) return lord;
    const seen = new Set(Object.entries(s.stats.kills).flatMap(([k, n]) => (n ? [k] : [])));
    return s.next.groups.map(g => g.kind).find(k => !seen.has(k) && !(s.next.n > 1 && met.has(k))) ?? null;
  }
  /** Кочующий замок: сколько секунд ещё висит сказанное в затишье. */
  let roamLeft = 0;
  function roamWord(): [string, string] | null {
    const s = play.s,
      r = s.roam;
    if (!r || s.phase !== 'calm' || roamLeft <= 0) return null;
    if (r.since === null) {
      const p = ctx.sim.price({ do: 'rise' });
      if (!s.wave) return ['Этот замок умеет летать', `Взлёт стоит ${fmt(p)} очков, он в карточке замка: коснитесь его. Когда купить, решаете вы`];
      return s.points >= p ? ['Очков хватает на взлёт', 'Коснитесь замка. Сесть обратно будет нельзя'] : null;
    }
    const k = ctx.sim.learnt(s.next.n);
    if (k <= 0 || ctx.sim.learnt(s.next.n - 1) >= 1) return null;
    return k < 1
      ? ['Враги приспосабливаются к полёту', 'Часть пехоты несёт копья: они достанут замок. Стай и панцирников всё меньше']
      : ['Войско перестроилось', 'Вся пехота с копьями, летунов и осадных больше. Стаи и панцирники ушли'];
  }
  /** Меток «башню ломают» не больше трёх: остаются самые побитые. */
  function worst(id: number) {
    const hp = (n: number) => play.tower(n)?.hp ?? play.relay(n)?.hp ?? 1e9,
      on = [...list.keys()].filter(k => /^hit\d/.test(k)).map(k => +k.slice(3)).filter(n => n !== id);
    if (on.length < 3) return true;
    const top = on.sort((a, b) => hp(b) - hp(a))[0];
    if (hp(top) <= hp(id)) return false;
    unmark('hit' + top);
    return true;
  }
  let quiet = 0,
    lastActed = 0,
    lesson: Lesson | null = null,
    done = new Set<string>(),
    report = '',
    reportLeft = 0,
    tip: Advice | null = null;
  // совет пересчитываем после каждого действия и изредка сам: чтобы не мигал и не стоил кадра
  let adv: Advice | null = null,
    kindNow: TowerKind = 'spark',
    slotNow: ReturnType<typeof play.freeSlot> = null,
    advLeft = 0,
    advAge = 0,
    lessonAge = 0,
    tipFor = -1,
    tipCalm = true,
    advKey = '',
    toolSeen: typeof play.tool = null,
    aimLeft = 0;
  const skip = btn('Пропустить обучение', () => {
    for (const l of LESSONS) if (!l.once) done.add(l.id);
    act.taught();
  }, '');
  skip.id = 'skip';
  goal.append(skip);
  /** Секунд: сколько представляем нового врага и сколько не меньше висит совет. */
  const MEET = 8,
    ROAM_READ = 8,
    READ = 4;
  function coach(dt: number) {
    const s = play.s;
    skip.hidden = !ctx.sim.level.mission.lesson || s.wave > 2 || LESSONS.every(l => l.once || done.has(l.id));
    if (ctx.sim.level.mission.lesson && s.wave > 2) act.taught();
    // сделал дело — отчёт о волне больше не заслоняет следующий шаг
    if (play.acted !== lastActed) reportLeft = 0;
    quiet = play.acted !== lastActed ? 0 : quiet + dt;
    lastActed = play.acted;
    const level = ctx.sim.level;
    for (const l of LESSONS)
      if (!done.has(l.id) && l.ready(s, level) && l.done(s, level)) {
        done.add(l.id);
        if (l.id === 'prism') prismKnown.set();
      }
    const kind = meet(),
      due = LESSONS.find(l => !done.has(l.id) && l.ready(s, level)) ?? null;
    // нового врага представляем сразу после отчёта о волне: невыполненный урок подождёт
    if (kind && s.next.n > 1 && metWave !== s.next.n) {
      metWave = s.next.n;
      metLeft = MEET;
    }
    const wing = lesson ? null : roamWord();
    if (wing && reportLeft <= 0) roamLeft -= dt;
    const fresh = !wing && !!kind && s.next.n > 1 && metLeft > 0;
    if (fresh && reportLeft <= 0) metLeft -= dt;
    const calmNow = s.phase === 'calm',
      same = tipFor === play.acted && tipCalm === calmNow;
    // урок и совет держатся, пока их можно прочесть, если игрок ничего не сделал и дело ещё не сделано
    if (fresh) lesson = null;
    // урок не перебивает и совет, который только что появился
    else if (lesson !== due && !(lesson ? same && lessonAge < READ && !lesson.done(s, level) : tip && same && advAge < READ)) {
      lesson = due;
      lessonAge = 0;
    }
    lessonAge += dt;
    let a = '',
      b = '';
    const key = [play.spell, play.book, play.acted, lesson?.id, ctx.sim.level.seed, s.phase, s.wave, s.towers.length, play.tool].join();
    if ((advLeft -= dt) <= 0 || key !== advKey) {
      advKey = key;
      advLeft = 0.8;
      const now = lesson?.point === 'relay' ? null : advise(ctx),
        holds = adv && same && advAge < READ && !(now?.urgent && !adv.urgent && advAge > 2) && (!adv.command || ctx.sim.can(adv.command).ok);
      if (!holds || now?.goal === adv!.goal) {
        if (now?.goal !== adv?.goal) advAge = 0;
        adv = now;
        tipFor = play.acted;
        tipCalm = calmNow;
      }
      kindNow = adv?.kind ?? bestKind(ctx.sim);
      play.advised = adv?.spell ? 'spell' : kindNow;
      slotNow = adv?.cell ?? (lesson?.point === 'relay' ? (bestMast(ctx.sim)?.cell ?? null) : play.freeSlot());
      if (slotNow && !s.towers.length && !seen(slotNow)) slotNow = nearSeen() ?? slotNow;
    }
    advAge += dt;
    tip = lesson ? null : adv;
    reportLeft -= dt;
    if (reportLeft > 0 && !(lesson && lesson.point !== 'wave')) {
      a = report;
    } else if (lesson) {
      const w = lesson.say?.(s, level) ?? lesson;
      a = w.goal;
      if (quiet > 5 || lesson.point === 'slot' || lesson.point === 'relay') b = w.hint;
    } else if (wing) {
      [a, b] = wing;
    } else if (kind && s.next.n > 1 && (fresh || !tip?.next)) {
      a = isBoss(kind) ? `Вожак идёт ${FROM[level.gates[s.next.groups.find(g => g.kind === kind)!.gate].side]}: ${ENEMIES[kind].name}` : `Новый враг: ${ENEMIES[kind].many.toLowerCase()}`;
      b = `${ENEMIES[kind].about}. Чем бить: ${ENEMIES[kind].answer}.`;
    } else if (s.phase === 'calm') {
      a = tip?.goal ?? 'Всё готово к волне';
      b = tip?.hint ?? '';
    } else if (s.phase === 'wave') {
      a = tip?.goal ?? (fronts.length ? `Враги идут ${ways()}` : '');
      b = tip?.hint ?? '';
    }
    if (ctx.run.paused && s.phase === 'wave' && !ui.open) {
      a = 'Пауза';
      b = 'Можно строить и двигать лучи';
    }
    // башня уже в руке: куда её ставить, говорит нижняя панель
    if (play.tool || play.spell) b = '';
    if (a !== goal.children[0].textContent) play.log('goal', a);
    text(goal.children[0], a);
    text(goal.children[1], b);
    goal.hidden = !a;
    let to: { x: number; y: number; z: number } | null = null;
    // с заклинанием в руке касание колдует: на башню тогда не зовём, мерцает «Отмена»
    const busy = !!play.spell,
      p = lesson?.point ?? tip?.point,
      own = play.gem?.tower ?? -1,
      // кого улучшать и на какой путь: урок знает только, что пора выбрать
      grow = p === 'upgrade' ? (o => play.tower(o) ?? play.relay(o))(tip?.tower ?? (adv?.point === 'upgrade' ? adv.tower : undefined) ?? null)?.id ?? forked(s)?.id : undefined,
      grown = play.tower(grow ?? null),
      way = grown && (tip?.path ?? (adv?.tower === grow ? adv?.path : undefined) ?? bestPath(ctx.sim, grown)),
      chosen = (play.picked ?? play.mast)?.id,
      aimed = play.tower(adv?.point === 'tower' ? adv.tower! : null) ?? [...s.towers].filter(t => t.id !== own).sort((x, y) => play.need(y) - play.need(x))[0];
    if (((p === 'slot' && play.tool !== 'relay') || (p === 'relay' && play.tool === 'relay')) && play.tool && !play.cell) {
      const c = slotNow;
      if (c) to = { x: c.x + 0.5, y: groundY(ctx.sim.level, c.x + 0.5, c.z + 0.5), z: c.z + 0.5 };
    } else if (p === 'spell') {
      if (play.spell && play.spell === adv?.spell && adv.spot) to = { x: adv.spot.x, y: groundY(ctx.sim.level, adv.spot.x, adv.spot.z), z: adv.spot.z };
    } else if (busy) to = null;
    else if (p === 'crystal' && !play.gem) to = ctx.entities.crystal(s.crystals[0].id);
    else if (p === 'tower' || p === 'crystal') {
      if (aimed && play.picked?.id !== aimed.id) to = ctx.entities.muzzle(aimed.id);
    } else if (grow !== undefined && chosen !== grow) to = ctx.entities.muzzle(grow);
    else if ((p === 'source' || p === 'gem') && play.sel !== 'castle') {
      const c = ctx.entities.castle();
      to = { x: c.x, y: c.y + 3.6, z: c.z };
    }
    // призму ставят по метке: если она за кадром или под панелью, подводим камеру один раз
    if (play.tool !== toolSeen) {
      toolSeen = play.tool;
      if (to && play.tool === 'relay') aimLeft = 2;
    }
    // через кадр: карточка башни меняет высоту панели
    if (aimLeft > 0 && --aimLeft === 0 && to) {
      const q = ctx.stage.project(to.x, to.y, to.z),
        f = room();
      if (q.x < f.left + 30 || q.x > innerWidth - 30 || q.y < f.top + 20 || q.y > f.bottom - 20) show(to.x, to.y, to.z);
    }
    const sel = p === 'source' || p === 'gem' ? 'castle' : grow !== undefined ? { tower: grow } : p === 'tower' && aimed ? { tower: aimed.id } : null;
    if (!to) play.wishAt = null;
    play.wish = to && sel ? { sel, x: to.x, y: to.y, z: to.z } : null;
    if (to) {
      // за краем экрана вместо рамки — стрелка со значком цели
      const ico = p === 'source' || p === 'gem' ? 'heart' : p === 'relay' ? 'relay' : p === 'spell' ? play.spell! : p === 'slot' ? (play.tool ?? kindNow) : ((play.tower(grow ?? aimed?.id ?? null) ?? { kind: 'mana' }).kind as string),
        id = 'point-' + ico;
      for (const o of [...list.keys()]) if (o.startsWith('point-') && o !== id) unmark(o);
      const k = mark(id, 'point', () => [html('span', '', icon(ico))], to.x, to.y, to.z);
      k.e.dataset.next = '';
      const at = to;
      // метка у края: касание везёт туда камеру
      k.e.onclick = () => show(at.x, at.y, at.z);
    } else unmark('point');
    // мерцают и кнопки, до которых дошла очередь
    for (const c of tray.querySelectorAll<HTMLElement>('.card[data-kind]')) next(c, p === 'slot' && !play.tool && !c.classList.contains('poor') && c.dataset.kind === (tip?.kind ?? kindNow));
    const mastCard = tray.querySelector<HTMLElement>('.t-relay');
    if (mastCard) next(mastCard, p === 'relay' && !play.tool && !mastCard.classList.contains('poor'));
    // заклинание: книга, карточка в ней, у прилива — кнопка
    const want = p === 'spell' ? adv?.spell : undefined;
    for (const b of root.querySelectorAll<HTMLElement>('.spell')) next(b, b.dataset.spell === want && play.spell !== want && !b.classList.contains('poor'));
    const book = tray.querySelector<HTMLElement>('.t-spells');
    if (book) next(book, !!want && !book.classList.contains('poor'));
    const pour = root.querySelector<HTMLButtonElement>('#cast');
    if (pour) next(pour, !pour.hidden && !pour.disabled && play.spell === want);
    const place = root.querySelector<HTMLElement>('#place');
    if (place) next(place, !(place as HTMLButtonElement).disabled && !place.hidden);
    const src = root.querySelector<HTMLElement>('#c-source');
    if (src) next(src, p === 'source' && !src.classList.contains('poor'));
    const gem = root.querySelector<HTMLElement>('#c-crystal');
    if (gem) next(gem, p === 'gem' && !gem.classList.contains('poor'));
    for (const b of tray.querySelectorAll<HTMLElement>('.up, .fix')) next(b, grow !== undefined && chosen === grow && (!b.dataset.path || b.dataset.path === way) && !b.hidden && !b.classList.contains('poor'));
    const x = root.querySelector<HTMLElement>('#tray .x, #tray .shut');
    const start = p === 'wave' || (!lesson && !tip && s.phase === 'calm' && !play.tool);
    // на телефоне открытая карточка прячет кнопку волны: сначала закрыть её
    if (x) next(x, p === 'slot' || p === 'relay' || (p === 'spell' && !play.book) || (start && !go.offsetWidth));
    // башня в руке, а совет уже о другом: сначала отпустить её
    const no = root.querySelector<HTMLElement>('#tray .no');
    if (no) next(no, !!p && !play.cell && (play.spell ? play.spell !== want : p === 'slot' ? play.tool === 'relay' : p !== 'relay' || play.tool !== 'relay'));
    const giveB = root.querySelector<HTMLElement>('.give');
    if (giveB) next(giveB, p === 'tower' && !!aimed && play.picked?.id === aimed.id);
    next(go, start);
  }
  let toastLeft = 0;
  function say(s: string, bad = false) {
    text(toast, s);
    toast.className = 'on' + (bad ? ' bad' : '');
    toastLeft = 2.2 + s.length * 0.045;
  }
  play.say = say;
  const bar = (e: HTMLElement, k: number) => (e.style.transform = `scaleX(${Math.max(0, Math.min(1, k)).toFixed(3)})`);
  let slow = 0,
    flowShown = 0;
  return {
    say,
    reset() {
      list.clear();
      marks.replaceChildren();
      plan = -1;
      panel.reset();
      met.clear();
      for (const [k, n] of Object.entries(play.s.stats.kills)) if (n) met.add(k as EnemyKind);
      done = new Set(LESSONS.filter(l => (l.id === 'prism' ? prismKnown.get() : !l.once && play.s.wave > 3)).map(l => l.id));
      quiet = reportLeft = metWave = metLeft = 0;
      roamLeft = ROAM_READ;
      adv = lesson = null;
      seek = 0;
      iced = !!play.s.roam?.ice.length || !!play.s.roam?.drowned;
    },
    on(events: readonly SimEvent[]) {
      for (const e of events) {
        if (e.e === 'wave' && play.sel === 'castle' && !play.helm) play.sel = null;
        // отчёт о прошлой волне в новой уже не нужен
        if (e.e === 'wave') reportLeft = 0;
        if (e.e === 'calm') {
          play.sel = play.spell = null;
          play.book = false;
          const r = e.report;
          report = `Волна ${r.n} отбита: +${fmt(r.points)} очков${r.early ? `, за ранний вызов +${fmt(r.early)}` : ''}${r.towersLost ? `, потеряно башен: ${r.towersLost}` : ''}`;
          reportLeft = 2.6;
          roamLeft = ROAM_READ;
          for (const k of Object.keys(play.s.stats.kills) as EnemyKind[]) if (play.s.stats.kills[k]) met.add(k);
        } else if (e.e === 'strike') {
          const m = ctx.entities.castle();
          if (e.prey === 'castle') mark('hit-castle', 'alarm', () => [html('span', '', icon('heart'))], m.x, m.y + 1.6, m.z, 1.6);
          else {
            const p = ctx.entities.muzzle(e.prey);
            if (p && worst(e.prey)) mark('hit' + e.prey, 'alarm', () => [html('span', '', icon('fix'))], p.x, p.y + 1, p.z, 1.6);
          }
        } else if (e.e === 'gone') {
          unmark('hungry' + e.tower);
          unmark('hit' + e.tower);
          // обломки возвращают часть вложенного: показать, что вернулось
          const y = groundY(ctx.sim.level, e.cell.x + 0.5, e.cell.z + 0.5) + 0.8;
          if (e.points > 0) mark('back' + e.tower, 'back', () => [html('span', '', `${icon('coin')}<b>+${fmt(e.points)}</b>`)], e.cell.x + 0.5, y, e.cell.z + 0.5, 1.8, false);
        }
        else if (e.e === 'rise') {
          play.sel = null;
          roamLeft = ROAM_READ;
          say('Замок взлетает. Коснитесь его, потом места, куда лететь');
        } else if (e.e === 'guard' && e.broken) say('Защитное поле пробито: удары идут по стенам', true);
        else if (e.e === 'combo' && e.first) say(`Сочетание «${COMBOS[e.kind].name}»: ${COMBOS[e.kind].about.toLowerCase()}`);
        else if (e.e === 'death' && isBoss(e.kind)) say(`${ENEMIES[e.kind].name}: вожак пал${e.points ? `, +${fmt(e.points)} очков` : ''}`);
        else if (e.e === 'drink') {
          const f = ctx.entities.enemy(e.enemy);
          if (f) mark('drink' + e.crystal, 'hungry', () => [html('span', '', icon('leech'))], f.x, f.y + 1.4, f.z, 2.2);
        }
        else if (e.e === 'cut' && !play.relay(e.tower)) say(play.tower(e.tower) ? 'Призма сломана: луч погас' : 'Луч погас', true);
      }
    },
    update(dt: number) {
      const s = play.s;
      if ((toastLeft -= dt) < 0) toast.className = '';
      if ((slow -= dt) <= 0) {
        slow = 0.1;
        text(q('#h-wave'), s.phase === 'calm' ? 'Затишье' : `${innerWidth < 500 ? 'В.' : 'Волна'} ${s.wave}`);
        text(q('#h-hp b'), String(Math.max(0, Math.ceil(s.castle.hp))));
        bar(q('#h-hp u'), s.castle.hp / s.castle.maxHp);
        flag(q('#h-hp'), 'low', s.castle.hp < s.castle.maxHp * 0.35);
        const roam = s.roam;
        q('#h-field').hidden = roam?.since == null;
        if (roam?.since != null) {
          text(q('#h-field'), `+${Math.ceil(roam.shield)}`);
          flag(q('#h-field'), 'low', roam.shield <= 0);
        }
        text(q('#h-pts b'), s.points >= 10000 ? `${fmt(Math.floor(s.points / 100) / 10, 1)}к` : fmt(Math.floor(s.points)));
        const flow = s.crystals.reduce((n, c) => n + c.flow, 0),
          rate = s.source.rate * (roam?.to ? ROAM.beam : 1);
        flowShown += (flow - flowShown) * 0.3;
        text(q('.flow b'), `${fmt(flowShown, 1)} / ${fmt(rate, 1)}`);
        text(q('.flow small'), flowShown > rate + 0.2 ? (s.store.mana > 0.5 ? 'тратим запас' : 'маны мало') : roam?.to ? 'летим: слабее' : 'мана в секунду');
        flag(q('#h-mana'), 'low', flowShown > rate + 0.2 || (s.store.mana < 0.5 && flowShown > rate * 0.97));
        bar(q('.store u'), s.store.mana / s.store.max);
        text(q('.store small'), `запас ${Math.floor(s.store.mana)}`);
        text(go.children[0], s.phase === 'wave' ? `Волна ${s.wave}` : s.wave ? 'Вызвать волну' : NEXT_WAVE);
        const left = s.enemies.length + s.queue.length;
        text(go.children[1], s.phase === 'wave' ? `врагов: ${left}` : s.calm === null ? 'когда будете готовы' : `сама через ${Math.ceil(s.calm)} с`);
        go.disabled = s.phase !== 'calm';
        go.hidden = s.phase === 'over';
        flag(go, 'wait', !s.wave && s.towers.length < 3);
        flag(pause, 'on', ctx.run.paused);
        flag(speed, 'on', ctx.run.speed === 2);
        panel.panel();
        exits();
        chiefs();
        chips();
        aloft();
        gates();
        coach(0.1);
        for (const t of s.towers) {
          const m = t.numb > 0 ? ctx.entities.muzzle(t.id) : null;
          if (m) mark('numb' + t.id, 'numb', () => [html('span', '', icon('mole'))], m.x, m.y + 1.5, m.z, 0.3);
          const p = t.hungry && !m && !list.has('hit' + t.id) ? ctx.entities.muzzle(t.id) : null;
          if (p) mark('hungry' + t.id, 'hungry', () => [html('span', '', icon('mana'))], p.x, p.y + 0.9, p.z, 0.7);
        }
      }
      placeMarks(dt);
    },
  };
}
