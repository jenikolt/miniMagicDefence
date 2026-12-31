// Вид карты сверху: та же изометрия 2:1, клетка 4×2 точки. По нему выбирают карту и узнают её в списке.
import pal from '../art/palette.json';
import { CASTLE, CRAG, type Level } from '../sim/schema';
import { createSim } from '../sim';
const rgb = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)),
  GRASS = [rgb(pal.grass), rgb('#5f7540'), rgb('#768a4a'), rgb('#8d9c57')],
  CLIFF = rgb(pal.cliff),
  ROCK = rgb('#a7a4ad'),
  ROCK_D = rgb('#5b5963'),
  WATER = rgb('#2b6f8f'),
  SWAMP = rgb('#3a4030'),
  FORD = rgb('#5f97a3'),
  PATH = rgb(pal.dirtLight),
  WOOD = rgb(pal.leafDark);
/** Где клетка на рисунке, в процентах его сторон: поставить поверх метку. */
export const spotOn = (l: Level, c: { x: number; z: number }) => ({ x: (((c.x - c.z) * 2 + l.size * 2) / (l.size * 4)) * 100, y: ((c.x + c.z + 11 - l.layers.height[c.z * l.size + c.x] * 2) / (l.size * 2 + 12)) * 100 });
export function minimap(l: Level) {
  const S = l.size,
    { height, ground, moveCost, decor } = l.layers,
    c = document.createElement('canvas'),
    PAD = 12,
    W = (c.width = S * 4),
    H = (c.height = S * 2 + PAD),
    g = c.getContext('2d')!,
    im = g.createImageData(W, H),
    shadow = createSim(l).shadow(),
    dot = (x: number, y: number, q: number[], k = 1) => {
      if (x < 0 || y < 0 || x >= W || y >= H) return;
      const i = (y * W + x) * 4;
      im.data[i] = Math.min(255, q[0] * k);
      im.data[i + 1] = Math.min(255, q[1] * k);
      im.data[i + 2] = Math.min(255, q[2] * k);
      im.data[i + 3] = 255;
    },
    at = (x: number, z: number): [number, number] => [(x - z) * 2 + S * 2 - 2, x + z + PAD - 1];
  for (let z = 0; z < S; z++)
    for (let x = 0; x < S; x++) {
      const i = z * S + x,
        h = height[i],
        [px, py] = at(x, z),
        crag = h >= CRAG,
        top = crag ? ROCK : h ? GRASS[Math.min(3, h)] : ground[i] === 2 ? WATER : ground[i] === 3 ? SWAMP : ground[i] === 4 ? FORD : moveCost[i] === 2 ? PATH : GRASS[0],
        // тень утёса: клетка через одну темнее
        k = (crag ? 1 : 1.15) * (shadow[i] && (x + z) % 2 ? 0.55 : 1),
        lift = crag ? 9 : h * 2;
      for (let y = 0; y < lift + 2; y++)
        for (let a = 0; a < 4; a++) {
          if (y < lift) dot(px + a, py + 1 - y, crag ? ROCK_D : CLIFF, a < 2 ? 0.85 : 1.1);
          else dot(px + a, py + 1 - y, top, k * (crag && (x * 7 + z * 3) % 4 === 0 ? 0.8 : 1));
        }
      if (decor[i] === 1) for (let y = 0; y < 3; y++) dot(px + 1, py - lift - y, WOOD), dot(px + 2, py - lift - y, WOOD);
    }
  g.putImageData(im, 0, 0);
  const box = (x: number, z: number, up: number, w: number, hgt: number, col: string) => {
    const [px, py] = at(x, z);
    g.fillStyle = col;
    g.fillRect(px + 2 - Math.floor(w / 2), py + 1 - up - hgt, w, hgt);
  };
  for (const h of l.hills) for (const s of h.slots) box(s.x, s.z, height[s.z * S + s.x] * 2, 3, 2, '#f0c468');
  // темя утёса: место для призмы, которая светит сама
  for (const h of l.hills) if (h.crest) box(h.crest.x, h.crest.z, 9, 3, 2, pal.mana);
  const m = l.castle,
    r = CASTLE >> 1;
  for (let z = -r; z <= r; z++) for (let x = -r; x <= r; x++) box(m.x + x, m.z + z, 0, 4, 4, x === r || z === r ? '#8d8a94' : '#b9b3ab');
  box(m.x, m.z, 5, 5, 6, pal.mana);
  for (const q of l.gates) {
    box(q.cell.x, q.cell.z, 0, 6, 4, '#ff7a66');
  }
  c.className = 'mini';
  return c;
}
