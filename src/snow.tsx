// Снег над списком: один canvas в обычной плотности, хлопья и так мягкие, а телефону легче в несколько раз.
import { useEffect, useRef } from 'preact/hooks';

export function Snow() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const cv = ref.current!, cx = cv.getContext('2d'); if (!cx) return;
    let w = 0, h = 0, raf = 0, last = 0;
    const flakes = Array.from({ length: 42 }, (_, i) => { const d = 0.35 + 0.65 * ((i * 37) % 42) / 42; return { x: Math.random(), y: Math.random(), d, r: 0.8 + d * 1.6, v: 16 + d * 34, a: Math.random() * 6.28, s: 0.4 + Math.random() * 0.8 }; });
    const size = () => { w = cv.clientWidth; h = cv.clientHeight; cv.width = w; cv.height = h; };
    const draw = (t: number) => {
      raf = requestAnimationFrame(draw); if (t - last < 15) return; // на экранах 120 Гц хватает 60 кадров
      const dt = Math.min(0.05, (t - last) / 1000); last = t; if (!w || !h) return;
      cx.clearRect(0, 0, w, h); cx.fillStyle = '#f0f3f5';
      for (const f of flakes) {
        f.a += f.s * dt; f.y += f.v * dt / h; f.x += Math.sin(f.a) * 9 * dt / w; if (f.y > 1.02) { f.y = -0.02; f.x = Math.random(); }
        cx.globalAlpha = 0.18 + f.d * 0.5; cx.beginPath(); cx.arc(f.x * w, f.y * h, f.r, 0, 6.283); cx.fill();
      }
    };
    size(); raf = requestAnimationFrame(draw); const ro = new ResizeObserver(size); ro.observe(cv);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, []);
  return <canvas class="snow" ref={ref} aria-hidden="true" />;
}
