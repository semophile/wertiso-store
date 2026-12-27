import type { Item } from './types';
export const money = (n: number | null) => (n ? `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} ₽` : 'Цена по запросу');
export const size = (s: string) => s.replace(/-/g, '–');
export const day = (at: number) => new Date(at * 1000).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
export const plural = (n: number, a: string, b: string, c: string) => { const m = n % 100, k = n % 10; return `${n} ${m > 10 && m < 20 ? c : k === 1 ? a : k > 1 && k < 5 ? b : c}`; };

const ORDER = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'];
const rank = (s: string) => { const i = ORDER.indexOf(s); return i >= 0 ? i : 100 + parseFloat(s); };
/** «M-L» → M, L; «41-42» → 41, 42; «40, 42, 44» → по отдельности. */
export function sizeTokens(s: string): string[] {
  const out = new Set<string>();
  for (const part of s.toUpperCase().split(/[,/]/)) {
    const [a, b] = part.trim().split('-').map((x) => x.trim());
    const ia = ORDER.indexOf(a), ib = ORDER.indexOf(b ?? a);
    if (ia >= 0 && ib >= ia) for (let i = ia; i <= ib; i++) out.add(ORDER[i]);
    else if (/^\d{2}([.,]\d)?$/.test(a)) for (let n = Math.floor(parseFloat(a)); n <= Math.ceil(parseFloat(b ?? a)); n++) out.add(String(n));
  }
  return [...out];
}
export const allSizes = (items: Item[]) => [...new Set(items.flatMap((i) => sizeTokens(i.s)))].sort((a, b) => rank(a) - rank(b));
