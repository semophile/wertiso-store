import './style.css';
import { render } from 'preact';
import { App } from './app';
import { haptic, initTelegram, tg } from './tg';
import { BASE, CACHE, load, syncFavs } from './store';
import { enableZoom } from './zoom';

// Кто уже заходил, видит ту же заставку, но быстрее
const pace = localStorageHas(CACHE) ? 2 : 1.25;
function localStorageHas(k: string) { try { return !!localStorage.getItem(k); } catch { return false; } }
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const splash = document.getElementById('splash')!, logo = splash.querySelector('svg') as SVGSVGElement;
const root = document.getElementById('app')!;
let ready = false, landed = calm, revealed = false;

initTelegram();
void load();
void syncFavs();
const draw = () => render(<App onReady={() => { ready = true; void reveal(); }} revealed={revealed} />, root);

// Меч воткнулся — тяжёлый виброотклик ровно в момент удара
const sword = logo.querySelector('.sw')!;
const drop = sword.getAnimations?.()[0];
if (pace > 1) logo.getAnimations?.({ subtree: true }).forEach((a) => { a.playbackRate = pace; });
const land = () => { haptic.heavy(); setTimeout(() => { landed = true; void reveal(); }, 500 / pace); };
if (calm) landed = true;
else if (!drop || drop.playState === 'finished') { landed = true; } else drop.finished.then(land, () => { landed = true; void reveal(); });

/** Логотип с экрана загрузки уезжает на своё место в шапке, и за ним открывается каталог. */
async function reveal() {
  if (revealed || !ready || !landed) return; revealed = true; draw();
  // Первые фото должны быть на месте до открытия, но долго не ждём: у остальных есть подложка
  const first = [...root.querySelectorAll<HTMLImageElement>('.page img[fetchpriority="high"]')].slice(0, 4);
  await Promise.race([Promise.all(first.map((i) => i.decode().catch(() => {}))), new Promise((r) => setTimeout(r, 220))]);
  const target = root.querySelector('.logo')!.getBoundingClientRect(), from = logo.getBoundingClientRect();
  root.classList.add('show');
  if (!calm) {
    const o = { duration: 560 / pace, easing: 'cubic-bezier(.65,0,.15,1)', fill: 'forwards' as const };
    splash.classList.add('go');
    await logo.animate([{ transform: 'none' }, { transform: `translate(${target.left + target.width / 2 - from.left - from.width / 2}px, ${target.top + target.height / 2 - from.top - from.height / 2}px) scale(${target.width / from.width})` }], o).finished;
  }
  root.classList.add('done'); splash.remove();
}
draw();
enableZoom(root);
if ('serviceWorker' in navigator && import.meta.env.PROD) addEventListener('load', () => navigator.serviceWorker.register(`${BASE}sw.js`).catch(() => {}));
// Страховка: если WebView заморозил анимации, каталог всё равно откроется
setTimeout(() => { landed = true; void reveal(); }, 3000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) void load(); });
tg?.onEvent('activated', () => void load());
