// Общая сборка: TypeScript → один файл. only — список модулей, остальные заменяются пустышками (для съёмки своей части).
import esbuild from 'esbuild';
import path from 'node:path';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
export const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PART = {
  world: ['world/index.ts', 'createWorld', '({})'],
  entities: ['entities/index.ts', 'createEntities', '({ muzzle: () => null, crystal: () => null, enemy: () => null })'],
  fx: ['fx/index.ts', 'createFx', '({ ghostBeam() {} })'],
  audio: ['audio/index.ts', 'createAudio', '({ unlock() {}, volume: { sound: 1, music: 1 } })'],
};
/** Файлы, которые игра грузит при запуске, пути от assets/. */
export const files = () =>
  ['models', 'sprites', 'textures'].flatMap(d => {
    try {
      return readdirSync(path.join(ROOT, 'assets', d))
        .filter(f => /\.(glb|webp|png|jpg)$/.test(f))
        .sort()
        .map(f => `${d}/${f}`);
    } catch {
      return [];
    }
  });
/** Звуки: игра берёт их в фоне, уже после запуска. */
export const sounds = () =>
  readdirSync(path.join(ROOT, 'assets/audio'))
    .filter(f => f.endsWith('.mp3'))
    .sort()
    .map(f => `audio/${f}`);
/** Поздние бои страницы ?test: качаются, только когда их запускают. */
export const fights = () =>
  readdirSync(path.join(ROOT, 'assets/bench'))
    .filter(f => f.endsWith('.json'))
    .sort()
    .map(f => `bench/${f}`);
export async function bundle({ minify = false, only = null } = {}) {
  const stubs = only ? Object.keys(PART).filter(k => !only.includes(k)) : [];
  const r = await esbuild.build({
    absWorkingDir: ROOT,
    entryPoints: ['src/main.ts'],
    outfile: 'dist/app.js',
    bundle: true,
    write: false,
    format: 'iife',
    target: ['es2022', 'safari16.4'],
    minify,
    sourcemap: minify ? false : 'inline',
    logLevel: 'error',
    legalComments: 'none',
    define: { __FILES__: JSON.stringify(files()) },
    loader: { '.woff2': 'dataurl', '.glsl': 'text', '.wasm': 'binary' },
    plugins: [
      {
        name: 'stubs',
        setup(b) {
          b.onLoad({ filter: /src[\\/](world|entities|fx|audio)[\\/]index\.ts$/ }, a => {
            const rel = path.relative(path.join(ROOT, 'src'), a.path).replace(/\\/g, '/'),
              k = stubs.find(s => PART[s][0] === rel);
            return k ? { contents: `export const ${PART[k][1]} = () => ${PART[k][2]};`, loader: 'ts' } : null;
          });
        },
      },
    ],
  });
  const get = e => r.outputFiles.find(f => f.path.endsWith(e))?.text ?? '';
  return { js: get('.js'), css: get('.css') };
}
export function html({ head, script }) {
  return readFileSync(path.join(ROOT, 'src/index.html'), 'utf8')
    .replace('<!--HEAD-->', () => head)
    .replace('<!--SCRIPT-->', () => script);
}
