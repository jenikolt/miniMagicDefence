// Во что обходится каждый проход кадра, мс. Работает и там, где браузер не отдаёт часы видеокарты: проход, чтение одного пикселя (оно ждёт, пока проход закончится), и так несколько раз.
// Повторять проход без чтения нельзя: телефон склеит одинаковые проходы в один и выбросит закрытое.
import * as THREE from 'three';
import type { Stage } from './stage';
export interface Pass {
  name: string;
  /** Куда рисует; null — на экран. */
  to: THREE.WebGLRenderTarget | null;
  run(): void;
}
const TIMES = 14;
/** Мир без одной составляющей: knobs — чем её выключить, 0 — нет. */
export function probe(stage: Stage, passes: Pass[], knobs: Record<string, { value: number }> = {}): Record<string, number> {
  const r = stage.renderer,
    gl = r.getContext(),
    half = new Uint16Array(4),
    byte = new Uint8Array(4),
    out: Record<string, number> = {},
    time = (to: Pass['to'], run: () => void) => {
      const t: number[] = [];
      for (let i = 0; i < TIMES; i++) {
        const from = performance.now();
        run();
        if (to) r.readRenderTargetPixels(to, 0, 0, 1, 1, to.texture.type === THREE.HalfFloatType ? half : byte);
        else gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, byte);
        t.push(performance.now() - from);
      }
      // первые два — разгон
      return t.slice(2).sort((a, b) => a - b)[(TIMES - 2) >> 1]!;
    },
    put = (name: string, v: number) => (out[name] = Math.round(v * 100) / 100);
  const tiny = new THREE.WebGLRenderTarget(4, 4);
  put(
    'пустой',
    time(tiny, () => {
      r.setRenderTarget(tiny);
      r.clear();
    }),
  );
  for (const p of passes) put(p.name, time(p.to, p.run));
  const world = passes[0]!,
    all = stage.scene.children.filter(o => o.visible),
    solid = (o: THREE.Object3D) => {
      let s = false;
      o.traverse(m => (s ||= !!(m as THREE.Mesh).isMesh && !((m as THREE.Mesh).material as THREE.Material).transparent));
      return s;
    },
    only = (name: string, keep: (o: THREE.Object3D) => boolean) => {
      for (const o of all) o.visible = (o as THREE.Light).isLight || keep(o);
      put(name, time(world.to, world.run));
      for (const o of all) o.visible = true;
    };
  // мир по частям: сколько стоит кадр, где осталось только это
  only('мир: ничего', () => false);
  only('мир: непрозрачное', solid);
  only('мир: прозрачное', o => !solid(o));
  const flat = new THREE.MeshBasicMaterial({ color: 0x334433 });
  stage.scene.overrideMaterial = flat;
  only('мир: непрозрачное одним цветом', solid);
  stage.scene.overrideMaterial = null;
  flat.dispose();
  for (const name in knobs) {
    const k = knobs[name]!,
      was = k.value;
    k.value = 0;
    put(`мир: ${name}`, time(world.to, world.run));
    k.value = was;
  }
  tiny.dispose();
  return out;
}
