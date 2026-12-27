// Фото: превью 640px WebP для сетки + исходный JPEG без перекодирования для карточки.
// Имена файлов содержат хэш содержимого, поэтому их можно кэшировать на год.
import fs from 'node:fs'; import { createHash } from 'node:crypto'; import sharp from 'sharp';
import { ITEMS, CATS } from '../data/seed.mjs';
const posts = Object.fromEntries(JSON.parse(fs.readFileSync('research/posts.json', 'utf8')).map((p) => [p.id, p]));
const OUT = 'public/p'; fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
let thumbs = 0, fulls = 0; const corners = [];
async function photo(file) {
  const buf = fs.readFileSync(file); const h = createHash('sha256').update(buf).digest('hex').slice(0, 10);
  const { width: w, height: hgt } = await sharp(buf).metadata();
  const t = await sharp(buf).resize({ width: Math.min(640, w) }).webp({ quality: 86, effort: 6, smartSubsample: true }).toBuffer();
  const lq = (await sharp(buf).resize(14).webp({ quality: 30 }).toBuffer()).toString('base64');
  fs.writeFileSync(`${OUT}/${h}.webp`, t); fs.writeFileSync(`${OUT}/${h}.jpg`, buf); thumbs += t.length; fulls += buf.length;
  const c = await sharp(buf).extract({ left: 4, top: 4, width: 12, height: 12 }).stats(); corners.push(c.channels.slice(0, 3).map((x) => Math.round(x.mean)));
  return { b: h, w, h: hgt, l: lq };
}
const list = [...ITEMS].reverse();
const items = await Promise.all(list.map(async (it, i) => {
  const post = posts[it.n]; const files = (it.f ?? post.files.map((_, k) => k + 1)).map((k) => 'research/' + post.files[k - 1]);
  const at = Math.floor(Date.parse(post.date) / 1000) + (it.m ? 20 - (it.m - it.n) : 0);
  return { id: i + 1, src: it.m ?? it.n, n: it.m ? 1 : files.length, c: it.c, t: it.t, s: it.s, p: it.p, d: it.d, at, raw: it.m ? '' : post.text, ph: await Promise.all(files.map(photo)) };
}));
fs.writeFileSync('data/seed_data.js', `// Сгенерировано scripts/build-assets.mjs из data/seed.mjs\nexport const CATS = ${JSON.stringify(CATS)};\nexport const ITEMS = ${JSON.stringify(items)};\n`);
// Снимок каталога: показывается, если сервер недоступен
const cid = Object.fromEntries(CATS.map(([k], i) => [k, i + 1]));
fs.writeFileSync('public/catalog.json', JSON.stringify({ cats: CATS.map(([, t], i) => ({ id: i + 1, t })), items: items.map((x) => ({ id: x.id, t: x.t, d: x.d, s: x.s, p: x.p, c: cid[x.c], at: x.at, m: x.src, ph: x.ph.map((q) => ({ ...q })) })).sort((a, b) => b.at - a.at || b.id - a.id) }));
const med = [0, 1, 2].map((k) => corners.map((c) => c[k]).sort((a, b) => a - b)[Math.floor(corners.length / 2)]);
console.log(`${items.length} вещей, превью ${(thumbs / 1024 / corners.length).toFixed(0)} КБ в среднем, оригиналы ${(fulls / 1024 / corners.length).toFixed(0)} КБ, фон фото rgb(${med})`);
