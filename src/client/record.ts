// Recording mode for promo videos (?record=1&scene=<n>&seed=<number>).
// Only loaded with ?record=1 (see main.tsx): normal players never run this. It starts a local game
// in which every seat is played by the computer, with no interface on screen, so the 3D table
// shows dice, pieces and buildings by themselves. It tells the recorder in toki-clips
// (github.com/levisager11-oss/toki-clips, RECORDING.md) what happens via `window.__record`.
import { chooseBotAction } from '../bots/bot';
import type { Action, BotLevel, GameConfig } from '../engine/types';
import { go, setProfile, stage } from './app';
import { Session, current, setSession } from './game/session';

interface SceneInfo { id: number; name: string; about: string }
interface Scene extends SceneInfo { config: Partial<GameConfig>; bots: BotLevel[] }
interface Moment { t: number; kind: string; text: string }

const SCENES: Scene[] = [
  { id: 0, name: 'opening', config: { board: 'big', startMoney: 'normal' }, bots: ['normal', 'normal', 'hard'], about: 'A 3D board game on a wooden table: four players roll the dice, their pieces hop around the city board and they buy their first streets.' },
  { id: 1, name: 'small-board', config: { board: 'compact', startMoney: 'high' }, bots: ['normal', 'hard'], about: 'Three players race around the small board: dice roll, pieces jump from field to field, streets are bought and the first shops rise.' },
  { id: 2, name: 'crowded', config: { board: 'big', startMoney: 'normal' }, bots: ['easy', 'normal', 'normal', 'hard', 'hard'], about: 'Six players crowd the big city board: dice fly, pieces hop past each other and the money changes hands.' },
  { id: 3, name: 'rich', config: { board: 'compact', startMoney: 'high' }, bots: ['hard', 'hard', 'hard'], about: 'Four rich players buy fast on the small board, complete districts and build shops and towers.' },
];

/** A small seeded random number generator, so a seed always gives the same video. */
function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Seeds Math.random; main.tsx calls this before the game starts. */
export function seedRandom(): void {
  const seed = Math.floor(Number(new URLSearchParams(location.search).get('seed') ?? 1)) || 1;
  Math.random = mulberry32(seed * 7919 + 13);
}


export function startRecording(): void {
  const q = new URLSearchParams(location.search);
  const sceneId = Math.max(0, Math.min(SCENES.length - 1, Number(q.get('scene') ?? 0) || 0));
  const seed = Math.floor(Number(q.get('seed') ?? 1)) || 1;
  const scene = SCENES[sceneId];
  const moments: Moment[] = [];
  const rec = {
    ready: false,
    canvas: (stage.scene ? document.querySelector('#stage canvas') : null) as HTMLCanvasElement | null,
    scene: { id: scene.id, name: scene.name, about: scene.about },
    scenes: SCENES.map(({ id, name, about }) => ({ id, name, about })),
    seed,
    moments,
    stats: {} as Record<string, number>,
  };
  (window as unknown as { __record: typeof rec }).__record = rec;

  // Nothing but the table: the menus, buttons and panels stay hidden.
  const style = document.createElement('style');
  style.textContent = '#app{display:none!important}';
  document.head.append(style);

  // The camera keeps room for the panels at the edges; with no panels the board gets the whole picture.
  const rig = stage.scene?.rig;
  if (rig) {
    rig.setInsets({ top: 0, right: 0, bottom: 0, left: 0 });
    rig.setInsets = () => {};
  }

  // Fast animations, so a video shows many turns.
  setProfile((p) => ({ ...p, speed: 'fast' }));
  const s = Session.startLocal({ ...scene.config, auctions: true, jackpot: true, turnTimer: 0 } as Partial<GameConfig>, scene.bots);
  setSession(s);
  go('game');

  const rng = mulberry32(seed * 31 + 5);
  let t0: number | null = null;
  const now = () => (t0 == null ? 0 : (performance.now() - t0) / 1000);
  const seen = new Set<number>();
  let lastSeq = -1;
  let waitUntil = 0;
  const watch = () => {
    const ses = current.value;
    const v = ses?.view;
    if (ses && v) {
      if (t0 == null && ses.display && v.turns >= 0) { t0 = performance.now(); rec.ready = true; }
      // The player's own seat is played by the computer too (the other seats already are).
      const me = ses.seatId;
      if (me && ses.ready && v.pending.some((p) => p.playerId === me) && performance.now() >= waitUntil && v.seq !== lastSeq) {
        lastSeq = v.seq;
        const a = chooseBotAction(v, me, 'normal', rng);
        if (a && a.type !== 'timeout') {
          const { playerId: _drop, ...rest } = a as Action & { playerId: string };
          void _drop;
          ses.act(rest as never);
          waitUntil = performance.now() + 350;
        }
      }
      // Moments from the game log.
      for (const line of ses.log) {
        if (seen.has(line.id)) continue;
        seen.add(line.id);
        if (t0 != null) moments.push({ t: +now().toFixed(2), kind: 'log', text: line.text.slice(0, 120) });
      }
      rec.stats = { turns: v.turns, players: v.players.length };
    }
    requestAnimationFrame(watch);
  };
  requestAnimationFrame(watch);
}
