import { sql } from './rt.js';
import { all, run } from './util.js';
import { SELLER } from './config.js';

const DEFAULTS = { snow: '1', auto: '1', sale: '0', manager: SELLER, banner_on: '0', banner: '', comments: '1', music: '1', volume: '35' };

/** snow — снег в аппке, auto — новые посты канала становятся вещами, sale — скидка на всё в процентах. */
export async function getSettings() {
  const s = { ...DEFAULTS, ...Object.fromEntries((await all(sql`SELECT k, v FROM settings`)).map((r) => [r.k, r.v])) };
  return { snow: s.snow === '1', auto: s.auto === '1', sale: Number(s.sale) || 0, manager: s.manager, banner_on: s.banner_on === '1', banner: s.banner, comments: s.comments === '1', music: s.music === '1', volume: Number(s.volume) };
}
export const setSetting = (k, v) => run(sql`INSERT INTO settings(k, v) VALUES(${k}, ${String(v)}) ON CONFLICT(k) DO UPDATE SET v = excluded.v`);

/** @name, name или ссылка t.me/name → name */
export function parseManager(text) {
  const m = String(text).trim().match(/^(?:(?:https?:\/\/)?t\.me\/|@)?([A-Za-z][A-Za-z0-9_]{3,31})\/?$/);
  return m ? m[1] : null;
}
/** «20», «20%», «-20 %» → 20 */
export function parsePercent(text) {
  const m = String(text).trim().match(/^[-–−]?\s*(\d{1,2})\s*%?$/); const n = m ? Number(m[1]) : NaN;
  return n >= 1 && n <= 90 ? n : null;
}

/** Скидка вещи: личная важнее общей, −1 — вещь без скидки даже во время общей. */
export const saleOf = (p, common) => (p.sale > 0 ? p.sale : p.sale < 0 ? 0 : common);
/** Цена со скидкой, до десятков рублей. */
export const cut = (price, pct) => (price > 0 && pct > 0 ? Math.max(10, Math.round((price * (100 - pct)) / 1000) * 10) : price);
