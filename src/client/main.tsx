// Entry: the 3D stage behind, the Preact UI on top, Toki hooks, and ?room=CODE.
import { render } from 'preact';
import './ui/styles.css';
import { applyProfile, go, profile, setProfile, stage, stageReady, ui } from './app';
import { unlockAudio } from './audio/sfx';
import { toki, tokiCall } from './core/toki';
import { usableDice, usableTable } from './core/looks';
import { current } from './game/session';
import { lang } from './i18n/index';
import { BoardScene } from './three/scene';
import { App } from './ui/App';
import { getBoard } from '../engine/boards';
import { joinRoom, onTokiHost, startJoinError } from './ui/Online';

applyProfile();

// Toki gives us the player's name: use it unless the player typed their own.
function useTokiName(name: string | null | undefined): void {
  const n = (name ?? '').trim().slice(0, 20);
  if (!n) return;
  const p = profile.value;
  if (!p.name || p.name === lastTokiName) setProfile((x) => ({ ...x, name: n }));
  lastTokiName = n;
}
let lastTokiName = '';
const tk = toki();
if (tk) {
  lastTokiName = profile.value.name;
  useTokiName(tk.name);
  tokiCall((x) => x.onName?.((n) => useTokiName(n)));
  tokiCall((x) => x.onHost?.(() => onTokiHost()));
}

// the 3D table (the menus still work without it)
const stageEl = document.getElementById('stage')!;
try {
  const sc = new BoardScene(stageEl);
  stage.scene = sc;
  sc.setBoard(profile.value.setup.board, lang.value, false);
  sc.setTableLook(usableTable(profile.value.table, profile.value.stats));
  sc.setDiceLook(usableDice(profile.value.dice, profile.value.stats));
  sc.focusOverview(null, true);
  sc.rig.idleSpin = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  stageReady.set(true);
} catch (e) {
  console.warn('3D not available', e);
  stage.failed = true;
}

// audio may only start after a tap
const unlock = () => {
  unlockAudio();
};
window.addEventListener('pointerdown', unlock, { capture: true });
window.addEventListener('keydown', unlock, { capture: true });

// ?room=CODE joins that room directly
const params = new URLSearchParams(location.search);
const roomParam = (params.get('room') ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
render(<App initialCode={roomParam || undefined} />, document.getElementById('app')!);
// Recording mode for promo videos (?record=1, see record.ts): computers play every seat, nothing changes for players.
if (params.get('record') === '1') {
  void import('./record').then((m) => {
    m.seedRandom();
    m.startRecording();
  });
}
if (roomParam) {
  go('online');
  void joinRoom(roomParam).then((err) => {
    if (err) {
      startJoinError.set(err);
      ui.set({ ...ui.value, screen: 'online' });
    }
  });
}

// read-only hook for automated checks (state only; all clicks go through the UI)
if (import.meta.env.DEV || params.has('e2e')) {
  (window as unknown as { __bankroll: unknown }).__bankroll = {
    session: () => current.value,
    view: () => current.value?.view ?? null,
    ready: () => current.value?.ready ?? false,
    scene: () => stage.scene,
    ui: () => ui.value,
    board: () => (current.value?.view ? getBoard(current.value.view.config.board) : null),
  };
}
