export type Photo = { b: string; w: number; h: number; l?: string };
/** x — продано (видно только в избранном), o — цена до скидки, k — скидка в процентах, e — замеры. */
export type Item = { id: number; t: string; d: string; s: string; p: number | null; o?: number; k?: number; e?: string; c: number; at: number; m: number; x?: 1; ph: Photo[] };
export type Cat = { id: number; t: string };
/** f — имя файла, t — название, a — исполнитель, d — длина в секундах. */
export type Track = { f: string; t: string; a?: string; d: number };
export type Settings = { music?: { vol: number; list: Track[] }; snow: boolean; manager: string; sale: number; banner: string };
export type Catalog = { set?: Settings; cats: Cat[]; items: Item[] };
