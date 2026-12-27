// Стартовые данные для D1: node scripts/seed-sql.mjs > seed.sql
import { ITEMS, CATS } from '../data/seed_data.js';
const s = (v) => `'${String(v ?? '').replace(/'/g, "''")}'`; const t = Math.floor(Date.now() / 1000);
CATS.forEach(([k, title], i) => console.log(`INSERT OR IGNORE INTO cats(id, k, title, ord) VALUES(${i + 1}, ${s(k)}, ${s(title)}, ${i});`));
const cat = Object.fromEntries(CATS.map(([k], i) => [k, i + 1]));
for (const x of ITEMS) {
  console.log(`INSERT OR IGNORE INTO products(id, src, src_msg, n, raw, title, descr, size, price, cat_id, status, at, upd) VALUES(${x.id}, ${s(`c:${x.src}`)}, ${x.src}, ${x.n}, ${s(x.raw)}, ${s(x.t)}, ${s(x.d)}, ${s(x.s)}, ${x.p ?? 0}, ${cat[x.c]}, 'live', ${x.at}, ${t});`);
  x.ph.forEach((f, i) => console.log(`INSERT OR IGNORE INTO photos(product_id, ord, uniq, b, w, h, lq) VALUES(${x.id}, ${i}, ${s(f.b)}, ${s(f.b)}, ${f.w}, ${f.h}, ${s(f.l)});`));
}
