// Фоновая музыка. Телефоны разрешают звук только после касания, поэтому первый трек стартует с первого нажатия.
import { useLayoutEffect, useReducer } from 'preact/hooks';
import { BASE } from './store';
import { tg } from './tg';
import type { Track } from './types';

const KEY = 'wertiso:music';
type Mine = { off?: boolean; vol?: number };
const mine: Mine = (() => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Mine; } catch { return {}; } })();
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(mine)); } catch { /* не страшно */ } };

export const player = { list: [] as Track[], i: 0, on: false, off: !!mine.off, vol: mine.vol ?? 35 };
const subs = new Set<() => void>(); const tell = () => subs.forEach((f) => f());
export function usePlayer() { const [, f] = useReducer((x: number) => x + 1, 0); useLayoutEffect(() => { const h = () => f(0); subs.add(h); return () => { subs.delete(h); }; }, []); return player; }

let el: HTMLAudioElement | null = null, gain: GainNode | null = null, cx: AudioContext | null = null, level = 0, ramp = 0, fails = 0, away = false, armed = false;
const loud = () => (player.vol / 100) ** 1.5;
function apply() { if (gain) gain.gain.value = level; else if (el) el.volume = level; }
/** Плавно к нужной громкости: музыка не должна включаться рывком. */
function glide(to: number, ms: number, done?: () => void) {
  clearInterval(ramp); const from = level, t0 = performance.now();
  ramp = window.setInterval(() => { const k = Math.min(1, (performance.now() - t0) / ms); level = from + (to - from) * k; apply(); if (k === 1) { clearInterval(ramp); done?.(); } }, 40);
}
function make() {
  el = new Audio(); el.preload = 'none'; el.addEventListener('ended', () => void go(player.i + 1)); el.addEventListener('playing', () => { fails = 0; });
  el.addEventListener('error', () => { if (el?.getAttribute('src') && ++fails < player.list.length) void go(player.i + 1); else { el?.pause(); player.on = false; disarm(); tell(); } });
  // На айфоне громкость у <audio> менять нельзя: ведём звук через регулятор Web Audio
  el.volume = 0.5; if (Math.abs(el.volume - 0.5) > 0.01) try { cx = new AudioContext(); gain = cx.createGain(); cx.createMediaElementSource(el).connect(gain).connect(cx.destination); } catch { cx = null; gain = null; }
}
const src = () => `${BASE}m/${player.list[player.i].f}.m4a`;
/** Играть. false — браузер ещё не разрешил, ждём касания. */
async function play(ms = 1400): Promise<boolean> {
  if (!player.list.length || away) return false; if (!el) make(); const a = el!; if (a.getAttribute('src') !== src()) a.src = src();
  if (cx && cx.state !== 'running') void cx.resume().catch(() => {}); level = a.paused ? 0 : level; apply();
  try { await a.play(); } catch { return false; } if (player.off || away) { a.pause(); return true; } player.on = true; glide(loud(), ms); tell(); return true;
}
function pause(ms = 250) { player.on = false; tell(); glide(0, ms, () => { if (!player.on) el?.pause(); }); }
export async function go(i: number) { const n = player.list.length; if (!n) return; player.i = ((i % n) + n) % n; tell(); if (!player.off) { el?.pause(); await play(500); } }
export function toggle() { player.off = !player.off; mine.off = player.off; keep(); if (player.off) pause(); else void play(500); tell(); }
export function volume(v: number) { player.vol = v; mine.vol = v; keep(); clearInterval(ramp); level = loud(); apply(); if (player.off) toggle(); tell(); }
export function pick(i: number) { if (player.off) { player.off = false; mine.off = false; keep(); } void go(i); }

const TAPS = ['pointerup', 'touchend', 'click', 'keydown'] as const;
// Одно касание даёт несколько событий подряд: запускаем один раз
let busy = false;
function first() { if (busy || player.off || player.on || away || !player.list.length) return; busy = true; void play().then((ok) => { busy = false; if (ok) disarm(); }); }
function arm() { if (armed) return; armed = true; TAPS.forEach((t) => addEventListener(t, first, { capture: true, passive: true })); }
function disarm() { armed = false; TAPS.forEach((t) => removeEventListener(t, first, true)); }
const leave = () => { away = true; clearInterval(ramp); el?.pause(); }, back = () => { if (!away) return; away = false; if (!player.off && player.on) void play(700).then((ok) => { if (!ok) { player.on = false; arm(); tell(); } }); };
document.addEventListener('visibilitychange', () => (document.hidden ? leave() : back())); addEventListener('pagehide', leave); tg?.onEvent('deactivated', leave); tg?.onEvent('activated', back);

/** Список с сервера. Если играющий трек остался в списке, он не прерывается. */
export function tune(m?: { vol: number; list: Track[] }) {
  const now = player.list[player.i]?.f, list = m?.list ?? []; player.list = list; if (mine.vol === undefined && m && player.vol !== m.vol) { player.vol = m.vol; if (player.on) glide(loud(), 400); }
  const at = list.findIndex((t) => t.f === now); player.i = Math.max(0, at);
  if (!list.length) { if (el) { el.pause(); el.removeAttribute('src'); } player.on = false; } else if (player.on && at < 0) void go(0); else if (!player.on) arm(); tell();
}
