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
export const notesOf = (l: Level) =>
  mapNotes(l).map(n => {
    const li = html('li', '', `${icon(n.icon)}<span></span>`);
    li.lastElementChild!.textContent = n.text;
    return li;
  });
/** Безопасный ответ в фокусе. */
export function confirm(ui: Shell, title: string, body: string, yes: string, on: () => void) {
  const m = ui.modal(
    'ask',
    el('h2', '', title),
    el('p', 'why', body),
    el('div', 'acts', esc(btn('Оставить', () => m.close())), btn(yes, () => (m.close(), on()), 'danger')),
  );
}
/** Карта перед партией. land — долина для режима на это зерно (без зерна — любая), other — можно ли просить другую; best — рекорд карты, all — общий рекорд режима. */
export function chooser(ui: Shell, o: { level: Level; best: (l: Level) => Best | null; all: (roam: boolean) => Best; land: (roam: boolean, seed?: number) => Level; other: boolean; play: (l: Level) => void; cancel?: () => void }) {
  let level = o.level;
  const pic = el('div', 'pic'),
    name = el('h2'),
    notes = el('ul', 'notes'),
    rec = el('p', 'rec'),
    about = el('p', 'mode-about'),
    modes = ([false, true] as const).map(roam => {
      const b = btn(roam ? 'Кочующий замок' : 'Оборона', () => {
        if (roam === !!level.mission.roam) return;
        level = roam === !!o.level.mission.roam && level.seed === o.level.seed ? o.level : o.land(roam, level.seed);
        show();
      }, 'mode');
      b.setAttribute('role', 'radio');
      return b;
    }),
    pick = el('div', 'modes', ...modes),
    go = btn('Оборонять', () => (m.close(), o.play(level))),
    other = btn('Другая карта', () => {
      level = o.land(!!level.mission.roam);
      show();
    }, ''),
    back = esc(btn('Назад', () => (m.close(), o.cancel?.()), 'quiet'));
  go.dataset.next = '';
  const show = () => {
    pic.replaceChildren(minimap(level));
    name.textContent = mapName(level);
    notes.replaceChildren(...notesOf(level));
    const roam = !!level.mission.roam,
      best = o.best(level),
      all = o.all(roam);
    modes.forEach((b, i) => {
      b.setAttribute('aria-checked', String(!!i === roam));
      b.classList.toggle('on', !!i === roam);
    });
    about.textContent = roam ? 'Проба нового режима. Большая долина, места для башен разбросаны по всей земле. Посреди партии замок можно поднять в воздух и водить над ней. Враги к этому приспособятся, сесть обратно нельзя.' : 'Замок стоит на месте, враги идут к его стенам.';
    rec.hidden = !best && !all.wave;
    rec.textContent = best ? record(best) : `Ваш лучший результат в этом режиме: волна ${all.wave}`;
  };
  pick.setAttribute('role', 'radiogroup');
  pick.setAttribute('aria-label', 'Режим игры');
  pick.hidden = about.hidden = !!level.mission.lesson;
  show();
  const m = ui.modal('map', pic, el('div', 'side', name, notes, pick, about, rec, el('div', 'acts', go, o.other && other, back)));
}
interface Shelf {
  games: Game[];
  maps: SavedMap[];
  resume(g: Game): void;
  replay(l: Level): void;
  dropGame(g: Game): Promise<void>;
  dropMap(m: SavedMap): Promise<void>;
  lesson(): void;
  /** Партию или карту — в файл; открыть присланный: then зовётся, когда в списке есть новое. */
  saveGame(g: Game): void;
  saveMap(m: SavedMap): void;
  open(then: () => void): void;
  cancel?(): void;
}
const ago = (t: number) => {
  const d = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5);
  return d <= 0 ? 'сегодня' : d === 1 ? 'вчера' : new Date(t).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
};
/** Начатые партии и сохранённые карты: удаляются порознь. get зовётся после каждого удаления. */
export function library(ui: Shell, get: () => Shelf) {
  const list = el('div', 'shelf-list');
  const row = (l: Level, sub: string, main: HTMLElement, del: () => void, what: string, out: (() => void) | null) => {
    const x = btn('', del, 'x'),
      f = out && btn('', out, 'x f');
    if (f) {
      f.innerHTML = icon('file');
      f.title = 'Сохранить в файл';
      f.setAttribute('aria-label', `Сохранить в файл: ${mapName(l)}`);
    }
    x.innerHTML = icon('trash');
    x.title = what;
    x.setAttribute('aria-label', `${what}: ${mapName(l)}`);
    return el('li', '', minimap(l), el('div', 'who', el('b', '', mapName(l)), el('small', '', l.mission.roam ? `Кочующий замок. ${sub}` : sub)), main, f ?? el('i'), x);
  };
  const show = () => {
    const s = get(),
      games = s.games.map(g =>
        row(
          g.level,
          g.state ? `${g.state.wave ? `Волна ${g.state.wave}` : 'Перед первой волной'}, ${ago(g.at)}` : 'Партия из старой версии: продолжить нельзя, карта цела',
          g.state ? btn('Продолжить', () => (m.close(), s.resume(g)), '') : btn('Начать заново', () => (m.close(), s.replay(g.level)), ''),
          () => confirm(ui, 'Удалить партию?', `«${mapName(g.level)}»: ход обороны пропадёт. ${s.maps.some(q => q.id === g.id) ? 'Карта и её рекорд останутся.' : 'Карта не сохранена, она пропадёт вместе с партией.'}`, 'Удалить партию', () => void s.dropGame(g).then(show)),
          'Удалить партию',
          g.state ? () => s.saveGame(g) : null,
        ),
      ),
      maps = s.maps.map(q =>
        row(
          q.level,
          record(q.best),
          btn('Играть', () => (m.close(), s.replay(q.level)), ''),
          () => confirm(ui, 'Удалить карту?', `«${mapName(q.level)}» и её рекорд пропадут.${s.games.some(g => g.id === q.id) ? ' Начатая на ней партия останется.' : ''}`, 'Удалить карту', () => void s.dropMap(q).then(show)),
          'Удалить карту',
          () => s.saveMap(q),
        ),
      );
    list.replaceChildren(
      el('h3', '', 'Начатые партии'),
      games.length ? el('ul', 'rows games', ...games) : el('p', 'none', 'Начатых партий нет.'),
      el('h3', '', 'Сохранённые карты'),
      maps.length ? el('ul', 'rows maps', ...maps) : el('p', 'none', 'Понравилась карта — сохраните её: в меню во время партии или после падения замка.'),
    );
  };
  const m = ui.modal('library', el('h2', '', 'Карты и партии'), list, el('div', 'acts', esc(btn('Закрыть', () => (m.close(), get().cancel?.()))), btn('Открыть файл', () => get().open(show), ''), btn('Учебная карта', () => (m.close(), get().lesson()), 'quiet')));
  show();
}
