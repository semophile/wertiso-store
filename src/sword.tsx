// Меч между колонками. Его держит position: sticky, то есть сам браузер: он не отстаёт
// от пальца и всегда приходит кончиком ровно в сугроб. Скрипт только задаёт длину и ловит момент удара.
import { useLayoutEffect, useRef } from 'preact/hooks';
import { haptic } from './tg';

// Одна грань: навершие, рукоять, вогнутая гарда как в логотипе, клинок. Вторая зеркальная
const HALF = 'M0 0 3.8 6 1.9 11 2.1 13 2.7 34C3.4 38 5.8 39.6 7.8 38.6 9.4 37.6 10.4 36 11.4 33 10.6 37 10.8 41 11.6 45.4 9.6 42.4 7.6 41.6 5.8 42.4 4.4 43 3.8 45 3.6 48L3 142 0 176Z';
const LEN = 176;

const SNOW = Array.from({ length: 14 }, (_, i) => { const a = Math.PI * (1.08 + 0.84 * i / 13), r = 34 + ((i * 73) % 5) * 13; return { x: Math.cos(a) * r * 1.5, y: Math.sin(a) * r * 0.8, d: (i * 29) % 80 }; });

export function Sword() {
  const lane = useRef<HTMLDivElement>(null), blade = useRef<HTMLDivElement>(null), burst = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = lane.current!, b = blade.current!, page = el.closest<HTMLElement>('.page')!, field = el.parentElement!; let io: IntersectionObserver | undefined, was: boolean | null = null, size = '';
    const fit = () => {
      const h = page.clientHeight, room = el.clientHeight, tail = page.scrollHeight - field.offsetTop - field.offsetHeight;
      const now = `${h}x${room}x${tail}`; if (now === size || !h) return; size = now;
      // Меч висит на такой высоте, чтобы в самом конце прокрутки остриё вошло в сугроб. Список короче экрана — уже стоит в нём
      const line = h - tail + 14 + 5, short = page.scrollHeight - h < 8; b.style.top = `${Math.round(line - LEN)}px`;
      io?.disconnect(); was = null;
      io = new IntersectionObserver(([e]) => {
        const on = e.isIntersecting || e.boundingClientRect.top < 0;
        if (was === false && on) { haptic.heavy(); const s = burst.current!; s.classList.remove('go'); void s.offsetWidth; s.classList.add('go'); b.firstElementChild!.animate([{ rotate: '0deg' }, { rotate: '3deg' }, { rotate: '-2.2deg' }, { rotate: '1.1deg' }, { rotate: '0deg' }], { duration: 460 }); }
        was = on;
      }, { root: page, rootMargin: `0px 0px ${-Math.max(0, Math.round(h - line))}px 0px` });
      if (!short) io.observe(burst.current!);
    };
    fit(); const ro = new ResizeObserver(fit); ro.observe(page); ro.observe(field);
    return () => { ro.disconnect(); io?.disconnect(); };
  }, []);
  return (
    <div class="lane-s" ref={lane} aria-hidden="true">
      <div class="steel" ref={blade}><svg viewBox={`-12 0 24 ${LEN}`} width="24" height={LEN}><path d={HALF} fill="#f4f6f7" transform="scale(-1 1)" /><path d={HALF} fill="#94a1ab" /></svg></div>
      <div class="burst" ref={burst}>{SNOW.map((s, i) => <i key={i} style={{ '--x': `${s.x}px`, '--y': `${s.y}px`, '--d': `${s.d}ms` }} />)}</div>
    </div>
  );
}
