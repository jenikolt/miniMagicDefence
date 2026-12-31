// Разбор файла со страницы ?test: во что упирается телефон. node qa/benchlog.mjs путь-к-файлу
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const f = (v, d = 1) => v.toFixed(d), mean = a => a.reduce((x, y) => x + y, 0) / (a.length || 1), at = (a, k) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * k))] ?? 0;
export function report(log) {
  const out = [`${log.card} | ядер ${log.cores}, память ${log.memory ?? '?'} ГБ | экран ${log.screen.join('×')}, холст ${log.canvas.join('×')}, пиксель ${log.pixel}, качество ${log.quality} | сборка ${log.build}`, log.browser];
  for (const r of log.runs) {
    const F = r.frames, own = q => q[1] + q[2] + q[3], gap = F.map(q => q[0]), cpu = F.map(own), gpu = r.gpu.map(q => q[1]);
    out.push(`\n${r.fight}: кадров ${F.length}, перерывов ${r.breaks}`,
      `  кадр: середина ${f(at(gap, 0.5))}, 95 % ${f(at(gap, 0.95))}, 99 % ${f(at(gap, 0.99))} мс; ${f(1000 / mean(gap), 0)} кадров в секунду`,
      `  процессор: в среднем ${f(mean(cpu))} (правила ${f(mean(F.map(q => q[1])))}, части ${f(mean(F.map(q => q[2])))}, отрисовка ${f(mean(F.map(q => q[3])))}), 95 % ${f(at(cpu, 0.95))}`,
      gpu.length ? `  видеокарта: в среднем ${f(mean(gpu))}, 95 % ${f(at(gpu, 0.95))} мс, замеров ${gpu.length}` : '  видеокарта: браузер не отдаёт её время');
    // в долгих кадрах видно, кто их задержал: процессор игры или всё остальное
    const edge = Math.max(34, at(gap, 0.95)), slow = F.filter(q => q[0] >= edge), shade = at(F.map(q => q[5]), 0.5) * 1.4;
    if (slow.length) out.push(`  долгие кадры (от ${f(edge, 0)} мс): ${slow.length}, из них процессор занял больше половины у ${slow.filter(q => own(q) > q[0] / 2).length}, с перерисовкой теней ${slow.filter(q => q[5] > shade).length}`);
    if (r.passes) out.push(`  проходы, мс: ${Object.entries(r.passes).map(([k, v]) => `${k} ${f(v)}`).join(', ')}`);
    let t = 0;
    const sec = [];
    for (const q of F) { (sec[Math.floor(t / 5000)] ??= []).push(q); t += q[0]; }
    out.push(`  по 5 с, кадров/с · процессор · врагов: ${sec.filter(q => q.length > 5).map(q => `${f(1000 / mean(q.map(z => z[0])), 0)}·${f(mean(q.map(own)))}·${Math.max(...q.map(z => z[4]))}`).join('  ')}`);
  }
  return out.join('\n');
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) console.log(report(JSON.parse(readFileSync(process.argv[2], 'utf8'))));
