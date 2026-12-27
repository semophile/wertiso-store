import { useState } from 'preact/hooks';
import { BASE } from './store';
import type { Photo } from './types';

/** full — исходный файл без пережатия поверх уже загруженного превью. */
export function Img({ p, full = false, eager = false, alt = '' }: { p: Photo; full?: boolean; eager?: boolean; alt?: string }) {
  const [on, setOn] = useState(false); const [bad, setBad] = useState(0);
  const thumb = `${BASE}p/${p.b}.webp`, big = `${BASE}p/${p.b}.jpg`, url = full ? big : thumb;
  const under = full ? thumb : p.l ? `data:image/webp;base64,${p.l}` : undefined;
  return (
    <span class={`im${on ? ' on' : ''}`} data-full={big} data-thumb={thumb} style={{ aspectRatio: `${p.w}/${p.h}` }}>
      {under && <span class={full ? 'im-under' : 'im-under blur'} style={{ backgroundImage: `url("${under}")` }} />}
      <img key={url} src={bad ? `${url}?r=${bad}` : url} width={p.w} height={p.h} alt={alt} draggable={false} decoding="async" loading={eager || full ? 'eager' : 'lazy'} fetchpriority={eager ? 'high' : 'auto'}
        ref={(el) => { if (el?.complete && el.naturalWidth) setOn(true); }} onLoad={() => setOn(true)} onError={() => { if (bad < 2) setTimeout(() => setBad(bad + 1), 900); }} />
    </span>
  );
}
