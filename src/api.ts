// Связь админки с сервером. Кто пишет, сервер проверяет по подписи Telegram.
import { inTelegram, tg } from './tg';
// Один и тот же вход под тремя адресами: DNS некоторых VPN и провайдеров открывает не все. Рабочий запоминаем
const HOSTS = ['https://app.wertiso-api.pages.dev/app/', 'https://wertiso-api.pages.dev/app/', 'https://wertiso-bot.mocalovandreevic.workers.dev/app/'];
let host = 0;
export type AItem = { id: number; t: string; d: string; s: string; p: number; sale: number; c: number; st: 'live' | 'draft' | 'sold'; me: string; ph: { i: number; b: string }[] };
export type ASet = { snow: boolean; auto: boolean; sale: number; manager: string; banner_on: boolean; banner: string; comments: boolean; music: boolean; volume: number };
export type ATrack = { id: number; t: string; a: string; d: number; ok: boolean; bad: string };
export type AState = { cats: { id: number; t: string }[]; items: AItem[]; set: ASet; tracks: ATrack[] };

let found = false;
/** Кто первым ответил, с тем и работаем. Сами правки по нескольку раз не отправляем, чтобы не было дублей. */
async function probe() {
  const ask = (h: string, i: number) => new Promise<number>((ok, no) => { const c = new AbortController(), t = setTimeout(() => { c.abort(); no(); }, 9000); setTimeout(() => fetch(`${h}me`, { method: 'POST', headers: { 'x-init': tg!.initData, 'content-type': 'application/json' }, body: '{}', signal: c.signal }).then((r) => { clearTimeout(t); if (r.ok || r.status === 401) ok(i); else no(); }, no), i * 700); });
  try { host = await Promise.any(HOSTS.map(ask)); found = true; } catch { throw new Error('Нет связи с сервером. Попробуй ещё раз или смени VPN'); }
}

export async function api<T>(path: string, body: object | Blob = {}): Promise<T> {
  if (!inTelegram) throw new Error('Админка открывается только в Telegram');
  const file = body instanceof Blob, data = file ? await body.arrayBuffer() : JSON.stringify(body); if (!found) await probe();
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), file ? 90_000 : 25_000); let r: Response;
  try { r = await fetch(HOSTS[host] + path, { method: 'POST', headers: { 'x-init': tg!.initData, 'content-type': file ? 'image/jpeg' : 'application/json' }, body: data, signal: stop.signal }); }
  catch { found = false; throw new Error('Нет связи с сервером. Попробуй ещё раз или смени VPN'); } finally { clearTimeout(t); }
  const j = await r.json().catch(() => ({})) as T & { error?: string }; if (!r.ok) throw new Error(j.error ?? 'Сервер споткнулся, попробуй ещё раз'); return j;
}
export const act = <T = { ok: true }>(op: string, x: object = {}) => api<T>('do', { op, ...x });

/** Админ ли это. Спрашиваем раз в неделю и не раньше, чем лента загрузилась. */
const KEY = 'wertiso:role';
export async function askRole(sure: boolean): Promise<boolean> {
  try { const c = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { a: boolean; t: number } | null; if (c && Date.now() - c.t < (c.a || !sure ? 7 : 0) * 864e5) return c.a; } catch { /* спросим заново */ }
  if (!inTelegram) return false;
  const a = (await api<{ admin: boolean }>('me')).admin; try { localStorage.setItem(KEY, JSON.stringify({ a, t: Date.now() })); } catch { /* не страшно */ } return a;
}
export const knownRole = () => { try { return (JSON.parse(localStorage.getItem(KEY) ?? 'null') as { a: boolean } | null)?.a === true; } catch { return false; } };

/** Фото с телефона: до 1600 px по длинной стороне, чтобы загрузилось и через слабый VPN. */
export async function shrink(f: File): Promise<Blob> {
  const url = URL.createObjectURL(f);
  try {
    const img = new Image(); img.src = url; await img.decode().catch(() => { throw new Error('Это фото не открывается, попробуй другое'); });
    let side = 1600;
    for (let q = 0.9; ; q -= 0.08) {
      const k = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
      const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', q)); if (b && b.size < 1_300_000) return b; if (q < 0.6) { q = 0.9; side = Math.round(side * 0.75); } if (side < 500) throw new Error('Не получилось сжать фото');
    }
  } finally { URL.revokeObjectURL(url); }
}
