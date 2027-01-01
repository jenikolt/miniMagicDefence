// Партия или карта файлом: выгрузить, отправить, открыть на другом устройстве. Файл пришёл неизвестно откуда, поэтому сначала проверяем его целиком и пробуем на копии, и только потом отдаём игре.
import { createSim } from '../sim';
import { LEVEL_V, STATE_V, TOWER_KINDS, ALL_KINDS, type Level, type State } from '../sim/schema';
import { boxLevel, openLevel, liftGame, type Best, type PackedLevel } from './vault';
const GAME = 'mini-magic-defence',
  V = 1,
  MAX = 8e6;
export interface Parcel {
  /** null — в файле только карта или партия, которую не продолжить. */
  state: State | null;
  level: Level;
  best: Best | null;
  /** Партия в файле уже окончена. */
  over: boolean;
}
export type Opened = ({ ok: true } & Parcel) | { ok: false; why: string };
interface Sheet {
  game: string;
  v: number;
  kind: 'game' | 'map';
  build: string;
  level: PackedLevel;
  state?: State;
  best?: Best | null;
}
export const build = () => document.querySelector<HTMLScriptElement>('script[src*="app.js"]')?.src.split('h=')[1] ?? 'dev';
/** Ничего об игроке и устройстве: только карта, партия и сборка игры. */
export const wrap = (level: Level, state: State | null, best: Best | null = null) => {
  const s: Sheet = { game: GAME, v: V, kind: state ? 'game' : 'map', build: build(), level: boxLevel(level), ...(state ? { state } : { best }) };
  return JSON.stringify(s);
};
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v),
  int = (v: unknown, a: number, b: number) => num(v) && Number.isInteger(v) && v >= a && v <= b;
/** Числа внутри конечны: одно NaN тихо испортило бы всю партию. */
function sane(o: unknown, depth = 0): boolean {
  if (typeof o === 'number') return Number.isFinite(o) && Math.abs(o) < 1e12;
  if (o === null || typeof o !== 'object') return typeof o !== 'string' || o.length < 200;
  return depth < 9 && Object.values(o).every(q => sane(q, depth + 1));
}
/** У новой партии на этой карте здесь число — значит, и в файле должно быть число. */
function shaped(a: unknown, b: unknown): boolean {
  if (typeof a === 'number') return num(b);
  if (a === null || typeof a !== 'object' || Array.isArray(a)) return !Array.isArray(a) || Array.isArray(b);
  return !!b && typeof b === 'object' && Object.entries(a).every(([k, v]) => shaped(v, (b as Record<string, unknown>)[k]));
}
const TOWER = ['id', 'level', 'hp', 'maxHp', 'mana', 'maxMana', 'reload', 'boost', 'spent', 'kills'] as const,
  FOE = ['id', 'x', 'z', 'hp', 'maxHp', 'power', 'dir'] as const;
function goodLevel(l: Level) {
  const n = l.size,
    cell = (c: { x: number; z: number } | null) => !!c && int(c.x, 0, n - 1) && int(c.z, 0, n - 1);
  return (
    int(n, 16, 96) &&
    int(l.seed, 0, 2 ** 32) &&
    Object.values(l.layers).every(a => a.length === n * n) &&
    cell(l.castle) &&
    l.gates.length > 0 &&
    l.gates.every(g => cell(g.cell) && ['n', 'e', 's', 'w'].includes(g.side)) &&
    l.hills.every(h => h.slots.every(cell) && h.cells.every(cell) && (!h.crest || cell(h.crest)))
  );
}
const goodState = (s: State, n: number) =>
  ['calm', 'wave', 'over'].includes(s.phase) &&
  int(s.wave, 0, 1e4) &&
  s.towers.length < 1500 &&
  s.enemies.length < 5000 &&
  s.queue.length < 5000 &&
  s.crystals.length > 0 &&
  s.towers.every(t => TOWER_KINDS.includes(t.kind) && int(t.cell.x, 0, n - 1) && int(t.cell.z, 0, n - 1) && TOWER.every(k => num(t[k])) && [null, 'a', 'b'].includes(t.path)) &&
  s.enemies.every(e => ALL_KINDS.includes(e.kind) && FOE.every(k => num(e[k])) && e.x > -4 && e.z > -4 && e.x < n + 4 && e.z < n + 4) &&
  s.next.groups.every(g => ALL_KINDS.includes(g.kind)) &&
  s.queue.every(q => ALL_KINDS.includes(q.kind));
/** Замок летает только на карте этого режима; места и клетки льда — внутри карты. */
const goodRoam = ({ roam: r }: State, l: Level) => {
  const inside = (p: { x: number; z: number }) => num(p.x) && num(p.z) && p.x >= 0 && p.z >= 0 && p.x < l.size && p.z < l.size;
  if (!r || !l.mission.roam) return !r && !l.mission.roam;
  return (r.since === null || int(r.since, 0, 1e4)) && inside(r) && (r.to === null || inside(r.to)) && r.ice.length <= l.size ** 2 && r.ice.every(q => int(q.i, 0, l.size ** 2 - 1) && num(q.t));
};
const no = (why: string): Opened => ({ ok: false, why }),
  BROKEN = 'Файл повреждён: прочитать его не удалось. Попросите прислать его ещё раз.';
/** Разобрать файл. Ничего не сохраняет и не меняет. */
export function unwrap(text: string): Opened {
  if (text.length > MAX) return no('Это не файл «Обороны»: он слишком большой.');
  let s: Sheet;
  try {
    s = JSON.parse(text.replace(/^\uFEFF/, '').trim());
  } catch {
    return no(text.includes(GAME) ? BROKEN : 'Это не файл «Обороны». Нужен тот, что сохранила сама игра.');
  }
  if (s?.game !== GAME) return no('Это не файл «Обороны». Нужен тот, что сохранила сама игра.');
  if (s.v > V || s.level?.version > LEVEL_V || (s.state?.v ?? 0) > STATE_V) return no('Файл из более новой версии игры. Обновите страницу и откройте его снова.');
  try {
    if (!sane({ ...s.level, layers: null }) || !sane(s.state)) return no(BROKEN);
    const level = openLevel(s.level);
    if (!level || !goodLevel(level)) return no(BROKEN);
    if (s.kind === 'map') {
      createSim(level).shadow();
      const b = s.best;
      return { ok: true, level, state: null, best: b && num(b.wave) && num(b.score) && num(b.time) ? { wave: b.wave, score: b.score, time: b.time } : null, over: false };
    }
    const state = s.state ? liftGame(s.state) : null;
    if (!state || !shaped(createSim(level).snapshot(), state) || !goodState(state, level.size) || !goodRoam(state, level)) return no(BROKEN);
    const over = state.phase === 'over',
      // пять секунд боя на копии: испорченная партия упадёт здесь, а не у игрока
      trial = createSim(level, structuredClone(state));
    for (let i = 0; i < 150 && !over; i++) trial.step();
    if (!sane(trial.snapshot())) return no(BROKEN);
    return { ok: true, level, state: over ? null : state, best: over ? { wave: state.wave, score: state.score, time: state.time } : null, over };
  } catch {
    return no(BROKEN);
  }
}
/** Текстовый файл, а не .json: такой телефон даёт и сохранить, и отправить в любое приложение. */
export function parcelFile(level: Level, state: State | null, best: Best | null = null) {
  const day = new Date().toLocaleDateString('sv-SE');
  return new File([wrap(level, state, best)], `oborona-${state ? `volna-${state.wave}` : 'karta'}-${level.seed}-${day}.txt`, { type: 'text/plain' });
}
export const canSend = () => !!navigator.canShare?.({ files: [new File([''], 'a.txt', { type: 'text/plain' })] });
export function download(f: File) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(f);
  a.download = f.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
/** Отказ в окне «Поделиться» — не ошибка. */
export const send = (f: File) => navigator.share({ files: [f] }).catch(() => {});
/** Выбрать файл; null — передумали. Читать не дольше предела: чужой файл может быть любым. */
export const pickFile = () =>
  new Promise<string | null>(ok => {
    const i = document.createElement('input');
    i.type = 'file';
    i.accept = '.txt,.json,text/plain,application/json';
    i.id = 'parcel';
    i.hidden = true;
    i.oncancel = () => (i.remove(), ok(null));
    i.onchange = () => {
      const f = i.files?.[0];
      i.remove();
      if (!f) return ok(null);
      void f
        .slice(0, MAX + 1)
        .text()
        .then(ok, () => ok(''));
    };
    // без места в документе Safari теряет выбор
    document.body.append(i);
    i.click();
  });
