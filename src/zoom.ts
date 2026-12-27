// Зум фото двумя пальцами: фото поднимается над экраном, следует за пальцами
// и само возвращается на место, как только пальцы отпустили.
import { haptic } from './tg';

type Zoom = { im: HTMLElement; layer: HTMLElement; bg: HTMLElement; pic: HTMLImageElement; r: DOMRect; d0: number; mx: number; my: number; x: number; y: number; s: number; back?: Animation };
const MAX = 5;

export function enableZoom(root: HTMLElement) {
  let z: Zoom | null = null, mute = 0;
  const two = (t: TouchList) => { const a = t[0], b = t[1]; return { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2, d: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)) }; };
  const photoOf = (t: EventTarget | null) => (t instanceof Element ? t.closest<HTMLElement>('.im') : null);

  const drop = () => {
    if (!z) return; const q = z; z = null;
    q.im.style.opacity = ''; q.layer.remove(); root.classList.remove('zooming');
  };
  const begin = (e: TouchEvent) => {
    if (e.touches.length !== 2) return;
    if (z) { if (!z.back) return; z.back.onfinish = null; drop(); }
    const im = photoOf(e.touches[0].target) ?? photoOf(e.touches[1].target); const img = im?.querySelector('img');
    if (!im || !img) return;
    if (e.cancelable) e.preventDefault();
    const r = im.getBoundingClientRect(), m = two(e.touches);
    const layer = document.createElement('div'), bg = document.createElement('div'), pic = new Image();
    layer.className = 'zoom'; bg.className = 'zoom-bg'; pic.src = img.complete && img.naturalWidth ? img.currentSrc || img.src : im.dataset.thumb ?? img.src; // полный файл ещё едет — начинаем с превью
    pic.alt = '';
    pic.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;border-radius:${getComputedStyle(im).borderRadius}`;
    layer.append(bg, pic); document.body.append(layer); root.classList.add('zooming');
    // Превью подменяем исходным файлом, как только он загрузится
    const full = im.dataset.full;
    if (full && !pic.src.endsWith(full)) { const big = new Image(); big.onload = () => { if (z?.pic === pic) pic.src = big.src; }; big.src = full; }
    im.style.opacity = '0'; // не visibility: элемент должен и дальше получать касания
    z = { im, layer, bg, pic, r, d0: m.d, mx: m.x, my: m.y, x: 0, y: 0, s: 1 }; haptic.tap();
  };
  const move = (e: TouchEvent) => {
    if (!z || z.back) return; if (e.cancelable) e.preventDefault(); if (e.touches.length < 2) return;
    const m = two(e.touches), k = m.d / z.d0;
    z.s = k < 1 ? 1 - (1 - k) * 0.25 : Math.min(MAX, k);
    z.x = m.x - z.r.left - (z.mx - z.r.left) * z.s; z.y = m.y - z.r.top - (z.my - z.r.top) * z.s;
    z.pic.style.transform = `translate3d(${z.x}px,${z.y}px,0) scale(${z.s})`; z.bg.style.opacity = String(Math.min(0.86, Math.max(0, z.s - 1) * 1.1));
  };
  const end = (e: TouchEvent) => {
    if (!z || z.back || e.touches.length >= 2) return;
    mute = Date.now() + 450; haptic.tap();
    const t = z.pic.style.transform || 'none', o = z.bg.style.opacity || '0', q = z;
    const opt = { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 300, easing: 'cubic-bezier(.22,1,.3,1)', fill: 'forwards' as const };
    q.bg.animate([{ opacity: o }, { opacity: 0 }], opt);
    q.back = q.pic.animate([{ transform: t }, { transform: 'translate3d(0,0,0) scale(1)' }], opt);
    q.back.onfinish = drop; q.back.oncancel = drop;
  };
  // После зума не должно срабатывать нажатие на карточку
  const click = (e: Event) => { if (z || Date.now() < mute) { e.stopPropagation(); e.preventDefault(); } };
  root.addEventListener('touchstart', begin, { passive: false, capture: true }); root.addEventListener('touchmove', move, { passive: false, capture: true });
  root.addEventListener('touchend', end, true); root.addEventListener('touchcancel', end, true); root.addEventListener('click', click, true);
  document.addEventListener('gesturestart', (e) => e.preventDefault());
}
