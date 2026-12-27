type Btn = { show(): void; hide(): void; onClick(f: () => void): void; offClick(f: () => void): void };
type WebApp = {
  initData: string; platform: string;
  isVersionAtLeast(v: string): boolean; ready(): void; expand(): void; requestFullscreen?(): void; disableVerticalSwipes?(): void;
  setHeaderColor(c: string): void; setBackgroundColor(c: string): void; setBottomBarColor?(c: string): void;
  openTelegramLink(u: string): void; BackButton: Btn; onEvent(e: string, f: () => void): void;
  HapticFeedback: { impactOccurred(s: string): void; notificationOccurred(s: string): void; selectionChanged(): void };
  CloudStorage?: { getItem(k: string, cb: (e: unknown, v?: string) => void): void; setItem(k: string, v: string): void };
};
export const tg = (window as unknown as { Telegram?: { WebApp: WebApp } }).Telegram?.WebApp;
export const inTelegram = !!tg?.initData;
const mobile = tg?.platform === 'ios' || tg?.platform === 'android';

export function initTelegram() {
  if (!tg) return;
  const BG = '#0a0a0a';
  tg.expand();
  if (tg.isVersionAtLeast('6.1')) { tg.setHeaderColor(BG); tg.setBackgroundColor(BG); }
  if (tg.isVersionAtLeast('7.10')) tg.setBottomBarColor?.(BG);
  if (tg.isVersionAtLeast('7.7')) tg.disableVerticalSwipes?.();
  if (mobile && tg.isVersionAtLeast('8.0')) { try { tg.requestFullscreen?.(); } catch { /* уже на весь экран */ } }
  tg.ready();
}

const buzz = (f: () => void) => { if (inTelegram && tg!.isVersionAtLeast('6.1')) f(); };
export const haptic = {
  tap: () => buzz(() => tg!.HapticFeedback.impactOccurred('light')),
  like: () => buzz(() => tg!.HapticFeedback.impactOccurred('medium')),
  heavy: () => buzz(() => tg!.HapticFeedback.impactOccurred('heavy')),
  pick: () => buzz(() => tg!.HapticFeedback.selectionChanged()),
};

/** Хранилище Telegram: избранное одинаковое на всех устройствах человека. */
const cloud = inTelegram && tg!.isVersionAtLeast('6.9') ? tg!.CloudStorage : undefined;
export const cloudGet = (k: string) => new Promise<string>((ok) => { if (!cloud) return ok(''); try { cloud.getItem(k, (e, v) => ok(e ? '' : v ?? '')); } catch { ok(''); } });
export const cloudSet = (k: string, v: string) => { try { cloud?.setItem(k, v); } catch { /* останется локально */ } };

/** Стопка обработчиков «Назад»: закрывается верхний слой. */
const stack: (() => void)[] = [];
const back = () => stack.at(-1)?.();
export function pushBack(f: () => void) {
  stack.push(f);
  if (inTelegram && tg!.isVersionAtLeast('6.1') && stack.length === 1) { tg!.BackButton.onClick(back); tg!.BackButton.show(); }
  return () => {
    const i = stack.lastIndexOf(f); if (i >= 0) stack.splice(i, 1);
    if (!stack.length && inTelegram && tg!.isVersionAtLeast('6.1')) { tg!.BackButton.offClick(back); tg!.BackButton.hide(); }
  };
}
window.addEventListener('keydown', (e) => { if (e.key === 'Escape') back(); });
export const openChat = (url: string) => (inTelegram ? tg!.openTelegramLink(url) : void window.open(url, '_blank'));
