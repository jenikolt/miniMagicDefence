// Одно автосохранение. Основное место — IndexedDB; при сворачивании ещё и localStorage: он пишется сразу. Берём то, что новее.
import type { LayerName, Level, State } from '../sim/schema';
const V = 1,
  KEY = 'mmd:last',
  BEST = 'mmd:best';
interface Packed {
  v: number;
  at: number;
  level: Omit<Level, 'layers'> & { layers: Record<LayerName, string> };
  state: State;
}
export interface Saved {
  level: Level;
  state: State;
}
const pack = (a: Uint8Array) => {
    let s = '';
    for (const b of a) s += String.fromCharCode(b);
    return btoa(s);
  },
  unpack = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0)),
  map = <A, B>(o: Record<LayerName, A>, f: (a: A) => B) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, f(v as A)])) as Record<LayerName, B>;
const box = (level: Level, state: State): Packed => ({ v: V, at: Date.now(), level: { ...level, layers: map(level.layers, pack) }, state });

let db: Promise<IDBDatabase | null> | null = null;
const open = () =>
  (db ??= new Promise(ok => {
    try {
      const r = indexedDB.open('mmd', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('games');
      r.onsuccess = () => ok(r.result);
      r.onerror = r.onblocked = () => ok(null);
    } catch {
      ok(null);
    }
  }));
async function store<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  const d = await open();
  if (!d) return null;
  return new Promise(ok => {
    try {
      const q = f(d.transaction('games', mode).objectStore('games'));
      q.onsuccess = () => ok(q.result ?? null);
      q.onerror = () => ok(null);
    } catch {
      ok(null);
    }
  });
}
export function save(level: Level, state: State, now = false) {
  const p = box(level, state);
  if (now)
    try {
      localStorage.setItem(KEY, JSON.stringify(p));
    } catch {
      /* места нет — останется IndexedDB */
    }
  return store('readwrite', s => s.put(p, 'last'));
}
export async function load(): Promise<Saved | null> {
  const a = await Promise.race([store<Packed>('readonly', s => s.get('last')), new Promise<null>(r => setTimeout(() => r(null), 1500))]);
  let b: Packed | null = null;
  try {
    b = JSON.parse(localStorage.getItem(KEY) ?? 'null');
  } catch {
    /* испорчено */
  }
  const p = [a, b].filter((q): q is Packed => q?.v === V).sort((x, y) => y.at - x.at)[0];
  if (!p || p.state.phase === 'over') return null;
  try {
    return { level: { ...p.level, layers: map(p.level.layers, unpack) }, state: p.state };
  } catch {
    return null;
  }
}
export function wipe() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* */
  }
  return store('readwrite', s => s.delete('last'));
}
export interface Best {
  wave: number;
  score: number;
}
export function best(): Best {
  try {
    return { wave: 0, score: 0, ...JSON.parse(localStorage.getItem(BEST) ?? '{}') };
  } catch {
    return { wave: 0, score: 0 };
  }
}
/** Записать рекорд; true — он побит. */
export function record(b: Best) {
  const old = best(),
    won = b.score > old.score;
  try {
    localStorage.setItem(BEST, JSON.stringify({ wave: Math.max(old.wave, b.wave), score: Math.max(old.score, b.score) }));
  } catch {
    /* */
  }
  return won;
}
