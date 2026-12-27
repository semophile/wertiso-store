// Превращает сообщения с фото (из канала или от админа) в товары.
import { rt, sql } from './rt.js';
import { first, run, affected, now, toBase64, isJpeg, jpegSize } from './util.js';
import { STOCK_CHANNEL_ID } from './config.js';
import { catByKey } from './catalog.js';
import { parsePost, guessCat } from './parse.js';

export const bySource = (msgId) => first(sql`SELECT * FROM products WHERE src_msg > 0 AND src_msg <= ${msgId} AND src_msg + n > ${msgId} ORDER BY id LIMIT 1`);

export async function savePhoto(productId, ord, uniq, bytes, { fileId = '' } = {}) {
  if (!isJpeg(bytes)) throw new Error('Ожидался JPEG');
  const { w, h } = jpegSize(bytes);
  const r = await run(sql`INSERT OR IGNORE INTO photos(product_id, ord, uniq, w, h, file_id) VALUES(${productId}, ${ord}, ${uniq}, ${w}, ${h}, ${fileId})`);
  if (!affected(r)) return false;
  const row = await first(sql`SELECT id FROM photos WHERE product_id = ${productId} AND uniq = ${uniq}`);
  await run(sql`INSERT OR REPLACE INTO photo_data(photo_id, data) VALUES(${row.id}, ${toBase64(bytes)})`);
  return true;
}

export async function saveTelegramPhoto(productId, ord, sizes) {
  const big = [...sizes].sort((a, b) => a.width - b.width).at(-1);
  return savePhoto(productId, ord, big.file_unique_id ?? big.file_id, await rt.file(big.file_id), { fileId: big.file_id });
}

/**
 * Одно сообщение с фото. Части альбома приходят отдельными апдейтами в любом порядке,
 * поэтому товар создаётся первой частью, а поля заполняет та, где есть подпись.
 */
export async function ingest(m, { channel }) {
  const origin = m.forward_origin;
  const msgId = channel ? m.message_id : origin?.type === 'channel' && origin.chat?.id === STOCK_CHANNEL_ID ? origin.message_id : 0;
  if (msgId) { const known = await bySource(msgId); if (known && !known.src.startsWith('g:')) return { id: known.id, known: true }; }
  const src = m.media_group_id ? `g:${m.media_group_id}` : channel ? `c:${m.message_id}` : `m:${m.chat.id}:${m.message_id}`;
  const p = parsePost(m.caption);
  const isItem = !!m.caption && !p.sold && (!channel || p.price > 0 || !!p.size);
  const status = !channel ? 'draft' : isItem ? 'live' : 'hold';
  const cat = m.caption ? await catByKey(guessCat(p.title, p.descr)) : 0;
  const ins = await run(sql`INSERT OR IGNORE INTO products(src, src_msg, n, raw, title, descr, size, price, cat_id, status, at, upd)
    VALUES(${src}, ${msgId}, 1, ${m.caption ?? ''}, ${p.title}, ${p.descr}, ${p.size}, ${p.price}, ${cat}, ${status}, ${m.date ?? now()}, ${now()})`);
  const created = affected(ins) > 0;
  const row = await first(sql`SELECT * FROM products WHERE src = ${src}`);
  if (!created) {
    if (msgId) await run(sql`UPDATE products SET src_msg = CASE WHEN src_msg = 0 THEN ${msgId} ELSE min(src_msg, ${msgId}) END, n = n + 1 WHERE id = ${row.id}`);
    if (m.caption && !row.raw) {
      await run(sql`UPDATE products SET raw = ${m.caption}, title = ${p.title}, descr = ${p.descr}, size = ${p.size}, price = ${p.price}, cat_id = ${cat},
        status = CASE WHEN status = 'hold' THEN ${status} ELSE status END, upd = ${now()} WHERE id = ${row.id}`);
    }
  }
  await saveTelegramPhoto(row.id, m.message_id, m.photo);
  return { id: row.id, created, captioned: !!m.caption, status };
}

/** Правка поста в канале: обновляем только то, что продавец реально поменял, ручные правки не трогаем. */
export async function reconcile(product, text) {
  if (!text || text === product.raw) return null;
  const a = parsePost(product.raw), b = parsePost(text);
  await run(sql`UPDATE products SET raw = ${text} WHERE id = ${product.id}`);
  if (b.sold) { await run(sql`UPDATE products SET status = 'sold', upd = ${now()} WHERE id = ${product.id} AND status = 'live'`); return 'sold'; }
  if (!product.raw) return null;
  let changed = null;
  if (b.price && b.price !== a.price) { await run(sql`UPDATE products SET price = ${b.price}, upd = ${now()} WHERE id = ${product.id}`); changed = 'price'; }
  if (b.size && b.size !== a.size) { await run(sql`UPDATE products SET size = ${b.size}, upd = ${now()} WHERE id = ${product.id}`); changed = 'size'; }
  return changed;
}
