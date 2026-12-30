// Сверка с публичной страницей канала наличия. Продавец удаляет пост, когда вещь продана,
// а Bot API об удалениях не сообщает, поэтому смотрим веб-версию t.me/s/<канал>.
import { rt, sql } from './rt.js';
import { STOCK_CHANNEL } from './config.js';
import { all, first, run, affected, now, money } from './util.js';
import { catByKey } from './catalog.js';
import { getSettings } from './settings.js';
import { parsePost, parseList, guessCat } from './parse.js';
import { savePhoto, reconcile } from './ingest.js';

const ENT = { quot: '"', amp: '&', lt: '<', gt: '>', nbsp: ' ' };
export const decode = (s) => s.replace(/<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, '')
  .replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (m, d, x, n) => (d ? String.fromCodePoint(+d) : x ? String.fromCodePoint(parseInt(x, 16)) : ENT[n] ?? m)).trim();

export function parsePage(html) {
  const out = [];
  for (const p of html.split('tgme_widget_message_wrap').slice(1)) {
    const id = Number(p.match(/data-post="[^"/]*\/(\d+)"/)?.[1]);
    if (!id) continue;
    const photos = [...p.matchAll(/tgme_widget_message_photo_wrap[^>]*?>/g)].map((m) => m[0])
      .map((t) => ({ url: t.match(/url\('([^']+)'\)/)?.[1], id: Number(t.match(/t\.me\/[^/"]+\/(\d+)/)?.[1]) || id })).filter((x) => x.url);
    out.push({
      id, photos, ids: [...new Set([id, ...photos.map((x) => x.id)])],
      text: decode(p.match(/tgme_widget_message_text[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? ''),
      at: Math.floor(Date.parse(p.match(/datetime="([^"]+)"/)?.[1] ?? '') / 1000) || 0,
    });
  }
  return out;
}

/** Читает канал от новых постов к старым до minId. null — страницу прочитать не удалось, выводы делать нельзя. */
export async function readChannel(minId, get = rt.fetch) {
  const posts = new Map(); let before = 0;
  for (let i = 0; i < 12; i++) {
    const res = await get(`https://t.me/s/${STOCK_CHANNEL}${before ? `?before=${before}` : ''}`);
    if (!res.ok) return null;
    const page = parsePage(await res.text());
    if (!page.length) return before ? posts : null;
    for (const p of page) posts.set(p.id, p);
    const min = Math.min(...page.map((p) => p.id));
    if (min <= minId || min <= 1 || min === before) return posts;
    before = min;
  }
  return null;
}

export async function download(url, get) {
  const res = await get(url);
  if (!res.ok) throw new Error(`Фото: HTTP ${res.status}`);
  const parts = []; let size = 0;
  for await (const c of res.body) { parts.push(c); size += c.length; }
  const out = new Uint8Array(size); let o = 0;
  for (const c of parts) { out.set(c, o); o += c.length; }
  return out;
}

export const norm = (s) => s.toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9]+/g, '');
const sameItem = (raw, p) => { const a = parsePost(raw); return raw && norm(a.title) === norm(p.title) && a.size === p.size; };

export async function syncStock({ get = rt.fetch, batch = 12 } = {}) {
  const tracked = await all(sql`SELECT id, src_msg, n, raw, title, price, status, miss FROM products WHERE src_msg > 0`);
  const live = tracked.filter((p) => p.status === 'live');
  const posts = await readChannel(live.length ? Math.min(...live.map((p) => p.src_msg)) : 1, get);
  if (!posts) return { ok: false };
  const alive = new Set([...posts.values()].flatMap((p) => p.ids));
  const covers = (p, id) => id >= p.src_msg && id < p.src_msg + p.n;
  const isAlive = (p) => { for (let i = 0; i < p.n; i++) if (alive.has(p.src_msg + i)) return true; return false; };
  const stat = { ok: true, posts: posts.size, added: [], sold: [], changed: 0, moved: 0, more: false };

  // Правки текста в существующих постах
  for (const p of live) {
    const post = posts.get(p.src_msg);
    if (!post?.text || post.text === p.raw) continue;
    const r = await reconcile(p, post.text);
    if (r === 'sold') { stat.sold.push(p); p.status = 'sold'; } else if (r) stat.changed++;
  }

  // Новые посты. Перевыложенную вещь (тот же заголовок и размер) привязываем к старому товару, чтобы не терять лайки.
  const { auto } = await getSettings();
  const lost = tracked.filter((p) => ['live', 'sold'].includes(p.status) && !isAlive(p));
  const fresh = [...posts.values()].filter((p) => p.photos.length && p.text && now() - p.at > 180 && !tracked.some((t) => p.ids.some((id) => covers(t, id)))).sort((a, b) => a.id - b.id);
  for (const post of fresh) {
    const single = parsePost(post.text);
    const list = parseList(post.text, post.photos.length);
    if (single.sold || (!list && !single.price && !single.size)) continue;
    const old = !list && lost.find((p) => sameItem(p.raw, single));
    if (old) {
      await run(sql`UPDATE products SET src_msg = ${post.id}, n = ${post.photos.length}, raw = ${post.text}, status = 'live', miss = 0, at = ${post.at}, price = ${single.price || old.price}, upd = ${now()} WHERE id = ${old.id}`);
      lost.splice(lost.indexOf(old), 1); old.src_msg = post.id; old.n = post.photos.length; old.status = 'live'; stat.moved++; continue;
    }
    if (!auto) continue; // автодобавление выключено: пост подхватится, когда его включат обратно
    if (stat.added.length >= batch) { stat.more = true; break; }
    const units = list ? list.map((u, i) => ({ ...u, src: post.photos[i].id, n: 1, photos: [post.photos[i]], raw: '' })) : [{ ...single, src: post.id, n: post.photos.length, photos: post.photos, raw: post.text }];
    for (const u of units) {
      const cat = await catByKey(guessCat(u.title, u.descr) || (list ? guessCat(post.text) : ''));
      // Пока фото не скачаны, товар скрыт: половинчатая карточка в аппке не появится
      const ins = await run(sql`INSERT OR IGNORE INTO products(src, src_msg, n, raw, title, descr, size, price, cat_id, status, at, upd)
        VALUES(${`c:${u.src}`}, ${u.src}, ${u.n}, ${u.raw}, ${u.title}, ${u.descr}, ${u.size}, ${u.price}, ${cat}, 'hold', ${post.at}, ${now()})`);
      if (!affected(ins)) continue;
      const row = await first(sql`SELECT id FROM products WHERE src = ${`c:${u.src}`}`);
      try {
        for (const ph of u.photos) await savePhoto(row.id, ph.id, `s:${ph.id}`, await download(ph.url, get));
        await run(sql`UPDATE products SET status = 'live' WHERE id = ${row.id}`);
        stat.added.push({ id: row.id, title: u.title, price: u.price, cat });
      } catch (e) {
        console.error(e);
        await run(sql`DELETE FROM photo_data WHERE photo_id IN (SELECT id FROM photos WHERE product_id = ${row.id})`);
        await run(sql`DELETE FROM photos WHERE product_id = ${row.id}`);
        await run(sql`DELETE FROM products WHERE id = ${row.id}`);
      }
    }
  }

  // Пропавшие посты: продано, если пост не найден две сверки подряд
  const gone = lost.filter((p) => p.status === 'live');
  if (gone.length > Math.max(8, live.length * 0.4)) return { ...stat, suspicious: gone.length };
  for (const p of live) if (p.miss && isAlive(p)) await run(sql`UPDATE products SET miss = 0 WHERE id = ${p.id}`);
  for (const p of gone) {
    if (p.miss >= 1) { await run(sql`UPDATE products SET status = 'sold', miss = 0, upd = ${now()} WHERE id = ${p.id}`); stat.sold.push(p); }
    else await run(sql`UPDATE products SET miss = miss + 1 WHERE id = ${p.id}`);
  }
  if (stat.added.length || stat.sold.length) {
    const rows = [...stat.added.map((p) => `＋ ${p.title}, ${money(p.price)}${p.cat ? '' : ' (без категории, выбери в /admin)'}`), ...stat.sold.map((p) => `✓ продано: ${p.title}`)];
    await rt.notify(`Сверил с каналом, в аппке через минуту:\n${rows.slice(0, 25).join('\n')}`);
  }
  return stat;
}
