// Правки каталога. Общие для админки в аппке и меню в боте.
import { sql } from './rt.js';
import { all, first, run, now } from './util.js';
import { listCats, getProduct, getPhotos, setStatus } from './catalog.js';
import { getSettings, setSetting, parseManager } from './settings.js';
import { parseSize } from './parse.js';
import { listTracks } from './music.js';

export class Refuse extends Error {}
const no = (m) => { throw new Refuse(m); };
const text = (v, max) => String(v ?? '').replace(/\r/g, '').trim().slice(0, max);

export async function dropProduct(id) {
  await run(sql`UPDATE products SET status = 'gone', upd = ${now()} WHERE id = ${id}`);
  await run(sql`DELETE FROM photo_data WHERE photo_id IN (SELECT id FROM photos WHERE product_id = ${id})`);
  await run(sql`DELETE FROM photos WHERE product_id = ${id}`);
}
export async function addCat(title, productId = 0) {
  const t = text(title, 40); if (!t) no('Напиши название категории');
  const o = await first(sql`SELECT coalesce(max(ord), 0) + 1 AS o, coalesce(max(id), 0) + 1 AS id FROM cats`);
  await run(sql`INSERT INTO cats(id, k, title, ord) VALUES(${o.id}, '', ${t}, ${o.o})`);
  if (productId) await run(sql`UPDATE products SET cat_id = ${o.id}, upd = ${now()} WHERE id = ${productId}`);
  return o.id;
}
export async function moveCat(id, by) {
  const cats = await listCats(), i = cats.findIndex((c) => c.id === id), j = i + by;
  if (i >= 0 && cats[j]) [cats[j], cats[i]] = [cats[i], cats[j]];
  for (let k = 0; k < cats.length; k++) await run(sql`UPDATE cats SET ord = ${k} WHERE id = ${cats[k].id}`);
}
export async function dropCat(id) {
  await run(sql`UPDATE products SET cat_id = 0 WHERE cat_id = ${id}`); await run(sql`DELETE FROM cats WHERE id = ${id}`);
}

/** Всё для админки одним ответом. */
export async function adminState() {
  const [cats, items, photos, set, tracks] = await Promise.all([listCats(),
    all(sql`SELECT id, title, descr, size, price, sale, cat_id, status, meas, at FROM products WHERE status IN ('live', 'draft') OR (status = 'sold' AND upd > ${now() - 60 * 86400}) ORDER BY at DESC, id DESC LIMIT 900`),
    all(sql`SELECT f.id, f.product_id, f.b, f.nm FROM photos f JOIN products p ON p.id = f.product_id WHERE p.status IN ('live', 'draft', 'sold') ORDER BY f.product_id, f.ord, f.id`), getSettings(), listTracks()]);
  const by = new Map(); for (const f of photos) { if (!by.has(f.product_id)) by.set(f.product_id, []); by.get(f.product_id).push({ i: f.id, b: f.nm || f.b }); }
  return { cats: cats.map((c) => ({ id: c.id, t: c.title })), items: items.map((p) => ({ id: p.id, t: p.title, d: p.descr, s: p.size, p: p.price, sale: p.sale, c: p.cat_id, st: p.status, me: p.meas, ph: by.get(p.id) ?? [] })), set, tracks: tracks.map((t) => ({ id: t.id, t: t.title, a: t.artist, d: t.dur, ok: !!t.nm, bad: t.bad })) };
}

const int = (v, min, max, m) => (Number.isInteger(v) && v >= min && v <= max ? v : no(m));
/** Создать (без id — черновик) или изменить вещь. Меняются только присланные поля. */
export async function saveProduct(x) {
  let id = x.id;
  if (!id) { const src = `a:${now()}:${Math.floor(Math.random() * 1e9)}`; await run(sql`INSERT INTO products(src, status, at, upd) VALUES(${src}, 'draft', ${now()}, ${now()})`); id = (await first(sql`SELECT id FROM products WHERE src = ${src}`)).id; }
  const p = (await getProduct(int(id, 1, 1e12, 'Неверная вещь'))) ?? no('Эта вещь уже удалена'), has = (k) => x[k] !== undefined;
  const t = has('t') ? text(x.t, 120) : p.title; if (has('t') && !t && p.status !== 'draft') no('Название не может быть пустым');
  const raw = has('s') ? text(x.s, 40) : p.size, s = has('s') ? parseSize(raw)?.size ?? raw : p.size, me = has('me') ? text(x.me, 400) : p.meas;
  await run(sql`UPDATE products SET title = ${t}, descr = ${has('d') ? text(x.d, 1500) : p.descr}, size = ${s},
    price = ${has('p') ? int(x.p, 0, 99_999_999, 'Цена — это число') : p.price}, sale = ${has('sale') ? int(x.sale, -1, 90, 'Скидка от 1 до 90%') : p.sale}, cat_id = ${has('c') ? int(x.c, 0, 1e9, 'Неверная категория') : p.cat_id},
    meas = ${me}, meas_by = ${me !== p.meas ? 'hand' : p.meas_by}, upd = ${now()} WHERE id = ${id}`);
  return id;
}
export async function publishProduct(id, status) {
  const p = (await getProduct(id)) ?? no('Эта вещь уже удалена'); if (!['live', 'sold', 'draft'].includes(status)) no('Неверный статус');
  if (status === 'live') { if (!p.title) no('Сначала напиши название'); if (!(await getPhotos(id)).length) no('Сначала добавь фото'); }
  await setStatus(id, status);
}
export async function orderPhotos(id, ids) { for (let k = 0; k < ids.length; k++) await run(sql`UPDATE photos SET ord = ${k} WHERE id = ${ids[k]} AND product_id = ${id}`); }
export async function dropPhoto(id, photo) {
  const n = (await getPhotos(id)).length; if (n < 2 && (await getProduct(id))?.status === 'live') no('Это последнее фото. Сначала добавь другое');
  await run(sql`DELETE FROM photo_data WHERE photo_id IN (SELECT id FROM photos WHERE id = ${photo} AND product_id = ${id})`); await run(sql`DELETE FROM photos WHERE id = ${photo} AND product_id = ${id}`);
}

const FLAGS = ['snow', 'auto', 'comments', 'banner_on', 'music'];
export async function saveSetting(k, v) {
  if (FLAGS.includes(k)) return setSetting(k, v ? '1' : '0');
  if (k === 'banner') return setSetting(k, text(v, 120).replace(/\s+/g, ' '));
  if (k === 'sale') return setSetting(k, int(v, 0, 90, 'Скидка от 0 до 90%'));
  if (k === 'volume') return setSetting(k, int(v, 5, 100, 'Громкость от 5 до 100'));
  if (k === 'manager') return setSetting(k, parseManager(v) ?? no('Не похоже на юзернейм. Пример: @xx3uew'));
  return no('Неизвестная настройка');
}
