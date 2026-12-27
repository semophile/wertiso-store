import { api, rt } from './rt.js';
import { STOCK_CHANNEL_ID, isAdmin } from './config.js';
import { ingest, bySource, reconcile } from './ingest.js';
import { onCallback } from './admin.js';
import { onMessage } from './message.js';
import { getSettings } from './settings.js';

export async function handle(u) {
  if (u.message) return onMessage(u.message);
  const q = u.callback_query;
  if (q) return isAdmin(q.from?.id) ? onCallback(q) : api.answerCallbackQuery({ callback_query_id: q.id });
  // Если бот — админ канала наличия, посты приходят сразу и в исходном качестве
  const post = u.channel_post, edit = u.edited_channel_post;
  if (post?.chat?.id === STOCK_CHANNEL_ID && post.photo?.length) { if (!(await getSettings()).auto) return; const r = await ingest(post, { channel: true }); if (r.status === 'live') await rt.build(); return; }
  if (edit?.chat?.id === STOCK_CHANNEL_ID) { const p = await bySource(edit.message_id); if (p && (await reconcile(p, edit.caption ?? edit.text ?? ''))) await rt.build(); }
}
