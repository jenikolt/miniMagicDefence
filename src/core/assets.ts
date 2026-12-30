import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Assets as IAssets, MatName, Mats } from './types';
declare global {
  interface Window {
    __ASSETS__?: Record<string, string>;
    /** Файлы сайта: путь → отпечаток содержимого. Вписывает сборка. */
    __STAMPS__?: Record<string, string>;
  }
}
declare const __FILES__: string[];
/** Путь внутри assets → адрес. Автономная страница носит файлы в себе; на сайте к имени добавлен отпечаток: старая копия из кэша не подойдёт. */
const url = (p: string) => window.__ASSETS__?.[p] ?? (window.__STAMPS__?.[p] ? `${p}?h=${window.__STAMPS__[p]}` : p);
/** Сборка сжимает модели gzip под тем же именем: распознаём по первым байтам. */
async function unpack(b: ArrayBuffer) {
  const h = new Uint8Array(b, 0, 2);
  return h[0] === 0x1f && h[1] === 0x8b
    ? new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
    : b;
}
/** Наборы моделей (узлы верхнего уровня по имени) и картинки: textures/x.webp → 'x', sprites/enemies.png → 'enemies'. */
export class Assets implements IAssets {
  private models = new Map<string, THREE.Object3D>();
  private tex = new Map<string, THREE.Texture>();
  private missed = new Set<string>();
  mats!: Mats;
  async load(progress: (k: number) => void) {
    let done = 0;
    const gl = new GLTFLoader(),
      tl = new THREE.TextureLoader();
    await Promise.all(
      __FILES__.map(async f => {
        try {
          if (f.endsWith('.glb')) {
            const res = await fetch(url(f));
            if (!res.ok) throw new Error(String(res.status));
            const g = await gl.parseAsync(await unpack(await res.arrayBuffer()), '');
            for (const o of [...g.scene.children]) {
              o.traverse(n => {
                if (n.userData.name) n.name = n.userData.name;
              });
              this.models.set(o.name, o);
            }
          } else {
            const t = await tl.loadAsync(url(f));
            if (f.startsWith('sprites/')) {
              t.magFilter = t.minFilter = THREE.NearestFilter;
              t.generateMipmaps = false;
              t.premultiplyAlpha = false;
            } else t.wrapS = t.wrapT = THREE.RepeatWrapping;
            t.colorSpace = THREE.SRGBColorSpace;
            this.tex.set(f.replace(/^.*\/|\.\w+$/g, ''), t);
          }
        } catch (e) {
          console.warn('Файл недоступен:', f, (e as Error).message);
        }
        progress(++done / __FILES__.length);
      }),
    );
  }
  /** Подменить материалы GLB библиотечными (имя материала Blender = MatName). */
  bind(mats: Mats) {
    this.mats = mats;
    for (const root of this.models.values())
      root.traverse(o => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.castShadow = m.receiveShadow = true;
        m.material = mats.get((m.material as THREE.Material).name as MatName);
      });
  }
  url = url;
  has(n: string) {
    return this.models.has(n);
  }
  texture(n: string) {
    return this.tex.get(n) ?? null;
  }
  model(n: string) {
    const src = this.models.get(n),
      g = new THREE.Group();
    g.name = n;
    if (src) {
      const c = src.clone(true);
      c.position.set(0, 0, 0);
      g.add(c);
      return g;
    }
    if (!this.missed.has(n)) {
      this.missed.add(n);
      console.warn('Нет модели', n);
    }
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5).translate(0, 0.25, 0), this.mats.get('grey'));
    b.castShadow = true;
    g.add(b);
    return g;
  }
}
