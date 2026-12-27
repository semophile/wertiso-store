// Админка в чате с ботом: наличие, правка полей, категории, новые вещи.
import { api, rt, sql } from './rt.js';
import { APP_URL } from './config.js';
import { all, first, run, now, money, esc } from './util.js';
import { listCats, getProduct, getPhotos, setStatus } from './catalog.js';
import { ingest, saveTelegramPhoto } from './ingest.js';
import { parseSize } from './parse.js';

const PAGE = 8;
const btn = (text, callback_data) => ({ text, callback_data });
const FIELDS = { price: 'цену в рублях, например 4500. Чтобы убрать цену — 0', size: 'размер, например M-L или 42. Чтобы убрать — минус', title: 'новое название', descr: 'новое описание. Чтобы убрать — минус' };
const STATUS = { live: 'в наличии', sold: 'продано', draft: 'черновик, в аппке не видно', hold: 'скрыто' };

const getSess = async (uid) => { const r = await first(sql`SELECT json FROM sess WHERE user_id = ${uid}`); return r ? JSON.parse(r.json) : null; };
const setSess = (uid, s) => (s ? run(sql`INSERT OR REPLACE INTO sess(user_id, json) VALUES(${uid}, ${JSON.stringify(s)})`) : run(sql`DELETE FROM sess WHERE user_id = ${uid}`));

/** Правит текущее сообщение, а если нельзя (фото ↔ текст) — заменяет его новым. */
async function show(chatId, msg, { text, kb, photo }) {
  const base = { chat_id: chatId, parse_mode: 'HTML', reply_markup: { inline_keyboard: kb } };
  if (msg) {
    try {
      if (photo && msg.photo) return await api.editMessageCaption({ ...base, message_id: msg.message_id, caption: text });
      if (!photo && !msg.photo) return await api.editMessageText({ ...base, message_id: msg.message_id, text, link_preview_options: { is_disabled: true } });
      await api.deleteMessage({ chat_id: chatId, message_id: msg.message_id });
    } catch (e) { if (/not modified/i.test(e.description ?? '')) return null; }
  }
  if (photo) { try { return await api.sendPhoto({ ...base, photo, caption: text }); } catch (e) { console.warn('photo', e.description ?? e.message); } }
  return api.sendMessage({ ...base, text, link_preview_options: { is_disabled: true } });
}

async function menuView() {
  const c = await first(sql`SELECT sum(status = 'live') AS live, sum(status = 'draft') AS draft, sum(status = 'sold') AS sold FROM products`);
  return {
    text: `<b>Админка wertiśo</b>\n\nВ наличии: ${c?.live ?? 0}\nЧерновики: ${c?.draft ?? 0}\nПродано: ${c?.sold ?? 0}\n\nЧтобы добавить вещь, пришли сюда фото с подписью. Посты из канала наличия подхватываются сами.`,
    kb: [
      [btn('Наличие', 'l:live:0:0'), btn('Черновики', 'l:draft:0:0')],
      [btn('Продано', 'l:sold:0:0'), btn('Категории', 'k')],
      [btn('Сверить с каналом', 'y')],
      [{ text: 'Открыть аппку', web_app: { url: `${APP_URL}?admin=1` } }],
    ],
  };
}

async function listView(status, cat, page) {
  const rows = await all(sql`SELECT id, title, price, size FROM products WHERE status = ${status} AND (${cat} = 0 OR cat_id = ${cat}) ORDER BY at DESC, id DESC LIMIT ${PAGE + 1} OFFSET ${page * PAGE}`);
  const nav = [];
  if (page > 0) nav.push(btn('‹ Новее', `l:${status}:${cat}:${page - 1}`));
  if (rows.length > PAGE) nav.push(btn('Старше ›', `l:${status}:${cat}:${page + 1}`));
  const head = { live: 'Наличие', draft: 'Черновики', sold: 'Продано' }[status] ?? 'Вещи';
  return {
    text: `<b>${head}</b>${rows.length ? `, страница ${page + 1}` : '\n\nТут пока пусто.'}`,
    kb: [...rows.slice(0, PAGE).map((p) => [btn(`${p.title.slice(0, 34) || 'без названия'} · ${money(p.price)}`, `p:${p.id}`)]), ...(nav.length ? [nav] : []), [btn('‹ Меню', 'a')]],
  };
}

export async function productView(id) {
  const p = await getProduct(id);
  if (!p) return { text: 'Эта вещь уже удалена.', kb: [[btn('‹ Меню', 'a')]] };
  const [photos, cat] = await Promise.all([getPhotos(id), first(sql`SELECT title FROM cats WHERE id = ${p.cat_id}`)]);
  const f = photos[0];
  const live = p.status === 'live';
  return {
    photo: f ? f.file_id || (f.b ? `${APP_URL}p/${f.b}.jpg` : null) : null,
    text: `<b>${esc(p.title) || 'Без названия'}</b>\n${money(p.price)}${p.size ? `, размер ${esc(p.size)}` : ''}\n${esc(cat?.title ?? 'Без категории')}, фото: ${photos.length}\n${STATUS[p.status] ?? p.status}${p.descr ? `\n\n${esc(p.descr.slice(0, 500))}` : ''}`,
    kb: [
      [live ? btn('✓ Продано', `s:${id}:sold`) : btn(p.status === 'draft' ? 'Опубликовать' : 'Вернуть в наличие', `s:${id}:live`)],
      [btn('Цена', `e:${id}:price`), btn('Размер', `e:${id}:size`), btn('Категория', `c:${id}`)],
      [btn('Название', `e:${id}:title`), btn('Описание', `e:${id}:descr`), btn('Фото', `f:${id}`)],
      [btn('Удалить', `d:${id}`), btn('‹ К списку', `l:${p.status === 'hold' ? 'draft' : p.status}:0:0`)],
    ],
  };
}

async function catsView() {
  const cats = await all(sql`SELECT c.id, c.title, (SELECT count(*) FROM products p WHERE p.cat_id = c.id AND p.status = 'live') AS n FROM cats c ORDER BY c.ord, c.id`);
  return { text: '<b>Категории</b>\n\nПорядок тут такой же, как в аппке. Пустые категории покупатели не видят.', kb: [...cats.map((c) => [btn(`${c.title} · ${c.n}`, `k:${c.id}`)]), [btn('Новая категория', 'kn')], [btn('‹ Меню', 'a')]] };
}
async function catView(id) {
  const c = await first(sql`SELECT * FROM cats WHERE id = ${id}`);
  if (!c) return catsView();
  return { text: `<b>${esc(c.title)}</b>`, kb: [[btn('Вещи', `l:live:${id}:0`), btn('Переименовать', `kr:${id}`)], [btn('Выше', `ku:${id}`), btn('Удалить', `kd:${id}`)], [btn('‹ Категории', 'k')]] };
}
async function raiseCat(id) {
  const cats = await listCats(); const i = cats.findIndex((c) => c.id === id);
  if (i > 0) [cats[i - 1], cats[i]] = [cats[i], cats[i - 1]];
  for (let k = 0; k < cats.length; k++) await run(sql`UPDATE cats SET ord = ${k} WHERE id = ${cats[k].id}`);
}

export async function onCallback(q) {
  const uid = q.from.id, chat = q.message?.chat?.id;
  if (!chat || q.message.chat.type !== 'private') return;
  const [op, a, b, c] = String(q.data ?? '').split(':'); const id = Number(a);
  let view = null, toast = '';
  const changed = ['s', 'fx', 'ku'].includes(op) || (['c', 'd', 'kd'].includes(op) && b !== undefined);
  if (op !== 'e' && op !== 'f') await setSess(uid, null);
  switch (op) {
    case 'a': view = await menuView(); break;
    case 'l': view = await listView(a, Number(b), Math.max(0, Number(c))); break;
    case 'p': view = await productView(id); break;
    case 's': {
      const p = await getProduct(id);
      if (b === 'live' && p && !(await getPhotos(id)).length) { toast = 'Сначала добавь фото'; break; }
      if (b === 'live' && p && !p.title) { toast = 'Сначала добавь название'; break; }
      if (['live', 'sold'].includes(b)) toast = (await setStatus(id, b)) ? (b === 'sold' ? 'Убрал из наличия' : 'Уже в аппке') : '';
      view = await productView(id); break;
    }
    case 'e': if (FIELDS[b] && (await getProduct(id))) {
      await setSess(uid, { a: 'field', id, f: b });
      await api.sendMessage({ chat_id: chat, text: `Пришли ${FIELDS[b]}.`, reply_markup: { inline_keyboard: [[btn('Отмена', `p:${id}`)]] } });
    } break;
    case 'f': if (await getProduct(id)) {
      await setSess(uid, { a: 'photo', id });
      await api.sendMessage({ chat_id: chat, text: 'Пришли одно или несколько фото, добавлю их к этой вещи.', reply_markup: { inline_keyboard: [[btn('Готово', `p:${id}`), btn('Убрать все старые фото', `fx:${id}`)]] } });
    } break;
    case 'fx': {
      await run(sql`DELETE FROM photo_data WHERE photo_id IN (SELECT id FROM photos WHERE product_id = ${id})`);
      await run(sql`DELETE FROM photos WHERE product_id = ${id}`);
      await setSess(uid, { a: 'photo', id }); toast = 'Старые фото убраны, пришли новые'; break;
    }
    case 'c': {
      if (b === undefined) { const cats = await listCats(); view = { text: 'Куда положить?', kb: [...cats.map((x) => [btn(x.title, `c:${id}:${x.id}`)]), [btn('‹ Назад', `p:${id}`)]] }; break; }
      await run(sql`UPDATE products SET cat_id = ${Number(b)}, upd = ${now()} WHERE id = ${id}`); view = await productView(id); toast = 'Готово'; break;
    }
    case 'd': {
      if (b !== 'y') { view = { text: 'Удалить вещь совсем? Если она просто продана, лучше нажать «Продано».', kb: [[btn('Удалить', `d:${id}:y`), btn('Не удалять', `p:${id}`)]] }; break; }
      await run(sql`UPDATE products SET status = 'gone', upd = ${now()} WHERE id = ${id}`);
      await run(sql`DELETE FROM photo_data WHERE photo_id IN (SELECT id FROM photos WHERE product_id = ${id})`);
      await run(sql`DELETE FROM photos WHERE product_id = ${id}`);
      view = await listView('live', 0, 0); toast = 'Удалено'; break;
    }
    case 'k': view = a ? await catView(id) : await catsView(); break;
    case 'kn': await setSess(uid, { a: 'newcat' }); view = { text: 'Пришли название новой категории.', kb: [[btn('Отмена', 'k')]] }; break;
    case 'kr': await setSess(uid, { a: 'cat', id }); view = { text: 'Пришли новое название.', kb: [[btn('Отмена', `k:${id}`)]] }; break;
    case 'ku': await raiseCat(id); view = await catsView(); toast = 'Поднял'; break;
    case 'kd': {
      if (b !== 'y') { view = { text: 'Удалить категорию? Вещи останутся, просто без категории.', kb: [[btn('Удалить', `kd:${id}:y`), btn('Не удалять', `k:${id}`)]] }; break; }
      await run(sql`UPDATE products SET cat_id = 0 WHERE cat_id = ${id}`); await run(sql`DELETE FROM cats WHERE id = ${id}`); view = await catsView(); toast = 'Удалил'; break;
    }
    case 'y': toast = (await rt.build()) ? 'Сверяю, это займёт пару минут' : 'Сверка идёт по расписанию, запустить её отсюда пока нельзя'; break;
  }
  await api.answerCallbackQuery({ callback_query_id: q.id, ...(toast ? { text: toast } : {}) }).catch(() => {});
  if (view) await show(chat, q.message, view);
  if (changed) await publish(chat);
}

/** После правки витрину нужно пересобрать. Без ключа GitHub она обновится по расписанию. */
async function publish(chat) {
  if (await rt.build()) return;
  const seen = await first(sql`SELECT json FROM sess WHERE user_id = ${-chat}`);
  if (seen && now() - Number(seen.json) < 3600) return;
  await run(sql`INSERT OR REPLACE INTO sess(user_id, json) VALUES(${-chat}, ${String(now())})`);
  await api.sendMessage({ chat_id: chat, text: 'Сохранил. В аппке изменения появятся со следующей сборкой по расписанию.' });
}

export const sendMenu = async (chat) => show(chat, null, await menuView());
export const sendProduct = async (chat, id) => show(chat, null, await productView(id));

const FIELD_SQL = {
  price: (id, v) => sql`UPDATE products SET price = ${v}, upd = ${now()} WHERE id = ${id}`,
  size: (id, v) => sql`UPDATE products SET size = ${v}, upd = ${now()} WHERE id = ${id}`,
  title: (id, v) => sql`UPDATE products SET title = ${v}, upd = ${now()} WHERE id = ${id}`,
  descr: (id, v) => sql`UPDATE products SET descr = ${v}, upd = ${now()} WHERE id = ${id}`,
};

/** Сообщение админа: ответ на вопрос бота, новое фото или новая вещь. */
export async function onAdminMessage(m) {
  const uid = m.from.id, chat = m.chat.id; const s = await getSess(uid);
  const say = (text, kb) => api.sendMessage({ chat_id: chat, text, ...(kb ? { reply_markup: { inline_keyboard: kb } } : {}) });
  if (m.photo?.length) {
    if (s?.a === 'photo' && !m.caption && !m.forward_origin) {
      await saveTelegramPhoto(s.id, m.message_id, m.photo); await publish(chat);
      return say('Фото добавлено.', [[btn('Готово', `p:${s.id}`)]]);
    }
    const r = await ingest(m, { channel: false });
    if (r.known) { await say('Эта вещь уже есть в аппке:'); return sendProduct(chat, r.id); }
    // В альбоме карточку показываем один раз — на части с подписью (или на единственной части)
    if (r.captioned || !m.media_group_id) return sendProduct(chat, r.id);
    return null;
  }
  const text = (m.text ?? '').trim();
  if (!text || !s || s.a === 'photo') return say('Пришли фото вещи с подписью: название, размер, описание, цена. Или открой админку.', [[btn('Админка', 'a')]]);
  if (s.a === 'field') {
    let v = text === '-' || text === '—' ? '' : text;
    if (s.f === 'price') { const d = text.replace(/[^\d]/g, ''); if (!d || d.length > 8) return say('Нужно число, например 4500.'); v = Number(d); }
    if (s.f === 'size') v = parseSize(v)?.size ?? v.slice(0, 40);
    if (s.f === 'title') { if (!v) return say('Название не может быть пустым.'); v = v.slice(0, 120); }
    if (s.f === 'descr') v = v.slice(0, 1500);
    await run(FIELD_SQL[s.f](s.id, v)); await setSess(uid, null);
    await sendProduct(chat, s.id); return publish(chat);
  }
  if (s.a === 'newcat') {
    const o = await first(sql`SELECT coalesce(max(ord), 0) + 1 AS o FROM cats`);
    await run(sql`INSERT INTO cats(k, title, ord) VALUES('', ${text.slice(0, 40)}, ${o.o})`);
  }
  if (s.a === 'cat') await run(sql`UPDATE cats SET title = ${text.slice(0, 40)} WHERE id = ${s.id}`);
  await setSess(uid, null);
  await show(chat, null, await catsView()); return publish(chat);
}
