// App-wide state: which screen is open, dialogs, toasts, the profile and the 3D scene.
import { loadProfile, saveProfile, type Profile } from './core/profile';
import { Store } from './core/store';
import { lang as langStore, browserLang } from './i18n/index';
import { setMuted } from './audio/sfx';
import type { BoardScene } from './three/scene';

export type Screen = 'title' | 'setup' | 'online' | 'lobby' | 'game' | 'howto' | 'settings' | 'collection';

export type Modal =
  | { k: 'deed'; field: number }
  | { k: 'fields' }
  | { k: 'trade'; to?: string }
  | { k: 'menu' }
  | { k: 'log' }
  | { k: 'howto' }
  | { k: 'confirm'; text: string; note?: string; yes: () => void; yesLabel?: string; danger?: boolean };

export interface UiState {
  screen: Screen;
  /** Where "Back" goes from how-to and settings. */
  back: Screen;
  modal: Modal | null;
}

export const ui = new Store<UiState>({ screen: 'title', back: 'title', modal: null });

export function go(screen: Screen): void {
  const cur = ui.value;
  const side = (x: Screen) => x === 'howto' || x === 'settings' || x === 'collection';
  const back = side(screen) ? (side(cur.screen) ? cur.back : cur.screen) : cur.back;
  ui.set({ screen, back, modal: null });
}

export function openModal(m: Modal | null): void {
  ui.set({ ...ui.value, modal: m });
}

export const profile = new Store<Profile>(loadProfile());

export function setProfile(fn: (p: Profile) => Profile): void {
  const next = fn(profile.value);
  profile.set(next);
  saveProfile(next);
  applyProfile();
}

export function applyProfile(): void {
  const p = profile.value;
  const l = p.lang ?? browserLang();
  if (langStore.value !== l) langStore.set(l);
  document.documentElement.lang = l;
  setMuted(!p.sound);
}

/** Short messages at the top of the screen. */
export const toast = new Store<{ text: string; id: number } | null>(null);
let toastTimer: ReturnType<typeof setTimeout> | null = null;
export function showToast(text: string, ms = 2600): void {
  toast.set({ text, id: Date.now() });
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.set(null), ms);
}

export const stage: { scene: BoardScene | null; failed: boolean } = { scene: null, failed: false };
export const stageReady = new Store(false);

export function reducedMotion(): boolean {
  try {
    return matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}
