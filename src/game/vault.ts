// Хранилище: начатые партии и сохранённые карты лежат порознь, у каждой записи своя копия карты. Поэтому удаление одного не трогает другое.
// Основное место — IndexedDB; при сворачивании партия ещё и в localStorage: он пишется сразу. Берём то, что новее.
import { liftLevel, liftState } from '../sim';
import type { LayerName, Level, State } from '../sim/schema';
/** Идёт бой страницы ?test: отметки «уроки пройдены», «башню уже видел» и рекорды не пишем. */
export const mute = { on: false };
const LAST = 'mmd:last',
  BEST = 'mmd:best';
export interface Best {
  wave: number;
  score: number;
  time: number;
}
export interface Game {
  id: string;
  level: Level;
  /** null — партия из старой версии: продолжить нельзя, карту сыграть можно. */
  state: State | null;
  at: number;
}
export interface SavedMap {
  id: string;
  level: Level;
  at: number;
  best: Best | null;
}
export type PackedLevel = Omit<Level, 'layers'> & { layers: Record<LayerName, string> };
interface PackedGame {
  id?: string;
  at: number;
  level: PackedLevel;
  state: State;
}
interface PackedMap {
  id: string;
  at: number;
  level: PackedLevel;
  best: Best | null;
}
const pack = (a: Uint8Array) => {
    let s = '';
    for (const b of a) s += String.fromCharCode(b);
    return btoa(s);
  },
  unpack = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0)),
  map = <A, B>(o: Record<LayerName, A>, f: (a: A) => B) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, f(v as A)])) as Record<LayerName, B>,
  packLevel = (l: Level): PackedLevel => ({ ...l, layers: map(l.layers, pack) }),
  unpackLevel = (l: PackedLevel) => liftLevel({ ...l, layers: map(l.layers, unpack) });
export { packLevel as boxLevel, unpackLevel as openLevel, liftState as liftGame };
/** Одна карта — один ключ: версия генератора, зерно, учебная ли, кочующий ли замок. */
export const mapId = (l: Level) => `${l.version}-${l.seed}${l.mission.lesson ? '-u' : ''}${l.mission.roam ? (l.size === 48 ? '-k' : `-${l.size}-k`) : ''}`;

let db: Promise<IDBDatabase | null> | null = null;
const open = () =>
  (db ??= new Promise(ok => {
    try {
      const r = indexedDB.open('mmd', 2);
      r.onupgradeneeded = () => {
        for (const n of ['games', 'maps']) if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n);
      };
      r.onsuccess = () => {
        // новая вкладка с новой версией игры не должна ждать эту
        r.result.onversionchange = () => r.result.close();
        ok(r.result);
      };
      r.onerror = r.onblocked = () => ok(null);
    } catch {
      ok(null);
    }
  }));
/** Запрос к хранилищу; undefined — не вышло. */
async function ask<T>(name: 'games' | 'maps', mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  const d = await open();
  if (!d) return;
  return new Promise(ok => {
    try {
      const tx = d.transaction(name, mode),
        q = f(tx.objectStore(name));
      tx.oncomplete = () => ok(q.result);
      tx.onerror = tx.onabort = () => ok(undefined);
    } catch {
      ok(undefined);
    }
  });
}
const local = {
  get<T>(k: string): T | null {
    try {
      return JSON.parse(localStorage.getItem(k) ?? 'null');
    } catch {
      return null;
    }
  },
  set(k: string, v: unknown) {
    try {
      if (mute.on) return;
      if (v === null) localStorage.removeItem(k);
      else localStorage.setItem(k, JSON.stringify(v));
    } catch {
      /* места нет — останется IndexedDB */
    }
  },
};
export class Vault {
  games: Game[] = [];
  maps: SavedMap[] = [];
  /** Прочитать всё. Запись, которую не прочесть, пропускаем, но не стираем. */
  async load() {
    const wait = <T>(p: Promise<T>) => Promise.race([p, new Promise<undefined>(r => setTimeout(() => r(undefined), 2500))]),
      [g, m] = await Promise.all([
        wait(ask('games', 'readonly', s => s.getAll() as IDBRequest<PackedGame[]>)),
        wait(ask('maps', 'readonly', s => s.getAll() as IDBRequest<PackedMap[]>)),
      ]),
      last = local.get<PackedGame>(LAST),
      by = new Map<string, Game>();
    for (const p of [...(g ?? []), ...(last ? [last] : [])])
      try {
        const level = unpackLevel(p.level),
          state = level && liftState(p.state);
        if (!level || state?.phase === 'over') continue;
        const id = mapId(level),
          old = by.get(id);
        if (!old || p.at > old.at) by.set(id, { id, level, state, at: p.at });
      } catch {
        /* испорчено */
      }
    this.games = [...by.values()].sort((a, b) => b.at - a.at);
    for (const p of m ?? [])
      try {
        const level = unpackLevel(p.level);
        if (level) this.maps.push({ id: p.id, level, at: p.at, best: p.best });
      } catch {
        /* испорчено */
      }
    this.maps.sort((a, b) => b.at - a.at);
    // первая итерация держала одну партию под именем last
    if ((g ?? []).some(p => !p.id)) {
      const old = this.games.find(q => !g!.some(p => p.id === q.id));
      if (!old || (await this.put(old))) await ask('games', 'readwrite', s => s.delete('last'));
    }
  }
  private put(g: Game) {
    const p: PackedGame = { id: g.id, at: g.at, level: packLevel(g.level), state: g.state! };
    return ask('games', 'readwrite', s => s.put(p, g.id)).then(r => r !== undefined);
  }
  /** Записать партию; now — страница уходит, пишем и туда, куда успеем. false — браузер не сохранил. */
  save(level: Level, state: State, now = false): Promise<boolean> {
    const g: Game = { id: mapId(level), level, state, at: Date.now() };
    this.games = [g, ...this.games.filter(q => q.id !== g.id)];
    if (now) local.set(LAST, { id: g.id, at: g.at, level: packLevel(level), state });
    return this.put(g);
  }
  async dropGame(id: string) {
    this.games = this.games.filter(g => g.id !== id);
    const l = local.get<PackedGame>(LAST);
    // у записи первой итерации нет имени, она единственная
    if (l && (!l.id || l.id === id)) local.set(LAST, null);
    await ask('games', 'readwrite', s => s.delete(id));
  }
  has(id: string) {
    return this.maps.some(m => m.id === id);
  }
  /** Рекорд сохранённой карты. */
  top(id: string) {
    return this.maps.find(m => m.id === id)?.best ?? null;
  }
  async keep(level: Level, best: Best | null = null) {
    const id = mapId(level),
      old = this.maps.find(m => m.id === id),
      m: SavedMap = { id, level, at: old?.at ?? Date.now(), best: better(old?.best ?? null, best) };
    this.maps = [m, ...this.maps.filter(q => q.id !== id)].sort((a, b) => b.at - a.at);
    const p: PackedMap = { ...m, level: packLevel(level) };
    return (await ask('maps', 'readwrite', s => s.put(p, id))) !== undefined;
  }
  async dropMap(id: string) {
    this.maps = this.maps.filter(m => m.id !== id);
    await ask('maps', 'readwrite', s => s.delete(id));
  }
  /** Общий рекорд режима, по всем картам. */
  best(roam = false): Best {
    return { wave: 0, score: 0, time: 0, ...local.get<Best>(BEST + (roam ? '-k' : '')) };
  }
  /** Партия кончилась: общий рекорд и рекорд сохранённой карты. */
  record(level: Level, b: Best) {
    const roam = !!level.mission.roam,
      all = this.best(roam),
      m = this.maps.find(q => q.id === mapId(level)),
      was = m?.best ?? null;
    local.set(BEST + (roam ? '-k' : ''), { wave: Math.max(all.wave, b.wave), score: Math.max(all.score, b.score), time: Math.max(all.time, b.time) });
    if (m) void this.keep(level, b);
    return { all: b.score > all.score, map: !!was && b.score > was.score, was };
  }
}
const better = (a: Best | null, b: Best | null): Best | null =>
  a && b ? { wave: Math.max(a.wave, b.wave), score: Math.max(a.score, b.score), time: Math.max(a.time, b.time) } : (a ?? b);
export const prismKnown = { get: () => !!local.get('mmd:prism'), set: () => local.set('mmd:prism', 1) };
/** Обучение пройдено или пропущено. */
export const taught = { get: () => !!local.get('mmd:taught'), set: () => local.set('mmd:taught', 1) };
/** Что уже показано на полке: новые башни и заклинания. */
export const known = {
  has: (k: string) => ((local.get('mmd:known') as string[] | null) ?? []).includes(k),
  add(k: string) {
    if (!known.has(k)) local.set('mmd:known', [...((local.get('mmd:known') as string[] | null) ?? []), k]);
  },
};
