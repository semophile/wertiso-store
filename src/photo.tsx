import { useEffect, useRef, useState } from 'preact/hooks';
import { BASE } from './store';
import { SHARP_NOW, want } from './preload';
import type { Photo } from './types';

export const smallOf = (p: Photo) => `${BASE}p/${p.b}.s.webp`;
export const thumbOf = (p: Photo) => `${BASE}p/${p.b}.webp`;
export const fullOf = (p: Photo) => `${BASE}p/${p.b}.jpg`;

// Встроенный loading=lazy внутри прокручиваемого блока срабатывает, только когда фото уже на экране.
// Поэтому следим сами: за полтора экрана просим лёгкое фото, рядом с экраном — чёткое
type Watch = (far: boolean, on: boolean) => void;
const calls = new WeakMap<Element, Watch>(), eyes = new WeakMap<Element, IntersectionObserver[]>();
function watch(el: Element, f: Watch) {
  const root = el.closest('.page, .pd-scroll')!; calls.set(el, f); let io = eyes.get(root);
  if (!io) { io = [true, false].map((far) => new IntersectionObserver((es) => { for (const e of es) calls.get(e.target)?.(far, e.isIntersecting); }, { root, rootMargin: far ? '1300px 400px' : '120px' })); eyes.set(root, io); }
  io.forEach((o) => o.observe(el)); return () => { io!.forEach((o) => o.unobserve(el)); calls.delete(el); };
}

/** В сетке: лёгкое превью, затем чёткое. full — исходный файл без пережатия поверх превью. */
export function Img({ p, full = false, eager = false, alt = '' }: { p: Photo; full?: boolean; eager?: boolean; alt?: string }) {
  const box = useRef<HTMLSpanElement>(null); const [on, setOn] = useState(false), [bad, setBad] = useState(0), [calm, setCalm] = useState(false), [near, setNear] = useState(false), [start, setStart] = useState(eager || full), [sharp, setSharp] = useState(false);
  // Подложка нужна только до загрузки: лишние слои тормозят прокрутку
  useEffect(() => { if (!on) return; const t = setTimeout(() => setCalm(true), 400); return () => clearTimeout(t); }, [on]);
  useEffect(() => { if (full) return; return watch(box.current!, (far, is) => { if (!far) setNear(is); if (is) setStart(true); }); }, [full]);
  // Чёткую версию просим, когда лёгкая уже показана и человек задержался на этом месте
  useEffect(() => { if (full || !near || !on || sharp) return; let live = true; const t = setTimeout(() => { void want(thumbOf(p), SHARP_NOW).then((ok) => { if (ok && live) setSharp(true); }); }, 180); return () => { live = false; clearTimeout(t); }; }, [full, near, on, sharp, p.b]);
  const small = smallOf(p), big = fullOf(p), url = full ? big : small;
  const under = full ? `url("${thumbOf(p)}"), url("${small}")` : p.l ? `url("data:image/webp;base64,${p.l}")` : '';
  return (
    <span ref={box} class={`im${on ? ' on' : ''}`} data-full={big} data-thumb={small} style={{ aspectRatio: `${p.w}/${p.h}` }}>
      {under && !calm && <span class={full ? 'im-under' : 'im-under lq'} style={{ backgroundImage: under }} />}
      {start && <img key={url} src={bad ? `${url}?r=${bad}` : url} width={p.w} height={p.h} alt={alt} draggable={false} decoding="async" fetchpriority={eager ? 'high' : 'auto'}
        ref={(el) => { if (el?.complete && el.naturalWidth) setOn(true); }} onLoad={() => setOn(true)} onError={() => { if (bad < 4) setTimeout(() => setBad(bad + 1), 900 * (bad + 1)); }} />}
      {sharp && <img class="hd" src={thumbOf(p)} alt="" draggable={false} decoding="async" onLoad={(e) => (e.currentTarget as HTMLElement).classList.add('on')} />}
    </span>
  );
}
