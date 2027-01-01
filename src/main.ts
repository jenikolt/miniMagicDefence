import './ui/fonts.css';
import './ui/style.css';
import { boot } from './core/app';
boot(document.getElementById('scene') as HTMLCanvasElement).catch(e => {
  console.error(e);
  const t = document.getElementById('loadtext');
  if (t) t.textContent = 'Не удалось запустить: нужен браузер с WebGL 2 и WebAssembly. Попробуйте обновить страницу.';
});
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && !new URLSearchParams(location.search).has('qa')) navigator.serviceWorker.register('sw.js').catch(() => {});
