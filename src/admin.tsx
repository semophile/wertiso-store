import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { act, api, shrink, type AItem, type ASet, type AState } from './api';
import { BASE, load, toast } from './store';
import { haptic, openChat, pushBack } from './tg';
import { money, plural } from './format';
import { CloseIcon } from './ui';

type Go = <T>(f: () => Promise<T>, done?: string) => Promise<T | undefined>;
let buildTimer = 0;
/** Витрина собирается один раз после серии правок, а не на каждую. */
const rebuild = (ms = 4000) => { clearTimeout(buildTimer); buildTimer = window.setTimeout(() => { buildTimer = 0; void act('build').catch(() => {}); setTimeout(() => void load(true), 100_000); }, ms); };
const flush = () => { if (buildTimer) rebuild(0); };

const shots = new Map<number, Promise<string>>();
function Pic({ p }: { p?: { i: number; b: string } }) {
  const [src, setSrc] = useState(p?.b ? `${BASE}p/${p.b}.s.webp` : ''); const [raw, setRaw] = useState(!p?.b);
  useEffect(() => { if (!p || !raw) return; let live = true; let q = shots.get(p.i); if (!q) { q = api<{ data: string }>('photo', { photo: p.i }).then((r) => `data:image/jpeg;base64,${r.data}`); q.catch(() => shots.delete(p.i)); shots.set(p.i, q); } q.then((u) => { if (live) setSrc(u); }, () => {}); return () => { live = false; }; }, [p?.i, raw]);
  return <span class="a-pic">{src && <img src={src} alt="" loading="lazy" onError={() => { if (!raw) { setSrc(''); setRaw(true); } }} />}</span>;
}
const Switch = ({ on, t, note, flip }: { on: boolean; t: string; note?: string; flip: (v: boolean) => void }) => <button type="button" class="a-sw" role="switch" aria-checked={on} onClick={() => { haptic.pick(); flip(!on); }}><span><b>{t}</b>{note && <small>{note}</small>}</span><i /></button>;
/** Опасные кнопки срабатывают со второго нажатия. */
function Sure({ t, ask, run, cls = 'a-warn' }: { t: string; ask: string; run: () => void; cls?: string }) { const [on, set] = useState(false); useEffect(() => { if (!on) return; const x = setTimeout(() => set(false), 3500); return () => clearTimeout(x); }, [on]); return <button type="button" class={`${cls}${on ? ' sure' : ''}`} onClick={() => { haptic.tap(); if (on) run(); else set(true); }}>{on ? ask : t}</button>; }

function Editor({ first, cats, sale, go, close, refresh }: { first: AItem | null; cats: AState['cats']; sale: number; go: Go; close: () => void; refresh: () => Promise<void> }) {
  const blank: AItem = { id: 0, t: '', d: '', s: '', p: 0, sale: 0, c: 0, st: 'draft', me: '', ph: [] };
  const [v, setV] = useState<AItem>(first ?? blank), [was, setWas] = useState<AItem>(first ?? blank), [up, setUp] = useState(0), [ask, setAsk] = useState(false); const pick = useRef<HTMLInputElement>(null), id = useRef(v.id);
  const put = (x: Partial<AItem>) => setV((o) => ({ ...o, ...x })); const KEYS = ['t', 'd', 's', 'p', 'sale', 'c', 'me'] as const; const dirty = KEYS.some((k) => v[k] !== was[k]);
  const leave = () => { if (up) return toast('Подожди, фото ещё загружаются'); if (dirty && !ask) return setAsk(true); close(); }; const lv = useRef(leave); lv.current = leave; useEffect(() => pushBack(() => lv.current()), []);
  const ensure = async () => { if (!id.current) id.current = (await act<{ id: number }>('save', { item: { t: v.t } })).id; return id.current; };
  const save = async () => { const item: Record<string, unknown> = { id: id.current || undefined }; for (const k of KEYS) if (v[k] !== was[k] || !id.current) item[k] = v[k]; const r = await act<{ id: number }>('save', { item }); id.current = r.id; const n = { ...v, id: r.id }; setV(n); setWas(n); };
  const finish = (st?: AItem['st']) => go(async () => { if (dirty || !id.current) await save(); if (st) await act('status', { id: id.current, status: st }); await refresh(); close(); return true; }, st === 'live' ? 'Опубликовано. В аппке через 1–2 минуты' : st === 'sold' ? 'Отмечено проданным' : 'Сохранено');
  const files = async (l: FileList | null) => { const list = [...(l ?? [])]; if (!list.length) return; setUp(list.length); try { await ensure(); } catch (e) { setUp(0); return toast((e as Error).message); }
    for (const f of list) { await go(async () => { const b = await shrink(f), r = await api<{ photo: number }>(`upload?id=${id.current}`, b); shots.set(r.photo, Promise.resolve(URL.createObjectURL(b))); setV((o) => ({ ...o, id: id.current, ph: [...o.ph, { i: r.photo, b: '' }] })); }); setUp((n) => n - 1); } if (pick.current) pick.current.value = ''; };
  const mainPic = (i: number) => { const ph = [v.ph.find((p) => p.i === i)!, ...v.ph.filter((p) => p.i !== i)]; put({ ph }); void go(() => act('photoOrder', { id: id.current, ids: ph.map((p) => p.i) }), 'Теперь это главное фото'); };
  const off = (i: number) => void go(async () => { await act('photoDrop', { id: id.current, photo: i }); setV((o) => ({ ...o, ph: o.ph.filter((p) => p.i !== i) })); });
  const pct = v.sale > 0 ? v.sale : v.sale < 0 ? 0 : sale;
  return (
    <div class="adm a-ed" role="dialog" aria-modal="true" aria-label={v.id ? 'Правка вещи' : 'Новая вещь'}>
      <header class="a-top"><button type="button" class="a-x" aria-label="Назад" onClick={leave}><CloseIcon /></button><h1>{was.id && was.st !== 'draft' ? 'Правка вещи' : 'Новая вещь'}</h1></header>
      <div class="a-body">
        <div class="a-ph">{v.ph.map((p, k) => <figure key={p.i}><Pic p={p} />{k ? <button type="button" onClick={() => mainPic(p.i)}>Сделать главным</button> : <em>Главное</em>}<Sure cls="a-del" t="Убрать" ask="Точно?" run={() => off(p.i)} /></figure>)}
          <button type="button" class="a-add" disabled={up > 0} onClick={() => pick.current!.click()}>{up ? `Загружаю, осталось ${up}` : '＋ Фото'}</button></div>
        <input ref={pick} type="file" accept="image/*" multiple hidden onChange={(e) => void files(e.currentTarget.files)} />
        <label>Название<input value={v.t} maxLength={120} placeholder="True Religion Billy" onInput={(e) => put({ t: e.currentTarget.value })} /></label>
        <div class="a-two"><label>Цена, ₽<input inputMode="numeric" value={v.p ? String(v.p) : ''} placeholder="по запросу" onInput={(e) => { const n = e.currentTarget.value.replace(/\D/g, '').slice(0, 8); e.currentTarget.value = n; put({ p: Number(n) }); }} /></label><label>Размер<input value={v.s} maxLength={40} placeholder="M-L" onInput={(e) => put({ s: e.currentTarget.value })} /></label></div>
        <label>Категория<select value={String(v.c)} onChange={(e) => put({ c: Number(e.currentTarget.value) })}><option value="0">Без категории</option>{cats.map((c) => <option key={c.id} value={String(c.id)}>{c.t}</option>)}</select></label>
        <label>Замеры<textarea rows={3} value={v.me} maxLength={400} placeholder={'Полупояс: 42\nДлина: 107\nВыход: 20'} onInput={(e) => put({ me: e.currentTarget.value })} /></label>
        <label>Описание<textarea rows={4} value={v.d} maxLength={1500} onInput={(e) => put({ d: e.currentTarget.value })} /></label>
        <div class="a-f">Скидка<div class="opts">{([[0, sale ? `Как у всех, ${sale}%` : 'Нет'], ...(sale ? [[-1, 'Без скидки']] : []), [10, '10%'], [20, '20%'], [30, '30%'], [50, '50%']] as [number, string][]).map(([n, t]) => <button type="button" key={n} aria-pressed={v.sale === n} onClick={() => { haptic.pick(); put({ sale: n }); }}>{t}</button>)}<input class="a-pct" inputMode="numeric" aria-label="Свой процент" placeholder="свой %" value={v.sale > 0 && ![10, 20, 30, 50].includes(v.sale) ? String(v.sale) : ''} onInput={(e) => { const n = Math.min(90, Number(e.currentTarget.value.replace(/\D/g, '').slice(0, 2))); e.currentTarget.value = n ? String(n) : ''; put({ sale: n }); }} /></div>{pct > 0 && v.p > 0 && <small>В аппке будет {money(Math.max(10, Math.round(v.p * (100 - pct) / 1000) * 10))}</small>}</div>
        {v.id > 0 && <div class="a-end">{was.st === 'live' && <Sure cls="ghost" t="Отметить проданным" ask="Точно продано?" run={() => void finish('sold')} />}{was.st === 'sold' && <button type="button" class="ghost" onClick={() => void finish('live')}>Вернуть в наличие</button>}<Sure t="Удалить вещь" ask="Нажми ещё раз, чтобы удалить" run={() => void go(async () => { await act('drop', { id: id.current }); await refresh(); close(); }, 'Удалено')} /></div>}
      </div>
      <div class="a-bar">{ask && dirty && <p>Есть несохранённые правки. <button type="button" onClick={close}>Выйти без сохранения</button></p>}
        {was.st === 'draft' ? <><button type="button" class="ghost" disabled={up > 0} onClick={() => void finish()}>В черновики</button><button type="button" class="buy" disabled={up > 0} onClick={() => void finish('live')}>Опубликовать</button></> : <button type="button" class="buy" disabled={up > 0 || !dirty} onClick={() => void finish()}>{dirty ? 'Сохранить' : 'Всё сохранено'}</button>}</div>
    </div>
  );
}

function Items({ s, edit }: { s: AState; edit: (it: AItem | null) => void }) {
  const [st, setSt] = useState<AItem['st']>('live'), [q, setQ] = useState(''), [n, setN] = useState(40);
  const count = (x: AItem['st']) => s.items.filter((i) => i.st === x).length; const list = useMemo(() => { const w = q.trim().toLowerCase(); return s.items.filter((i) => (w ? i.t.toLowerCase().includes(w) : i.st === st)); }, [s, st, q]);
  const cat = (id: number) => s.cats.find((c) => c.id === id)?.t ?? 'Без категории', name = { live: '', draft: 'Черновик. ', sold: 'Продано. ' };
  return <>
    <button type="button" class="buy a-new" onClick={() => { haptic.tap(); edit(null); }}>＋ Добавить вещь</button>
    <input class="a-q" type="search" placeholder="Найти по названию" value={q} onInput={(e) => setQ(e.currentTarget.value)} />
    {!q.trim() && <div class="opts">{([['live', 'В наличии'], ['draft', 'Черновики'], ['sold', 'Продано']] as const).map(([k, t]) => <button type="button" key={k} aria-pressed={st === k} onClick={() => { haptic.pick(); setSt(k); setN(40); }}>{t} {count(k)}</button>)}</div>}
    <div class="a-list">{list.slice(0, n).map((i) => <button type="button" key={i.id} onClick={() => { haptic.tap(); edit(i); }}><Pic p={i.ph[0]} /><span><b>{i.t || 'Без названия'}</b><small>{q.trim() ? name[i.st] : ''}{money(i.p || null)}{i.s ? `, ${i.s}` : ''}{i.sale > 0 ? `, −${i.sale}%` : ''}</small><small>{cat(i.c)}{i.me ? ', есть замеры' : ''}</small></span></button>)}</div>
    {list.length > n && <button type="button" class="ghost" onClick={() => setN(n + 60)}>Показать ещё</button>}{!list.length && <p class="a-none">{q.trim() ? 'Ничего не нашлось.' : 'Тут пока пусто.'}</p>}
  </>;
}
function Cats({ s, go, refresh }: { s: AState; go: Go; refresh: () => Promise<void> }) {
  const [t, setT] = useState(''); const run = (f: () => Promise<unknown>, m: string) => go(async () => { await f(); await refresh(); }, m);
  return <>
    <div class="a-row"><input placeholder="Новая категория" maxLength={40} value={t} onInput={(e) => setT(e.currentTarget.value)} /><button type="button" class="ghost" onClick={() => void run(() => act('catAdd', { title: t }), 'Категория добавлена').then(() => setT(''))}>Добавить</button></div>
    <p class="a-note">Порядок такой же, как в аппке. Пустые категории покупатели не видят. Чтобы переименовать, поправь название.</p>
    {s.cats.map((c, k) => { const n = s.items.filter((i) => i.c === c.id && i.st === 'live').length; return <div class="a-cat" key={c.id}><input aria-label="Название категории" defaultValue={c.t} maxLength={40} onBlur={(e) => { const x = e.currentTarget.value.trim(); if (!x) e.currentTarget.value = c.t; else if (x !== c.t) void run(() => act('catName', { id: c.id, title: x }), 'Переименовано'); }} /><small>{plural(n, 'вещь', 'вещи', 'вещей')}</small><button type="button" aria-label="Выше" disabled={!k} onClick={() => { haptic.pick(); void run(() => act('catMove', { id: c.id, by: -1 }), ''); }}>↑</button><button type="button" aria-label="Ниже" disabled={k === s.cats.length - 1} onClick={() => { haptic.pick(); void run(() => act('catMove', { id: c.id, by: 1 }), ''); }}>↓</button><Sure cls="a-del" t="Удалить" ask="Точно?" run={() => void run(() => act('catDrop', { id: c.id }), 'Удалено, вещи остались')} /></div>; })}
  </>;
}
function Settings({ s, go, refresh }: { s: AState; go: Go; refresh: () => Promise<void> }) {
  const [b, setB] = useState(s.set.banner), [m, setM] = useState(s.set.manager), [pct, setPct] = useState(String(s.set.sale || '')); const [vol, setVol] = useState(s.set.volume); const run = (f: () => Promise<unknown>, m: string) => go(async () => { await f(); await refresh(); }, m); const own = s.items.filter((i) => i.st === 'live' && i.sale !== 0).length;
  const set = (k: keyof ASet, v: string | number | boolean, t: string) => go(async () => { await act('set', { k, v }); await refresh(); return true; }, t);
  return <>
    <section><Switch on={s.set.banner_on} t="Плашка наверху" note={s.set.banner_on ? 'Видна всем под логотипом' : 'Сейчас скрыта'} flip={(v) => { if (v && !b.trim()) return toast('Сначала напиши текст плашки'); void go(async () => { if (b !== s.set.banner) await act('set', { k: 'banner', v: b }); await act('set', { k: 'banner_on', v }); await refresh(); }, v ? 'Плашка включена' : 'Плашка убрана'); }} />
      <label>Текст плашки<input value={b} maxLength={120} placeholder="Бесплатная доставка сегодня" onInput={(e) => setB(e.currentTarget.value)} /></label>{b.trim() && <div class="ban">{b.trim()}</div>}{b.trim() !== s.set.banner && b.trim() && <button type="button" class="buy" onClick={() => void set('banner', b, 'Текст сохранён')}>Сохранить текст</button>}</section>
    <section><h2>Скидка на всё</h2><div class="opts">{[0, 10, 20, 30, 50].map((n) => <button type="button" key={n} aria-pressed={s.set.sale === n} onClick={() => { haptic.pick(); setPct(n ? String(n) : ''); void set('sale', n, n ? `Скидка ${n}% на всё` : 'Общая скидка убрана'); }}>{n ? `${n}%` : 'Нет'}</button>)}</div>
      <div class="a-row"><input inputMode="numeric" placeholder="Свой процент" value={pct} onInput={(e) => { const x = e.currentTarget.value.replace(/\D/g, '').slice(0, 2); e.currentTarget.value = x; setPct(x); }} /><button type="button" class="ghost" onClick={() => void set('sale', Number(pct), Number(pct) ? `Скидка ${pct}% на всё` : 'Общая скидка убрана')}>Поставить</button></div>
      <p class="a-note">Личная скидка вещи важнее общей.</p>{own > 0 && <Sure cls="ghost" t={`Сбросить личные скидки (${own})`} ask="Точно сбросить все?" run={() => void go(async () => { await act('saleReset'); await refresh(); }, 'Личные скидки сброшены')} />}</section>
    <section><Switch on={s.set.snow} t="Снег в аппке" flip={(v) => void set('snow', v, v ? 'Снег пойдёт' : 'Снег выключен')} />
      <Switch on={s.set.auto} t="Автодобавление из канала" note="Новый пост в канале наличия сам становится вещью" flip={(v) => void set('auto', v, v ? 'Включено' : 'Выключено')} />
      <Switch on={s.set.comments} t="Замеры и фото из комментариев" note="Берём только то, что пишет менеджер под постом" flip={(v) => void set('comments', v, v ? 'Включено' : 'Выключено')} /></section>
    <section><Switch on={s.set.music} t="Музыка" note="Играет с первого касания, покупатель может выключить" flip={(v) => void set('music', v, v ? 'Музыка включена' : 'Музыка выключена')} />
      <label>Громкость для всех, {vol}%<input type="range" min="5" max="100" step="5" value={String(vol)} style={{ '--v': `${(vol - 5) / 0.95}%` }} onInput={(e) => setVol(Number(e.currentTarget.value))} onChange={(e) => void set('volume', Number(e.currentTarget.value), 'Громкость сохранена')} /></label>
      {s.tracks.map((t, k) => <div class="a-cat a-trk" key={t.id}><span><b>{t.t}</b><small>{t.bad || (t.ok ? t.a || 'Играет в аппке' : 'Готовится, пара минут')}</small></span><button type="button" aria-label="Выше" disabled={!k} onClick={() => { haptic.pick(); void run(() => act('trackMove', { id: t.id, by: -1 }), ''); }}>↑</button><button type="button" aria-label="Ниже" disabled={k === s.tracks.length - 1} onClick={() => { haptic.pick(); void run(() => act('trackMove', { id: t.id, by: 1 }), ''); }}>↓</button><Sure cls="a-del" t="Убрать" ask="Точно?" run={() => void run(() => act('trackDrop', { id: t.id }), 'Трек убран')} /></div>)}
      <p class="a-note">Чтобы добавить трек, перешли его боту @wertisobot, как обычное сообщение.</p><button type="button" class="ghost" onClick={() => openChat('https://t.me/wertisobot')}>Открыть бота</button></section>
    <section><h2>Менеджер</h2><div class="a-row"><input value={m} maxLength={60} autocapitalize="off" autocorrect="off" onInput={(e) => setM(e.currentTarget.value)} /><button type="button" class="ghost" onClick={() => void set('manager', m, 'Менеджер сохранён')}>Сохранить</button></div><p class="a-note">Сюда ведёт кнопка «Написать продавцу».</p></section>
    <button type="button" class="ghost" onClick={() => void go(() => act('build'), 'Сверяю с каналом, это пара минут')}>Сверить с каналом сейчас</button>
  </>;
}

export function Admin({ start, close }: { start: number; close: () => void }) {
  const [s, setS] = useState<AState | null>(null), [err, setErr] = useState(''), [tab, setTab] = useState(0), [ed, setEd] = useState<{ it: AItem | null } | null>(null), [busy, setBusy] = useState(0); const body = useRef<HTMLDivElement>(null);
  const refresh = async () => { setS(await act<AState>('all')); };
  const open = () => { setErr(''); act<AState>('all').then((x) => { setS(x); if (start) { const it = x.items.find((i) => i.id === start); if (it) setEd({ it }); } }, (e: Error) => setErr(e.message)); };
  useEffect(open, []); useEffect(() => pushBack(close), []); useEffect(() => flush, []);
  const go: Go = async (f, done) => { setBusy((n) => n + 1); try { const r = await f(); rebuild(); if (done) { haptic.tap(); toast(done); } return r; } catch (e) { haptic.heavy(); toast((e as Error).message); return undefined; } finally { setBusy((n) => n - 1); } };
  return <>
    <div class="adm" role="dialog" aria-modal="true" aria-label="Админка" inert={!!ed}>
      <header class="a-top"><button type="button" class="a-x" aria-label="Закрыть" onClick={close}><CloseIcon /></button><h1>Админка</h1></header>
      <nav class="a-tabs">{['Вещи', 'Категории', 'Настройки'].map((t, i) => <button type="button" key={t} aria-pressed={tab === i} onClick={() => { haptic.pick(); setTab(i); body.current?.scrollTo(0, 0); }}>{t}</button>)}</nav>
      <div class="a-body" ref={body}>{s ? [<Items key="i" s={s} edit={(it) => setEd({ it })} />, <Cats key="c" s={s} go={go} refresh={refresh} />, <Settings key="s" s={s} go={go} refresh={refresh} />][tab] : err ? <div class="empty"><p>{err}</p><button type="button" class="ghost" onClick={open}>Попробовать ещё раз</button></div> : <p class="a-none">Загружаю…</p>}</div>
    </div>
    {ed && s && <Editor first={ed.it} cats={s.cats} sale={s.set.sale} go={go} refresh={refresh} close={() => setEd(null)} />}
    {busy > 0 && <div class="a-load" />}
  </>;
}
