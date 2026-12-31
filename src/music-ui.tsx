import { useEffect, useRef } from 'preact/hooks';
import { haptic, pushBack } from './tg';
import { go, pick, toggle, usePlayer, volume } from './music';

const S = { fill: 'none', stroke: 'currentColor', 'stroke-width': 1.75, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } as const;
const Note = ({ off }: { off: boolean }) => <svg viewBox="0 0 24 24" {...S}><path d="M9 18V6l10-2v12" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="16.5" cy="16" r="2.5" />{off && <path d="M3.5 3.5l17 17" />}</svg>;
const len = (d: number) => (d ? `${Math.floor(d / 60)}:${String(d % 60).padStart(2, '0')}` : '');

export function MusicButton({ open }: { open: () => void }) {
  const p = usePlayer(); if (!p.list.length) return null;
  return <button type="button" class={`tune mus${p.on && !p.off ? ' live' : ''}`} aria-label={p.off ? 'Музыка выключена' : 'Музыка'} onClick={() => { haptic.tap(); open(); }}><Note off={p.off} /></button>;
}
export function MusicSheet({ close }: { close: () => void }) {
  const p = usePlayer(), box = useRef<HTMLDivElement>(null);
  const leave = () => { box.current?.classList.add('out'); setTimeout(close, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 220); }; useEffect(() => pushBack(leave), []);
  return (
    <div class="sheet" ref={box} role="dialog" aria-modal="true" aria-label="Музыка"><div class="sheet-bg" onClick={leave} />
      <div class="sheet-in mu">
        <div class="mu-top"><button type="button" class="a-sw" role="switch" aria-checked={!p.off} onClick={() => { haptic.pick(); toggle(); }}><span><b>Музыка</b></span><i /></button></div>
        <label class="mu-vol">Громкость<input type="range" min="0" max="100" step="1" value={String(p.vol)} style={{ '--v': `${p.vol}%` }} onInput={(e) => volume(Number(e.currentTarget.value))} /></label>
        <ul class="mu-list">{p.list.map((t, i) => <li key={t.f}><button type="button" aria-current={i === p.i && !p.off ? 'true' : undefined} onClick={() => { haptic.pick(); pick(i); }}><span><b>{t.t}</b>{t.a && <small>{t.a}</small>}</span><small>{len(t.d)}</small></button></li>)}</ul>
        {p.list.length > 1 && <button type="button" class="ghost" onClick={() => { haptic.tap(); if (p.off) pick(p.i + 1); else void go(p.i + 1); }}>Следующий трек</button>}
      </div>
    </div>
  );
}
