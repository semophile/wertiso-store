// Сборка каталога: сверка с каналом → база (через воркер) → public/catalog.json и фото.
// SKIP: если витрина уже такая же, публиковать заново не нужно.
import fs from 'node:fs'; import { createHash } from 'node:crypto'; import sharp from 'sharp';
import { rt, sql } from '../bot/src/rt.js';
import { APP_URL } from '../bot/src/config.js'; import { exportCatalog } from '../bot/src/catalog.js'; import { syncStock } from '../bot/src/sync.js';

const { WORKER_URL, SYNC_SECRET, GITHUB_OUTPUT, GITHUB_EVENT_NAME } = process.env;
if (!WORKER_URL || !SYNC_SECRET) throw new Error('Нужны WORKER_URL и SYNC_SECRET');
async function call(path, body, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(WORKER_URL + path, { method: 'POST', headers: { 'x-key': SYNC_SECRET, 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error(`${path}: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`); return await r.json();
    } catch (e) { if (i >= tries) throw e; await new Promise((ok) => setTimeout(ok, 1500 * i)); }
  }
}
const q = ({ text, params }) => ({ text, params });
// Запись не повторяем: неизвестно, дошла ли она с первого раза
rt.db = { all: async (x) => (await call('/sql', { mode: 'all', q: q(x) })).rows, get: async (x) => (await call('/sql', { mode: 'get', q: q(x) })).row, run: (x) => call('/sql', { mode: 'run', q: q(x) }, 1) };
rt.notify = (text) => call('/notify', { text }, 1).catch((e) => console.warn(e.message));
rt.fetch = (u, o) => fetch(u, { ...o, signal: AbortSignal.timeout(20000) });

const s = await syncStock(); console.log('сверка:', JSON.stringify(s));
if (!s.ok) console.log('::warning::Канал не прочитался, собираю из базы как есть');

const OUT = 'public/p', MEDIA = '.media'; fs.mkdirSync(MEDIA, { recursive: true }); fs.mkdirSync(OUT, { recursive: true });
const have = Object.fromEntries(fs.readdirSync(MEDIA).filter((f) => f.endsWith('.json')).map((f) => [f.slice(0, -5), JSON.parse(fs.readFileSync(`${MEDIA}/${f}`, 'utf8'))]));
const cat = await exportCatalog();
for (const it of cat.items) for (let k = 0; k < it.ph.length; k++) {
  const { i, ...p } = it.ph[k]; if (p.b) { it.ph[k] = p; continue; }
  // Фото из базы: исходный файл байт в байт плюс превью для сетки
  if (!have[i]) {
    const row = await rt.db.get(sql`SELECT data FROM photo_data WHERE photo_id = ${i}`); if (!row) { it.ph[k] = null; continue; }
    const buf = Buffer.from(row.data, 'base64'), b = createHash('sha256').update(buf).digest('hex').slice(0, 10), { width: w, height: h } = await sharp(buf).metadata();
    fs.writeFileSync(`${MEDIA}/${b}.jpg`, buf);
    await sharp(buf).resize({ width: Math.min(640, w) }).webp({ quality: 86, effort: 6, smartSubsample: true }).toFile(`${MEDIA}/${b}.webp`);
    have[i] = { b, w, h, l: (await sharp(buf).resize(14).webp({ quality: 30 }).toBuffer()).toString('base64') }; fs.writeFileSync(`${MEDIA}/${i}.json`, JSON.stringify(have[i]));
  }
  for (const e of ['jpg', 'webp']) fs.copyFileSync(`${MEDIA}/${have[i].b}.${e}`, `${OUT}/${have[i].b}.${e}`);
  it.ph[k] = have[i];
}
for (const it of cat.items) it.ph = it.ph.filter(Boolean);
cat.items = cat.items.filter((it) => it.ph.length);
if (!cat.items.some((i) => !i.x) && s.ok === false) throw new Error('Пустой каталог при недоступном канале: оставляю прошлую версию');
for (const it of cat.items) for (const p of it.ph) if (!fs.existsSync(`${OUT}/${p.b}.webp`)) throw new Error(`Нет файла фото ${p.b}`);
const text = JSON.stringify(cat); fs.writeFileSync('public/catalog.json', text);
const now = GITHUB_EVENT_NAME === 'push' ? '' : await fetch(`${APP_URL}catalog.json?t=${Date.now()}`).then((r) => (r.ok ? r.text() : '')).catch(() => '');
const changed = now !== text; console.log(`вещей: ${cat.items.filter((i) => !i.x).length}, продано в списке: ${cat.items.filter((i) => i.x).length}, публикую: ${changed}`);
if (GITHUB_OUTPUT) fs.appendFileSync(GITHUB_OUTPUT, `changed=${changed}\n`);
