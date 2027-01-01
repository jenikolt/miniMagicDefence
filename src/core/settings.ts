import type { Settings } from './types';
const KEY = 'mmd:settings';
/** Настройки в localStorage; каждое изменение пишется сразу. */
export function loadSettings(): Settings {
  let s: Settings = { calm: matchMedia('(prefers-reduced-motion: reduce)').matches, sound: 0.8, music: 0.6, rally: 8, log: false };
  try {
    s = { ...s, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    /* приватный режим */
  }
  return new Proxy(s, {
    set(o, k, v) {
      (o as any)[k] = v;
      try {
        localStorage.setItem(KEY, JSON.stringify(o));
      } catch {
        /* */
      }
      return true;
    },
  });
}
