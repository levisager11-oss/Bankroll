// Entry: the menus first (they need no 3D), then the 3D table built in the background, Toki hooks,
// and ?room=CODE.
import { render } from 'preact';
import './ui/styles.css';
import { applyProfile, go, profile, reducedMotion, setProfile, stage, stageReady, ui, whenStage } from './app';
import { unlockAudio } from './audio/sfx';
import { toki, tokiCall } from './core/toki';
import { usableDice, usableTable } from './core/looks';
import { current } from './game/session';
import { lang } from './i18n/index';
import { App } from './ui/App';
import { woodSteps } from './three/woodArt';
import { getBoard } from '../engine/boards';
import { joinRoom, onTokiHost, startJoinError } from './ui/Online';

// The 3D table (three.js) is a file of its own: it loads while the menus are already on screen.
const sceneModule = import('./three/scene');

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

/**
 * Between two pieces of work on the table: after about 40 ms of work, a moment for the browser to
 * draw and to answer taps (a message to ourselves is a new task without the timers' delay).
 */
let sliceStart = 0;
function pause(): Promise<void> {
  if (performance.now() - sliceStart < 40) return Promise.resolve();
  return new Promise((resolve) => {
    const ch = new MessageChannel();
    ch.port1.onmessage = () => {
      ch.port1.close();
      sliceStart = performance.now();
      resolve();
    };
    ch.port2.postMessage(0);
  });
}

// the 3D table (the menus still work without it)
async function buildStage(): Promise<void> {
  try {
    // the menus are on screen (a frame has been shown) before any work on the table starts
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 0))));
    // the wood pictures need no three.js: make them while its file is still downloading
    for (const step of woodSteps()) {
      await pause();
      step();
    }
    const { BoardScene } = await sceneModule;
    const p = profile.value;
    const view = current.value?.display;
    const sc = await BoardScene.create(
      document.getElementById('stage')!,
      { board: view?.config.board ?? p.setup.board, lang: lang.value, jackpot: view?.config.jackpot ?? false, saver: p.batterySaver },
      pause,
    );
    // the player may have changed things while the table was being made
    const s = current.value;
    sc.setLang(lang.value);
    sc.setSaver(profile.value.batterySaver);
    sc.setDiceLook(usableDice(profile.value.dice, profile.value.stats));
    if (s?.display) {
      sc.reducedMotion = reducedMotion();
      sc.sync(s.display);
      sc.setTableLook(s.tableLook());
    } else {
      sc.setTableLook(usableTable(profile.value.table, profile.value.stats));
      if (sc.boardId !== profile.value.setup.board) sc.setBoard(profile.value.setup.board, lang.value, false);
    }
    sc.focusOverview(null, true);
    sc.rig.idleSpin = ui.value.screen !== 'game' && !reducedMotion();
    stage.scene = sc;
  } catch (e) {
    console.warn('3D not available', e);
    stage.failed = true;
  }
  stageReady.set(true);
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
void buildStage();
// Recording mode for promo videos (?record=1, see record.ts): computers play every seat, nothing changes for players.
if (params.get('record') === '1') {
  void import('./record').then(async (m) => {
    await whenStage();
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
    stageReady: () => stageReady.value,
    ui: () => ui.value,
    board: () => (current.value?.view ? getBoard(current.value.view.config.board) : null),
  };
}
