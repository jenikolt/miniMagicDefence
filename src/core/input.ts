// Указатель и клавиши: прокрутка, масштаб ступенями, касание, протягивание луча. Что под пальцем — решает игра.
import type { Stage } from './stage';
import { PPU } from './layout';
export interface Hands {
  /** Нажали: вернуть true, если началось протягивание луча, иначе поедет карта. */
  grab(x: number, y: number): boolean;
  pull(x: number, y: number): void;
  drop(x: number, y: number, cancelled: boolean): void;
  tap(x: number, y: number, touch: boolean): void;
  /** Мышь без нажатия; null — ушла с карты. */
  hover(x: number | null, y: number): void;
  key(code: string): boolean;
}
const SLOP = 9;
export function bindInput(stage: Stage, hands: Hands) {
  const c = stage.canvas,
    ps = new Map<number, { x: number; y: number }>(),
    keys = new Set<string>();
  let start: { x: number; y: number; t: number } | null = null,
    mode: 'none' | 'wait' | 'pan' | 'beam' | 'pinch' = 'none',
    pinch = 0,
    vx = 0,
    vy = 0,
    idle = 0,
    touch = false;
  const pan = (dx: number, dy: number) => {
      const k = devicePixelRatio / stage.pixel / PPU;
      stage.move(-dx * k, dy * k);
    },
    zoom = (d: number, x: number, y: number) => {
      const s = stage.steps(),
        i = Math.max(0, s.indexOf(stage.pixel)),
        n = s[Math.min(s.length - 1, Math.max(0, i + d))];
      stage.zoom(n, x, y);
    },
    span = () => {
      const [a, b] = [...ps.values()];
      return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    };
  let last = { x: 0, y: 0 };
  c.style.touchAction = 'none';
  c.addEventListener('pointerdown', e => {
    if (e.button > 0) return;
    idle = 0;
    touch = e.pointerType !== 'mouse';
    ps.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      c.setPointerCapture(e.pointerId);
    } catch {
      /* касание уже закончилось */
    }
    if (ps.size === 2) {
      if (mode === 'beam') hands.drop(0, 0, true);
      mode = 'pinch';
      const s = span();
      pinch = s.d;
      last = s;
      return;
    }
    if (ps.size > 2) return;
    start = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    last = { x: e.clientX, y: e.clientY };
    vx = vy = 0;
    mode = 'wait';
  });
  c.addEventListener('pointermove', e => {
    const p = ps.get(e.pointerId);
    if (!p) {
      if (e.pointerType === 'mouse') hands.hover(e.clientX, e.clientY);
      return;
    }
    idle = 0;
    p.x = e.clientX;
    p.y = e.clientY;
    if (mode === 'pinch' && ps.size >= 2) {
      const s = span();
      pan(s.x - last.x, s.y - last.y);
      last = s;
      if (s.d > pinch * 1.28) {
        zoom(1, s.x, s.y);
        pinch = s.d;
      } else if (s.d < pinch / 1.28) {
        zoom(-1, s.x, s.y);
        pinch = s.d;
      }
      return;
    }
    if (mode === 'wait' && start && Math.hypot(p.x - start.x, p.y - start.y) > SLOP) mode = hands.grab(start.x, start.y) ? 'beam' : 'pan';
    if (mode === 'pan') {
      pan(p.x - last.x, p.y - last.y);
      vx = p.x - last.x;
      vy = p.y - last.y;
      last = { x: p.x, y: p.y };
    } else if (mode === 'beam') hands.pull(p.x, p.y);
  });
  const up = (e: PointerEvent, cancelled: boolean) => {
    if (!ps.delete(e.pointerId)) return;
    if (mode === 'beam') hands.drop(e.clientX, e.clientY, cancelled);
    else if (mode === 'wait' && !cancelled) hands.tap(e.clientX, e.clientY, touch);
    if (mode === 'pinch' && ps.size === 1) {
      // остался один палец: продолжаем двигать карту без рывка
      last = { ...[...ps.values()][0] };
      mode = 'pan';
      vx = vy = 0;
      return;
    }
    if (!ps.size) mode = mode === 'pan' ? 'none' : 'none';
  };
  c.addEventListener('pointerup', e => up(e, false));
  c.addEventListener('pointercancel', e => up(e, true));
  c.addEventListener('pointerleave', e => e.pointerType === 'mouse' && !ps.size && hands.hover(null, 0));
  c.addEventListener('contextmenu', e => {
    e.preventDefault();
    hands.key('Escape');
  });
  let wheel = 0;
  c.addEventListener(
    'wheel',
    e => {
      e.preventDefault();
      idle = 0;
      wheel += e.deltaY * (e.deltaMode ? 30 : 1);
      if (Math.abs(wheel) < 60) return;
      zoom(wheel > 0 ? -1 : 1, e.clientX, e.clientY);
      wheel = 0;
    },
    { passive: false },
  );
  for (const t of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(t, e => e.preventDefault(), { passive: false });
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).matches?.('input')) return;
    idle = 0;
    if (/^(Key[WASD]|Arrow)/.test(e.code)) keys.add(e.code);
    else if (!e.repeat && hands.key(e.code)) e.preventDefault();
  });
  addEventListener('keyup', e => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());
  return {
    zoom: (d: number) => zoom(d, innerWidth / 2, innerHeight / 2),
    /** Палец на карте или карта едет. */
    busy: () => ps.size > 0 || keys.size > 0 || Math.hypot(vx, vy) > 0.3,
    idle: () => idle,
    update(dt: number) {
      idle += dt;
      const on = (a: string, b: string) => +(keys.has(a) || keys.has(b)),
        kx = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft'),
        ky = on('KeyS', 'ArrowDown') - on('KeyW', 'ArrowUp');
      if (kx || ky) pan(-kx * 900 * dt, -ky * 900 * dt);
      // лёгкий накат после броска
      if (mode === 'none' && (vx || vy)) {
        pan(vx * dt * 60, vy * dt * 60);
        const k = Math.exp(-dt * 7);
        vx = Math.abs(vx) > 0.3 ? vx * k : 0;
        vy = Math.abs(vy) > 0.3 ? vy * k : 0;
      }
    },
  };
}
