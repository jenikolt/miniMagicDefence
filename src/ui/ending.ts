// Итог и летопись обороны: чем кончилось, как шло здоровье замка по волнам, кто отличился и где стоял, что стало с вожаками. Слова и отбор — game/content.ts и game/chronicle.ts.
import { chronicle, lordName, type Bar } from '../game/chronicle';
import { epilogue, mapName } from '../game/content';
import type { Best } from '../game/vault';
import type { Level, State } from '../sim/schema';
import { el, flag, fmt, html, text } from './dom';
import { icon } from './icons';
import { clock } from './maps';
import { minimap, spotOn } from './minimap';
const NOTE = { first: 'первый удар по стене', worst: 'самая тяжёлая из отбитых', last: 'последняя' } as const,
  END = { stands: 'стоит до конца', broken: 'сломана', sold: 'снесена' } as const;
/** Здоровье замка после каждой волны и сколько снято за неё. Касание столбика — подробности строкой ниже. */
function course(bars: Bar[], maxHp: number) {
  const line = el('p', 'wave-line'),
    say = (b: Bar) =>
      text(line, `Волна ${b.n}: ${b.hp < 0 ? 'здоровье не записано' : b.hp > 0 ? `замок цел на ${fmt(b.hp)}` : 'замок пал'}${b.lost >= 1 ? `, снято ${fmt(b.lost)}` : ', стена не тронута'}${b.towers ? `, потеряно построек: ${b.towers}` : ''}${b.bosses.length ? `. ${b.bosses.map(lordName).join(' и ')}` : ''}${b.note ? ` — ${NOTE[b.note]}` : ''}`),
    top = Math.max(maxHp, ...bars.map(b => Math.max(0, b.hp) + b.lost)),
    cols = bars.map(b => {
      const c = html('button', 'col', '<u class="lost"></u><u class="hp"></u><small></small>') as HTMLButtonElement;
      c.type = 'button';
      (c.children[0] as HTMLElement).style.height = `${(b.lost / top) * 100}%`;
      (c.children[1] as HTMLElement).style.height = `${(Math.max(0, b.hp) / top) * 100}%`;
      if (b.bosses.length) c.prepend(html('i', '', icon(b.bosses[0])));
      c.setAttribute('aria-label', `Волна ${b.n}`);
      flag(c, 'none', b.hp < 0);
      c.onclick = c.onpointerenter = c.onfocus = () => {
        cols.forEach(q => flag(q, 'on', q === c));
        say(b);
      };
      // номера: первая, каждая пятая и последняя, чтобы не слипались
      c.lastElementChild!.textContent = b === bars[0] || b === bars.at(-1) || (b.n % 5 === 0 && bars.at(-1)!.n - b.n > 2) ? String(b.n) : '';
      return c;
    }),
    pick = bars.find(b => b.note === 'worst') ?? bars.at(-1);
  if (pick) {
    say(pick);
    flag(cols[bars.indexOf(pick)], 'on', true);
  }
  return el('div', 'course', html('p', 'legend', '<span><u class="hp"></u>здоровье замка</span><span><u class="lost"></u>снято за волну</span>'), el('div', 'cols', ...cols), line);
}
/** Содержимое окна итога; кнопки и рекорды добавляет игра. */
export function endingView(s: State, level: Level, won: { all: boolean; map: boolean; was: Best | null }) {
  const e = epilogue(s, level),
    c = chronicle(s, level),
    cell = (v: string, n: string) => el('div', '', el('b', '', v), el('small', '', n)),
    map = el('div', 'field', minimap(level));
  c.heroes.forEach((h, i) => {
    const p = spotOn(level, h.cell),
      pin = el('b', 'pin', String(i + 1));
    pin.style.left = `${p.x}%`;
    pin.style.top = `${p.y}%`;
    map.append(pin);
  });
  const heroes = c.heroes.map((h, i) => el('li', h.end, el('b', 'num', String(i + 1)), html('span', '', icon(h.path ? `${h.kind}_${h.path}` : h.kind)), el('div', '', el('b', '', h.title), el('small', '', `${h.deed}; уровень ${h.level}, ${END[h.end]}`)))),
    lords = c.lords.map(b => el('li', b.slain ? 'slain' : '', html('span', '', icon(b.kind)), el('div', '', el('b', '', lordName(b.kind)), el('small', '', `волна ${b.wave}: ${b.text}`))));
  return el(
    'div',
    'scroll',
    el('p', 'place', mapName(level)),
    el('h2', '', e.title),
    el('p', 'why', e.why),
    el('div', 'sums', cell(String(s.wave), 'волна'), cell(clock(s.time), 'продержались'), cell(fmt(s.score), won.all ? 'очков, рекорд' : won.map ? 'очков, рекорд карты' : 'очков')),
    won.was ? el('p', 'was', `Прежний рекорд этой карты: волна ${won.was.wave}, ${fmt(won.was.score)} очков`) : null,
    e.advice ? el('p', 'advice', e.advice) : null,
    c.bars.length > 1 ? el('h3', '', 'Летопись') : null,
    c.bars.length > 1 ? course(c.bars, s.castle.maxHp) : null,
    c.story.length ? el('p', 'story', c.story.map(q => `${q}.`).join(' ')) : null,
    heroes.length ? el('h3', '', 'Отличились') : null,
    heroes.length ? el('div', 'heroes', map, el('ul', '', ...heroes)) : null,
    lords.length ? el('h3', '', 'Вожаки') : null,
    lords.length ? el('ul', 'lords', ...lords) : null,
    e.lines.length ? el('ul', 'lines', ...e.lines.map(l => el('li', '', l))) : null,
  );
}
