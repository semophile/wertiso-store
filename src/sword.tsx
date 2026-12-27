// Клинок между колонками. Его держит position: sticky, то есть сам браузер: он не отстаёт
// от пальца и всегда приходит кончиком ровно в сугроб. Скрипт только задаёт длину и ловит момент удара.
import { useLayoutEffect, useRef } from 'preact/hooks';
import { haptic } from './tg';

const SNOW = Array.from({ length: 14 }, (_, i) => { const a = Math.PI * (1.08 + 0.84 * i / 13), r = 34 + ((i * 73) % 5) * 13; return { x: Math.cos(a) * r * 1.5, y: Math.sin(a) * r * 0.8, d: (i * 29) % 80 }; });

export function Sword() {
  const lane = useRef<HTMLDivElement>(null), blade = useRef<HTMLDivElement>(null), burst = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = lane.current!, b = blade.current!, page = el.closest<HTMLElement>('.page')!, field = el.parentElement!; let io: IntersectionObserver | undefined, was: boolean | null = null, size = '';
    const fit = () => {
      const h = page.clientHeight, room = el.clientHeight, pin = parseFloat(getComputedStyle(b).top), tail = page.scrollHeight - field.offsetTop - field.offsetHeight;
      const now = `${h}x${room}x${pin}x${tail}`; if (now === size || !h) return; size = now;
      // Длина такая, чтобы в самом конце прокрутки остриё вошло в сугроб. Список короче экрана — клинок уже стоит в нём
      const line = h - tail + 14 + 5, short = page.scrollHeight - h < 8, len = Math.max(60, Math.min(room, short ? room : line - pin)); b.style.height = `${Math.round(len)}px`;
      io?.disconnect(); was = null;
      io = new IntersectionObserver(([e]) => {
        const on = e.isIntersecting || e.boundingClientRect.top < 0;
        if (was === false && on) { haptic.heavy(); const s = burst.current!; s.classList.remove('go'); void s.offsetWidth; s.classList.add('go'); }
        was = on;
      }, { root: page, rootMargin: `0px 0px ${-Math.max(0, Math.round(h - line))}px 0px` });
      if (!short) io.observe(burst.current!);
    };
    fit(); const ro = new ResizeObserver(fit); ro.observe(page); ro.observe(field);
    return () => { ro.disconnect(); io?.disconnect(); };
  }, []);
  return (
    <div class="lane-s" ref={lane} aria-hidden="true">
      <div class="steel" ref={blade}><i /></div>
      <div class="burst" ref={burst}>{SNOW.map((s, i) => <i key={i} style={{ '--x': `${s.x}px`, '--y': `${s.y}px`, '--d': `${s.d}ms` }} />)}</div>
    </div>
  );
}
