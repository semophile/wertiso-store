// Одна очередь на всю фоновую загрузку. Меньше число — раньше. То, что на экране, всегда обгоняет остальное.
export const SMALL_NOW = 0, SHARP_NOW = 1, SMALL_LATER = 2, SHARP_LATER = 3, FULL_LATER = 4;
type Net = { saveData?: boolean };
const saver = !!(navigator as unknown as { connection?: Net }).connection?.saveData;
type Job = { url: string; pr: number; done: Promise<boolean>; end: (ok: boolean) => void };
const jobs = new Map<string, Job>(); let wait: Job[] = [], busy = 0, bytes = 0, since = 0, spent = 0;
/** Мбит/с по уже скачанному. До первых данных считаем сеть медленной. */
const speed = () => { const ms = spent + (busy ? performance.now() - since : 0); return bytes > 40_000 && ms > 0 ? (bytes * 8) / ms / 1000 : 0; };

function pump() {
  while (wait.length) {
    wait.sort((a, b) => a.pr - b.pr); const j = wait[0], fast = speed() > 3;
    if (busy >= (fast ? 6 : 3)) return;
    if (j.pr >= SHARP_LATER && !fast) return; // чёткие фото того, чего не видно, — только на быстрой сети
    wait.shift(); if (!busy++) since = performance.now();
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), 25_000);
    fetch(j.url, { priority: j.pr <= SHARP_NOW ? 'auto' : 'low', signal: stop.signal } as RequestInit).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status))))).then((b) => { bytes += b.size; j.end(true); }).catch(() => { jobs.delete(j.url); j.end(false); })
      .finally(() => { clearTimeout(t); if (!--busy) spent += performance.now() - since; pump(); });
  }
}
/** Поставить файл в очередь или поднять его в ней. */
export function want(url: string, pr: number): Promise<boolean> {
  let j = jobs.get(url);
  if (!j) { if (saver && pr > SHARP_NOW) return Promise.resolve(false); let end!: (ok: boolean) => void; const done = new Promise<boolean>((r) => { end = r; }); j = { url, pr, done, end }; jobs.set(url, j); wait.push(j); } else j.pr = Math.min(j.pr, pr);
  pump(); return j.done;
}
/** Экран прокрутили: прежние «срочные» больше не срочные. */
export function calmDown() { for (const j of wait) if (j.pr === SHARP_NOW) j.pr = SHARP_LATER; else if (j.pr === SMALL_NOW) j.pr = SMALL_LATER; }
/** Палец уже на карточке: полный файл нужен вне очереди. */
export const soon = (url: string) => { if (!jobs.has(url)) { let end!: (ok: boolean) => void; const done = new Promise<boolean>((r) => { end = r; }); jobs.set(url, { url, pr: 0, done, end }); fetch(url, { priority: 'high' } as RequestInit).then((r) => r.blob()).then(() => end(true), () => { jobs.delete(url); end(false); }); } };
