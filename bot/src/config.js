import { rt } from './rt.js';
export const SELLER = 'xx3uew';
export const STOCK_CHANNEL = 'nalichwertiso';
export const STOCK_CHANNEL_ID = -1002675212458;
export const MAIN_CHANNEL = 'wertisomarket';
export const REVIEWS_CHANNEL = 'reviewswertiso';
export const APP_URL = 'https://semophile.github.io/wertiso-store/';
export const isAdmin = (id) => rt.admins.includes(Number(id));
