// Сайт → dist/site (GitHub Pages, PWA). Автономная страница → dist/miniMagicDefence.html (открывается двойным щелчком).
// --probe: «следующая версия» в dist/probe, с другим кодом и обложкой. На ней qa/offline.mjs проверяет обновление.
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { bundle, files as loaded, html, ROOT, sounds, fights } from './bundle.mjs';
const probe = process.argv.includes('--probe'),
  site = path.join(ROOT, probe ? 'dist/probe' : 'dist/site'),
  A = path.join(ROOT, 'assets'),
  sha = b => createHash('sha1').update(b).digest('hex').slice(0, 8);
rmSync(site, { recursive: true, force: true });
mkdirSync(site, { recursive: true });
const { js: code, css } = await bundle({ minify: true }),
  js = probe ? code + ';window.__PROBE__=1;' : code,
  put = (f, d) => writeFileSync(path.join(site, f), d);
cpSync(path.join(A, 'icons'), path.join(site, 'icons'), { recursive: true });
for (const f of [...loaded(), ...sounds(), ...fights()]) {
  const d = readFileSync(path.join(A, f));
  mkdirSync(path.dirname(path.join(site, f)), { recursive: true });
  put(f, f.endsWith('.glb') ? gzipSync(d, { level: 9 }) : d); // Pages не сжимает .glb
}
if (probe) put('textures/cover.webp', Buffer.concat([readFileSync(path.join(A, 'textures/cover.webp')), Buffer.alloc(8)]));
put('app.js', js);
put('app.css', css);
put('.nojekyll', '');
// код и шрифты под чужими лицензиями: их тексты едут вместе с игрой
put(
  'licenses.txt',
  [
    ['three.js', 'three'],
    ['Handjet', '@fontsource/handjet'],
    ['Press Start 2P', '@fontsource/press-start-2p'],
    ['Sofia Sans Semi Condensed', '@fontsource/sofia-sans-semi-condensed'],
  ]
    .map(([n, d]) => `${n}\n\n${readFileSync(path.join(ROOT, 'node_modules', d, 'LICENSE'), 'utf8')}`)
    .join('\n\n') +
    '\n\nЗвуки\n\nЗаписи Freesound (датасет FSD50K), Versilian Studios (VCSL, VSCO 2 CE) и Kenney, все CC0 1.0: https://creativecommons.org/publicdomain/zero/1.0/\n',
);
put(
  'manifest.webmanifest',
  JSON.stringify(
    {
      id: './',
      name: 'Магическая оборона',
      short_name: 'Оборона',
      description: 'Изометрическая оборона: замок делит ману между башнями, враги идут со всех сторон',
      lang: 'ru',
      start_url: './',
      scope: './',
      display: 'standalone',
      orientation: 'any',
      background_color: '#141a26',
      theme_color: '#141a26',
      categories: ['games', 'strategy'],
      icons: [
        { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
        { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    },
    null,
    2,
  ),
);
// отпечатки нужны странице: по ним она просит именно те файлы, с которыми собрана
const stamps = Object.fromEntries([...loaded(), ...sounds(), ...fights()].map(f => [f, sha(readFileSync(path.join(site, f)))]));
const { packs } = JSON.parse(readFileSync(path.join(A, 'audio/clips.json'), 'utf8'));
for (const n in packs)
  if (packs[n].v !== stamps[`audio/${n}.mp3`]) throw new Error(`звуки ${n} не совпадают с clips.json: node tools/audio.mjs`);
put(
  'index.html',
  html({
    head: `<link rel="manifest" href="manifest.webmanifest"><link rel="icon" href="icons/icon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="icons/apple-touch-icon.png"><link rel="stylesheet" href="app.css?h=${sha(css)}">`,
    script: `<script>window.__STAMPS__=${JSON.stringify(stamps)}</script><script src="app.js?h=${sha(js)}"></script>`,
  }),
);
const list = d =>
  readdirSync(d, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? list(path.join(d, e.name)) : [path.relative(site, path.join(d, e.name)).replace(/\\/g, '/')],
  );
const files = list(site).filter(f => f !== '.nojekyll'),
  hashes = Object.fromEntries(files.map(f => [f, sha(readFileSync(path.join(site, f)))]));
put(
  'sw.js',
  readFileSync(path.join(ROOT, 'tools/sw.js'), 'utf8').replace('__FILES__', () => JSON.stringify(hashes)),
);
if (probe) process.exit();
const mime = { glb: 'model/gltf-binary', webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', mp3: 'audio/mpeg', json: 'application/json', woff2: 'font/woff2' },
  inline = Object.fromEntries(
    files
      .filter(f => /^(models|textures|sprites|audio|bench)\//.test(f))
      .map(f => [f, `data:${mime[f.split('.').pop()]};base64,${readFileSync(path.join(site, f)).toString('base64')}`]),
  );
const safe = s => s.replace(/<\/script/gi, '<\\/script');
writeFileSync(
  path.join(ROOT, 'dist/miniMagicDefence.html'),
  html({
    head: `<style>${css}</style>`,
    script: `<script>window.__ASSETS__=${JSON.stringify(inline)}</script><script>${safe(js)}</script>`,
  }),
);
const mb = f => (statSync(f).size / 1048576).toFixed(2) + ' МБ',
  total = list(site).reduce((s, f) => s + statSync(path.join(site, f)).size, 0);
console.log(
  `сайт ${(total / 1048576).toFixed(2)} МБ (код ${mb(path.join(site, 'app.js'))}), автономная страница ${mb(path.join(ROOT, 'dist/miniMagicDefence.html'))}`,
);
