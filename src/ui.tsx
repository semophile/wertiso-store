import { useLayoutEffect, useRef } from 'preact/hooks';
import { toggleFav, useStore } from './store';
import { money, size } from './format';
import { Img, fullOf } from './photo';
import { soon } from './preload';
import type { Item } from './types';

const S = { fill: 'none', stroke: 'currentColor', 'stroke-width': 1.75, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } as const;
export const HeartIcon = () => <svg viewBox="0 0 24 24" {...S}><path d="M12 20.3 4.6 13a4.9 4.9 0 0 1 0-7 4.9 4.9 0 0 1 7 0l.4.5.4-.5a4.9 4.9 0 0 1 7 0 4.9 4.9 0 0 1 0 7L12 20.3Z" /></svg>;
export const HangerIcon = () => <svg viewBox="0 0 24 24" {...S}><path d="M9.6 6.2a2.4 2.4 0 1 1 3.3 2.2c-.6.3-.9.8-.9 1.4v.7M12 10.5 3.2 16.4c-1 .7-.5 2.1.7 2.1h16.2c1.2 0 1.7-1.4.7-2.1L12 10.5Z" /></svg>;
export const TuneIcon = () => <svg viewBox="0 0 24 24" {...S}><path d="M4 8h9M19 8h1M4 16h1M11 16h9" /><circle cx="16" cy="8" r="2.6" /><circle cx="8" cy="16" r="2.6" /></svg>;
export const ShareIcon = () => <svg viewBox="0 0 24 24" {...S}><path d="M12 15V4M8 7.5 12 3.6l4 3.9M6 11.5H5v8.9h14v-8.9h-1" /></svg>;
export const GearIcon = () => <svg viewBox="0 0 24 24" {...S}><path d="M4 7h10M18 7h2M4 17h2M10 17h10M14 4.5v5M6 14.5v5" /></svg>;
export const CloseIcon = () => <svg viewBox="0 0 24 24" {...S}><path d="M6 6l12 12M18 6 6 18" /></svg>;

export function Heart({ item, class: cls = '' }: { item: Item; class?: string }) {
  const on = useStore((s) => s.favs.includes(item.id)); const touched = useRef(false);
  return (
    <button type="button" class={`heart ${cls}${on ? ' on' : ''}${touched.current ? ' go' : ''}`} aria-pressed={on} aria-label={on ? 'Убрать из избранного' : 'В избранное'}
      onClick={(e) => { e.stopPropagation(); touched.current = true; toggleFav(item); }}>
      <span class="heart-i" key={String(on)}><HeartIcon /></span>
      {on && touched.current && <span class="spark" aria-hidden="true">{[0, 1, 2, 3, 4, 5, 6].map((i) => <i key={i} style={{ '--r': `${i * 51.4}deg` }} />)}</span>}
    </button>
  );
}

export function Card({ item, eager, open }: { item: Item; eager: boolean; open: (it: Item, el: HTMLElement) => void }) {
  return (
    <article class={`card${item.x ? ' sold' : ''}`} data-id={item.id}>
      <button type="button" class="card-open" onPointerDown={() => soon(fullOf(item.ph[0]))} onClick={(e) => open(item, (e.currentTarget as HTMLElement).querySelector('.im') as HTMLElement)}>
        <span class="card-p"><Img p={item.ph[0]} eager={eager} />{!item.x && item.k ? <span class="off">−{item.k}%</span> : null}</span>
        <span class="card-t">{item.t}</span>
        <span class="card-r"><b class={item.p ? '' : 'ask'}>{item.x ? 'Продано' : money(item.p)}</b>{!item.x && item.o ? <s>{money(item.o)}</s> : null}{item.s && <span>{size(item.s)}</span>}</span>
      </button>
      <Heart item={item} />
    </article>
  );
}

/** Колонки набираются по реальным пропорциям фото: ничего не обрезается. */
export function Grid({ items, cols, open, live, eager = 0 }: { items: Item[]; cols: number; open: (it: Item, el: HTMLElement) => void; live: boolean; eager?: number }) {
  const box = useRef<HTMLDivElement>(null);
  // Вещи видны всегда. Анимация только добавляет движение тем, что подъезжают снизу при спокойной
  // прокрутке; при быстрой её нет, поэтому пустых мест на экране не бывает
  useLayoutEffect(() => {
    const page = box.current!.closest<HTMLElement>('.page')!; if (!live || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ease = 'cubic-bezier(.22,1,.3,1)', h = page.clientHeight, shift = (c: Element) => `translate(${Number((c.parentElement as HTMLElement).dataset.side) * -12}px, 26px)`;
    const below: Element[] = []; let n = 0;
    for (const c of box.current!.querySelectorAll('.card')) { const r = c.getBoundingClientRect(); if (r.top >= h) below.push(c); else if (r.bottom > 0) c.animate([{ opacity: 0, transform: shift(c) }, { opacity: 1, transform: 'none' }], { duration: 460, delay: Math.min(n++, 7) * 35, easing: ease, fill: 'backwards' }); }
    let y = page.scrollTop, t = performance.now(), v = 0;
    const track = () => { const now = performance.now(); if (now - t > 8) { v = Math.abs(page.scrollTop - y) / (now - t); y = page.scrollTop; t = now; } };
    const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { io.unobserve(e.target); if (v < 1.5 && e.boundingClientRect.top > h - 24) e.target.animate([{ transform: shift(e.target) }, { transform: 'none' }], { duration: 560, easing: ease }); } }, { root: page, rootMargin: '0px 0px 70px 0px' });
    below.forEach((c) => io.observe(c)); page.addEventListener('scroll', track, { passive: true });
    return () => { io.disconnect(); page.removeEventListener('scroll', track); };
  }, [live, cols]);
  const lanes: { h: number; list: { it: Item; i: number }[] }[] = Array.from({ length: cols }, () => ({ h: 0, list: [] }));
  items.forEach((it, i) => { const l = lanes.reduce((a, b) => (b.h < a.h - 0.02 ? b : a)); l.list.push({ it, i }); l.h += it.ph[0].h / it.ph[0].w + 0.42; });
  return <div class="grid" ref={box}>{lanes.map((l, k) => <div class="lane" key={k} data-side={Math.sign(k - (cols - 1) / 2)}>{l.list.map(({ it, i }) => <Card key={it.id} item={it} eager={i < eager} open={open} />)}</div>)}</div>;
}

export function Toast() {
  const t = useStore((s) => s.toast);
  return <div class="toasts" role="status">{t && <div class="toast" key={t.n}><span>{t.text}</span>{t.action && <button type="button" onClick={t.run}>{t.action}</button>}</div>}</div>;
}
