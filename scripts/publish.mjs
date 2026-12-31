// Сборка каталога: сверка с каналом → база (через воркер) → public/catalog.json и фото.
// SKIP: если витрина уже такая же, публиковать заново не нужно.
import fs from 'node:fs'; import { createHash } from 'node:crypto'; import sharp from 'sharp';
import { rt, sql } from '../bot/src/rt.js';
import { APP_URL } from '../bot/src/config.js'; import { exportCatalog } from '../bot/src/catalog.js'; import { syncStock } from '../bot/src/sync.js'; import { getSettings } from '../bot/src/settings.js'; import { listTracks } from '../bot/src/music.js'; import { execFileSync } from 'node:child_process'; import { readComments } from '../bot/src/comments.js';

const { WORKER_URL, SYNC_SECRET, GITHUB_OUTPUT, GITHUB_EVENT_NAME } = process.env;
if (!WORKER_URL || !SYNC_SECRET) throw new Error('Нужны WORKER_URL и SYNC_SECRET');
async function call(path, body, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(WORKER_URL + path, { method: 'POST', headers: { 'x-key': SYNC_SECRET, 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(path === '/ai' ? 60000 : 20000) });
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

// Замеры и фото из комментариев. Сбой здесь не должен мешать выпуску каталога
rt.ai = async (model, input) => (await call('/ai', { model, input }, 2)).out;
const dhash = async (u) => { const d = await sharp(u).greyscale().resize(9, 8, { fit: 'fill' }).raw().toBuffer(); let s = ''; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) s += d[y * 9 + x] > d[y * 9 + x + 1] ? 1 : 0; return s; };
const load = async (f) => { if (f.b) return fs.existsSync(`public/p/${f.b}.jpg`) ? fs.readFileSync(`public/p/${f.b}.jpg`) : null; const r = await rt.db.get(sql`SELECT data FROM photo_data WHERE photo_id = ${f.id}`); return r ? Buffer.from(r.data, 'base64') : null; };
await readComments({ load, hash: dhash, far: (a, b) => [...a].filter((c, i) => c !== b[i]).length }).then((r) => console.log('комментарии:', JSON.stringify(r)), (e) => console.log(`::warning::Комментарии не разобраны: ${e.message}`));

const OUT = 'public/p', MEDIA = '.media'; fs.mkdirSync(MEDIA, { recursive: true }); fs.mkdirSync(OUT, { recursive: true });
const have = Object.fromEntries(fs.readdirSync(MEDIA).filter((f) => f.endsWith('.json')).map((f) => [f.slice(0, -5), JSON.parse(fs.readFileSync(`${MEDIA}/${f}`, 'utf8'))]));
const cat = await exportCatalog();
for (const it of cat.items) for (let k = 0; k < it.ph.length; k++) {
  const { i, n: nm, ...p } = it.ph[k]; if (p.b) { it.ph[k] = p; continue; }
  // Фото из базы: исходный файл байт в байт плюс превью для сетки
  if (!have[i]) {
    const row = await rt.db.get(sql`SELECT data FROM photo_data WHERE photo_id = ${i}`); if (!row) { it.ph[k] = null; continue; }
    const buf = Buffer.from(row.data, 'base64'), b = createHash('sha256').update(buf).digest('hex').slice(0, 10), { width: w, height: h } = await sharp(buf).metadata();
    fs.writeFileSync(`${MEDIA}/${b}.jpg`, buf);
    await sharp(buf).resize({ width: Math.min(640, w) }).webp({ quality: 86, effort: 6, smartSubsample: true }).toFile(`${MEDIA}/${b}.webp`);
    have[i] = { b, w, h, l: (await sharp(buf).resize(14).webp({ quality: 30 }).toBuffer()).toString('base64') }; fs.writeFileSync(`${MEDIA}/${i}.json`, JSON.stringify(have[i]));
  }
  for (const e of ['jpg', 'webp']) fs.copyFileSync(`${MEDIA}/${have[i].b}.${e}`, `${OUT}/${have[i].b}.${e}`);
  if (nm !== have[i].b) await rt.db.run(sql`UPDATE photos SET nm = ${have[i].b} WHERE id = ${i}`); // админке в аппке нужно имя файла
  it.ph[k] = have[i];
}
for (const it of cat.items) it.ph = it.ph.filter(Boolean);
cat.items = cat.items.filter((it) => it.ph.length);
if (!cat.items.some((i) => !i.x) && s.ok === false) throw new Error('Пустой каталог при недоступном канале: оставляю прошлую версию');
for (const it of cat.items) for (const p of it.ph) if (!fs.existsSync(`${OUT}/${p.b}.webp`)) throw new Error(`Нет файла фото ${p.b}`);
// Музыка: берём у Telegram, выравниваем громкость и сжимаем в AAC, чтобы играло и через слабый VPN
const { music, volume } = await getSettings(), list = [];
if (music) for (const t of await listTracks()) {
  if (t.bad) continue; const ready = `${MEDIA}/m-${t.id}.m4a`;
  try {
    if (!fs.existsSync(ready)) {
      const r = await fetch(WORKER_URL + '/file', { method: 'POST', headers: { 'x-key': SYNC_SECRET, 'content-type': 'application/json' }, body: JSON.stringify({ file_id: t.file_id }), signal: AbortSignal.timeout(60000) }); if (!r.ok) throw Object.assign(new Error(`файл не скачался, HTTP ${r.status}`), { soft: true });
      const src = `${MEDIA}/src-${t.id}`; fs.writeFileSync(src, Buffer.from(await r.arrayBuffer()));
      try { execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', src, '-map', '0:a:0', '-vn', '-map_metadata', '-1', '-af', 'loudnorm=I=-17:TP=-1.5:LRA=11', '-ar', '44100', '-ac', '2', '-c:a', 'aac', '-b:a', '112k', '-movflags', '+faststart', '-f', 'mp4', ready + '.tmp'], { stdio: ['ignore', 'inherit', 'inherit'], timeout: 120000 }); fs.renameSync(ready + '.tmp', ready); } finally { fs.rmSync(src, { force: true }); }
    }
    const b = createHash('sha256').update(fs.readFileSync(ready)).digest('hex').slice(0, 10); fs.mkdirSync('public/m', { recursive: true }); fs.copyFileSync(ready, `public/m/${b}.m4a`);
    if (t.nm !== b) await rt.db.run(sql`UPDATE tracks SET nm = ${b} WHERE id = ${t.id}`); list.push({ f: b, t: t.title, ...(t.artist ? { a: t.artist } : {}), d: t.dur });
  } catch (e) { console.log(`::warning::Трек ${t.id}: ${e.message.slice(0, 200)}`); if (!e.soft) { await rt.db.run(sql`UPDATE tracks SET bad = 'Не получилось прочитать файл' WHERE id = ${t.id}`); await rt.notify(`Трек «${t.title}» не получилось прочитать. Попробуй переслать другой файл.`); } }
}
if (list.length) cat.set.music = { vol: volume, list };
console.log('треков:', list.length);
const text = JSON.stringify(cat); fs.writeFileSync('public/catalog.json', text);
const now = GITHUB_EVENT_NAME === 'push' ? '' : await fetch(`${APP_URL}catalog.json?t=${Date.now()}`).then((r) => (r.ok ? r.text() : '')).catch(() => '');
const changed = now !== text; console.log(`вещей: ${cat.items.filter((i) => !i.x).length}, продано в списке: ${cat.items.filter((i) => i.x).length}, публикую: ${changed}`);
if (GITHUB_OUTPUT) fs.appendFileSync(GITHUB_OUTPUT, `changed=${changed}\n`);
