// Меч за списком вещей: выходит из-под логотипа, идёт вниз вместе с прокруткой
// и втыкается в снег в конце. Двигаются только transform и opacity.
import { useEffect, useRef } from 'preact/hooks';
import { haptic } from './tg';

// Одна грань меча, вторая зеркальная: ромб навершия, рукоять, вогнутая гарда как в логотипе, клинок
const HALF = 'M0 0 9 13 4 23 4.5 30 6 78C8 86 16 90 30 90 42 90 51 85 58 75 54 86 54 97 61 109 51 100 41 98 30 98 17 98 11 104 9 114L6.5 452 0 560Z';
const LEN = 560;
const snow = Array.from({ length: 14 }, (_, i) => { const a = Math.PI * (1.08 + 0.84 * i / 13), r = 34 + ((i * 73) % 5) * 13; return { x: Math.cos(a) * r * 1.5, y: Math.sin(a) * r * 0.8, d: (i * 29) % 80 }; });

export function Sword({ page, dep }: { page: { current: HTMLElement | null }; dep: string }) {
  const body = useRef<HTMLDivElement>(null), glint = useRef<HTMLDivElement>(null), hit = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = page.current; if (!el) return; let raf = 0, planted = false;
    const draw = () => {
      raf = 0; const h = el.clientHeight, max = el.scrollHeight - h, top = Math.max(0, el.scrollTop), p = max > 60 ? Math.min(1, top / max) : 0;
      const foot = el.querySelector<HTMLElement>('.end'), end = foot ? h - (el.scrollHeight - foot.offsetTop) + 13 : h - 190, len = LEN, tip = h * 0.4 + (end - h * 0.4) * p;
      body.current!.style.transform = `translate3d(-50%,${tip - len}px,0)`;
      const run = 300, g = tip - 440 + ((top * 0.6) % run);
      glint.current!.style.transform = `translate3d(-50%,${g}px,0)`; glint.current!.style.opacity = String(0.6 * Math.min(1, top / 80) * Math.sin(Math.PI * ((top * 0.6) % run) / run));
      if (p > 0.996 && !planted && max > h) { planted = true; haptic.heavy(); hit.current!.style.top = `${tip}px`; hit.current!.classList.remove('go'); void hit.current!.offsetWidth; hit.current!.classList.add('go'); body.current!.firstElementChild!.animate([{ rotate: '0deg' }, { rotate: '.7deg' }, { rotate: '-.5deg' }, { rotate: '.25deg' }, { rotate: '0deg' }], { duration: 420 }); }
      if (p < 0.93) planted = false;
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(draw); };
    draw(); el.addEventListener('scroll', on, { passive: true }); addEventListener('resize', on);
    return () => { cancelAnimationFrame(raf); el.removeEventListener('scroll', on); removeEventListener('resize', on); };
  }, [dep]);
  return (
    <div class="bgs" aria-hidden="true">
      <div class="bgs-b" ref={body}><svg viewBox={`-62 0 124 ${LEN}`} width="124" height={LEN}><path d={HALF} fill="#59666f" transform="scale(-1 1)" /><path d={HALF} fill="#2d353b" /><path d="M0 116V552" stroke="#9aa7b0" stroke-width=".9" /></svg></div>
      <div class="bgs-g" ref={glint} />
      <div class="bgs-s" ref={hit}>{snow.map((s, i) => <i key={i} style={{ '--x': `${s.x}px`, '--y': `${s.y}px`, '--d': `${s.d}ms` }} />)}</div>
    </div>
  );
}
