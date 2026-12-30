// Карточка карты перед партией и список сохранённого. Что делать с выбором, решает игра.
import type { Level } from '../sim/schema';
import { mapName, mapNotes } from '../game/content';
import type { Best, Game, SavedMap } from '../game/vault';
import type { Shell } from './index';
import { btn, el, esc, fmt, html } from './dom';
import { icon } from './icons';
import { minimap } from './minimap';
export const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const record = (b: Best | null) => (b ? `Рекорд: волна ${b.wave}, ${fmt(b.score)} очков, ${clock(b.time)}` : 'Рекорда пока нет');
/** Чем особенна карта: значок и строка. */
export const notesOf = (l: Level) =>
  mapNotes(l).map(n => {
    const li = html('li', '', `${icon(n.icon)}<span></span>`);
    li.lastElementChild!.textContent = n.text;
    return li;
  });
/** Вопрос с двумя ответами. Безопасный ответ в фокусе. */
export function confirm(ui: Shell, title: string, body: string, yes: string, on: () => void) {
  const m = ui.modal(
    'ask',
    el('h2', '', title),
    el('p', 'why', body),
    el('div', 'acts', esc(btn('Оставить', () => m.close())), btn(yes, () => (m.close(), on()), 'danger')),
  );
}
/** Карта перед партией. next — предложить другую (нет — карта уже выбрана). */
export function chooser(ui: Shell, o: { level: Level; best: Best | null; next: (() => Level) | null; play: (l: Level) => void; cancel?: () => void }) {
  let level = o.level;
  const pic = el('div', 'pic'),
    name = el('h2'),
    notes = el('ul', 'notes'),
    rec = el('p', 'rec'),
    go = btn('Оборонять', () => (m.close(), o.play(level))),
    other = btn('Другая карта', () => {
      level = o.next!();
      show();
    }, ''),
    back = esc(btn('Назад', () => (m.close(), o.cancel?.()), 'quiet'));
  go.dataset.next = '';
  const show = () => {
    pic.replaceChildren(minimap(level));
    name.textContent = mapName(level);
    notes.replaceChildren(...notesOf(level));
    rec.hidden = !o.best;
    rec.textContent = record(o.best);
  };
  show();
  const m = ui.modal('map', pic, el('div', 'side', name, notes, rec, el('div', 'acts', go, o.next && other, back)));
}
interface Shelf {
  games: Game[];
  maps: SavedMap[];
  resume(g: Game): void;
  replay(l: Level, best: Best | null): void;
  dropGame(g: Game): Promise<void>;
  dropMap(m: SavedMap): Promise<void>;
  lesson(): void;
  cancel?(): void;
}
const ago = (t: number) => {
  const d = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5);
  return d <= 0 ? 'сегодня' : d === 1 ? 'вчера' : new Date(t).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
};
/** Начатые партии и сохранённые карты: удаляются порознь. get зовётся после каждого удаления. */
export function library(ui: Shell, get: () => Shelf) {
  const list = el('div', 'shelf-list');
  const row = (l: Level, sub: string, main: HTMLElement, del: () => void, what: string) => {
    const x = btn('', del, 'x');
    x.innerHTML = icon('trash');
    x.title = what;
    x.setAttribute('aria-label', `${what}: ${mapName(l)}`);
    return el('li', '', minimap(l), el('div', 'who', el('b', '', mapName(l)), el('small', '', sub)), main, x);
  };
  const show = () => {
    const s = get(),
      games = s.games.map(g =>
        row(
          g.level,
          g.state ? `${g.state.wave ? `Волна ${g.state.wave}` : 'Перед первой волной'}, ${ago(g.at)}` : 'Партия из старой версии: продолжить нельзя, карта цела',
          g.state ? btn('Продолжить', () => (m.close(), s.resume(g)), '') : btn('Начать заново', () => (m.close(), s.replay(g.level, null)), ''),
          () => confirm(ui, 'Удалить партию?', `«${mapName(g.level)}»: ход обороны пропадёт. ${s.maps.some(q => q.id === g.id) ? 'Карта и её рекорд останутся.' : 'Карта не сохранена, она пропадёт вместе с партией.'}`, 'Удалить партию', () => void s.dropGame(g).then(show)),
          'Удалить партию',
        ),
      ),
      maps = s.maps.map(q =>
        row(
          q.level,
          record(q.best),
          btn('Играть', () => (m.close(), s.replay(q.level, q.best)), ''),
          () => confirm(ui, 'Удалить карту?', `«${mapName(q.level)}» и её рекорд пропадут.${s.games.some(g => g.id === q.id) ? ' Начатая на ней партия останется.' : ''}`, 'Удалить карту', () => void s.dropMap(q).then(show)),
          'Удалить карту',
        ),
      );
    list.replaceChildren(
      el('h3', '', 'Начатые партии'),
      games.length ? el('ul', 'rows games', ...games) : el('p', 'none', 'Начатых партий нет.'),
      el('h3', '', 'Сохранённые карты'),
      maps.length ? el('ul', 'rows maps', ...maps) : el('p', 'none', 'Понравилась карта — сохраните её: в меню во время партии или после падения замка.'),
    );
  };
  const m = ui.modal('library', el('h2', '', 'Карты и партии'), list, el('div', 'acts', esc(btn('Закрыть', () => (m.close(), get().cancel?.()))), btn('Учебная карта', () => (m.close(), get().lesson()), 'quiet')));
  show();
}
