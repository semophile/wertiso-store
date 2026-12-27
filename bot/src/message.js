import { api } from './rt.js';
import { APP_URL, MAIN_CHANNEL, REVIEWS_CHANNEL, isAdmin } from './config.js';
import { getProduct, getPhotos } from './catalog.js';
import { money, esc } from './util.js';
import { getSettings, saleOf, cut } from './settings.js';
import { onAdminMessage, sendMenu, sendProduct } from './admin.js';

const links = [{ text: 'Канал', url: `https://t.me/${MAIN_CHANNEL}` }, { text: 'Отзывы', url: `https://t.me/${REVIEWS_CHANNEL}` }];

export async function onMessage(m) {
  if (m.chat?.type !== 'private' || !m.from) return;
  const chat = m.chat.id, admin = isAdmin(m.from.id);
  const cmd = m.text?.match(/^\/(\w+)(?:@\w+)?(?:\s+(\S+))?/);
  if (admin && cmd?.[1] === 'admin') return sendMenu(chat);
  if (admin && cmd?.[1] === 'start' && /^edit_\d+$/.test(cmd[2] ?? '')) return sendProduct(chat, Number(cmd[2].slice(5)));
  if (admin && !cmd) return onAdminMessage(m);

  const id = cmd?.[1] === 'start' ? Number(cmd[2]?.match(/^p_?(\d+)$/)?.[1] ?? 0) : 0;
  const p = id ? await getProduct(id) : null, set = await getSettings();
  if (p && ['live', 'sold'].includes(p.status)) {
    const f = (await getPhotos(p.id))[0];
    const caption = `<b>${esc(p.title)}</b>\n${p.status === 'sold' ? 'Уже продано' : `${money(cut(p.price, saleOf(p, set.sale)))}${p.size ? `, размер ${esc(p.size)}` : ''}`}`;
    const reply_markup = { inline_keyboard: [[{ text: p.status === 'sold' ? 'Посмотреть наличие' : 'Открыть вещь', web_app: { url: p.status === 'sold' ? APP_URL : `${APP_URL}?p=${p.id}` } }]] };
    const photo = f && (f.file_id || (f.b ? `${APP_URL}p/${f.b}.jpg` : ''));
    try { if (photo) return await api.sendPhoto({ chat_id: chat, photo, caption, parse_mode: 'HTML', reply_markup }); } catch (e) { console.warn(e.description ?? e.message); }
    return api.sendMessage({ chat_id: chat, text: caption, parse_mode: 'HTML', reply_markup });
  }

  const caption = `Всё, что сейчас есть у wertiśo: фото, размеры, цены.\n\nЛайкай вещи, чтобы не потерять. Проданное пропадает само. Вопросы и заказ — @${set.manager}`;
  const inline_keyboard = [[{ text: 'Смотреть наличие', web_app: { url: APP_URL } }], links, ...(admin ? [[{ text: 'Админка', callback_data: 'a' }]] : [])];
  if (admin && cmd?.[1] === 'start') {
    await api.setMyCommands({ commands: [{ command: 'start', description: 'Открыть наличие' }, { command: 'admin', description: 'Админка' }], scope: { type: 'chat', chat_id: chat } }).catch(() => {});
  }
  try { return await api.sendPhoto({ chat_id: chat, photo: `${APP_URL}brand/banner.jpg?2`, caption, reply_markup: { inline_keyboard } }); }
  catch (e) { console.warn(e.description ?? e.message); return api.sendMessage({ chat_id: chat, text: caption, reply_markup: { inline_keyboard } }); }
}
