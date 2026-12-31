// Админка в чате с ботом: наличие, правка полей, категории, новые вещи.
import { api, rt, sql } from './rt.js';
import { APP_URL } from './config.js';
import { all, first, run, affected, now, money, esc } from './util.js';
import { listCats, catByKey, getProduct, getPhotos, setStatus } from './catalog.js';
import { addCat, dropCat, dropProduct, moveCat } from './edit.js';
import { addTrack, audioOf, dropTrack, listTracks, trackName } from './music.js';
import { ingest, saveTelegramPhoto } from './ingest.js';
import { parsePost, parseSize, guessCat } from './parse.js';
import { getSettings, setSetting, parseManager, parsePercent, saleOf, cut } from './settings.js';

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
  const c = await first(sql`SELECT sum(status = 'live') AS live, sum(status = 'draft') AS draft, sum(status = 'sold') AS sold FROM products`), set = await getSettings();
  return {
    text: `<b>Админка wertiśo</b>\n\nВ наличии: ${c?.live ?? 0}\nЧерновики: ${c?.draft ?? 0}\nПродано: ${c?.sold ?? 0}\n\n${set.auto ? 'Новые посты канала наличия добавляются сами.' : 'Автодобавление из канала выключено.'}${set.sale ? `\nСейчас скидка ${set.sale}% на всё.` : ''}`,
    kb: [
      [{ text: 'Открыть админку в аппке', web_app: { url: `${APP_URL}?admin=1` } }],
      [btn('＋ Добавить вещь', 'n')],
      [btn('Наличие', 'l:live:0:0'), btn('Черновики', 'l:draft:0:0')],
      [btn('Продано', 'l:sold:0:0'), btn('Категории', 'k')],
      [btn('Скидки', 'sl'), btn('Настройки', 'st')],
      [btn('Музыка', 'mu')],
    ],
  };
}

async function listView(status, cat, page) {
  const own = status === 'sale', { sale } = await getSettings(); // sale — вещи с личной скидкой
  const rows = await all(sql`SELECT id, title, price, size, sale FROM products WHERE status = ${own ? 'live' : status} AND (${own ? 0 : 1} = 1 OR sale != 0) AND (${cat} = 0 OR cat_id = ${cat}) ORDER BY at DESC, id DESC LIMIT ${PAGE + 1} OFFSET ${page * PAGE}`);
  const nav = [];
  if (page > 0) nav.push(btn('‹ Новее', `l:${status}:${cat}:${page - 1}`));
  if (rows.length > PAGE) nav.push(btn('Старше ›', `l:${status}:${cat}:${page + 1}`));
  const head = { live: 'Наличие', draft: 'Черновики', sold: 'Продано', sale: 'Личные скидки' }[status] ?? 'Вещи';
  return {
    text: `<b>${head}</b>${rows.length ? `, страница ${page + 1}` : '\n\nТут пока пусто.'}`,
    kb: [...rows.slice(0, PAGE).map((p) => [btn(`${p.title.slice(0, 34) || 'без названия'} · ${money(cut(p.price, saleOf(p, sale)))}${p.sale > 0 ? ` (−${p.sale}%)` : p.sale < 0 ? ' (без скидки)' : ''}`, `p:${p.id}`)]), ...(nav.length ? [nav] : []), [btn('‹ Меню', 'a')]],
  };
}

export async function productView(id) {
  const p = await getProduct(id);
  if (!p) return { text: 'Эта вещь уже удалена.', kb: [[btn('‹ Меню', 'a')]] };
  const [photos, cat, set] = await Promise.all([getPhotos(id), first(sql`SELECT title FROM cats WHERE id = ${p.cat_id}`), getSettings()]);
  const pct = saleOf(p, set.sale), price = pct && p.price ? `${money(cut(p.price, pct))} вместо ${money(p.price)}, скидка ${pct}%${p.sale > 0 ? '' : ' (общая)'}` : `${money(p.price)}${p.sale < 0 && set.sale ? ', без общей скидки' : ''}`;
  const f = photos[0];
  const live = p.status === 'live';
  return {
    photo: f ? f.file_id || (f.b ? `${APP_URL}p/${f.b}.jpg` : null) : null,
    text: `<b>${esc(p.title) || 'Без названия'}</b>\n${price}${p.size ? `\nРазмер ${esc(p.size)}` : ''}\n${esc(cat?.title ?? 'Без категории')}, фото: ${photos.length}\n${STATUS[p.status] ?? p.status}${p.descr ? `\n\n${esc(p.descr.slice(0, 500))}` : ''}`,
    kb: [
      [live ? btn('✓ Продано', `s:${id}:sold`) : btn(p.status === 'draft' ? 'Опубликовать' : 'Вернуть в наличие', `s:${id}:live`)],
      [btn('Цена', `e:${id}:price`), btn(p.sale > 0 ? `Скидка ${p.sale}%` : 'Скидка', `v:${id}`), btn('Размер', `e:${id}:size`)],
      [btn('Название', `e:${id}:title`), btn('Описание', `e:${id}:descr`)],
      [btn('Категория', `c:${id}`), btn('Фото', `f:${id}`)],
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
  return { text: `<b>${esc(c.title)}</b>`, kb: [[btn('Вещи', `l:live:${id}:0`), btn('Переименовать', `kr:${id}`)], [btn('Выше', `ku:${id}`), btn('Ниже', `kw:${id}`)], [btn('Удалить', `kd:${id}`)], [btn('‹ Категории', 'k')]] };
}
async function settingsView() {
  const s = await getSettings();
  return {
    text: `<b>Настройки</b>\n\nСнег в аппке: ${s.snow ? 'идёт' : 'выключен'}\nАвтодобавление из канала: ${s.auto ? 'включено' : 'выключено'}\nМенеджер: @${esc(s.manager)}\n\n${s.auto ? 'Новый пост в канале наличия сам становится вещью.' : 'Новые посты канала не добавляются, вещи заводишь вручную. Включишь обратно — пропущенные посты добавятся.'} Удалённый пост в любом случае уходит в «продано».`,
    kb: [
      [btn(s.snow ? '❄️ Выключить снег' : '❄️ Включить снег', `st:snow:${s.snow ? 0 : 1}`)],
      [btn(s.auto ? 'Выключить автодобавление' : 'Включить автодобавление', `st:auto:${s.auto ? 0 : 1}`)],
      [btn('Сменить менеджера', 'st:manager')],
      [btn('Сверить с каналом сейчас', 'y')],
      [btn('‹ Меню', 'a')],
    ],
  };
}

async function musicView() {
  const [s, l] = await Promise.all([getSettings(), listTracks()]);
  return {
    text: `<b>Музыка в аппке</b>\n\n${s.music ? 'Включена' : 'Выключена'}, громкость ${s.volume}%\nТреков: ${l.length}\n\nЧтобы добавить трек, просто перешли его сюда. Начинает играть с первого касания экрана, покупатель может выключить. Нажми на трек, чтобы убрать.`,
    kb: [...l.map((t) => [btn(`${t.bad ? '⚠️ ' : t.nm ? '' : '⏳ '}${trackName(t).slice(0, 44)}`, `mu:t:${t.id}`)]),
      [20, 35, 50, 75].map((v) => btn(`${s.volume === v ? '✓ ' : ''}${v}%`, `mu:v:${v}`)), [btn(s.music ? 'Выключить музыку' : 'Включить музыку', `mu:on:${s.music ? 0 : 1}`)], [btn('‹ Меню', 'a')]],
  };
}

const PCT = [[10, 15, 20], [25, 30, 50]];
async function saleView() {
  const s = await getSettings(), n = Number((await first(sql`SELECT count(*) AS c FROM products WHERE status = 'live' AND sale != 0`)).c);
  return {
    text: `<b>Скидки</b>\n\nНа все вещи: ${s.sale ? `${s.sale}%` : 'нет'}\nВещей с личной настройкой: ${n}\n\nЛичная скидка важнее общей, её ставят в карточке вещи. У вещей без цены скидка не показывается.`,
    kb: [
      ...PCT.map((r) => r.map((x) => btn(`${s.sale === x ? '✓ ' : ''}${x}%`, `sl:${x}`))),
      [btn('Свой процент', 'sl:own'), ...(s.sale ? [btn('Убрать общую', 'sl:0')] : [])],
      ...(n ? [[btn('Вещи с личной скидкой', 'l:sale:0:0')], [btn('Сбросить личные скидки', 'sl:reset')]] : []),
      [btn('‹ Меню', 'a')],
    ],
  };
}
async function itemSaleView(id) {
  const p = await getProduct(id), s = await getSettings(); if (!p) return productView(id);
  const now = p.sale > 0 ? `${p.sale}%` : p.sale < 0 ? 'без скидки' : s.sale ? `как у всех, ${s.sale}%` : 'нет';
  return {
    text: `<b>${esc(p.title)}</b>\n\nСкидка: ${now}${p.price ? `\nЦена в аппке: ${money(cut(p.price, saleOf(p, s.sale)))}` : '\nУ вещи нет цены, поэтому скидка не покажется.'}`,
    kb: [
      ...PCT.map((r) => r.map((x) => btn(`${p.sale === x ? '✓ ' : ''}${x}%`, `v:${id}:${x}`))),
      [btn('Свой процент', `v:${id}:own`), btn(`${p.sale === 0 ? '✓ ' : ''}Как у всех`, `v:${id}:0`)],
      [btn(`${p.sale < 0 ? '✓ ' : ''}Без скидки`, `v:${id}:-1`)],
      [btn('‹ Назад', `p:${id}`)],
    ],
  };
}

// Добавление вещи по шагам
const STEPS = ['photo', 'title', 'size', 'price', 'descr', 'cat'];
const ASK = {
  photo: 'Пришли фото вещи: одно или сразу несколько. Если в подписи к фото уже есть название, размер и цена, я разберу её сам.',
  title: 'Как называется вещь?', size: 'Какой размер? Например M-L или 42.', price: 'Какая цена в рублях? Например 4500.', descr: 'Опиши вещь: состояние, посадка, детали.', cat: 'В какую категорию положить?',
};
const SKIP = { size: 'Без размера', price: 'Цена по запросу', descr: 'Без описания' };
async function askStep(uid, chat, id, step) {
  await setSess(uid, { a: 'new', id, step });
  const kb = [];
  if (step === 'cat') {
    const p = await getProduct(id), hint = await catByKey(guessCat(p?.title ?? '', p?.descr ?? '')), cats = await listCats();
    cats.sort((x, y) => Number(y.id === hint) - Number(x.id === hint));
    for (let i = 0; i < cats.length; i += 2) kb.push(cats.slice(i, i + 2).map((x) => btn(x.title, `n:${id}:c:${x.id}`)));
    kb.push([btn('＋ Новая категория', `kn:${id}`)]);
  } else if (step === 'photo') kb.push([btn('Дальше', `n:${id}:next`)]); else if (SKIP[step]) kb.push([btn(SKIP[step], `n:${id}:skip`)]);
  kb.push([btn('Отменить', `n:${id}:x`)]);
  return api.sendMessage({ chat_id: chat, text: ASK[step], reply_markup: { inline_keyboard: kb } });
}
export async function onCallback(q) {
  const uid = q.from.id, chat = q.message?.chat?.id;
  if (!chat || q.message.chat.type !== 'private') return;
  const [op, a, b, c] = String(q.data ?? '').split(':'); const id = Number(a);
  let view = null, toast = '';
  let changed = ['s', 'fx', 'ku', 'kw'].includes(op) || (['c', 'd', 'kd'].includes(op) && b !== undefined);
  if (!['e', 'f', 'n'].includes(op)) await setSess(uid, null);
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
    case 'st': {
      if (a === 'manager') { await setSess(uid, { a: 'manager' }); view = { text: 'Пришли юзернейм нового менеджера, например @xx3uew. На него ведёт кнопка «Написать продавцу».', kb: [[btn('Отмена', 'st')]] }; break; }
      if (['snow', 'auto'].includes(a) && ['0', '1'].includes(b)) { await setSetting(a, b); changed = true; toast = a === 'snow' ? (b === '1' ? 'Снег пойдёт' : 'Снег выключен') : b === '1' ? 'Автодобавление включено' : 'Автодобавление выключено'; }
      view = await settingsView(); break;
    }
    case 'mu': {
      const n = Number(b);
      if (a === 't') { const t = (await listTracks()).find((x) => x.id === n); view = t ? { text: `Убрать «${esc(trackName(t))}»?`, kb: [[btn('Убрать', `mu:x:${n}`), btn('Оставить', 'mu')]] } : await musicView(); break; }
      if (a === 'x') { await dropTrack(n); changed = true; toast = 'Трек убран'; }
      if (a === 'v' && n >= 5 && n <= 100) { await setSetting('volume', n); changed = true; toast = `Громкость ${n}%`; }
      if (a === 'on' && ['0', '1'].includes(b)) { await setSetting('music', b); changed = true; toast = b === '1' ? 'Музыка включена' : 'Музыка выключена'; }
      view = await musicView(); break;
    }
    case 'sl': {
      if (a === 'own') { await setSess(uid, { a: 'sale', id: 0 }); view = { text: 'Сколько процентов скинуть со всех вещей? Число от 1 до 90.', kb: [[btn('Отмена', 'sl')]] }; break; }
      if (a === 'reset') { await run(sql`UPDATE products SET sale = 0 WHERE sale != 0`); changed = true; toast = 'Личные скидки сброшены'; }
      else if (/^\d{1,2}$/.test(a ?? '') && id <= 90) { await setSetting('sale', id); changed = true; toast = id ? `Скидка ${id}% на всё` : 'Общая скидка убрана'; }
      view = await saleView(); break;
    }
    case 'v': {
      if (b === 'own') { await setSess(uid, { a: 'sale', id }); view = { text: 'Сколько процентов скинуть с этой вещи? Число от 1 до 90.', kb: [[btn('Отмена', `v:${id}`)]] }; break; }
      const n = Number(b);
      if (b !== undefined && Number.isInteger(n) && n >= -1 && n <= 90) { await run(sql`UPDATE products SET sale = ${n}, upd = ${now()} WHERE id = ${id}`); changed = true; view = await productView(id); toast = 'Готово'; break; }
      view = await itemSaleView(id); break;
    }
    case 'n': {
      if (!a) {
        // Брошенные пустые заготовки не копим
        await run(sql`DELETE FROM products WHERE status = 'draft' AND title = '' AND src LIKE ${`n:${uid}:%`} AND id NOT IN (SELECT product_id FROM photos)`);
        const src = `n:${uid}:${q.id}`;
        await run(sql`INSERT OR IGNORE INTO products(src, status, at, upd) VALUES(${src}, 'draft', ${now()}, ${now()})`);
        await askStep(uid, chat, (await first(sql`SELECT id FROM products WHERE src = ${src}`)).id, 'photo'); break;
      }
      const p = await getProduct(id); if (!p) { toast = 'Эта заготовка уже удалена'; break; }
      if (b === 'x') { await setSess(uid, null); if (p.status === 'draft') await dropProduct(id); toast = 'Отменил'; view = await menuView(); break; }
      if (b === 'c') { await setSess(uid, null); await run(sql`UPDATE products SET cat_id = ${Number(c)}, upd = ${now()} WHERE id = ${id}`); view = await productView(id); break; }
      if (b === 'next') { if (!(await getPhotos(id)).length) { toast = 'Сначала пришли хотя бы одно фото'; break; } await askStep(uid, chat, id, 'title'); break; }
      const s = await getSess(uid); if (s?.a !== 'new' || s.id !== id) { view = await productView(id); break; }
      await askStep(uid, chat, id, STEPS[STEPS.indexOf(s.step) + 1] ?? 'cat'); break;
    }
    case 'fx': {
      await run(sql`DELETE FROM photo_data WHERE photo_id IN (SELECT id FROM photos WHERE product_id = ${id})`);
      await run(sql`DELETE FROM photos WHERE product_id = ${id}`);
      await setSess(uid, { a: 'photo', id }); toast = 'Старые фото убраны, пришли новые'; break;
    }
    case 'c': {
      if (b === undefined) { const cats = await listCats(); view = { text: 'Куда положить?', kb: [...cats.map((x) => [btn(x.title, `c:${id}:${x.id}`)]), [btn('＋ Новая категория', `kn:${id}`)], [btn('‹ Назад', `p:${id}`)]] }; break; }
      await run(sql`UPDATE products SET cat_id = ${Number(b)}, upd = ${now()} WHERE id = ${id}`); view = await productView(id); toast = 'Готово'; break;
    }
    case 'd': {
      if (b !== 'y') { view = { text: 'Удалить вещь совсем? Если она просто продана, лучше нажать «Продано».', kb: [[btn('Удалить', `d:${id}:y`), btn('Не удалять', `p:${id}`)]] }; break; }
      await dropProduct(id);
      view = await listView('live', 0, 0); toast = 'Удалено'; break;
    }
    case 'k': view = a ? await catView(id) : await catsView(); break;
    case 'kn': await setSess(uid, { a: 'newcat', p: id || 0 }); view = { text: 'Пришли название новой категории.', kb: [[btn('Отмена', id ? `p:${id}` : 'k')]] }; break;
    case 'kr': await setSess(uid, { a: 'cat', id }); view = { text: 'Пришли новое название.', kb: [[btn('Отмена', `k:${id}`)]] }; break;
    case 'ku': case 'kw': await moveCat(id, op === 'ku' ? -1 : 1); view = await catsView(); toast = op === 'ku' ? 'Поднял' : 'Опустил'; break;
    case 'kd': {
      if (b !== 'y') { view = { text: 'Удалить категорию? Вещи останутся, просто без категории.', kb: [[btn('Удалить', `kd:${id}:y`), btn('Не удалять', `k:${id}`)]] }; break; }
      await dropCat(id); view = await catsView(); toast = 'Удалил'; break;
    }
    case 'y': toast = (await rt.build()) ? 'Сверяю, это займёт пару минут' : 'Сверка идёт по расписанию, запустить её отсюда пока нельзя'; break;
  }
  await api.answerCallbackQuery({ callback_query_id: q.id, ...(toast ? { text: toast } : {}) }).catch(() => {});
  if (view) await show(chat, q.message, view);
  if (changed) await publish(chat, ['s', 'c', 'v', 'fx'].includes(op) ? id : 0);
}

/** После правки витрину нужно пересобрать. Без ключа GitHub она обновится по расписанию. */
async function publish(chat, id = 0) {
  if (id && (await getProduct(id))?.status === 'draft') return; // черновик в аппке не виден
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

function clean(field, text) {
  const v = text === '-' || text === '—' ? '' : text;
  if (field === 'price') { const d = text.replace(/[^\d]/g, ''); return !d || d.length > 8 ? { error: 'Нужно число, например 4500.' } : { value: Number(d) }; }
  if (field === 'size') return { value: parseSize(v)?.size ?? v.slice(0, 40) };
  if (field === 'title') return v ? { value: v.slice(0, 120) } : { error: 'Название не может быть пустым.' };
  return { value: v.slice(0, 1500) };
}

/** Сообщение админа: ответ на вопрос бота, новое фото или новая вещь. */
export async function onAdminMessage(m) {
  const uid = m.from.id, chat = m.chat.id; const s = await getSess(uid);
  const say = (text, kb) => api.sendMessage({ chat_id: chat, text, ...(kb ? { reply_markup: { inline_keyboard: kb } } : {}) });
  const audio = audioOf(m);
  if (audio) {
    const r = await addTrack(audio); if (r.error) return say(r.error);
    await say(r.added ? 'Трек добавлен. В аппке заиграет через пару минут.' : 'Этот трек уже есть.', [[btn('Музыка', 'mu')]]);
    return r.added ? publish(chat) : null;
  }
  if (m.photo?.length) {
    if (s?.a === 'photo' && !m.caption && !m.forward_origin) {
      await saveTelegramPhoto(s.id, m.message_id, m.photo); await publish(chat, s.id);
      return say('Фото добавлено.', [[btn('Готово', `p:${s.id}`)]]);
    }
    if (s?.a === 'new') {
      await saveTelegramPhoto(s.id, m.message_id, m.photo);
      if (m.caption) {
        const c = parsePost(m.caption), cat = await catByKey(guessCat(c.title, c.descr));
        await run(sql`UPDATE products SET title = ${c.title}, size = ${c.size}, price = ${c.price}, descr = ${c.descr}, cat_id = ${cat}, upd = ${now()} WHERE id = ${s.id}`);
        if (!c.title) return askStep(uid, chat, s.id, 'title');
        if (!cat) return askStep(uid, chat, s.id, 'cat');
        await setSess(uid, null); return sendProduct(chat, s.id);
      }
      // Альбом приходит отдельными сообщениями, отвечаем на него один раз
      if (m.media_group_id && !affected(await run(sql`UPDATE sess SET json = json_set(json, '$.mg', ${m.media_group_id}) WHERE user_id = ${uid} AND coalesce(json_extract(json, '$.mg'), '') != ${m.media_group_id}`))) return null;
      return say('Фото есть. Можно прислать ещё или идти дальше.', [[btn('Дальше', `n:${s.id}:next`)], [btn('Отменить', `n:${s.id}:x`)]]);
    }
    const r = await ingest(m, { channel: false });
    if (r.known) { await say('Эта вещь уже есть в аппке:'); return sendProduct(chat, r.id); }
    // В альбоме карточку показываем один раз — на части с подписью (или на единственной части)
    if (r.captioned || !m.media_group_id) return sendProduct(chat, r.id);
    return null;
  }
  const text = (m.text ?? '').trim();
  if (!text || !s || s.a === 'photo') return say('Чтобы добавить вещь, пришли фото с подписью или нажми «Добавить вещь».', [[btn('＋ Добавить вещь', 'n')], [btn('Админка', 'a')]]);
  if (s.a === 'manager') {
    const v = parseManager(text); if (!v) return say('Не похоже на юзернейм. Пришли в виде @name.');
    await setSetting('manager', v); await setSess(uid, null); await show(chat, null, await settingsView()); return publish(chat);
  }
  if (s.a === 'sale') {
    const v = parsePercent(text); if (!v) return say('Нужно число от 1 до 90.');
    if (s.id) await run(sql`UPDATE products SET sale = ${v}, upd = ${now()} WHERE id = ${s.id}`); else await setSetting('sale', v);
    await setSess(uid, null); await show(chat, null, s.id ? await productView(s.id) : await saleView()); return publish(chat, s.id);
  }
  if (s.a === 'new') {
    if (s.step === 'photo') return say('Сначала фото, потом название.', [[btn('Дальше', `n:${s.id}:next`)]]);
    if (s.step === 'cat') return say('Выбери категорию кнопкой выше.');
    const v = clean(s.step, text); if (v.error) return say(v.error);
    await run(FIELD_SQL[s.step](s.id, v.value)); return askStep(uid, chat, s.id, STEPS[STEPS.indexOf(s.step) + 1]);
  }
  if (s.a === 'field') {
    const v = clean(s.f, text); if (v.error) return say(v.error);
    await run(FIELD_SQL[s.f](s.id, v.value)); await setSess(uid, null);
    await sendProduct(chat, s.id); return publish(chat, s.id);
  }
  if (s.a === 'newcat') {
    await addCat(text, s.p);
    if (s.p) { await setSess(uid, null); await sendProduct(chat, s.p); return publish(chat, s.p); }
  }
  if (s.a === 'cat') await run(sql`UPDATE cats SET title = ${text.slice(0, 40)} WHERE id = ${s.id}`);
  await setSess(uid, null);
  await show(chat, null, await catsView()); return publish(chat);
}
