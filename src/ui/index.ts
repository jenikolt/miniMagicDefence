// Оболочка: загрузка, заставка, окна. Панель боя — hud.ts, её собирает игра.
import type { Ctx, UI } from '../core/types';
import { $, btn, el, esc, head, html } from './dom';
import { icon } from './icons';
import { guide } from './guide';
import type { EnemyKind } from '../sim/schema';
export interface Shell extends UI {
  root: HTMLElement;
  /** Обновление панели боя: ставит игра. */
  hud: ((dt: number) => void) | null;
  title(o: { resume: { wave: number; name: string } | null; best: { wave: number; score: number }; shelf: boolean; on: (what: 'resume' | 'new' | 'shelf' | 'open') => void }): void;
  hideTitle(): void;
  modal(cls: string, ...kids: (Node | string | null)[]): { box: HTMLElement; close(): void };
  readonly open: boolean;
  help(): void;
  /** Справочник: кто есть кто. near — кого показать первым. */
  guide(near?: EnemyKind[]): void;
  settings(extra: HTMLElement[]): void;
}
export function createUI(ctx: Ctx): Shell {
  const root = $('ui');
  root.append(
    html(
      'section',
      '',
      `<div id="card"><h1><small>Магическая</small>Оборона</h1><p id="lead">Маны не хватает на всё сразу. Враги идут со всех сторон, и однажды замок падёт. Вопрос в том, сколько он продержится.</p>
       <div id="load"><i></i><span id="loadtext">Зажигаем источник</span></div><div id="starts" hidden></div></div>`,
    ),
    el('div'),
  );
  const intro = root.children[0] as HTMLElement,
    modals = root.children[1] as HTMLElement;
  // под окном клавиши боя молчат, Esc нажимает в верхнем окне безопасный ответ
  document.addEventListener('keydown', e => {
    const top = modals.lastElementChild;
    if (!top) return;
    e.stopPropagation();
    if (e.code === 'Escape') {
      e.preventDefault();
      top.querySelector<HTMLElement>('[data-esc]')?.click();
    }
  });
  intro.id = 'intro';
  modals.id = 'modals';
  // пока грузится, вместо пустого неба — обложка
  const cover = el('div', 'cover');
  cover.style.backgroundImage = `url("${ctx.assets.url('textures/cover.webp')}")`;
  intro.prepend(cover);
  const bar = intro.querySelector('#load i') as HTMLElement;
  let count = 0;
  const ui: Shell = {
    root,
    hud: null,
    loading(k) {
      bar.style.transform = `scaleX(${k})`;
    },
    ready() {
      cover.classList.add('gone');
      $('load').hidden = true;
      $('starts').hidden = false;
    },
    update(dt) {
      ui.hud?.(dt);
    },
    title(o) {
      const s = $('starts');
      s.replaceChildren();
      const fresh = btn('Новая оборона', () => o.on('new'), o.resume ? '' : 'main');
      if (o.resume) {
        const r = btn('Продолжить', () => o.on('resume'), 'main');
        r.append(el('small', '', `${o.resume.name}, ${o.resume.wave ? `волна ${o.resume.wave}` : 'перед первой волной'}`));
        r.dataset.next = '';
        s.append(r);
      } else fresh.dataset.next = '';
      s.append(fresh);
      if (o.shelf) s.append(btn('Карты', () => o.on('shelf'), ''));
      s.append(el('div', 'links', btn('Как играть', () => ui.help(), 'link'), btn('Справочник', () => ui.guide(), 'link'), o.shelf ? null : btn('Открыть файл', () => o.on('open'), 'link')));
      if (o.best.score) s.append(el('p', 'best', `Лучшая оборона: волна ${o.best.wave}, ${o.best.score.toLocaleString('ru-RU')} очков`));
      intro.hidden = false;
      document.body.classList.remove('started');
    },
    hideTitle() {
      intro.hidden = true;
      document.body.classList.add('started');
    },
    get open() {
      return count > 0;
    },
    modal(cls, ...kids) {
      const box = el('div', 'box ' + cls, ...kids),
        wrap = el('div', 'veil', box);
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.tabIndex = -1;
      modals.append(wrap);
      count++;
      box.focus({ preventScroll: true });
      let on = true;
      return {
        box,
        close() {
          if (!on) return;
          on = false;
          count--;
          wrap.remove();
        },
      };
    },
    guide(near) {
      ctx.events.emit('ui', 'open');
      guide(ui, ctx, near);
    },
    help() {
      const rows: [string, string, string][] = [
        ['Двигать карту', 'один палец', 'перетаскивание, WASD'],
        ['Масштаб', 'два пальца', 'колесо'],
        ['Построить', 'выбрать карточку, коснуться места, «Поставить»', '1–7, щелчок'],
        ['Заклинание', '«Магия», карточка, место на карте', 'Q, E, R, T, щелчок'],
        ['Выбрать путь башни', 'коснуться башни второго уровня', 'щелчок, Z или C'],
        ['Перенаправить луч', 'протянуть от кристалла или башни к другой башне', 'так же'],
        ['Дать башне луч', 'коснуться башни, «Дать луч»', 'щелчок, F'],
        ['Все лучи к врагам', 'кнопка с лучами справа внизу', 'та же кнопка или V'],
        ['Кочующий замок: лететь', 'коснуться замка, потом места', 'G, щелчок по месту'],
        ['Пауза, строить можно', 'кнопка вверху', 'пробел'],
        ['Вызвать волну', 'кнопка внизу', 'N'],
        ['Кто идёт и чем бить', 'коснуться отряда у входа', 'щелчок по нему, H'],
      ];
      const m = ui.modal(
        'help',
        head('Как играть', () => m.close()),
        html(
          'div',
          'scroll',
          `<ul>
          <li>${icon('mana')}<span>Замок тянет к башням <b>лучи маны</b>. Один кристалл держит один луч. Башня без луча стреляет несколько секунд и гаснет.</span></li>
          <li>${icon('beam')}<span>Главный приём: во время волны <b>перебросьте луч</b> туда, где горячо. Два луча на одной башне бьют сильнее обычного.</span></li>
          <li>${icon('relay')}<span><b>Серый утёс</b> не пропускает луч, за ним остаётся тень. <b>Призма</b> обведёт луч или разделит его между башнями, а на плите утёса светит сама.</span></li>
          <li>${icon('up')}<span>На холме башня стреляет дальше, и пехоте её не достать. В поле её легко сломать, и обломки ничего не вернут.</span></li>
          <li>${icon('spark_a')}<span>На третьем уровне башня выбирает <b>один из двух путей</b>, навсегда. Две стихии рядом усиливают друг друга.</span></li>
          <li>${icon('boss')}<span>Каждую десятую волну ведёт <b>вожак</b>. Он бьёт своим приёмом, но сперва замахивается: место удара видно на земле.</span></li>
          <li>${icon('spells')}<span><b>Заклинания</b> тратят запас маны в замке. Полное хранилище само чинит стены: решайте, что нужнее.</span></li>
          <li>${icon('coin')}<span>Траты уменьшают кошелёк, но не рекорд.</span></li></ul>
          <table><tr><th></th><th>Телефон</th><th>Компьютер</th></tr>${rows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td></tr>`).join('')}</table>`,
        ),
        btn('Понятно', () => m.close()),
      );
    },
    settings(extra) {
      const s = ctx.settings,
        range = (name: string, k: 'sound' | 'music') => {
          const i = document.createElement('input');
          i.type = 'range';
          i.min = '0';
          i.max = '1';
          i.step = '0.05';
          i.value = String(s[k]);
          i.oninput = () => (s[k] = +i.value);
          return el('label', '', name, i);
        },
        rally = () => {
          const i = document.createElement('input'),
            out = el('b', '', `${s.rally} с`);
          i.type = 'range';
          i.id = 'set-rally';
          i.min = '5';
          i.max = '20';
          i.step = '1';
          i.value = String(s.rally);
          i.oninput = () => (out.textContent = `${(s.rally = +i.value)} с`);
          return el('label', '', el('span', '', 'Кнопка «Лучи к врагам»: раз в ', out, el('small', '', 'дольше — труднее')), i);
        },
        c = document.createElement('input');
      c.type = 'checkbox';
      c.checked = s.calm;
      c.onchange = () => (s.calm = c.checked);
      const m = ui.modal('menu', el('h2', '', 'Передышка'), esc(btn('Вернуться в долину', () => m.close())), range('Звуки', 'sound'), range('Музыка', 'music'), rally(), el('label', '', 'Меньше вспышек и тряски', c), ...extra);
      extra.forEach(b => b.addEventListener('click', () => b.dataset.keep === undefined && m.close()));
    },
  };
  return ui;
}
