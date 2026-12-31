import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { haptic, openChat } from './tg';
import { FULL_LATER, SHARP_LATER, SHARP_NOW, SMALL_LATER, SMALL_NOW, calmDown, want } from './preload';
import logo from './generated/logo.svg?inline';
import hero from './generated/hero.webp';
import { fullOf, smallOf, thumbOf } from './photo';
import { editor, load, set, useStore } from './store';
import { Admin } from './admin';
import { askRole, knownRole } from './api';
import { Snow } from './snow';
import { MusicButton, MusicSheet } from './music-ui';
import { tune as tuneMusic } from './music';
import { allSizes, sizeTokens } from './format';
import { Grid, GearIcon, HangerIcon, HeartIcon, Toast, TuneIcon } from './ui';
import { Filters, type Filter } from './filters';
import { Product } from './product';
import type { Item } from './types';

type Tab = 'stock' | 'favs';
/** Шапка: фото с аватарки канала. Меч на фото стоит ровно за буквой «t» логотипа. */
const Logo = ({ sale = 0, ban = '' }: { sale?: number; ban?: string }) => <header class="top"><img class="hero" src={hero} alt="" decoding="async" ref={(el) => { if (el?.complete && el.naturalWidth) el.classList.add('on'); }} onLoad={(e) => (e.currentTarget as HTMLElement).classList.add('on')} /><img class="logo" src={logo} width="1080" height="276" alt="wertiśo" />{ban && <p class="ban">{ban}</p>}{sale > 0 && <p class="top-s">Сейчас скидка {sale}%</p>}</header>;
const colsFor = (w: number) => (w >= 1100 ? 5 : w >= 820 ? 4 : w >= 560 ? 3 : 2);
function useCols() { const [c, s] = useState(colsFor(innerWidth)); useEffect(() => { const f = () => s(colsFor(innerWidth)); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []); return c; }

function Rail({ cats, value, pick, tuned, tune, music }: { music: () => void; cats: { id: number; t: string }[]; value: number; pick: (id: number) => void; tuned: boolean; tune: () => void }) {
  const box = useRef<HTMLDivElement>(null), blade = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = box.current!.querySelector<HTMLElement>('[aria-pressed="true"]'); if (!el) return;
    blade.current!.style.transform = `translateX(${el.offsetLeft + 12}px)`; blade.current!.style.width = `${el.offsetWidth - 24}px`;
    box.current!.scrollTo({ left: el.offsetLeft - (box.current!.clientWidth - el.offsetWidth) / 2, behavior: 'smooth' });
  }, [value, cats]);
  return (
    <nav class="rail" aria-label="Категории">
      <div class="rail-s" ref={box}>
        {[{ id: 0, t: 'Всё' }, ...cats].map((c) => <button type="button" key={c.id} aria-pressed={c.id === value} onClick={() => { if (c.id !== value) { haptic.pick(); pick(c.id); } }}>{c.t}</button>)}
        <span class="blade" ref={blade} />
      </div>
      <MusicButton open={music} />
      <button type="button" class={`tune${tuned ? ' on' : ''}`} aria-label="Размер и порядок" onClick={tune}><TuneIcon /></button>
    </nav>
  );
}

export function App({ onReady, revealed }: { onReady: () => void; revealed: boolean }) {
  const ready = useStore((s) => s.ready), error = useStore((s) => s.error), items = useStore((s) => s.items), cats = useStore((s) => s.cats), favs = useStore((s) => s.favs), opts = useStore((s) => s.set);
  const [tab, setTab] = useState<Tab>('stock'); const [cat, setCat] = useState(0); const [filter, setFilter] = useState<Filter>({ sizes: [], sort: 'new' });
  const [tuning, setTuning] = useState(false), [playing, setPlaying] = useState(false); const [opened, setOpened] = useState<{ item: Item; from: HTMLElement | null } | null>(null);
  const cols = useCols(); const scrim = useRef<HTMLDivElement>(null); const stockBox = useRef<HTMLDivElement>(null), favBox = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => { if (ready || error) onReady(); }, [ready, error]);
  // Ссылка на конкретную вещь: ?p=12 от бота
  const deep = useRef(Number(new URLSearchParams(location.search).get('p')) || 0);
  useEffect(() => { if (!revealed || !ready || !deep.current) return; const it = items.find((i) => i.id === deep.current); if (it) { deep.current = 0; setOpened({ item: it, from: null }); } }, [revealed, ready, items]);

  const [admin, setAdmin] = useState(knownRole), [desk, setDesk] = useState(-1);
  useEffect(() => { if (!revealed) return; const t = setTimeout(() => askRole(editor).then((a) => { setAdmin(a); if (a && editor) setDesk((d) => (d < 0 ? 0 : d)); }, () => { if (editor) setAdmin(true); }), editor ? 0 : 2500); return () => clearTimeout(t); }, [revealed]);
  const songs = JSON.stringify(opts.music ?? null); useEffect(() => { if (revealed) tuneMusic(opts.music); }, [revealed, songs]);
  const live = useMemo(() => items.filter((i) => !i.x), [items]);
  const shownCats = useMemo(() => cats.filter((c) => live.some((i) => i.c === c.id)), [cats, live]);
  const inCat = useMemo(() => (cat ? live.filter((i) => i.c === cat) : live), [live, cat]);
  const list = useMemo(() => {
    let r = filter.sizes.length ? inCat.filter((i) => sizeTokens(i.s).some((s) => filter.sizes.includes(s))) : inCat;
    if (filter.sort !== 'new') r = [...r].sort((a, b) => (a.p && b.p ? (filter.sort === 'cheap' ? a.p - b.p : b.p - a.p) : a.p ? -1 : b.p ? 1 : 0));
    return r;
  }, [inCat, filter]);
  const liked = useMemo(() => favs.map((id) => items.find((i) => i.id === id)).filter((i): i is Item => !!i), [favs, items]);

  // Когда шапка уехала, под кнопками Telegram появляется подложка
  const shade = () => { const el = tab === 'stock' ? stockBox.current : favBox.current; if (el) scrim.current?.classList.toggle('on', el.scrollTop > el.querySelector<HTMLElement>('.top')!.offsetHeight - scrim.current.offsetHeight - 1); };
  useEffect(shade, [tab]);
  // Очередь: лёгкие превью ближайших вещей, затем всей ленты. Чёткие версии видимых просит сама карточка
  useEffect(() => { if (!revealed) return; const all = [...new Set([...list, ...items])]; all.forEach((it, n) => void want(smallOf(it.ph[0]), n < 14 ? SMALL_NOW : SMALL_LATER)); all.forEach((it) => void want(thumbOf(it.ph[0]), SHARP_LATER)); }, [revealed, list, items]);
  const settle = useRef(0);
  const ahead = () => { clearTimeout(settle.current); settle.current = window.setTimeout(() => {
    const el = tab === 'stock' ? stockBox.current : favBox.current; if (!el) return; calmDown(); const h = el.clientHeight;
    for (const c of el.querySelectorAll<HTMLElement>('.card')) { const r = c.getBoundingClientRect(); if (r.bottom < -h || r.top > h * 2) continue; const it = items.find((x) => x.id === Number(c.dataset.id)); if (!it) continue; const seen = r.bottom > 0 && r.top < h; void want(smallOf(it.ph[0]), SMALL_NOW); if (seen) { void want(thumbOf(it.ph[0]), SHARP_NOW); void want(fullOf(it.ph[0]), FULL_LATER); } }
  }, 140); };
  useEffect(() => { if (revealed) ahead(); }, [revealed, tab, list]);
  const top = (el: HTMLElement | null, smooth = true) => el?.scrollTo({ top: 0, behavior: smooth ? 'smooth' : 'auto' });
  const toRail = () => { const el = stockBox.current; const r = el?.querySelector<HTMLElement>('.rail'); if (el && r && el.scrollTop > r.offsetTop) el.scrollTop = el.querySelector<HTMLElement>('.top')!.offsetHeight; };
  const pickTab = (t: Tab) => { if (t === tab) return top(t === 'stock' ? stockBox.current : favBox.current); haptic.pick(); setTab(t); };
  const open = (item: Item, el: HTMLElement) => { haptic.tap(); setOpened({ item, from: el }); };

  return (
    <div class={`app${revealed ? ' in' : ''}`}>
      <div class="scrim" ref={scrim} />
      <main class="track" data-tab={tab}>
        <div class="page" ref={stockBox} onScroll={() => { shade(); ahead(); }} inert={tab !== 'stock' || !!opened || desk >= 0}>
          <Logo sale={opts.sale} ban={opts.banner} />
          {ready ? <>
            <Rail cats={shownCats} value={cat} pick={(id) => { setCat(id); toRail(); }} tuned={filter.sizes.length > 0 || filter.sort !== 'new'} tune={() => { haptic.tap(); setTuning(true); }} music={() => setPlaying(true)} />
            {list.length ? <div class="field" key={`f${cat}|${filter.sizes}|${filter.sort}|${cols}`}><Grid key={`${cat}|${filter.sizes}|${filter.sort}|${cols}`} items={list} cols={cols} open={open} live={revealed} eager={6} /></div>
              : <div class="empty"><p>{live.length ? 'В таком размере сейчас ничего нет.' : 'Сейчас всё продано. Новые вещи появятся тут сразу после поста в канале.'}</p>
                {live.length > 0 && <button type="button" class="ghost" onClick={() => { haptic.tap(); setCat(0); setFilter({ sizes: [], sort: 'new' }); }}>Показать все вещи</button>}</div>}
            {list.length > 0 && <footer class="end"><p>Это всё, что есть сейчас. Новые вещи сначала выходят в канале.</p><button type="button" class="ghost" onClick={() => { haptic.tap(); openChat('https://t.me/wertisomarket'); }}>Открыть канал</button></footer>}
          </> : error ? <div class="empty"><p>{error}</p><button type="button" class="ghost" onClick={() => { haptic.tap(); set({ error: '' }); void load(true); }}>Загрузить ещё раз</button></div> : null}
        </div>
        <div class="page" ref={favBox} onScroll={() => { shade(); ahead(); }} inert={tab !== 'favs' || !!opened || desk >= 0}>
          <Logo sale={opts.sale} ban={opts.banner} />
          {liked.length ? <Grid key={cols} items={liked} cols={cols} open={open} live={revealed} />
            : <div class="empty"><span class="empty-i"><HeartIcon /></span><p>Лайкни вещь, и она останется тут, даже если уйдёт вниз по каталогу.</p><button type="button" class="ghost" onClick={() => pickTab('stock')}>Смотреть наличие</button></div>}
        </div>
      </main>
      {opts.snow && revealed && !opened && desk < 0 && <Snow />}
      <nav class={`tabs${admin ? ' three' : ''}`} data-tab={tab} aria-label="Разделы">
        <span class="tabs-p" />
        <button type="button" aria-current={tab === 'stock' ? 'page' : undefined} onClick={() => pickTab('stock')}><HangerIcon />Наличие</button>
        <button type="button" aria-current={tab === 'favs' ? 'page' : undefined} onClick={() => pickTab('favs')}><HeartIcon />Избранное{liked.length > 0 && <em key={liked.length}>{liked.length}</em>}</button>
        {admin && <button type="button" class="gear" aria-label="Админка" onClick={() => { haptic.tap(); setDesk(0); }}><GearIcon /></button>}
      </nav>
      {desk >= 0 && <Admin start={desk} close={() => setDesk(-1)} />}
      {opened && <Product key={opened.item.id} item={items.find((i) => i.id === opened.item.id) ?? opened.item} from={opened.from} close={() => setOpened(null)} swap={(item) => setOpened({ item, from: null })} edit={admin ? (id) => { setOpened(null); setDesk(id); } : undefined} />}
      {playing && <MusicSheet close={() => setPlaying(false)} />}
      {tuning && <Filters value={filter} sizes={allSizes(inCat)} count={list.length} change={(f) => { setFilter(f); toRail(); }} close={() => setTuning(false)} />}
      <Toast />
    </div>
  );
}
