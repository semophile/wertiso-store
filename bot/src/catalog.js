import { sql } from './rt.js';
import { all, first, run, affected, now } from './util.js';
import { getSettings, saleOf, cut } from './settings.js';

export const listCats = () => all(sql`SELECT id, k, title, ord FROM cats ORDER BY ord, id`);
export async function catByKey(k) {
  return k ? Number((await first(sql`SELECT id FROM cats WHERE k = ${k} ORDER BY ord LIMIT 1`))?.id ?? 0) : 0;
}
export const getProduct = (id) => first(sql`SELECT * FROM products WHERE id = ${Number(id)} AND status != 'gone'`);
export const getPhotos = (id) => all(sql`SELECT id, b, w, h, lq, file_id FROM photos WHERE product_id = ${Number(id)} ORDER BY ord, id`);

export async function setStatus(id, status) {
  return affected(await run(sql`UPDATE products SET status = ${status}, miss = 0, upd = ${now()} WHERE id = ${Number(id)} AND status != 'gone' AND status != ${status}`)) > 0;
}

/** Каталог для витрины. Проданное за последние 45 дней остаётся, чтобы в избранном было видно «Продано». */
export async function exportCatalog() {
  const since = now() - 45 * 86400;
  const [set, cats, items, photos] = await Promise.all([
    getSettings(),
    listCats(),
    all(sql`SELECT id, title, descr, size, price, sale, meas, cat_id, at, src_msg, status FROM products WHERE status = 'live' OR (status = 'sold' AND upd > ${since}) ORDER BY at DESC, id DESC LIMIT 900`),
    all(sql`SELECT f.id, f.product_id, f.b, f.nm, f.w, f.h, f.lq FROM photos f JOIN products p ON p.id = f.product_id WHERE p.status = 'live' OR (p.status = 'sold' AND p.upd > ${since}) ORDER BY f.product_id, f.ord, f.id`),
  ]);
  const by = new Map();
  for (const f of photos) { if (!by.has(f.product_id)) by.set(f.product_id, []); by.get(f.product_id).push({ i: f.id, n: f.nm, b: f.b, w: f.w, h: f.h, l: f.lq }); }
  // o — цена до скидки, k — процент
  const price = (p) => { const k = saleOf(p, set.sale), now = cut(p.price, k); return p.price && now < p.price ? { p: now, o: p.price, k } : { p: p.price || null }; };
  return {
    set: { snow: set.snow, manager: set.manager, sale: set.sale, banner: set.banner_on ? set.banner : '' },
    cats: cats.map((x) => ({ id: x.id, t: x.title })),
    items: items.filter((p) => by.has(p.id)).map((p) => ({ id: p.id, t: p.title, d: p.descr, s: p.size, ...price(p), ...(p.meas ? { e: p.meas } : {}), c: p.cat_id, at: p.at, m: p.src_msg, ...(p.status === 'sold' ? { x: 1 } : {}), ph: by.get(p.id) })),
  };
}
