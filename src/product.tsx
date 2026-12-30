import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { haptic, inTelegram, openChat, pushBack } from './tg';
import { useStore } from './store';
import { day, money, size } from './format';
import { Img } from './photo';
import { CloseIcon, Heart, ShareIcon } from './ui';
import type { Item } from './types';

const EASE = 'cubic-bezier(.22,1,.3,1)';
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const visible = (el?: HTMLElement | null) => { if (!el?.isConnected) return null; const r = el.getBoundingClientRect(); return r.width && r.bottom > 60 && r.top < innerHeight - 40 ? r : null; };

function message(it: Item) {
  const off = it.k ? ` (скидка ${it.k}%)` : '';
  const link = it.m ? `https://t.me/nalichwertiso/${it.m}` : `https://t.me/wertisobot?start=p_${it.id}`;
  return `Привет! ${it.p ? 'Хочу купить' : 'Сколько стоит'}: ${it.t}${it.s ? `, размер ${size(it.s)}` : ''}${it.p ? `, ${money(it.p)}${off}` : ''}\n${link}`;
}

export function Product({ item, from, close, swap, edit }: { edit?: (id: number) => void; item: Item; from: HTMLElement | null; close: () => void; swap: (it: Item) => void }) {
  const root = useRef<HTMLDivElement>(null), gal = useRef<HTMLDivElement>(null), scroll = useRef<HTMLDivElement>(null);
  const [slide, setSlide] = useState(0); const busy = useRef(false);
  const manager = useStore((s) => s.set.manager); const cat = useStore((s) => s.cats.find((c) => c.id === item.c));
  const more = useStore((s) => s.items).filter((x) => x.c === item.c && x.id !== item.id && !x.x).slice(0, 8);

  // Фото «вылетает» из карточки в сетке на своё место
  useLayoutEffect(() => {
    const el = root.current!, hero = gal.current!; const r = visible(from), to = hero.getBoundingClientRect();
    if (calm()) return;
    el.querySelector('.pd-bg')!.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' });
    el.querySelectorAll('.pd-body, .pd-cta').forEach((x, i) => x.animate([{ opacity: 0, transform: 'translateY(28px)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: 90 + i * 50, easing: EASE, fill: 'backwards' }));
    if (r) {
      hero.animate([{ transformOrigin: '0 0', transform: `translate(${r.left - to.left}px, ${r.top - to.top}px) scale(${r.width / to.width})`, borderRadius: '30px' }, { transformOrigin: '0 0', transform: 'none', borderRadius: '0px' }], { duration: 440, easing: EASE });
      from!.style.visibility = 'hidden'; return () => { from!.style.visibility = ''; };
    }
    hero.animate([{ opacity: 0, transform: 'translateY(40px)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: EASE });
  }, []);

  const leave = (dy = 0) => {
    if (busy.current) return; busy.current = true;
    const el = root.current!, hero = gal.current!, r = slide === 0 && scroll.current!.scrollTop < 40 ? visible(from) : null;
    if (calm()) return close();
    const o = { duration: 300, easing: EASE, fill: 'forwards' as const };
    el.style.pointerEvents = 'none';
    el.querySelector('.pd-bg')!.animate([{ opacity: getComputedStyle(el.querySelector('.pd-bg')!).opacity }, { opacity: 0 }], o);
    el.querySelectorAll('.pd-body, .pd-cta, .pd-x').forEach((x) => x.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: 'forwards' }));
    const wrap = scroll.current!; let a: Animation;
    if (r) { const c = hero.getBoundingClientRect(); wrap.style.transform = ''; const b = hero.getBoundingClientRect();
      a = hero.animate([{ transformOrigin: '0 0', transform: `translate(${c.left - b.left}px, ${c.top - b.top}px) scale(${c.width / b.width})` }, { transformOrigin: '0 0', transform: `translate(${r.left - b.left}px, ${r.top - b.top}px) scale(${r.width / b.width})`, borderRadius: '30px' }], { ...o, duration: 340 });
    } else a = wrap.animate([{ transform: `translateY(${dy}px)`, opacity: 1 }, { transform: `translateY(${Math.max(dy + 160, 200)}px)`, opacity: 0 }], o);
    a.onfinish = close; a.oncancel = close;
  };
  const leaveRef = useRef(leave); leaveRef.current = leave;
  useEffect(() => pushBack(() => leaveRef.current()), []);

  // Смахнуть вниз, чтобы закрыть
  useEffect(() => {
    const el = scroll.current!, bg = root.current!.querySelector<HTMLElement>('.pd-bg')!; let x = 0, y = 0, dy = 0, mode: '' | 'drag' | 'no' = '', armed = false;
    const reset = () => { const t = el.style.transform; el.style.transform = ''; bg.style.opacity = ''; if (t) el.animate([{ transform: t }, { transform: 'none' }], { duration: 320, easing: EASE }); };
    const start = (e: TouchEvent) => {
      if (e.touches.length > 1) { if (mode === 'drag') reset(); mode = 'no'; return; } // второй палец — это зум
      x = e.touches[0].clientX; y = e.touches[0].clientY; dy = 0; armed = false; mode = el.scrollTop > 0 ? 'no' : ''; };
    const move = (e: TouchEvent) => {
      if (mode === 'no' || busy.current) return; const mx = e.touches[0].clientX - x, my = e.touches[0].clientY - y;
      if (!mode) { if (Math.abs(mx) < 7 && Math.abs(my) < 7) return; mode = my > 0 && my > Math.abs(mx) * 1.2 ? 'drag' : 'no'; if (mode === 'no') return; }
      e.preventDefault(); dy = Math.max(0, my); const k = Math.min(1, dy / 600);
      el.style.transform = `translateY(${dy * 0.85}px) scale(${1 - k * 0.12})`; bg.style.opacity = String(1 - k * 1.1);
      if (dy > 110 !== armed) { armed = !armed; haptic.tap(); }
    };
    const end = () => {
      if (mode !== 'drag' || busy.current) return;
      mode = 'no'; if (armed) return leaveRef.current(dy * 0.85);
      reset();
    };
    el.addEventListener('touchstart', start, { passive: true }); el.addEventListener('touchmove', move, { passive: false }); el.addEventListener('touchend', end); el.addEventListener('touchcancel', end);
    return () => { el.removeEventListener('touchstart', start); el.removeEventListener('touchmove', move); el.removeEventListener('touchend', end); el.removeEventListener('touchcancel', end); };
  }, []);

  const onScroll = () => { const g = gal.current!; const n = Math.round(g.scrollLeft / g.clientWidth); if (n !== slide) { setSlide(n); haptic.pick(); } };
  // Высота галереи — по первому фото, остальные вписываются в неё целиком
  const ratios = item.ph.map((p) => p.h / p.w), tall = Math.max(ratios[0], Math.min(1.2, Math.max(...ratios)));
  const share = () => { haptic.tap(); openChat(`https://t.me/share/url?url=${encodeURIComponent(`https://t.me/wertisobot?start=p_${item.id}`)}&text=${encodeURIComponent(`${item.t}, ${money(item.p)}`)}`); };

  return (
    <div class="pd" ref={root} role="dialog" aria-modal="true" aria-label={item.t}>
      <div class="pd-bg" />
      <div class="pd-scroll" ref={scroll}>
        <div class="gal" ref={gal} onScroll={onScroll} style={{ aspectRatio: `1/${tall}`, width: `min(100%, calc(72vh / ${tall}))` }}>
          {item.ph.map((p, i) => <div class="slide" key={p.b}><span style={{ width: `${Math.min(1, tall / ratios[i]) * 100}%` }}><Img p={p} full eager={i === 0} alt={i === 0 ? item.t : ''} /></span></div>)}
        </div>
        <div class="pd-body">
          {item.ph.length > 1 && <div class="dots" aria-hidden="true">{item.ph.map((p, i) => <i key={p.b} class={i === slide ? 'on' : ''} />)}</div>}
          <h1>{item.t}</h1>
          <div class="pd-r"><b>{item.x ? 'Продано' : money(item.p)}</b>{!item.x && item.o ? <><s>{money(item.o)}</s><em class="off">−{item.k}%</em></> : null}{item.s && <span>размер {size(item.s)}</span>}</div>
          {item.e && <dl class="meas">{item.e.split('\n').map((l) => { const i = l.indexOf(':'); return i > 0 ? <div key={l}><dt>{l.slice(0, i)}</dt><dd>{l.slice(i + 1).trim()}{/^[\d.,–\s-]+$/.test(l.slice(i + 1)) ? ' см' : ''}</dd></div> : <div key={l}><dt>{l}</dt></div>; })}</dl>}
          {item.d && <p>{item.d}</p>}
          <div class="pd-m">Выложено {day(item.at)}. Возврата нет.</div>
          {edit && <div class="pd-a">
            <button type="button" onClick={() => { haptic.tap(); edit(item.id); }}>Изменить</button>
          </div>}
          {more.length > 0 && <section class="more"><h2>Ещё {cat ? cat.t.toLowerCase() : 'вещи'}</h2><div class="more-r">{more.map((m) => (
            <button type="button" key={m.id} onClick={() => { haptic.tap(); swap(m); }}><Img p={m.ph[0]} /><span>{m.t}</span><b>{money(m.p)}</b></button>))}</div></section>}
        </div>
      </div>
      {!inTelegram && <button type="button" class="pd-x" aria-label="Закрыть" onClick={() => leave()}><CloseIcon /></button>}
      <div class="pd-cta">
        <button type="button" class="buy" disabled={!!item.x} onClick={() => { haptic.like(); openChat(`https://t.me/${manager}?text=${encodeURIComponent(message(item))}`); }}>{item.x ? 'Уже продано' : item.p ? 'Написать продавцу' : 'Узнать цену'}</button>
        <Heart item={item} class="big" />
        <button type="button" class="sq" aria-label="Поделиться" onClick={share}><ShareIcon /></button>
      </div>
    </div>
  );
}
