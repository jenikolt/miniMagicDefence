// Temporary: records play sessions for balance tuning. To remove: delete this file, qa/replay.mjs, qa/record.mjs, Settings.log and every `rec` / `play.log` call; the data lives in its own database.
// File: one JSON array per line, [real ms since the session began, State.tick, kind, ...data]. qa/replay.mjs reads it.
import type { Ctx, Sim, SimEvent } from '../core/types';
import { btn, el, esc, plural } from '../ui/dom';
import type { Shell } from '../ui';
import type { State } from '../sim/schema';
import { build, canSend, download, send } from './parcel';
import { boxLevel } from './vault';
import type { Play } from './play';
/** Characters per session; an hour of play takes a few hundred thousand. */
const LIMIT = 4e6,
  /** Bytes of all sessions; the oldest go first. */
  TOTAL = 40e6,
  /** Ticks between short summaries: 5 s of game time. */
  EVERY = 150,
  FLUSH = 10;
type Key = [id: string, from: number, bytes: number];
interface Chunk {
  id: string;
  /** Index of the first line in its session. */
  from: number;
  text: string;
}
interface Session {
  id: string;
  lines: string[];
  /** Lines already handed to the database. */
  done: number;
  size: number;
  t0: number;
}
const r2 = (v: number) => Math.round(v * 100) / 100;
let db: Promise<IDBDatabase | null> | null = null;
const open = () =>
  (db ??= new Promise(ok => {
    try {
      const r = indexedDB.open('mmd-log', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('log');
      r.onsuccess = () => ok(r.result);
      r.onerror = r.onblocked = () => ok(null);
    } catch {
      ok(null);
    }
  }));
async function ask<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  const d = await open();
  if (!d) return;
  return new Promise(ok => {
    try {
      const tx = d.transaction('log', mode),
        q = f(tx.objectStore('log'));
      tx.oncomplete = () => ok(q.result);
      tx.onerror = tx.onabort = () => ok(undefined);
    } catch {
      ok(undefined);
    }
  });
}
/** Everything needed to compare a replay with the real game and to read the game without a replay. */
const digest = (s: State) => ({
  wave: s.wave,
  rng: s.rng,
  hp: s.castle.hp,
  mana: s.store.mana,
  points: s.points,
  score: s.score,
  source: s.source.level,
  beams: s.crystals.map(c => c.tower),
  towers: s.towers.map(t => [t.id, t.kind, t.level, t.path, t.cell.x, t.cell.z, r2(t.hp / t.maxHp), t.kills]),
  relays: s.relays.map(t => [t.id, t.cell.x, t.cell.z]),
  ...(s.roam ? { roam: [s.roam.since, r2(s.roam.x), r2(s.roam.z), r2(s.roam.shield)] } : {}),
});
export class Recorder {
  private cur: Session | null = null;
  private keys: Key[] = [];
  private loaded: Promise<void> | null = null;
  private writing: Promise<unknown> = Promise.resolve();
  private failed = false;
  private since = 0;
  private short = 0;
  private mode = '';
  private last = 0;
  private frames = { n: 0, slow: 0, worst: 0 };
  constructor(
    private ctx: Ctx,
    private ui: Shell,
    play: Play,
  ) {
    play.log = (kind, ...data) => this.add(kind, ...data);
    const flush = () => void this.flush();
    document.addEventListener('visibilitychange', () => document.hidden && flush());
    addEventListener('pagehide', flush);
  }
  /** Lines are always kept in memory, so the switch turned on mid-game still saves the game from its start. */
  begin(sim: Sim, resumed: boolean) {
    const { quality, settings } = this.ctx;
    this.cur = { id: Date.now().toString(36), lines: [], done: 0, size: 0, t0: performance.now() };
    this.mode = '';
    this.short = sim.state.tick;
    this.frames = { n: 0, slow: 0, worst: 0 };
    this.add('start', {
      v: 1,
      id: this.cur.id,
      build: build(),
      at: new Date().toISOString(),
      resumed,
      screen: [innerWidth, innerHeight, devicePixelRatio],
      touch: matchMedia('(pointer: coarse)').matches,
      quality: quality.level,
      rally: settings.rally,
      level: boxLevel(sim.map),
      ...(resumed ? { state: sim.snapshot() } : {}),
    });
  }
  add(kind: string, ...data: unknown[]) {
    const g = this.cur;
    if (!g || g.size > LIMIT) return;
    const line = JSON.stringify([Math.round(performance.now() - g.t0), this.ctx.sim.state.tick, kind, ...data]);
    g.lines.push(line);
    if ((g.size += line.length + 1) > LIMIT)
      g.lines.push(JSON.stringify([Math.round(performance.now() - g.t0), this.ctx.sim.state.tick, 'full']));
  }
  on(events: readonly SimEvent[]) {
    for (const e of events)
      if (e.e === 'wave') this.add('wave', digest(this.ctx.sim.state));
      else if (e.e === 'calm') this.add('calm', digest(this.ctx.sim.state), e.report);
      else if (e.e === 'gone' && e.why === 'broken') this.add('broken', e.tower);
      else if (e.e === 'fall') this.end('fall');
  }
  update(dt: number) {
    if (!this.cur) return;
    const { run, settings, stage } = this.ctx,
      s = this.ctx.sim.state,
      mode = JSON.stringify([run.paused, run.speed, settings.rally]),
      now = performance.now(),
      gap = now - this.last;
    this.last = now;
    if (mode !== this.mode) this.add('run', ...JSON.parse((this.mode = mode)));
    if (!run.paused && gap < 1000) {
      this.frames.n++;
      this.frames.slow += +(gap > 34);
      this.frames.worst = Math.max(this.frames.worst, Math.round(gap));
    }
    if (s.tick - this.short >= EVERY) {
      this.short = s.tick;
      const c = stage.pick(innerWidth / 2, innerHeight / 2),
        f = this.frames;
      this.add(
        'sec',
        s.castle.hp,
        s.store.mana,
        s.points,
        s.enemies.length,
        s.queue.length,
        s.towers.filter(t => t.hungry).length,
        [f.n, f.slow, f.worst],
        c && [c.cell.x, c.cell.z, stage.pixel],
      );
      this.frames = { n: 0, slow: 0, worst: 0 };
    }
    if ((this.since += dt) > FLUSH) void this.flush();
  }
  end(why: 'left' | 'fall') {
    if (!this.cur) return;
    const s = this.ctx.sim.state;
    this.add('end', why, digest(s), s.stats);
    void this.flush();
    this.cur = null;
  }
  private load() {
    return (this.loaded ??= (async () => {
      this.keys = ((await ask('readonly', s => s.getAllKeys())) ?? []) as unknown as Key[];
      while (this.size() > TOTAL) {
        const id = this.keys[0][0];
        await ask('readwrite', s => s.delete(IDBKeyRange.bound([id], [id, []])));
        this.keys = this.keys.filter(k => k[0] !== id);
      }
    })());
  }
  private flush() {
    this.since = 0;
    const g = this.cur;
    if (!this.ctx.settings.log || !g || g.done === g.lines.length) return this.writing;
    const from = g.done,
      text = g.lines.slice(from).join('\n'),
      key: Key = [g.id, from, new Blob([text]).size];
    g.done = g.lines.length;
    const put = this.load()
      .then(() => ask('readwrite', s => s.put({ id: g.id, from, text } satisfies Chunk, key)))
      .then(r => {
        this.failed = r === undefined;
        if (this.failed) g.done = Math.min(g.done, from);
        else this.keys.push(key);
      });
    return (this.writing = Promise.all([this.writing, put]));
  }
  private size() {
    return this.keys.reduce((n, k) => n + k[2], 0);
  }
  private count() {
    const n = new Set(this.keys.map(k => k[0])).size,
      kb = this.size() / 1024;
    return n
      ? `${n} ${plural(n, 'партия', 'партии', 'партий')}, ${kb < 1000 ? `${Math.ceil(kb)} КБ` : `${(kb / 1024).toFixed(1).replace('.', ',')} МБ`}`
      : '';
  }
  private async file() {
    await this.writing;
    const all = ((await ask('readonly', s => s.getAll())) ?? []) as Chunk[],
      out: string[] = [];
    let id = '',
      have = 0;
    // a failed write is repeated with more lines, so chunks may overlap
    for (const c of all) {
      if (c.id !== id) have = 0;
      id = c.id;
      const lines = c.text.split('\n');
      out.push(...lines.slice(Math.max(0, have - c.from)));
      have = Math.max(have, c.from + lines.length);
    }
    const now = new Date(),
      name = `${now.toLocaleDateString('sv-SE')}-${now.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }).replace(':', '')}`;
    return new File([out.join('\n') + '\n'], `oborona-zapis-${name}.txt`, { type: 'text/plain' });
  }
  private async wipe() {
    await this.writing;
    await ask('readwrite', s => s.clear());
    this.keys = [];
    if (this.cur) this.cur.done = 0;
  }
  private async box(after: () => void) {
    await this.flush();
    const f = await this.file(),
      // erasing is offered only after the file was taken
      wipe = btn('Стереть записи', () => void this.wipe().then(() => (m.close(), after())), 'danger'),
      m = this.ui.modal(
        'ask',
        el('h2', '', 'Записи партий'),
        el(
          'p',
          'why',
          `${this.count()}. В файле карты, ваши команды и касания со временем, скорость кадров и размер экрана. Сам он никуда не отправляется. Скачав, записи можно стереть: следующий файл начнётся заново.`,
        ),
        el(
          'div',
          'acts',
          btn('Скачать', () => (download(f), (wipe.hidden = false))),
          canSend() ? btn('Отправить…', () => (void send(f), (wipe.hidden = false)), '') : null,
          wipe,
          esc(btn('Закрыть', () => m.close(), 'quiet')),
        ),
      );
    wipe.hidden = true;
  }
  /** The button that saves every recorded game; hidden while there are none. */
  button(short = false) {
    const b = btn('', () => void this.box(show), ''),
      show = () => {
        b.textContent = short ? 'Файл записей' : `Записи файлом: ${this.count()}`;
        b.hidden = !this.keys.length;
      };
    b.id = 'log-file';
    b.hidden = true;
    const refresh = () => Promise.all([this.load(), this.flush()]).then(show);
    void refresh();
    return { b, refresh };
  }
  /** The switch and the button for the menu. */
  menu() {
    const c = document.createElement('input'),
      note = el('small', '', 'для настройки баланса, хранится на этом устройстве'),
      file = this.button();
    c.type = 'checkbox';
    c.id = 'set-log';
    c.checked = this.ctx.settings.log;
    c.onchange = async () => {
      this.ctx.settings.log = c.checked;
      await file.refresh();
      if (this.failed) note.textContent = 'браузер не даёт сохранять записи';
    };
    return [el('label', '', el('span', '', 'Записывать партии', note), c), file.b];
  }
}
