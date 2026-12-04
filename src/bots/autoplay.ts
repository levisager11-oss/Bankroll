// Play a whole game with computer players only (simulation and tests).
import { applyAction, createGame } from '../engine/game';
import { autoAction } from '../engine/auto';
import { mixSeed, makeRng } from '../engine/rng';
import { pendingOf } from '../engine/rules';
import type { Action, BotLevel, GameConfig, GameEvent, GameState, PlayerSetup } from '../engine/types';
import { COLORS, PIECES } from '../engine/types';
import { chooseBotAction } from './bot';

export interface BotGameResult {
  state: GameState;
  actions: number;
  events: Record<string, number>;
  /** Times a bot was overruled by the per-turn action guard. */
  guards: number;
}

/** Max actions one player may take in one turn before the guard steps in. */
export const TURN_ACTION_GUARD = 150;

export function botSeats(levels: BotLevel[]): PlayerSetup[] {
  return levels.map((bot, i) => ({ id: `p${i + 1}`, name: `Computer ${i + 1}`, piece: PIECES[i], color: COLORS[i], bot }));
}

export function playBotGame(config: Partial<GameConfig>, levels: BotLevel[], seed: number, onEvents?: (e: GameEvent[]) => void): BotGameResult {
  let g = createGame(config, botSeats(levels), seed);
  const rng = makeRng(mixSeed(seed, 7));
  const events: Record<string, number> = {};
  let actions = 0;
  let guards = 0;
  let turnKey = -1;
  let turnActions = 0;
  while (g.phase.kind !== 'gameOver') {
    const pending = pendingOf(g);
    const who = pending[Math.floor(rng() * pending.length)];
    if (g.turns !== turnKey) {
      turnKey = g.turns;
      turnActions = 0;
    }
    turnActions++;
    let a: Action | null;
    if (turnActions > TURN_ACTION_GUARD) {
      guards++;
      a = autoAction(g, who.playerId);
    } else {
      const p = g.players.find((x) => x.id === who.playerId)!;
      a = chooseBotAction(g, p.id, p.bot ?? 'normal', rng);
    }
    if (!a) throw new Error(`no action for ${who.playerId} in ${g.phase.kind}`);
    const r = applyAction(g, a);
    if ('error' in r) throw new Error(`illegal bot action ${JSON.stringify(a)}: ${r.error}`);
    g = r.state;
    actions++;
    for (const e of r.events) events[e.t] = (events[e.t] ?? 0) + 1;
    onEvents?.(r.events);
    if (actions > 200000) throw new Error('game did not end');
  }
  return { state: g, actions, events, guards };
}
