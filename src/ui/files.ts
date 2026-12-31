// Окна файла: сохранить партию или карту, открыть присланное. Разбор и проверка — game/parcel.ts, хранит — vault.ts.
import { mapName } from '../game/content';
import { canSend, download, parcelFile, pickFile, send, unwrap, type Parcel } from '../game/parcel';
import { mapId, type Best, type Vault } from '../game/vault';
import type { Level, State } from '../sim/schema';
import type { Shell } from './index';
import { btn, el, esc } from './dom';
/** Сохранить в файл: на устройство или сразу отправить. */
export function saveBox(ui: Shell, level: Level, state: State | null, best: Best | null = null) {
  const f = parcelFile(level, state, best),
    m = ui.modal(
      'ask',
      el('h2', '', state ? 'Партия файлом' : 'Карта файлом'),
      el('p', 'why', `«${mapName(level)}»${state?.wave ? `, волна ${state.wave}` : ''}. Файл можно открыть на другом устройстве или отдать другу: «Карты», «Открыть файл». О вас в нём ничего нет.`),
      el(
        'div',
        'acts',
        btn('Скачать', () => (m.close(), download(f))),
        canSend() ? btn('Отправить…', () => (m.close(), void send(f)), '') : null,
        esc(btn('Закрыть', () => m.close(), 'quiet')),
      ),
    );
}
const note = (ui: Shell, title: string, body: string, on?: () => void) => {
  const m = ui.modal('ask', el('h2', '', title), el('p', 'why', body), el('div', 'acts', esc(btn('Понятно', () => (m.close(), on?.())))));
};
/** Открыть присланный файл. Начатую партию молча не трогаем: сперва спросим. done — что появилось. */
export async function openBox(ui: Shell, vault: Vault, done: (what: 'game' | 'map', level: Level) => void) {
  const text = await pickFile();
  if (text === null) return;
  const p = unwrap(text);
  if (!p.ok) return note(ui, 'Не открылось', p.why);
  const id = mapId(p.level),
    keepMap = async (q: Parcel) => {
      if (await vault.keep(q.level, q.best)) done('map', q.level);
      else note(ui, 'Не сохранилось', 'Браузер не дал записать карту: возможно, кончилось место или открыто приватное окно.');
    },
    keepGame = async (q: Parcel) => {
      if (await vault.save(q.level, q.state!)) done('game', q.level);
      else note(ui, 'Не сохранилось', 'Браузер не дал записать партию: возможно, кончилось место или открыто приватное окно.');
    };
  if (!p.state) {
    await keepMap(p);
    if (p.over) note(ui, 'Эта оборона уже пала', `Продолжить её нельзя, но карта «${mapName(p.level)}» теперь у вас.`);
    return;
  }
  const mine = vault.games.find(g => g.id === id && g.state);
  if (!mine) return keepGame(p);
  const at = (s: State) => (s.wave ? `волна ${s.wave}` : 'до первой волны'),
    m = ui.modal(
      'ask',
      el('h2', '', 'Заменить партию?'),
      el('p', 'why', `На карте «${mapName(p.level)}» у вас уже есть партия: ${at(mine.state!)}. В файле ${at(p.state)}. Останется одна из двух.`),
      el('div', 'acts', esc(btn('Оставить мою', () => m.close())), btn('Взять из файла', () => (m.close(), void keepGame(p)), 'danger')),
    );
}
