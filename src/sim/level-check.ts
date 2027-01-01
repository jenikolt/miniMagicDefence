// Условия годности карты. Каждое — ответ на вопрос «можно ли на ней играть и видно ли, во что».
import { Field } from './field';
import { wade } from './roads';
import { traits, type Face } from './face';
import { hides } from './level-carve';
import { FOE, RELAY } from './numbers';
import { Sight } from './sight';
import { CRAG, type Level } from './schema';
/** Ближний холм: место башни не дальше стольких клеток от замка. */
export const NEAR = 11;
/** Прибавка обзора за ступень холма. Своё число, а не из правил: правка баланса не должна менять карты прежних зёрен. */
const LIFT = 0.7;
/** Дальность, с которой проверяем, видны ли дороги с холмов. */
const SIGHT = 4.2;
/** Сколько секунд пехота идёт от входа до замка. */
const WALK = [18, 45];

/** Что с картой не так; пусто — годится. want — задуманное лицо. */
export function faults(l: Level, want?: Face): string[] {
  const bad: string[] = [],
    S = l.size,
    { height, build, ground } = l.layers,
    c = l.castle,
    h = (x: number, z: number) => (x < 0 || z < 0 || x >= S || z >= S ? 0 : height[z * S + x]),
    slots = l.hills.flatMap(q => q.slots),
    sight = new Sight(l),
    lit = slots.filter(q => sight.route(q)),
    dark = slots.filter(q => !sight.route(q)),
    near = lit.filter(q => Math.hypot(q.x - c.x, q.z - c.z) <= NEAR),
    t = traits(l);
  if (want && t.face !== want) bad.push(`лицо ${t.face} вместо ${want}`);
  if (l.mission.lesson && (t.crags || t.water || t.swamp || l.mission.modifiers.length)) bad.push('учебная карта не ровная');
  if (l.hills.length < 7) bad.push('мало холмов');
  if (slots.length < 10 || slots.length > 20) bad.push('мест не 10–20');
  // без призмы хватает на первые волны
  if (lit.length < 8) bad.push('мало мест на свету');
  if (near.length < 4) bad.push('мало ближних мест на свету');
  if (t.face === 'crags' && dark.length < 4) bad.push('утёсы ничего не закрывают');
  // ближние места хотя бы с трёх сторон замка
  if (new Set(near.map(q => Math.floor((Math.atan2(q.z - c.z, q.x - c.x) / Math.PI + 1) * 1.999))).size < 3)
    bad.push('ближние холмы с одной стороны');
  // тёмное место освещается одной призмой
  for (const q of dark) {
    let ok = false;
    for (let z = Math.max(0, q.z - RELAY.reach); !ok && z <= Math.min(S - 1, q.z + RELAY.reach); z++)
      for (let x = Math.max(0, q.x - RELAY.reach); !ok && x <= Math.min(S - 1, q.x + RELAY.reach); x++)
        ok = build[z * S + x] > 0 && Math.hypot(x - q.x, z - q.z) <= RELAY.reach && sight.clear({ x, z }, q) && sight.clear(c, { x, z });
    if (!ok) bad.push('место не осветить призмой');
  }
  // зрителю видно места и входы: впереди нет ни холма повыше, ни скалы
  const hidden = (x: number, z: number, own: number, spare: number) => {
    for (let a = 0; a <= 5; a++)
      for (let b = 0; b <= 5; b++) {
        if (Math.abs(a - b) > 1) continue;
        const top = h(x + a, z + b),
          d = (a + b) / 2;
        if (top >= CRAG ? d < hides(3.9, own * 0.7) - 0.3 : top > own && d <= Math.min(4, hides(top * 0.7, own * 0.7) + spare)) return true;
      }
    return false;
  };
  for (const q of slots) {
    const own = h(q.x, q.z);
    if (build[q.z * S + q.x] !== 2 || !own) bad.push('место не на вершине');
    if (hidden(q.x, q.z, own, 1)) bad.push('место закрыто холмом');
    // за замком: башня над площадкой слилась бы с источником
    const back = (c.x - q.x + c.z - q.z) / 2;
    if (back > 0 && Math.abs(c.x - q.x - c.z + q.z) < 3.2 && back < hides(4.6, own * 0.7) + 0.5) bad.push('место за замком');
  }
  for (const g of l.gates) {
    if (hidden(g.cell.x, g.cell.z, 0, 0)) bad.push('вход закрыт холмом');
    for (let k = -2; k <= 2; k++) {
      const flat = g.side === 'n' || g.side === 's',
        i = (g.cell.z + (flat ? 0 : k)) * S + g.cell.x + (flat ? k : 0);
      if (ground[i] !== 0 || height[i]) {
        bad.push('вход не на сухом');
        break;
      }
    }
  }
  if (l.gates.length < 3 || new Set(l.gates.map(g => g.side)).size !== l.gates.length) bad.push('входы не с трёх сторон');
  for (const [i, a] of l.gates.entries())
    for (const b of l.gates.slice(i + 1)) if (Math.hypot(a.cell.x - b.cell.x, a.cell.z - b.cell.z) < 13) bad.push('входы рядом');
  for (const q of l.hills) if (!q.slots.length && !q.crag) bad.push('холм без места');
  for (let z = c.z - 3; z <= c.z + 3; z++) for (let x = c.x - 3; x <= c.x + 3; x++) if (h(x, z)) bad.push('холм у стены');

  const f = new Field(l);
  f.build([], false);
  let ford = 0,
    mud = 0;
  for (const g of l.gates) {
    let time = 0;
    const road: number[] = [];
    let k = g.cell.z * S + g.cell.x;
    if (!isFinite(f.dist[k])) {
      bad.push('нет пути');
      continue;
    }
    while (f.next[k] >= 0 && road.length < 200) {
      const n = f.next[k],
        d = n % S !== k % S && ((n / S) | 0) !== ((k / S) | 0) ? 1.414 : 1;
      road.push(n);
      time += d / FOE.infantry.speed / wade(ground[n]);
      k = n;
    }
    ford += +road.some(i => ground[i] === 4);
    mud += +(road.filter(i => ground[i] === 3).length > 2);
    // дорогу, которую не видно ни с одного холма, новичку не удержать; в скалах часть дозора — в тени, за призмой
    const watch = (from: typeof slots) => {
      const seen = from
        .map(a => road.filter(i => Math.hypot((i % S) - a.x, ((i / S) | 0) - a.z) <= SIGHT + h(a.x, a.z) * LIFT).length)
        .sort((a, b) => b - a);
      return (seen[0] ?? 0) + (seen[1] ?? 0);
    };
    if (watch(slots) < 8 || watch(lit) < (t.face === 'crags' ? 4 : 8)) bad.push('дорога не прикрыта холмами');
    if (time < WALK[0] || time > WALK[1]) bad.push('путь не 18–45 секунд');
  }
  if (t.face === 'river' && !ford) bad.push('брод никому не нужен');
  if (t.face === 'swamp' && mud < 2) bad.push('болото обходят');
  // замкнутых впадин нет: из любой открытой клетки можно дойти
  for (let k = 0; k < S * S; k++) if (f.open[k] && !isFinite(f.dist[k])) return [...bad, 'впадина'];
  return bad;
}
