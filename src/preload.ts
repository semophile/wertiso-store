// Фоновая загрузка: сначала то, что на экране, потом остальные превью, потом полные фото видимых вещей.
// К моменту, когда человек докрутит или откроет вещь, файл уже лежит в кэше.
type Net = { saveData?: boolean; effectiveType?: string };
const net = (navigator as unknown as { connection?: Net }).connection;
const frugal = () => !!net?.saveData || /2g/.test(net?.effectiveType ?? '');
const asked = new Set<string>(); let line: string[] = [], busy = 0;
const LANES = 4;

function get(url: string, priority: 'low' | 'high') {
  asked.add(url);
  return fetch(url, { priority } as RequestInit).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status))))).catch(() => { asked.delete(url); });
}
function pump() {
  while (busy < LANES && line.length) { const u = line.shift()!; if (asked.has(u)) continue; busy++; void get(u, 'low').then(() => { busy--; pump(); }); }
}
/** Поставить в очередь. first — вперёд уже ожидающих. */
export function later(urls: string[], first = false) {
  if (frugal()) return; const add = urls.filter((u) => !asked.has(u)); if (!add.length) return;
  const set = new Set(add); line = first ? [...add, ...line.filter((u) => !set.has(u))] : [...line, ...add.filter((u) => !line.includes(u))]; pump();
}
/** Нужно прямо сейчас: палец уже на карточке. */
export const soon = (url: string) => { if (!asked.has(url)) void get(url, 'high'); };
