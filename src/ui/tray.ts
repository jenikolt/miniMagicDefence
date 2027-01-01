// Нижняя панель: полка башен, заклинания и карточка того, что выбрано. Что выбрано — решает Play.
import type { Ctx } from '../core/types';
import { forks, type Play, type Tool } from '../game/play';
import { PATH_IDS, SPELL_KINDS, TOWER_KINDS, type EnemyKind, type Path, type SpellKind, type TowerKind } from '../sim/schema';
import { PATHS, RELAY, SPELLS, TOWERS } from '../game/content';
import { known } from '../game/vault';
import { btn, el, flag, fmt, html, plural, text } from './dom';
import { icon } from './icons';
/** Башни-ответы появляются на полке, когда впервые объявлен их враг: в первой партии выбор растёт постепенно. */
const ANSWER: Partial<Record<TowerKind, EnemyKind>> = { ray: 'armor', gale: 'flyer', depth: 'digger' },
  KEY: Record<TowerKind, number> = { spark: 1, flame: 2, frost: 3, ray: 5, gale: 6, depth: 7 },
  ORDER = [...TOWER_KINDS].sort((a, b) => KEY[a] - KEY[b]),
  SPELL_KEY: Record<SpellKind, string> = { meteor: 'Q', quake: 'E', dome: 'R', tide: 'T' },
  CENTER = (ctx: Ctx) => ({ x: ctx.sim.level.castle.x + 0.5, z: ctx.sim.level.castle.z + 0.5 });
export function createTray(ctx: Ctx, play: Play, root: HTMLElement, tray: HTMLElement, strip: HTMLElement) {
  /** Что уже на полке; magic — показаны ли заклинания. */
  let shown: TowerKind[] = [],
    magic = false;
  function news() {
    const s = play.s,
      due = (k: TowerKind) => {
        const foe = ANSWER[k];
        return !foe || known.has(k) || s.stats.kills[foe] > 0 || s.next.groups.some(g => g.kind === foe) || s.enemies.some(e => e.kind === foe) || s.towers.some(t => t.kind === k) || play.advised === k;
      },
      now = ORDER.filter(due);
    if (now.length !== shown.length) {
      shown = now;
      for (const k of now) if (ANSWER[k]) known.add(k);
    }
    if (!magic && (known.has('spells') || s.wave > 1 || play.advised === 'spell')) {
      magic = true;
      known.add('spells');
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
    const cards = shown.map(k => {
        const c = card('t-' + k, k, TOWERS[k].name, '', () => play.pickTool(k), `${TOWERS[k].about}. Клавиша ${KEY[k]}`);
        c.dataset.kind = k;
        // стихия земли: стрелка вверх или вниз, слова — на карточке карты и при постройке
        const q = ctx.sim.power(k);
        flag(c, 'home', q > 1.05);
        flag(c, 'alien', q < 0.95);
        return c;
      }),
      mast = card('t-relay', 'relay', RELAY.name, '', () => play.pickTool('relay'), `${RELAY.about}. Клавиша 4`),
      book = magic ? card('t-spells', 'spells', 'Магия', '', () => play.openBook(), 'Заклинания замка тратят запас маны') : null;
    // первые четыре карточки стоят на своих местах всегда, новое добавляется следом
    tray.replaceChildren(...cards.slice(0, 3), mast, ...cards.slice(3), ...(book ? [book] : []));
    live = () => {
      cards.forEach((c, i) => {
        const p = ctx.sim.info(shown[i]).cost;
        text(c.children[2], cost(p));
        afford(c, p);
      });
      const p = ctx.sim.price({ do: 'relay', cell: ctx.sim.level.castle });
      text(mast.children[2], cost(p));
      afford(mast, p);
      if (book) {
        const n = SPELL_KINDS.filter(k => ready(k)).length;
        text(book.children[2], play.s.phase !== 'wave' ? 'для боя' : n ? `готово: ${n}` : 'копим ману');
        flag(book, 'poor', !n);
      }
    };
  }
  const ready = (k: SpellKind) => play.s.phase === 'wave' && play.s.cool[k] <= 0 && play.s.store.mana >= ctx.sim.spell(k).cost;
  /** Кнопка заклинания: цена в мане, а пока не готово — сколько ждать и полоска. */
  function spellBtn(k: SpellKind) {
    const b = card('spell s-' + k, k, SPELLS[k].name, '', () => play.pickSpell(k), `${SPELLS[k].name}: ${SPELLS[k].about.toLowerCase()}. Клавиша ${SPELL_KEY[k]}`);
    b.dataset.spell = k;
    b.append(el('i'));
    return b;
  }
  function liveSpell(b: HTMLElement) {
    const k = b.dataset.spell as SpellKind,
      { cost: mana, cool } = ctx.sim.spell(k),
      left = play.s.cool[k];
    text(b.children[2], left > 0 ? `${Math.ceil(left)} с` : `${mana} маны`);
    flag(b, 'poor', !ready(k));
    flag(b, 'cool', left > 0);
    flag(b, 'on', play.spell === k);
    (b.children[3] as HTMLElement).style.transform = `scaleX(${(left > 0 ? 1 - left / cool : 0).toFixed(2)})`;
  }
  function book() {
    const cards = SPELL_KINDS.map(spellBtn);
    tray.replaceChildren(...cards, btn('Назад', () => play.openBook(false), 'quiet shut'));
    live = () => cards.forEach(liveSpell);
  }
  function casting(k: SpellKind) {
    const line = el('p', 'about'),
      ok = btn('', () => play.cast(null), 'main'),
      no = btn('Отмена', () => play.pickSpell(null), '');
    ok.id = 'cast';
    ok.hidden = k !== 'tide';
    no.classList.add('no');
    tray.replaceChildren(el('div', 'info', html('h3', '', `${icon(k)}${SPELLS[k].name}`), line), el('div', 'acts', ok, no));
    live = () => {
      const r = ctx.sim.can({ do: 'cast', spell: k, at: CENTER(ctx) });
      text(line, r.ok ? `${SPELLS[k].about}.${k === 'tide' ? '' : k === 'dome' ? ' Коснитесь башни или стены.' : ' Коснитесь места на карте.'}` : r.why);
      flag(line, 'bad', !r.ok);
      ok.disabled = !r.ok;
      text(ok, `Выпустить · ${ctx.sim.spell(k).cost} маны`);
    };
  }
  /** Что эта земля делает с башней. */
  const ground = (k: TowerKind) => {
    const q = ctx.sim.power(k);
    return q > 1.05 ? ' Здесь её земля: бьёт сильнее.' : q < 0.95 ? ' Эта земля ей чужая: бьёт слабее.' : '';
  };
  /** Развилка третьего уровня: две кнопки вместо «Улучшить», выбор навсегда. */
  function fork(id: number, k: Path) {
    const t = play.tower(id)!,
      p = PATHS[t.kind][k],
      b = html('button', 'path up', `${icon(`${t.kind}_${k}`)}<b></b><small class="cost"></small><span></span><em></em>`) as HTMLButtonElement;
    b.type = 'button';
    b.dataset.path = k;
    b.children[1].textContent = p.name;
    b.children[3].textContent = `${p.about}.`;
    b.children[4].textContent = `Против: ${p.good}`;
    b.title = `${p.name}. ${p.about}. Против: ${p.good}. Клавиша ${k === 'a' ? 'Z' : 'C'}`;
    b.onclick = () => play.upgrade(id, k);
    return b;
  }
  function placing(kind: Tool) {
    const about = kind === 'relay' ? `${RELAY.about}. ${RELAY.how}.` : `${TOWERS[kind].about}. Сильна: ${TOWERS[kind].good}. Слаба: ${TOWERS[kind].bad}.${ground(kind)} Выберите площадку.`,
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
            : gain?.crest
              ? `Темя утёса: призма светит сама, без луча замка. ${gain.feeds.length ? `Сейчас даст ману ${gain.feeds.length} ${plural(gain.feeds.length, 'башне', 'башням', 'башням')}.` : 'Башен рядом пока нет.'} Достаёт на ${ctx.sim.crest.reach} клеток.`
            : gain
              ? `${gain.lights ? `Осветит ${gain.lights} ${plural(gain.lights, 'клетку', 'клетки', 'клеток')} в тени утёса.` : 'Тени утёса отсюда не видно.'} ${gain.feeds.length ? `Разделит луч на ${gain.feeds.length} ${plural(gain.feeds.length, 'башню', 'башни', 'башен')}.` : 'Башен рядом пока нет.'}${play.height(c) ? '' : ' В поле её могут сломать.'}`
            : !way
              ? 'Тень утёса: луч сюда не дойдёт, пока рядом нет призмы.'
            : `${play.height(c) ? 'На холме: дальше стреляет, пехоте не достать.' : 'В поле: враги могут её сломать.'} ${way.length ? 'Луч придёт через призму.' : ''} ${free ? 'Луч подхватит её сам.' : 'Свободных лучей нет: придётся перебросить.'}`,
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
      up = btn('', () => play.upgrade(id), 'up'),
      ways = forks(t) ? PATH_IDS.map(k => fork(id, k)) : [],
      fix = btn('', () => play.do({ do: 'repair', tower: id }), 'fix'),
      sell = btn('', () => play.do({ do: 'sell', tower: id }), 'quiet');
    give.innerHTML = `${icon('beam')}<span>Дать луч</span>`;
    const x = btn('', () => play.select(null), 'x');
    x.innerHTML = icon('x');
    x.title = x.ariaLabel = 'Закрыть';
    name.append(x);
    tray.replaceChildren(el('div', 'info', name, line), ways.length ? el('div', 'fork', ...ways) : '', el('div', 'acts', give, ways.length ? null : up, fix, sell));
    live = () => {
      const t = play.tower(id);
      if (!t) return;
      const n = play.beams(id).length;
      text(name.querySelector('span')!, `${TOWERS[t.kind].name}${t.path ? ` · ${PATHS[t.kind][t.path].name}` : ''}, ${name.offsetWidth < 330 ? 'ур.' : 'уровень'} ${t.level}`);
      text(
        line,
        `${t.numb > 0 ? `Провалилась под землю: молчит ещё ${Math.ceil(t.numb)} с. ` : ''}${ways.length ? (t.level > 2 ? 'Выберите путь, это даром. ' : 'Дальше два пути, выбор навсегда. ') : ''}${n === 0 ? (t.mana > 0.5 ? 'Луча нет, стреляет на запасе.' : 'Луча нет, мана кончилась.') : n === 1 ? (t.mana < t.maxMana * 0.35 ? 'Одного луча мало, просит второй.' : 'Одного луча хватает.') : `Лучей: ${n}. Бьёт сильнее обычного.`} Мана ${Math.round(t.mana)} из ${Math.round(t.maxMana)}. ${t.hill && t.hp >= t.maxHp ? '' : `Прочность ${Math.ceil(t.hp)} из ${Math.round(t.maxHp)}. `}Побед: ${t.kills}.`,
      );
      flag(line, 'bad', n === 0);
      give.disabled = !play.spare(id);
      for (const b of ways) {
        const p = ctx.sim.price({ do: 'upgrade', tower: id, path: b.dataset.path as Path });
        text(b.children[2], p ? cost(p) : 'даром');
        afford(b, p);
      }
      const pu = ways.length ? 0 : ctx.sim.price({ do: 'upgrade', tower: id });
      text(up, `Улучшить · ${fmt(pu)}`);
      afford(up, pu);
      fix.hidden = t.hp >= t.maxHp - 0.5;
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
        `${through ? `Проводит ${through} ${plural(through, 'луч', 'луча', 'лучей')} дальше. ` : ''}${r.crest ? `Светит сама${n ? ` на ${n} ${plural(n, 'башню', 'башни', 'башен')}` : ', но башен рядом нет'}. ` : own ? `Делит ${own} ${plural(own, 'луч', 'луча', 'лучей')} на ${n} ${plural(n, 'башню', 'башни', 'башен')}. ` : n ? `Может разделить луч на ${n} ${plural(n, 'башню', 'башни', 'башен')} рядом. ` : 'Башен рядом нет, делить не на кого. '}${r.hill && r.hp >= r.maxHp ? '' : `Прочность ${Math.ceil(r.hp)} из ${r.maxHp}.`}`,
      );
      give.disabled = !n || !play.spare(id);
      fix.hidden = r.hp >= r.maxHp - 0.5;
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
      line = el('p', 'about'),
      fly = play.s.roam ? card('t-mana', 'wing', 'Взлёт', '', () => play.do(play.s.roam!.since === null ? { do: 'rise' } : { do: 'fly', to: null })) : null;
    if (fly) fly.id = 'c-rise';
    src.id = 'c-source';
    cr.id = 'c-crystal';
    tray.replaceChildren(el('div', 'info', html('h3', '', `${icon('heart')}Замок`), line), fly ?? '', src, cr, btn('Закрыть', () => play.select(null), 'quiet shut'));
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
      const r = s.roam;
      if (!r || !fly) return;
      if (r.since === null) {
        const p = ctx.sim.price({ do: 'rise' });
        text(fly.children[2], cost(p));
        afford(fly, p);
        text(line, 'Взлёт: замок сможет летать над картой, лучи потянутся за ним. Враги за три волны приспособятся. Сесть обратно нельзя.');
        return;
      }
      text(fly.children[1], 'Стоп');
      text(fly.children[2], r.to ? 'летит' : 'висит');
      (fly as HTMLButtonElement).disabled = !r.to;
      text(
        line,
        r.lift < 1
          ? 'Замок поднимается.'
          : `Коснитесь места на карте: замок полетит туда. ${r.shield > 0 ? `Поле держит ${Math.ceil(r.shield)} из ${Math.round(r.maxShield)}` : 'Поле пробито'}, его чинит запас маны. ${r.to ? 'На лету источник слабее.' : ''}`,
      );
    };
  }
  /** Башня дошла до развилки или прошла её: карточку собираем заново. */
  const pathless = (id: number) => {
    const t = play.tower(id);
    return t && forks(t) ? '?' : '';
  };
  function panel() {
    news();
    const s = play.sel,
      k = play.spell ? 'm' + play.spell : play.book ? 'book' : play.tool ? 'p' + play.tool : s === 'castle' ? 'castle' : s && 'tower' in s ? `t${s.tower}${pathless(s.tower)}` : s && 'crystal' in s ? 'c' + s.crystal : `shelf ${shown.join()} ${+magic}`;
    if (k !== sig) {
      sig = k;
      const open = k.startsWith('shelf') || k === 'book';
      tray.className = open ? 'shelf' : 'detail';
      if (play.spell) casting(play.spell);
      else if (play.book) book();
      else if (play.tool) placing(play.tool);
      else if (s === 'castle') castle();
      else if (s && 'tower' in s) play.relay(s.tower) ? mast(s.tower) : tower(s.tower);
      else if (s && 'crystal' in s) crystal(s.crystal);
      else shelf();
      tray.dataset.n = open ? String(tray.children.length) : '';
      flag(root, 'busy', !open);
    }
    live?.();
    strip.hidden = !magic;
    if (magic) for (const b of quick) liveSpell(b);
  }
  const quick = SPELL_KINDS.map(spellBtn);
  strip.append(...quick);
  return {
    panel,
    reset() {
      sig = '';
      shown = [];
      magic = false;
    },
  };
}
