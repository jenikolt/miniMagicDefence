// Свет сумерек, материалы, вспышки, следы боя, лампы магии. Облик описан в docs/ART.md.
import * as THREE from 'three';
import type { Art, Ctx } from '../core/types';
import { RELAY_TOP, SOURCE_TOP, TOWER_TOP, groundY } from '../core/layout';
import { damp } from '../core/anim';
import { createMats, color } from './materials';
import { LandBake } from './bake';
import { Flash } from './flashes';
import { MarkMap } from './marks';
import { ArtMaterial, GROUND_COLORS, LAMPS, lite, shared } from './shade';
import { Weather } from './weather';
import { rim } from './post';
export { Post } from './post';
const DAY = { sun: new THREE.Color(0xffd9a6), k: 2.95, sky: new THREE.Color(0x8c9fd6), low: new THREE.Color(0x4a3b52), h: 1.7 },
  FALL = { sun: new THREE.Color(0xff9a86), k: 1.3, sky: new THREE.Color(0x6a74b8), low: new THREE.Color(0x33263f), h: 1.35 };
export function createArt(ctx: Ctx): Art {
  const { scene, renderer } = ctx.stage,
    flashes = new Flash(ctx),
    marks = new MarkMap(renderer),
    weather = new Weather(ctx),
    tone = new THREE.Color(),
    sun = new THREE.DirectionalLight(DAY.sun, DAY.k),
    hemi = new THREE.HemisphereLight(DAY.sky, DAY.low, DAY.h);
  lite.on = ctx.quality.level < 2;
  scene.background = color('sky');
  sun.castShadow = true;
  sun.shadow.mapSize.set(ctx.quality.shadow, ctx.quality.shadow);
  sun.shadow.normalBias = 0.05;
  sun.shadow.radius = 0.7;
  const c = sun.shadow.camera;
  c.near = 1;
  const shine = (size: number) => {
    const m = size / 2;
    c.left = c.bottom = (-34 * size) / 48;
    c.right = c.top = (34 * size) / 48;
    c.updateProjectionMatrix();
    sun.target.position.set(m, 0, m);
    sun.position.set(m - 30, 42, m + 12); // слева-сверху на экране, как в спрайтах
  };
  c.far = 120;
  shine(48);
  scene.add(sun, sun.target, hemi);
  shared.tMarks.value = marks.rt.texture;
  const ground = new ArtMaterial({ name: 'ground' }, 'ground'),
    bake = new LandBake(renderer, scene, ground, shared);
  const glow = { mana: color('mana'), spark: color('spark'), flame: color('flame'), frost: color('frost'), gale: color('gale'), ray: color('ray'), depth: color('depth') },
    limit = [5, 9, LAMPS][ctx.quality.level],
    warm = new Map<number, number>();
  let fresh = true; // новая карта: свет сразу свой, без перехода
  let cells: THREE.DataTexture | null = null,
    stood = -1,
    bright = DAY.h,
    n = 0;
  const lamp = (x: number, y: number, z: number, r: number, col: THREE.Color, k: number) => {
    if (n >= limit) return;
    shared.uLP.value[n].set(x, y, z, r);
    shared.uLC.value[n++].set(col.r, col.g, col.b).multiplyScalar(k);
  };
  /** Кто стоит на земле: клетки построек для тени у подножия. Карта клеток переписывается, только когда построили или убрали. */
  const stand = () => {
    const { state, level } = ctx.sim,
      gone = state.roam?.since != null;
    let key = gone ? 2 : 1;
    for (const t of state.towers) key = (key * 31 + t.cell.x * 64 + t.cell.z + 1) % 1e9;
    if (key === stood || !cells) return;
    stood = key;
    const d = cells.image.data as Uint8Array,
      was = d.slice(),
      put = (x: number, z: number, v: number) => {
        const i = (z * level.size + x) * 4 + 2;
        if (d[i] < 200) d[i] = v;
      };
    for (let i = 2; i < d.length; i += 4) if (d[i] < 200) d[i] = 0;
    if (!gone) for (let z = -2; z <= 2; z++) for (let x = -2; x <= 2; x++) put(level.castle.x + x, level.castle.z + z, 77);
    for (const t of state.towers) put(t.cell.x, t.cell.z, 51);
    cells.needsUpdate = true;
    for (let i = 2; i < d.length; i += 4) if (d[i] !== was[i]) bake.touch((i >> 2) % level.size, Math.floor((i >> 2) / level.size));
  };
  return {
    mats: createMats(),
    flashes,
    marks,
    ground,
    ready: bake.ready,
    base: shared.uBase,
    baseMap: shared.tBase,
    knobs: { 'без ламп': shared.uLN, 'без вспышек': shared.uFN, 'без снимка земли': shared.uBase },
    level(l) {
      const d = new Uint8Array(l.size * l.size * 4);
      for (let i = 0; i < l.size * l.size; i++) {
        d[i * 4] = l.layers.height[i];
        const g = l.layers.ground[i];
        d[i * 4 + 1] = g > 1 ? g + 3 : g ? 1 : l.layers.build[i] === 2 ? 2 : 0; // 5 вода, 6 болото, 7 брод, как kind
        d[i * 4 + 3] = 255;
      }
      for (const h of l.hills) if (h.crag) for (const c of h.cells) d[(c.z * l.size + c.x) * 4 + 2] = 255;
      for (const h of l.hills) if (h.crest) d[(h.crest.z * l.size + h.crest.x) * 4 + 3] = 100; // темя: плита под призму
      stood = -1;
      cells?.dispose();
      cells = new THREE.DataTexture(d, l.size, l.size);
      cells.needsUpdate = true;
      shared.tCells.value = cells;
      shared.uSize.value = l.size;
      shine(l.size);
      marks.reset(l.size);
      bake.reset();
      flashes.clear();
      warm.clear();
      weather.level(l, GROUND_COLORS);
      fresh = true;
    },
    update(dt, time, game) {
      flashes.update(game || dt); // постройка на паузе тоже вспыхивает и гаснет
      marks.flush();
      shared.uT.value = Math.floor((time % 3600) * 8) / 8;
      const { state, level } = ctx.sim,
        m = state.phase === 'over' ? FALL : DAY;
      weather.update(dt, time);
      stand();
      bake.flush();
      const e = fresh ? 1 : 1 - Math.exp(-dt * 0.9);
      fresh = false;
      rim.value += ((state.phase === 'wave' ? 1 : 0) - rim.value) * e;
      sun.color.lerp(tone.copy(m.sun).multiply(weather.sun), e);
      hemi.color.lerp(tone.copy(m.sky).multiply(weather.sky), e);
      hemi.groundColor.lerp(m.low, e);
      sun.intensity += (m.k * weather.k - sun.intensity) * e;
      bright += (m.h * weather.h - bright) * e;
      hemi.intensity = bright * (1 + weather.flash * 1.1);
      // лампы: источник замка и питаемые башни рядом с кадром
      n = 0;
      const c = ctx.entities.castle();
      if (state.phase !== 'over') lamp(c.x, c.y + SOURCE_TOP - 0.6, c.z, 5.5, glow.mana, 0.75 + 0.07 * Math.sin(time * 1.4));
      for (const t of state.towers) {
        const tx = t.cell.x + 0.5,
          tz = t.cell.z + 0.5;
        if (n >= limit || !ctx.stage.sees(tx, tz, 3)) continue;
        const low = t.hungry || t.mana < t.maxMana * 0.2,
          k = damp(warm.get(t.id) ?? 0, low ? 0.05 : 1 + t.boost * 0.6, 6, dt),
          live = t.kind === 'flame' ? 0.88 + 0.12 * Math.sin(time * 11 + t.id) * Math.sin(time * 7.3) : 1;
        warm.set(t.id, k);
        lamp(tx + 0.12, groundY(level, tx, tz) + TOWER_TOP[t.kind] + 0.15, tz + 0.12, 3.1, glow[t.kind], k * live * 1.1);
      }
      // темя утёса: слабый отсвет зовёт поставить призму, с призмой — место силы
      for (const h of level.hills) {
        if (!h.crest || n >= limit || !ctx.stage.sees(h.crest.x, h.crest.z, 3)) continue;
        const c = h.crest,
          lit = state.relays.some(r => r.crest && r.cell.x === c.x && r.cell.z === c.z);
        lamp(c.x + 0.62, groundY(level, c.x + 0.5, c.z + 0.5) + (lit ? RELAY_TOP : 0.7), c.z + 0.62, lit ? 3.4 : 2, glow.mana, lit ? 1 : 0.8);
      }
      shared.uLN.value = n;
    },
  };
}
