// Снег над списком. Рисуется на одном canvas, при прокрутке хлопья сносит вслед за списком.
import { useEffect, useRef } from 'preact/hooks';

export function Snow({ page }: { page: { current: HTMLElement | null } }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const cv = ref.current!, cx = cv.getContext('2d'); if (!cx) return;
    const k = Math.min(2, devicePixelRatio || 1); let w = 0, h = 0, raf = 0, last = performance.now(), top = page.current?.scrollTop ?? 0;
    const flakes = Array.from({ length: 46 }, (_, i) => { const d = 0.35 + 0.65 * ((i * 37) % 46) / 46; return { x: Math.random(), y: Math.random(), d, r: 0.7 + d * 1.7, v: 16 + d * 34, a: Math.random() * 6.28, s: 0.4 + Math.random() * 0.8 }; });
    const size = () => { w = cv.clientWidth; h = cv.clientHeight; cv.width = w * k; cv.height = h * k; };
    const draw = (t: number) => {
      raf = requestAnimationFrame(draw); const dt = Math.min(0.05, (t - last) / 1000); last = t;
      const now = page.current?.scrollTop ?? 0, drag = Math.max(-60, Math.min(60, now - top)); top = now;
      cx.setTransform(k, 0, 0, k, 0, 0); cx.clearRect(0, 0, w, h); cx.fillStyle = '#f0f3f5';
      for (const f of flakes) {
        f.a += f.s * dt; f.y += (f.v * dt - drag * 0.35 * f.d) / h; f.x += Math.sin(f.a) * 9 * dt / w;
        if (f.y > 1.02) { f.y = -0.02; f.x = Math.random(); } else if (f.y < -0.03) f.y = 1.01;
        cx.globalAlpha = 0.18 + f.d * 0.5; cx.beginPath(); cx.arc(f.x * w, f.y * h, f.r, 0, 6.283); cx.fill();
      }
    };
    size(); raf = requestAnimationFrame(draw); addEventListener('resize', size);
    return () => { cancelAnimationFrame(raf); removeEventListener('resize', size); };
  }, []);
  return <canvas class="snow" ref={ref} aria-hidden="true" />;
}
