import { useEffect, useRef } from 'preact/hooks';
import { haptic, pushBack } from './tg';
import { plural } from './format';

export type Sort = 'new' | 'cheap' | 'dear';
export type Filter = { sizes: string[]; sort: Sort };
const SORTS: [Sort, string][] = [['new', 'Сначала новые'], ['cheap', 'Дешевле'], ['dear', 'Дороже']];

export function Filters({ value, sizes, count, change, close }: { value: Filter; sizes: string[]; count: number; change: (f: Filter) => void; close: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const leave = () => { box.current?.classList.add('out'); setTimeout(close, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 220); };
  useEffect(() => pushBack(leave), []);
  const flip = (s: string) => { haptic.pick(); change({ ...value, sizes: value.sizes.includes(s) ? value.sizes.filter((x) => x !== s) : [...value.sizes, s] }); };
  const wear = sizes.filter((s) => !/^\d/.test(s)), feet = sizes.filter((s) => /^\d/.test(s));
  const Row = ({ t, list }: { t: string; list: string[] }) => <><h3>{t}</h3><div class="opts">{list.map((s) => <button type="button" key={s} aria-pressed={value.sizes.includes(s)} onClick={() => flip(s)}>{s}</button>)}</div></>;
  return (
    <div class="sheet" ref={box} role="dialog" aria-modal="true" aria-label="Размер и порядок">
      <div class="sheet-bg" onClick={leave} />
      <div class="sheet-in">
        {wear.length > 0 && <Row t="Одежда" list={wear} />}
        {feet.length > 0 && <Row t="Обувь" list={feet} />}
        <h3>Порядок</h3>
        <div class="opts">{SORTS.map(([k, t]) => <button type="button" key={k} aria-pressed={value.sort === k} onClick={() => { haptic.pick(); change({ ...value, sort: k }); }}>{t}</button>)}</div>
        <div class="sheet-f">
          <button type="button" class="buy" onClick={() => { haptic.tap(); leave(); }}>{count ? `Показать ${plural(count, 'вещь', 'вещи', 'вещей')}` : 'Таких вещей сейчас нет'}</button>
          {(value.sizes.length > 0 || value.sort !== 'new') && <button type="button" class="txt" onClick={() => { haptic.tap(); change({ sizes: [], sort: 'new' }); }}>Сбросить</button>}
        </div>
      </div>
    </div>
  );
}
