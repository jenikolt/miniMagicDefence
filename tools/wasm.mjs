// Вычислительное ядро: wasm/paths.rs → src/sim/paths.wasm. Нужен только rustc с целью wasm32-unknown-unknown, зависимостей нет.
// Готовый файл лежит в репозитории, чтобы игру собирали и проверяли без Rust. node tools/wasm.mjs — собрать, --check — сверить, что он собран из нынешнего исходника.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url))),
  SRC = path.join(ROOT, 'wasm/paths.rs'),
  OUT = path.join(ROOT, 'src/sim/paths.wasm'),
  LOCK = path.join(ROOT, 'wasm/paths.lock'),
  sha = b => createHash('sha1').update(b).digest('hex'),
  // перевод строк у разных копий репозитория разный
  mark = () => `${sha(readFileSync(SRC, 'utf8').replace(/\r\n/g, '\n'))} ${sha(readFileSync(OUT))}\n`;
if (process.argv.includes('--check')) {
  if (readFileSync(LOCK, 'utf8').trim() !== mark().trim()) {
    console.error('src/sim/paths.wasm собран не из нынешнего wasm/paths.rs: node tools/wasm.mjs');
    process.exit(1);
  }
} else {
  execFileSync('rustc', ['--edition', '2021', '--target', 'wasm32-unknown-unknown', '--crate-type', 'cdylib', '-C', 'opt-level=s', '-C', 'panic=abort', '-C', 'strip=symbols', '-C', 'lto=fat', '--remap-path-prefix', `${ROOT}=.`, SRC, '-o', OUT], { stdio: 'inherit' });
  writeFileSync(LOCK, mark());
  // до 4 КБ модуль разрешено собирать сразу, без ожидания, в любом браузере: правила остаются обычным вызовом
  const size = statSync(OUT).size;
  console.log(`src/sim/paths.wasm ${size} байт`);
  if (size > 4096) throw new Error('ядро больше 4096 байт: старые Chrome не соберут его на основном потоке');
}
