// Справочник: враги, башни и призма, заклинания. Слова — game/content.ts, числа — sim/numbers.ts: разойтись с игрой им негде.
import type { Ctx } from '../core/types';
import { BOSS_KINDS, COMBO_KINDS, ENEMY_KINDS, PATH_IDS, SPELL_KINDS, TOWER_KINDS, type EnemyKind, type SpellKind, type TowerKind } from '../sim/schema';
import { FOE, KIND, RELAY as MAST, SINCE, SPELL } from '../sim/numbers';
import { isBoss } from '../sim/bosses';
import { COMBOS, ENEMIES, PATHS, RELAY, SPELLS, TOWERS } from '../game/content';
import type { Shell } from './index';
import { btn, el, flag, head, html, plural } from './dom';
import { icon } from './icons';
import { thumb } from './thumb';
export type Page = 'foes' | 'towers' | 'spells' | 'pairs';
const PAGES: [Page, string][] = [
    ['foes', 'Враги'],
    ['towers', 'Башни'],
    ['spells', 'Магия'],
    ['pairs', 'Сочетания'],
  ],
  line = (name: string, text: string, cls = '') => el('p', cls, el('b', '', `${name}: `), text),
  /** Пять делений: сравнить врагов между собой, а не считать удары. */
  scale = (name: string, n: number) => {
    const s = el('span', 'scale', el('small', '', name), html('i', '', '<u></u>'.repeat(5)));
    s.lastElementChild!.querySelectorAll('u').forEach((u, i) => flag(u, 'on', i < n));
    s.setAttribute('role', 'img');
    s.setAttribute('aria-label', `${name}: ${n} из 5`);
    return s;
  },
  five = (v: number) => Math.max(1, Math.min(5, Math.round(v)));
/** at — с кого начать: его карточка на виду и подсвечена вместе с остальными из near. */
export function guide(ui: Shell, ctx: Ctx, near: EnemyKind[] = []) {
  const { state } = ctx.sim,
    playing = document.body.classList.contains('started'),
    coming = new Set(playing ? state.next.groups.map(g => g.kind) : []),
    list = el('ul', 'cards');
  const foe = (k: EnemyKind) => {
      const e = ENEMIES[k],
        now = coming.has(k) && state.phase === 'calm',
        li = el(
          'li',
          near.includes(k) ? 'near' : '',
          el('div', 'pic', thumb(ctx, k, true)),
          el(
            'div',
            '',
            el('h3', '', e.name, el('small', now ? 'now' : '', now ? 'идёт в этой волне' : isBoss(k) ? 'вожак: волны 10, 20, 30…' : `с ${SINCE[k]}-й волны`)),
            el('p', '', `${e.about}.`),
            line('Чем бить', `${e.answer}.`, 'good'),
            el('div', 'scales', scale('Здоровье', five(Math.log2(FOE[k].hp / 7))), scale('Скорость', five(FOE[k].speed * 3 - 0.5))),
          ),
        );
      li.dataset.kind = k;
      return li;
    },
    card = (pic: string, name: string, note: string, ...rows: (Node | null)[]) => el('li', '', html('div', 'pic', icon(pic)), el('div', '', el('h3', '', name, el('small', '', note)), ...rows)),
    tower = (k: TowerKind) => card(k, TOWERS[k].name, `от ${KIND[k].cost} очков`, el('p', '', `${TOWERS[k].about}.`), line('Хороша', `${TOWERS[k].good}.`, 'good'), line('Плоха', `${TOWERS[k].bad}.`, 'bad'), ways(k)),
    /** Два пути третьего уровня: выбирают один. */
    ways = (k: TowerKind) =>
      el('div', 'ways', ...PATH_IDS.map(w => el('p', '', html('span', '', icon(`${k}_${w}`)), el('b', '', `${PATHS[k][w].name}: `), `${PATHS[k][w].about.toLowerCase()}. Против: ${PATHS[k][w].good}.`))),
    pair = (k: (typeof COMBO_KINDS)[number]) => card(k, COMBOS[k].name, 'башни рядом, цель общая', el('p', '', `${COMBOS[k].about}.`), line('Как', `${COMBOS[k].how}.`, 'good')),
    spell = (k: SpellKind) =>
      card(k, SPELLS[k].name, `${SPELL[k].cost} маны, раз в ${SPELL[k].cool} ${plural(SPELL[k].cool, 'секунду', 'секунды', 'секунд')}`, el('p', '', `${SPELLS[k].about}.`), line('Выручит', `${SPELLS[k].good}.`, 'good')),
    show = (p: Page) => {
      tabs.querySelectorAll<HTMLElement>('button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.page === p)));
      list.replaceChildren(
        ...(p === 'foes'
          ? [...BOSS_KINDS.filter(k => coming.has(k)), ...ENEMY_KINDS, ...BOSS_KINDS.filter(k => !coming.has(k))].map(foe)
          : p === 'towers'
            ? [...TOWER_KINDS.map(tower), card('relay', RELAY.name, `от ${MAST.cost} очков`, el('p', '', `${RELAY.about}.`), line('Куда', `${RELAY.how}.`, 'good'))]
            : p === 'spells'
              ? SPELL_KINDS.map(spell)
              : COMBO_KINDS.map(pair)),
      );
      list.scrollTop = 0;
    },
    tabs = el(
      'div',
      'tabs',
      ...PAGES.map(([p, name]) => {
        const b = btn(name, () => (ctx.events.emit('ui', 'tap'), show(p)), 'tab');
        b.dataset.page = p;
        b.setAttribute('role', 'tab');
        return b;
      }),
    ),
    close = () => {
      removeEventListener('keydown', key, true);
      m.close();
    },
    key = (e: KeyboardEvent) => {
      if (!m.box.isConnected) return removeEventListener('keydown', key, true);
      // чем открыли, тем и закрыли; Esc и тишину в бою даёт само окно
      if (e.code !== 'KeyH') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      close();
    };
  tabs.setAttribute('role', 'tablist');
  const m = ui.modal('guide', head('Справочник', () => close()), tabs, list);
  addEventListener('keydown', key, true);
  // открыли касанием карты: щелчок от того же касания пришёлся бы на вкладку, которая выросла под пальцем
  if (near.length) {
    const from = performance.now(),
      hush = (e: Event) => {
        if (performance.now() - from < 350) e.stopPropagation();
        else m.box.parentElement?.removeEventListener('click', hush, true);
      };
    m.box.parentElement!.addEventListener('click', hush, true);
  }
  show('foes');
  list.querySelector('.near')?.scrollIntoView({ block: 'start' });
}
