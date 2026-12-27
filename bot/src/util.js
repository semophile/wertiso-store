import { rt } from './rt.js';

export const all = (q) => rt.db.all(q);
export const first = (q) => rt.db.get(q);
export const run = (q) => rt.db.run(q);
export const affected = (r) => Number(r?.changes ?? 0);
export const now = () => Math.floor(Date.now() / 1000);

export const money = (n) => (n > 0 ? `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} ₽` : 'цена по запросу');
export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export function toBase64(u) {
  if (globalThis.Buffer) return Buffer.from(u.buffer, u.byteOffset, u.byteLength).toString('base64');
  const out = [];
  for (let i = 0; i < u.length; i += 3) {
    const b = u[i + 1], c = u[i + 2], n = (u[i] << 16) | ((b ?? 0) << 8) | (c ?? 0);
    out.push(B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (b === undefined ? '=' : B64[(n >> 6) & 63]) + (c === undefined ? '=' : B64[n & 63]));
  }
  return out.join('');
}
export const isJpeg = (u) => u?.length > 3 && u[0] === 0xff && u[1] === 0xd8 && u[2] === 0xff;

/** Размеры JPEG из заголовка SOF. */
export function jpegSize(u) {
  let i = 2;
  while (i + 9 < u.length) {
    if (u[i] !== 0xff) { i++; continue; }
    const m = u[i + 1];
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: (u[i + 5] << 8) | u[i + 6], w: (u[i + 7] << 8) | u[i + 8] };
    if (m === 0xff || (m >= 0xd0 && m <= 0xd9)) { i += m === 0xff ? 1 : 2; continue; }
    i += 2 + ((u[i + 2] << 8) | u[i + 3]);
  }
  return { w: 3, h: 4 };
}
