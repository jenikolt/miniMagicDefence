// Панель боя: состояние сверху, действия снизу, подписи у входов и стрелки у края экрана.
import type { Ctx } from '../core/types';
import type { Play, Tool } from '../game/play';
import type { Cell, EnemyKind, SimEvent, TowerKind } from '../sim/schema';
import { ENEMIES, FROM, LESSONS, RELAY, TOWERS, type Lesson } from '../game/content';
import { groundY } from '../core/layout';
import type { Shell } from './index';
import { btn, el, fmt, html, plural } from './dom';
import { icon } from './icons';
import { thumb } from './thumb';
import { advise, type Advice } from '../game/advice';
import { bestKind } from '../sim/hint';
import { bestMast } from '../sim/masts';
import { prismKnown } from '../game/vault';
const KINDS: TowerKind[] = ['spark', 'flame', 'frost'];
export const NEXT_WAVE = 'Начать волну';
/** Менять DOM только при новом значении. */
const text = (e: Element, s: string) => {
    if (e.textContent !== s) e.textContent = s;
  },
  flag = (e: Element, c: string, on: boolean) => {
    if (e.classList.contains(c) !== on) e.classList.toggle(c, on);
  },
  next = (e: HTMLElement, on: boolean) => {
    if ((e.dataset.next !== undefined) !== on) {
      if (on) e.dataset.next = '';
      else delete e.dataset.next;
    }
  };
export function createHud(ctx: Ctx, ui: Shell, play: Play, act: { wave(): void; pause(): void; speed(): void; menu(): void; zoom(d: number): void; taught(): void }) {
  const root = html(
    'div',
    'hud',
    `<header><div class="stat"><span id="h-wave"></span><span id="h-hp" title="Здоровье замка">${icon('heart')}<b></b><i><u></u></i></span><span id="h-pts" title="Кошелёк">${icon('coin')}<b></b></span></div>
     <button type="button" id="h-mana" title="Источник и кристаллы">${icon('mana')}<span class="flow"><b></b><small></small></span><span class="store"><i><u></u></i><small></small></span></button>
     <nav></nav></header><p id="goal" role="status"><b></b><small></small></p><div id="marks"></div><div id="toast" role="alert"></div><footer><div id="gems" role="group" aria-label="Кристаллы замка"></div><div id="dock"><div id="tray"></div></div></footer>`,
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
  // ——— подписи и стрелки
  interface Mark {
    e: HTMLElement;
    arrow: HTMLElement;
    x: number;
    y: number;
    z: number;
    left: number;
    edge: boolean;
  }
  const list = new Map<string, Mark>();
  function mark(id: string, cls: string, body: () => (Node | string)[], x: number, y: number, z: number, left = 1e9, edge = true) {
    let m = list.get(id);
    if (!m) {
      const arrow = el('i', 'arrow'),
        e = el('div', 'mark ' + cls, arrow, ...body());
      marks.append(e);
      list.set(id, (m = { e, arrow, x, y, z, left, edge }));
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
        w = k.startsWith('point') ? 40 : m.e.offsetWidth / 2 + (k.startsWith('squad') ? 26 : 10),
        x = Math.min(innerWidth - w, Math.max(left + w, p.x)),
        // у меток отрядов есть высота: строка на каждый вид врага
        tall = k.startsWith('squad') ? 40 : k.startsWith('gate') ? 22 * (m.e.children.length - 1) : k.startsWith('point') ? 24 : 0,
        y = Math.min(bottom - tall, Math.max(top + tall, p.y)),
        off = Math.abs(x - p.x) > 24 || Math.abs(y - p.y) > 24;
      m.e.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`;
      m.e.hidden = off && !m.edge;
      flag(m.e, 'off', off);
      if (off) m.arrow.style.transform = `rotate(${Math.atan2(p.y - y, p.x - x)}rad)`;
    }
  }
  // ——— нижняя панель: содержимое зависит от выбора
  let sig = '',
    live: (() => void) | null = null;
  const card = (cls: string, ico: string, name: string, sub: string, on: () => void, label = '') => {
    const b = html('button', 'card ' + cls, `${icon(ico)}<b></b><small></small>`) as HTMLButtonElement;
    b.type = 'button';
    b.children[1].textContent = name;
    b.children[2].textContent = sub;
    b.onclick = on;
    if (label) b.title = label;
    return b;
  };
  const afford = (b: HTMLElement, price: number) => flag(b, 'poor', price > play.s.points);
  const cost = (n: number) => `${fmt(n)} очк.`;
  function shelf() {
    const cards = KINDS.map((k, i) => {
      const c = card('t-' + k, k, TOWERS[k].name, '', () => play.pickTool(k), `${TOWERS[k].about}. Клавиша ${i + 1}`);
      c.dataset.kind = k;
      return c;
    });
    const mast = card('t-relay', 'relay', RELAY.name, '', () => play.pickTool('relay'), `${RELAY.about}. Клавиша 4`);
    tray.replaceChildren(...cards, mast);
    live = () => {
      cards.forEach((c, i) => {
        const p = ctx.sim.info(KINDS[i]).cost;
        text(c.children[2], cost(p));
        afford(c, p);
      });
      const p = ctx.sim.price({ do: 'relay', cell: ctx.sim.level.castle });
      text(mast.children[2], cost(p));
      afford(mast, p);
    };
  }
  function placing(kind: Tool) {
    const about = kind === 'relay' ? `${RELAY.about}. ${RELAY.how}.` : `${TOWERS[kind].about}. Сильна: ${TOWERS[kind].good}. Слаба: ${TOWERS[kind].bad}. Выберите площадку.`,
      line = el('p', 'about'),
      ok = btn('Поставить', () => play.confirm(), 'main'),
      no = btn('Отмена', () => play.pickTool(null), '');
    ok.id = 'place';
    no.classList.add('no');
    tray.replaceChildren(el('div', 'info', html('h3', '', `${icon(kind)}${(kind === 'relay' ? RELAY : TOWERS[kind]).name}`), line), el('div', 'acts', ok, no));
    live = () => {
      const c = play.cell,
        r = c ? ctx.sim.can(play.plan(kind, c)) : null,
        price = ctx.sim.price(play.plan(kind, c ?? ctx.sim.level.castle)),
        free = play.s.crystals.some(g => g.tower === null),
        way = c ? ctx.sim.route(c) : null,
        gain = c && kind === 'relay' && r?.ok ? ctx.sim.relayAt(c) : null;
      text(
        line,
        !c
          ? about
          : r && !r.ok
            ? r.why
            : gain
              ? `${gain.lights ? `Осветит ${gain.lights} ${plural(gain.lights, 'клетку', 'клетки', 'клеток')} в тени утёса.` : 'Тени утёса отсюда не видно.'} ${gain.feeds.length ? `Разделит луч на ${gain.feeds.length} ${plural(gain.feeds.length, 'башню', 'башни', 'башен')}.` : 'Башен рядом пока нет.'}${play.height(c) ? '' : ' В поле её могут сломать.'}`
            : !way
              ? 'Тень утёса: луч сюда не дойдёт, пока рядом нет призмы.'
            : `${play.height(c) ? 'На холме: дальше стреляет, врагам не достать.' : 'В поле: враги могут её сломать.'} ${way.length ? 'Луч придёт через призму.' : ''} ${free ? 'Луч подхватит её сам.' : 'Свободных лучей нет: придётся перебросить.'}`,
      );
      flag(line, 'bad', !!c && ((!!r && !r.ok) || !way));
      ok.disabled = !r?.ok;
      ok.hidden = !c;
      text(ok, `Поставить · ${cost(price)}`);
    };
  }
  function tower(id: number) {
    const t = play.tower(id)!,
      name = html('h3', '', `${icon(t.kind)}<span></span>`),
      line = el('p', 'about'),
      give = btn('', () => play.give(id), 'main give'),
      up = btn('', () => play.do({ do: 'upgrade', tower: id }), 'up'),
      fix = btn('', () => play.do({ do: 'repair', tower: id }), 'fix'),
      sell = btn('', () => play.do({ do: 'sell', tower: id }), 'quiet');
    give.innerHTML = `${icon('beam')}<span>Дать луч</span>`;
    const x = btn('', () => play.select(null), 'x');
    x.innerHTML = icon('x');
    x.title = x.ariaLabel = 'Закрыть';
    name.append(x);
    tray.replaceChildren(el('div', 'info', name, line), el('div', 'acts', give, up, fix, sell));
    live = () => {
      const t = play.tower(id);
      if (!t) return;
      const h = play.height(t.cell),
        i = ctx.sim.info(t.kind, t.level, h),
        n = play.beams(id).length;
      text(name.querySelector('span')!, `${TOWERS[t.kind].name}, уровень ${t.level}`);
      text(
        line,
        `${n === 0 ? (t.mana > 0.5 ? 'Луча нет, стреляет на запасе.' : 'Луча нет, мана кончилась.') : n === 1 ? (t.mana < t.maxMana * 0.35 ? 'Одного луча мало, просит второй.' : 'Одного луча хватает.') : `Лучей: ${n}. Бьёт сильнее обычного.`} Мана ${Math.round(t.mana)} из ${Math.round(t.maxMana)}. ${t.hill ? '' : `Прочность ${Math.ceil(t.hp)} из ${Math.round(t.maxHp)}. `}Побед: ${t.kills}.`,
      );
      flag(line, 'bad', n === 0);
      give.disabled = !play.spare(id);
      const pu = ctx.sim.price({ do: 'upgrade', tower: id });
      text(up, `Улучшить · ${fmt(pu)}`);
      afford(up, pu);
      fix.hidden = t.hill || t.hp >= t.maxHp - 0.5;
      const can = ctx.sim.can({ do: 'repair', tower: id });
      text(fix, `Починить · ${fmt(ctx.sim.price({ do: 'repair', tower: id }))}`);
      flag(fix, 'poor', !can.ok);
      text(sell, `Снести · +${fmt(ctx.sim.price({ do: 'sell', tower: id }))}`);
    };
  }
  function mast(id: number) {
    const name = html('h3', '', `${icon('relay')}<span>${RELAY.name}</span>`),
      line = el('p', 'about'),
      give = btn('', () => play.give(id), 'main give'),
      fix = btn('', () => play.do({ do: 'repair', tower: id }), 'fix'),
      sell = btn('', () => play.do({ do: 'sell', tower: id }), 'quiet'),
      x = btn('', () => play.select(null), 'x');
    give.innerHTML = `${icon('beam')}<span>Разделить луч</span>`;
    x.innerHTML = icon('x');
    x.title = x.ariaLabel = 'Закрыть';
    name.append(x);
    tray.replaceChildren(el('div', 'info', name, line), el('div', 'acts', give, fix, sell));
    live = () => {
      const r = play.relay(id);
      if (!r) return;
      const through = play.s.crystals.filter(c => c.via.includes(id)).length,
        own = play.beams(id).length,
        n = ctx.sim.relayAt(r.cell).feeds.length;
      text(
        line,
        `${through ? `Проводит ${through} ${plural(through, 'луч', 'луча', 'лучей')} дальше. ` : ''}${own ? `Делит ${own} ${plural(own, 'луч', 'луча', 'лучей')} на ${n} ${plural(n, 'башню', 'башни', 'башен')}. ` : n ? `Может разделить луч на ${n} ${plural(n, 'башню', 'башни', 'башен')} рядом. ` : 'Башен рядом нет, делить не на кого. '}${r.hill ? '' : `Прочность ${Math.ceil(r.hp)} из ${r.maxHp}.`}`,
      );
      give.disabled = !n || !play.spare(id);
      fix.hidden = r.hill || r.hp >= r.maxHp - 0.5;
      text(fix, `Починить · ${fmt(ctx.sim.price({ do: 'repair', tower: id }))}`);
      flag(fix, 'poor', !ctx.sim.can({ do: 'repair', tower: id }).ok);
      text(sell, `Снести · +${fmt(ctx.sim.price({ do: 'sell', tower: id }))}`);
    };
  }
  function crystal(id: number) {
    const line = el('p', 'about', 'Коснитесь башни, к которой направить луч.'),
      off = btn('Погасить луч', () => play.aim(id, null), 'quiet');
    tray.replaceChildren(el('div', 'info', html('h3', '', `${icon('mana')}Кристалл ${id + 1}`), line), el('div', 'acts', off, btn('Отмена', () => play.select(null), '')));
    live = () => {
      const g = play.gem;
      off.hidden = !g || g.tower === null;
    };
  }
  function castle() {
    const src = card('t-mana', 'mana', 'Усилить источник', '', () => play.do({ do: 'source' })),
      cr = card('t-mana', 'beam', 'Ещё кристалл', '', () => play.do({ do: 'crystal' })),
      line = el('p', 'about');
    src.id = 'c-source';
    cr.id = 'c-crystal';
    tray.replaceChildren(el('div', 'info', html('h3', '', `${icon('heart')}Замок`), line), src, cr, btn('Закрыть', () => play.select(null), 'quiet shut'));
    live = () => {
      const s = play.s,
        n = s.crystals.length,
        ps = ctx.sim.price({ do: 'source' }),
        pc = ctx.sim.price({ do: 'crystal' }),
        can = ctx.sim.can({ do: 'crystal' });
      text(line, `Источник даёт ${fmt(s.source.rate, 1)} маны в секунду. ${n} ${plural(n, 'кристалл несёт', 'кристалла несут', 'кристаллов несут')} до ${fmt(n * ctx.sim.beam)}. Лишнее копится в хранилище.`);
      text(src.children[2], `до ${fmt(ctx.sim.sourceRate(s.source.level + 1), 1)}/с · ${cost(ps)}`);
      text(cr.children[2], can.ok || pc <= 1e6 ? `ещё один луч · ${cost(pc)}` : 'больше некуда');
      afford(src, ps);
      afford(cr, pc);
      cr.disabled = !can.ok && s.points >= pc;
    };
  }
  function panel() {
    const s = play.sel,
      k = play.tool ? 'p' + play.tool : s === 'castle' ? 'castle' : s && 'tower' in s ? 't' + s.tower : s && 'crystal' in s ? 'c' + s.crystal : 'shelf';
    if (k !== sig) {
      sig = k;
      tray.className = k === 'shelf' ? 'shelf' : 'detail';
      if (play.tool) placing(play.tool);
      else if (s === 'castle') castle();
      else if (s && 'tower' in s) play.relay(s.tower) ? mast(s.tower) : tower(s.tower);
      else if (s && 'crystal' in s) crystal(s.crystal);
      else shelf();
      flag(root, 'busy', k !== 'shelf');
    }
    live?.();
  }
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
  // ——— ход волны
  let plan = -1;
  const met = new Set<EnemyKind>();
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
      mark('gate' + g, 'gate', () => [...m].map(([k, c]) => el('span', '', thumb(ctx, k), el('b', '', '×' + c))), x, 0.6, z);
    }
  }
  /** Отряды по входам: где передние и сколько всего. */
  let fronts: { gate: number; n: number }[] = [];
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
      // виден — подпись не нужна
      if (!p || (p.x > 0 && p.y > 0 && p.x < innerWidth && p.y < innerHeight)) unmark('squad' + g.gate);
      else text(mark('squad' + g.gate, 'gate squad', () => [el('span', '', el('b'))], g.x, 0.6, g.z).e.querySelector('b')!, String(g.n));
    }
  }
  /** Новый враг: показать и сказать, чем бить. */
  function meet() {
    const s = play.s;
    if (s.phase !== 'calm') return null;
    const seen = new Set(Object.entries(s.stats.kills).flatMap(([k, n]) => (n ? [k] : [])));
    return s.next.groups.map(g => g.kind).find(k => !seen.has(k) && !(s.next.n > 1 && met.has(k))) ?? null;
  }
  // ——— подсказки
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
    advKey = '',
    toolSeen: typeof play.tool = null,
    aimLeft = 0;
  const skip = btn('Пропустить обучение', () => {
    for (const l of LESSONS) if (l.id !== 'prism') done.add(l.id);
    act.taught();
  }, '');
  skip.id = 'skip';
  goal.append(skip);
  function coach(dt: number) {
    const s = play.s;
    skip.hidden = !ctx.sim.level.mission.lesson || s.wave > 2 || LESSONS.every(l => l.id === 'prism' || done.has(l.id));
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
    lesson = LESSONS.find(l => !done.has(l.id) && l.ready(s, level)) ?? null;
    let a = '',
      b = '';
    const kind = meet();
    const key = [play.acted, lesson?.id, ctx.sim.level.seed, s.phase, s.wave, s.towers.length, play.tool].join();
    if ((advLeft -= dt) <= 0 || key !== advKey) {
      advKey = key;
      advLeft = 0.8;
      adv = lesson?.point === 'relay' ? null : advise(ctx);
      kindNow = bestKind(ctx.sim);
      slotNow = adv?.cell ?? (lesson?.point === 'relay' ? (bestMast(ctx.sim)?.cell ?? null) : play.freeSlot());
      if (slotNow && !s.towers.length && !seen(slotNow)) slotNow = nearSeen() ?? slotNow;
    }
    tip = lesson ? null : adv;
    if (reportLeft > 0 && !(lesson && lesson.point !== 'wave')) {
      reportLeft -= dt;
      a = report;
    } else if (lesson) {
      a = lesson.goal;
      if (quiet > 5 || lesson.point === 'slot' || lesson.point === 'relay') b = lesson.hint;
    } else if (kind && s.next.n > 1 && !tip?.next) {
      a = `Новый враг: ${ENEMIES[kind].many.toLowerCase()}`;
      b = `${ENEMIES[kind].about}. Чем бить: ${ENEMIES[kind].answer.toLowerCase()}.`;
    } else if (s.phase === 'calm') {
      a = tip?.goal ?? 'Всё готово к волне';
      b = tip?.hint ?? '';
    } else if (s.phase === 'wave') {
      a = tip?.goal ?? (fronts.length ? `Враги идут ${fronts.map(f => FROM[ctx.sim.level.gates[f.gate].side]).join(' и ')}` : '');
      b = tip?.hint ?? '';
    }
    if (ctx.run.paused && s.phase === 'wave' && !ui.open) {
      a = 'Пауза';
      b = 'Можно строить и двигать лучи';
    }
    // башня уже в руке: куда её ставить, говорит нижняя панель
    if (play.tool) b = '';
    text(goal.children[0], a);
    text(goal.children[1], b);
    goal.hidden = !a;
    // куда показать
    let to: { x: number; y: number; z: number } | null = null;
    const p = lesson?.point ?? tip?.point,
      m = ctx.sim.level.castle,
      own = play.gem?.tower ?? -1,
      // башня, которой советуют луч
      aimed = play.tower(adv?.point === 'tower' ? adv.tower! : null) ?? [...s.towers].filter(t => t.id !== own).sort((x, y) => play.need(y) - play.need(x))[0];
    if (((p === 'slot' && play.tool !== 'relay') || (p === 'relay' && play.tool === 'relay')) && play.tool && !play.cell) {
      const c = slotNow;
      if (c) to = { x: c.x + 0.5, y: groundY(ctx.sim.level, c.x + 0.5, c.z + 0.5), z: c.z + 0.5 };
    } else if (p === 'crystal' && !play.gem) to = ctx.entities.crystal(s.crystals[0].id);
    else if (p === 'tower' || p === 'crystal') {
      if (aimed && play.picked?.id !== aimed.id) to = ctx.entities.muzzle(aimed.id);
    } else if (p === 'upgrade' && play.picked?.id !== tip?.tower) to = ctx.entities.muzzle(tip!.tower!);
    else if ((p === 'source' || p === 'gem') && play.sel !== 'castle') to = { x: m.x + 0.5, y: 3.6, z: m.z + 0.5 };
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
    const sel = p === 'source' || p === 'gem' ? 'castle' : p === 'upgrade' ? { tower: tip!.tower! } : p === 'tower' && aimed ? { tower: aimed.id } : null;
    play.wish = to && sel ? { sel, x: to.x, y: to.y, z: to.z } : null;
    if (to) {
      // за краем экрана вместо рамки — стрелка со значком цели
      const ico = p === 'source' || p === 'gem' ? 'heart' : p === 'relay' ? 'relay' : p === 'slot' ? (play.tool ?? kindNow) : ((play.tower(p === 'upgrade' ? tip!.tower! : (aimed?.id ?? null)) ?? { kind: 'mana' }).kind as string),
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
    const place = root.querySelector<HTMLElement>('#place');
    if (place) next(place, !(place as HTMLButtonElement).disabled && !place.hidden);
    const src = root.querySelector<HTMLElement>('#c-source');
    if (src) next(src, p === 'source' && !src.classList.contains('poor'));
    const gem = root.querySelector<HTMLElement>('#c-crystal');
    if (gem) next(gem, p === 'gem' && !gem.classList.contains('poor'));
    for (const b of tray.querySelectorAll<HTMLElement>('.up, .fix')) next(b, p === 'upgrade' && play.picked?.id === tip?.tower && !b.hidden && !b.classList.contains('poor'));
    const x = root.querySelector<HTMLElement>('#tray .x, #tray .shut');
    const start = p === 'wave' || (!lesson && !tip && s.phase === 'calm' && !play.tool);
    // на телефоне открытая карточка прячет кнопку волны: сначала закрыть её
    if (x) next(x, p === 'slot' || p === 'relay' || (start && !go.offsetWidth));
    // башня в руке, а совет уже о другом: сначала отпустить её
    const no = root.querySelector<HTMLElement>('#tray .no');
    if (no) next(no, !!p && !play.cell && (p === 'slot' ? play.tool === 'relay' : p !== 'relay' || play.tool !== 'relay'));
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
      sig = '';
      met.clear();
      for (const [k, n] of Object.entries(play.s.stats.kills)) if (n) met.add(k as EnemyKind);
      done = new Set(LESSONS.map(l => l.id).filter(id => (id === 'prism' ? prismKnown.get() : play.s.wave > 3)));
      quiet = reportLeft = 0;
    },
    on(events: readonly SimEvent[]) {
      for (const e of events) {
        if (e.e === 'wave' && play.sel === 'castle') play.sel = null;
        if (e.e === 'calm') {
          play.sel = null;
          const r = e.report;
          report = `Волна ${r.n} отбита: +${fmt(r.points)} очков${r.early ? `, за ранний вызов +${fmt(r.early)}` : ''}${r.towersLost ? `, потеряно башен: ${r.towersLost}` : ''}`;
          reportLeft = 2.6;
          for (const k of Object.keys(play.s.stats.kills) as EnemyKind[]) if (play.s.stats.kills[k]) met.add(k);
        } else if (e.e === 'strike') {
          const m = ctx.sim.level.castle;
          if (e.prey === 'castle') mark('hit-castle', 'alarm', () => [html('span', '', icon('heart'))], m.x + 0.5, 1.6, m.z + 0.5, 1.6);
          else {
            const p = ctx.entities.muzzle(e.prey);
            if (p) mark('hit' + e.prey, 'alarm', () => [html('span', '', icon('fix'))], p.x, p.y, p.z, 1.6);
          }
        } else if (e.e === 'gone') unmark('hungry' + e.tower);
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
        text(q('#h-pts b'), s.points >= 10000 ? `${fmt(Math.floor(s.points / 100) / 10, 1)}к` : fmt(Math.floor(s.points)));
        const flow = s.crystals.reduce((n, c) => n + c.flow, 0);
        flowShown += (flow - flowShown) * 0.3;
        text(q('.flow b'), `${fmt(flowShown, 1)} / ${fmt(s.source.rate, 1)}`);
        text(q('.flow small'), flowShown > s.source.rate + 0.2 ? (s.store.mana > 0.5 ? 'тратим запас' : 'маны мало') : 'мана в секунду');
        flag(q('#h-mana'), 'low', flowShown > s.source.rate + 0.2 || (s.store.mana < 0.5 && flowShown > s.source.rate * 0.97));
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
        panel();
        chips();
        gates();
        coach(0.1);
        for (const t of s.towers) {
          const p = t.hungry ? ctx.entities.muzzle(t.id) : null;
          if (p) mark('hungry' + t.id, 'hungry', () => [html('span', '', icon('mana'))], p.x, p.y + 0.9, p.z, 0.7);
        }
      }
      placeMarks(dt);
    },
  };
}
