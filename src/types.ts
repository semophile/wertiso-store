export type Photo = { b: string; w: number; h: number; l?: string };
/** x — продано. Такие вещи видны только в избранном. */
export type Item = { id: number; t: string; d: string; s: string; p: number | null; c: number; at: number; m: number; x?: 1; ph: Photo[] };
export type Cat = { id: number; t: string };
export type Catalog = { cats: Cat[]; items: Item[] };
