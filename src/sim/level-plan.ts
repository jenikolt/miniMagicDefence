// Замысел карты: лицо, условия, входы, земля. Рисуется формулами, в матрицы переводит level-carve.ts.
import { DROUGHT, START } from './numbers';
import { evenly } from './migrate';
import type { Face } from './face';
import type { Gate, Ground, Mission, ModifierId, Side } from './schema';
export const SIZE = 48;
const M = SIZE / 2;
/** Side of a wandering-castle valley. */
export const WILD = 64;
export interface Mound {
  x: number;
  z: number;
  height: number;
  slots: number;
  long: number;
  turn: number;
  crag: boolean;
}
export interface Plan {
  size: number;
  /** Wandering castle: hills and crags spread evenly over the valley instead of rings around the castle. */
  even: number;
  face: Face;
  gates: Gate[];
  mission: Mission;
  /** Земля в клетке до холмов: 0 сухо, 2 вода, 3 болото, 4 брод. */
  soil(x: number, z: number): Ground;
  /** Сколько утёсов и на каком расстоянии от замка. */
  crags: number;
  cragAt: [number, number];
  near: [number, number];
  far: number;
  /** Доля высоких холмов. */
  tall: number;
}

const FACES: [Face, number][] = [
  ['open', 0.16],
  ['river', 0.22],
  ['lakes', 0.2],
  ['swamp', 0.21],
  ['crags', 0.21],
];
/** Лицо зависит только от зерна, а не от числа попыток: иначе трудные виды карт встречались бы реже. */
export function faceOfSeed(R: () => number): Face {
  let r = R();
  for (const [f, w] of FACES) if ((r -= w) < 0) return f;
  return 'open';
}
/** Какая земля — такие и гости: кто из новых врагов на ней дома, а кому там неудобно. */
export const NATIVE: Record<Face, Partial<Mission['enemyWeights']>> = {
  river: { digger: 2.5, flyer: 0.4 },
  lakes: { flyer: 4, digger: 0.3 },
  swamp: { leech: 2.5, siege: 0.3, digger: 0.3 },
  crags: { flyer: 3, digger: 0.3 },
  open: { digger: 4, flyer: 0.4 },
};
export function missionOf(R: () => number, face: Face, lesson: boolean): Mission {
  const m: Mission = {
      lesson,
      startPoints: START.points,
      startCrystals: START.crystals,
      source: 1,
      // поправка по замерам ботов: болото задерживает врагов, в открытой долине спрятаться не за что
      waves: lesson ? 1 : face === 'swamp' ? 1.12 : face === 'open' ? 0.95 : face === 'crags' ? 1.1 : 1,
      enemyWeights: lesson ? evenly() : { ...evenly(), ...NATIVE[face] },
      modifiers: [],
    },
    [a, b, pickA, pickB] = [R(), R(), R(), R()];
  if (lesson) return m;
  // не больше одной погоды и одного нрава врагов; открытая долина без условий была бы безлика
  if (a < (face === 'open' ? 0.8 : 0.45)) m.modifiers.push((['drought', 'storm', 'fog'] as ModifierId[])[Math.floor(pickA * 3)]);
  if (b < (face === 'open' && !m.modifiers.length ? 1 : 0.4)) m.modifiers.push(pickB < 0.5 ? 'swarm' : 'iron');
  for (const id of m.modifiers) {
    if (id === 'drought') {
      m.source = DROUGHT.source;
      m.startPoints += DROUGHT.points;
    } else if (id === 'swarm') m.enemyWeights = { ...m.enemyWeights, infantry: 0.5, pack: 4, armor: 0.5 };
    else if (id === 'iron') m.enemyWeights = { ...m.enemyWeights, infantry: 0.5, pack: 0.4, armor: 4 };
    m.waves *= { drought: 0.95, storm: 0.95, fog: 0.8, swarm: 1, iron: 0.92 }[id];
  }
  return m;
}

const SIDES: Side[] = ['n', 'e', 's', 'w'];
export function gatesOf(R: () => number, lesson: boolean, S = SIZE): Gate[] {
  const M = S / 2,
    all = SIDES.map(side => {
      const p = lesson ? M : Math.round(M + (R() * 2 - 1) * ((S * 15) / SIZE)),
        e = S - 1;
      return { side, cell: side === 'n' ? { x: p, z: 0 } : side === 'e' ? { x: e, z: p } : side === 's' ? { x: p, z: e } : { x: 0, z: p } };
    }),
    skip = Math.floor(R() * 4);
  return !lesson && R() < 0.4 ? all.filter((_, i) => i !== skip) : all;
}
const TAU = Math.PI * 2,
  wrap = (a: number) => a - TAU * Math.round(a / TAU);

export function planOf(R: () => number, face: Face, lesson: boolean, mission: Mission): Plan {
  const p: Plan = {
    size: SIZE,
    even: 0,
    face,
    gates: gatesOf(R, lesson),
    mission,
    soil: () => 0,
    crags: 0,
    cragAt: [9, 12],
    near: [7.2, 9.8],
    far: 5,
    tall: 0.45,
  };
  if (lesson) return p;
  const turn = R() * TAU,
    ph = R() * TAU,
    ph2 = R() * TAU;
  if (face === 'river') {
    // излучина мимо замка от края до края, два брода
    const off = 9.5 + R() * 2.5,
      bend = 1 + R() * 1.2,
      c = Math.cos(turn),
      s = Math.sin(turn),
      ford = [-(4 + R() * 6), 4 + R() * 6];
    p.soil = (x, z) => {
      const dx = x + 0.5 - M,
        dz = z + 0.5 - M,
        u = dz * c - dx * s,
        v = dx * c + dz * s - off - bend * Math.sin(u * 0.28 + ph);
      if (Math.abs(v) > 1.45 + 0.25 * Math.sin(u * 0.9 + ph2)) return 0;
      return ford.some(f => Math.abs(u - f) < 1.6) ? 4 : 2;
    };
    p.crags = R() < 0.6 ? 1 : 0;
  } else if (face === 'lakes') {
    // три вытянутых озера вокруг замка: идти можно только между ними и по одному броду
    const n = 3,
      r0 = 12.2 + R() * 1.5,
      arcs = Array.from({ length: n }, (_, k) => ({
        a: turn + ((k + (R() - 0.5) * 0.25) / n) * TAU,
        half: 0.62 + R() * 0.2,
        w: 1.7 + R() * 0.7,
      }));
    p.soil = (x, z) => {
      const dx = x + 0.5 - M,
        dz = z + 0.5 - M,
        a = Math.atan2(dz, dx),
        r = Math.hypot(dx, dz) - 0.7 * Math.sin(a * 3 + ph) - 0.35 * Math.sin(a * 7 + ph2);
      for (const [k, q] of arcs.entries()) {
        const d = wrap(a - q.a) / q.half;
        if (Math.abs(d) >= 1 || Math.abs(r - r0) > q.w * Math.pow(1 - d * d, 0.35)) continue;
        return !k && Math.abs(d * q.half) < 0.13 ? 4 : 2;
      }
      return 0;
    };
    p.crags = R() < 0.6 ? 1 : 0;
    p.near = [7, 8.8];
  } else if (face === 'swamp') {
    // широкое болотное кольцо с одним-двумя сухими проходами
    const dry = R() < 0.5 ? [turn] : [turn, turn + 2 + R() * 2],
      r0 = 11.5 + R() * 1.5;
    p.soil = (x, z) => {
      const dx = x + 0.5 - M,
        dz = z + 0.5 - M,
        a = Math.atan2(dz, dx),
        r = Math.hypot(dx, dz),
        w = 2.6 + 0.8 * Math.sin(a * 3 + ph) + 0.5 * Math.sin(a * 8 + ph2);
      if (dry.some(q => Math.abs(wrap(a - q)) * r < 2)) return 0;
      return Math.abs(r - r0 - Math.sin(a * 2 + ph2)) < w ? 3 : 0;
    };
    p.crags = R() < 0.5 ? 1 : 0;
  } else if (face === 'crags') {
    p.crags = 4 + Math.floor(R() * 2);
    p.cragAt = [9.5, 13.5];
    p.near = [6.8, 8.4];
    p.far = 5;
    p.tall = 0.6;
  } else {
    p.far = 4;
    p.tall = 0.15;
    p.crags = R() < 0.35 ? 1 : 0;
  }
  dryGates(p, R);
  return p;
}
/** Вход стоит на сухом: сдвигаем вдоль стороны. */
export function dryGates(p: Plan, R: () => number) {
  for (const g of p.gates)
    for (let t = 0, at = g.cell; t < 12; t++) {
      const flat = g.side === 'n' || g.side === 's',
        dry = [-3, 0, 3].every(k => !p.soil(at.x + (flat ? k : 0), at.z + (flat ? 0 : k)));
      g.cell = at;
      if (dry) break;
      const v = Math.round(p.size / 2 + (R() * 2 - 1) * ((p.size * 15) / SIZE));
      at = flat ? { x: v, z: at.z } : { x: at.x, z: v };
    }
}
