import { useLayoutEffect, useReducer, useRef } from 'preact/hooks';
import { cloudGet, cloudSet, haptic } from './tg';
import type { Catalog, Item, Settings } from './types';

const DEFAULTS: Settings = { snow: false, manager: 'xx3uew', sale: 0 };
type State = Catalog & { set: Settings; favs: number[]; ready: boolean; error: string; toast: { text: string; action?: string; run?: () => void; n: number } | null };
let state: State = { set: DEFAULTS, cats: [], items: [], favs: [], ready: false, error: '', toast: null };
const subs = new Set<() => void>();
export function set(p: Partial<State>) { state = { ...state, ...p }; subs.forEach((f) => f()); }

export function useStore<T>(sel: (s: State) => T): T {
  const [, force] = useReducer((x: number) => x + 1, 0);
  const v = sel(state); const last = useRef(v); last.current = v; const fn = useRef(sel); fn.current = sel;
  useLayoutEffect(() => {
    const h = () => { if (!Object.is(fn.current(state), last.current)) force(0); };
    subs.add(h); h(); return () => { subs.delete(h); };
  }, []);
  return v;
}

export const BASE = import.meta.env.BASE_URL;
const read = <T,>(k: string): T | null => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') as T; } catch { return null; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* хранилище недоступно */ } };
export const CACHE = 'wertiso:catalog', FAVS = 'wertiso:favs', ADMIN = 'wertiso:admin';

/** Ссылка из админки бота включает кнопку правки. Сама правка идёт в боте, и он проверяет, кто пишет. */
if (new URLSearchParams(location.search).has('admin')) write(ADMIN, true);
export const editor = read<boolean>(ADMIN) === true;

let loadedAt = 0, raw = '', loading: Promise<void> | null = null;
/** Сначала показываем прошлый каталог, свежий подменяет его, как только придёт. */
export function load(force = false): Promise<void> {
  if (loading) return loading;
  if (!force && Date.now() - loadedAt < 60_000) return Promise.resolve();
  // Каталог приезжает прямо в HTML, поэтому лента готова без единого лишнего запроса
  const baked = (window as unknown as { __cat?: Catalog }).__cat;
  if (!state.ready) { const c = baked?.items?.length ? baked : read<Catalog>(CACHE); if (c === baked && baked) write(CACHE, baked); if (c?.items?.length) { raw = JSON.stringify(c); set({ cats: c.cats, items: c.items, set: { ...DEFAULTS, ...c.set }, ready: true }); } }
  loading = fetch(`${BASE}catalog.json`, { cache: 'no-cache' }).then(async (r) => {
    if (!r.ok) throw new Error(String(r.status));
    const c = await r.json() as Catalog, text = JSON.stringify(c); loadedAt = Date.now();
    if (text !== raw) { raw = text; write(CACHE, c); set({ cats: c.cats, items: c.items, set: { ...DEFAULTS, ...c.set } }); }
    set({ ready: true, error: '' });
  }).catch(() => { if (!state.ready) set({ error: 'Не получилось загрузить вещи. Проверь интернет.' }); }).finally(() => { loading = null; });
  return loading;
}

type Favs = { ids: number[]; t: number };
const local = read<Favs>(FAVS); let stamp = local?.t ?? 0;
if (Array.isArray(local?.ids)) state = { ...state, favs: local!.ids };
/** Побеждает та версия избранного, которую меняли последней. */
export async function syncFavs() {
  const v = await cloudGet('favs'); if (!v) { if (stamp) cloudSet('favs', JSON.stringify({ ids: state.favs, t: stamp })); return; }
  try { const c = JSON.parse(v) as Favs; if (Array.isArray(c.ids) && c.t > stamp) { stamp = c.t; write(FAVS, c); set({ favs: c.ids }); } } catch { /* повреждённая запись */ }
}
let pushTimer = 0;
function saveFavs(ids: number[]) {
  stamp = Date.now(); const f = { ids: ids.slice(0, 500), t: stamp }; write(FAVS, f); set({ favs: ids });
  clearTimeout(pushTimer); pushTimer = window.setTimeout(() => cloudSet('favs', JSON.stringify(f)), 400);
}

let toastN = 0, toastTimer = 0;
export function toast(text: string, action?: string, run?: () => void) {
  clearTimeout(toastTimer); set({ toast: { text, action, run, n: ++toastN } });
  toastTimer = window.setTimeout(() => set({ toast: null }), 3600);
}

export function toggleFav(item: Item, quiet = false) {
  const on = !state.favs.includes(item.id);
  if (on) haptic.like(); else haptic.tap();
  saveFavs(on ? [item.id, ...state.favs] : state.favs.filter((x) => x !== item.id));
  if (!on && !quiet) toast('Убрано из избранного', 'Вернуть', () => { set({ toast: null }); if (!state.favs.includes(item.id)) toggleFav(item, true); });
}
