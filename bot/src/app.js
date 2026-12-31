// Админка внутри мини-аппки. Кто пишет, проверяем по подписи Telegram, список админов знает только сервер.
import { rt, sql } from './rt.js';
import { run, first, now, isJpeg } from './util.js';
import { isAdmin } from './config.js';
import { savePhoto } from './ingest.js';
import { dropTrack, moveTrack } from './music.js';
import { Refuse, addCat, adminState, dropCat, dropPhoto, dropProduct, moveCat, orderPhotos, publishProduct, saveProduct, saveSetting } from './edit.js';

const enc = new TextEncoder();
const hmac = async (key, msg) => new Uint8Array(await crypto.subtle.sign('HMAC', await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), enc.encode(msg)));
/** Подпись initData: https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app */
export async function whoIs(initData, botToken) {
  const q = new URLSearchParams(initData ?? ''), hash = q.get('hash') ?? ''; if (!/^[0-9a-f]{64}$/.test(hash) || !botToken) return 0; q.delete('hash');
  const sign = await hmac(await hmac(enc.encode('WebAppData'), botToken), [...q].map(([k, v]) => `${k}=${v}`).sort().join('\n'));
  let diff = 0; for (let i = 0; i < 32; i++) diff |= sign[i] ^ parseInt(hash.slice(i * 2, i * 2 + 2), 16);
  if (diff || now() - Number(q.get('auth_date')) > 2 * 86400) return 0;
  try { return Number(JSON.parse(q.get('user')).id) || 0; } catch { return 0; }
}

const OPS = {
  all: () => adminState(),
  save: async (b) => ({ id: await saveProduct(b.item ?? {}) }),
  status: (b) => publishProduct(b.id, b.status),
  drop: (b) => dropProduct(Number(b.id)),
  photoDrop: (b) => dropPhoto(Number(b.id), Number(b.photo)),
  photoOrder: (b) => orderPhotos(Number(b.id), (b.ids ?? []).map(Number).slice(0, 30)),
  catAdd: async (b) => ({ id: await addCat(b.title) }),
  catName: async (b) => { const t = String(b.title ?? '').trim().slice(0, 40); if (!t) throw new Refuse('Название не может быть пустым'); await run(sql`UPDATE cats SET title = ${t} WHERE id = ${Number(b.id)}`); },
  catMove: (b) => moveCat(Number(b.id), b.by < 0 ? -1 : 1),
  catDrop: (b) => dropCat(Number(b.id)),
  set: (b) => saveSetting(b.k, b.v),
  saleReset: () => run(sql`UPDATE products SET sale = 0 WHERE sale != 0`),
  trackDrop: (b) => dropTrack(Number(b.id)),
  trackMove: (b) => moveTrack(Number(b.id), b.by < 0 ? -1 : 1),
  build: async () => ({ started: await rt.build() }),
};

export async function appApi(req, path, botToken) {
  const uid = await whoIs(req.headers.get('x-init'), botToken); if (!uid) return [401, { error: 'Открой аппку через Telegram заново' }];
  if (path === '/app/me') return [200, { admin: isAdmin(uid) }];
  if (!isAdmin(uid)) return [403, { error: 'Нет доступа' }];
  try {
    if (path === '/app/upload') {
      const id = Number(new URL(req.url).searchParams.get('id')), bytes = new Uint8Array(await req.arrayBuffer());
      if (!isJpeg(bytes)) throw new Refuse('Не получилось прочитать фото'); if (bytes.length > 1_350_000) throw new Refuse('Фото слишком большое');
      if (!(await first(sql`SELECT id FROM products WHERE id = ${id} AND status != 'gone'`))) throw new Refuse('Эта вещь уже удалена');
      const n = await first(sql`SELECT count(*) AS c, coalesce(max(ord), 0) + 1 AS o FROM photos WHERE product_id = ${id}`); if (n.c >= 15) throw new Refuse('У вещи уже 15 фото, это максимум');
      const uniq = `a:${now()}:${Math.floor(Math.random() * 1e9)}`; await savePhoto(id, n.o, uniq, bytes);
      return [200, { photo: (await first(sql`SELECT id FROM photos WHERE product_id = ${id} AND uniq = ${uniq}`)).id }];
    }
    const b = await req.json().catch(() => ({}));
    if (path === '/app/photo') { const r = await first(sql`SELECT data FROM photo_data WHERE photo_id = ${Number(b.photo)}`); return r ? [200, r] : [404, { error: 'Нет фото' }]; }
    const op = path === '/app/do' && Object.hasOwn(OPS, b.op) ? OPS[b.op] : null; if (!op) return [404, { error: 'Неизвестная команда' }];
    return [200, (await op(b)) ?? { ok: true }];
  } catch (e) { if (e instanceof Refuse) return [400, { error: e.message }]; console.error(e.stack ?? e); return [500, { error: 'Сервер споткнулся, попробуй ещё раз' }]; }
}
