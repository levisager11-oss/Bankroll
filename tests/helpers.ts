import { applyAction, createGame } from '../src/engine/game';
import { rngStep } from '../src/engine/rng';
import type { Action, GameConfig, GameEvent, GameState, PlayerSetup } from '../src/engine/types';
import { COLORS, PIECES } from '../src/engine/types';

export function seats(n: number, bot: PlayerSetup['bot'] = null): PlayerSetup[] {
  return Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, name: `P${i + 1}`, piece: PIECES[i], color: COLORS[i], bot }));
}

export function newGame(config: Partial<GameConfig> = {}, n = 2, seed = 1): GameState {
  return createGame({ board: 'big', ...config }, seats(n), seed);
}

/** Apply an action or fail the test. */
export function act(g: GameState, a: Action): { state: GameState; events: GameEvent[] } {
  const r = applyAction(g, a);
  if ('error' in r) throw new Error(`${a.type}: ${r.error}`);
  return r;
}

export function expectError(g: GameState, a: Action): string {
  const r = applyAction(g, a);
  if (!('error' in r)) throw new Error(`expected ${a.type} to fail`);
  return r.error;
}

/** Make the next roll come out as d1, d2 (searches an RNG state). */
export function rigDice(g: GameState, d1: number, d2: number): GameState {
  for (let s = 1; ; s++) {
    const [s1, f1] = rngStep(s);
    const [, f2] = rngStep(s1);
    if (1 + Math.floor(f1 * 6) === d1 && 1 + Math.floor(f2 * 6) === d2) return { ...g, rng: s };
  }
}

/** Roll with fixed dice as the current player. */
export function roll(g: GameState, d1: number, d2: number) {
  const pid = g.players[g.turn.current].id;
  return act(rigDice(g, d1, d2), { type: 'roll', playerId: pid });
}

export function clone<T>(x: T): T {
  return JSON.parse(JSON.stringify(x)) as T;
}

/** Total money in the game minus what the bank put in and took out. */
export function moneyBalance(g: GameState): number {
  return g.players.reduce((s, p) => s + p.cash, 0) + g.jackpot - g.bank.paid + g.bank.received;
}

export function own(g: GameState, pid: string, ...fields: number[]): GameState {
  const c = clone(g);
  for (const i of fields) c.fields[i].owner = pid;
  return c;
}
