// Фоновая музыка. Админ пересылает боту треки, витрина их проигрывает.
import { sql } from './rt.js';
import { all, first, run, affected } from './util.js';

export const listTracks = () => all(sql`SELECT id, uniq, file_id, title, artist, dur, nm, bad FROM tracks ORDER BY ord, id`);
const MAX = 20;

/** Аудио из сообщения: трек или файл с музыкой. */
export const audioOf = (m) => m.audio ?? (/^audio\//.test(m.document?.mime_type ?? '') || /\.(mp3|m4a|flac|ogg|wav|aac)$/i.test(m.document?.file_name ?? '') ? m.document : null);

/** @returns {{ id: number, added: boolean } | { error: string }} */
export async function addTrack(a) {
  if ((a.file_size ?? 0) > 20 * 1024 * 1024) return { error: 'Файл больше 20 МБ, такие Telegram ботам не отдаёт. Пришли обычный mp3.' };
  const uniq = a.file_unique_id ?? a.file_id, old = await first(sql`SELECT id FROM tracks WHERE uniq = ${uniq}`); if (old) return { id: old.id, added: false };
  const n = await first(sql`SELECT count(*) AS c, coalesce(max(ord), 0) + 1 AS o FROM tracks`); if (n.c >= MAX) return { error: `Уже ${MAX} треков, это максимум. Убери какой-нибудь в настройках.` };
  const title = (a.title || (a.file_name ?? '').replace(/\.\w{2,4}$/, '') || 'Без названия').slice(0, 100);
  const r = await run(sql`INSERT OR IGNORE INTO tracks(uniq, file_id, title, artist, dur, ord) VALUES(${uniq}, ${a.file_id}, ${title}, ${(a.performer ?? '').slice(0, 100)}, ${a.duration ?? 0}, ${n.o})`);
  return { id: (await first(sql`SELECT id FROM tracks WHERE uniq = ${uniq}`)).id, added: affected(r) > 0 };
}
export const dropTrack = (id) => run(sql`DELETE FROM tracks WHERE id = ${id}`);
export async function moveTrack(id, by) {
  const l = await listTracks(), i = l.findIndex((t) => t.id === id), j = i + by; if (i < 0 || !l[j]) return; [l[i], l[j]] = [l[j], l[i]];
  for (let k = 0; k < l.length; k++) await run(sql`UPDATE tracks SET ord = ${k} WHERE id = ${l[k].id}`);
}
export const trackName = (t) => (t.artist ? `${t.artist} — ${t.title}` : t.title);
