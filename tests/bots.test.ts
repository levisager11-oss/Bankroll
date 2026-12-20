import { describe, expect, it } from 'vitest';
import { chooseBotAction, findTrade } from '../src/bots/bot';
import { playBotGame } from '../src/bots/autoplay';
import { tradeValue, PROFILES } from '../src/bots/value';
import { applyAction, createGame } from '../src/engine/game';
import { makeRng } from '../src/engine/rng';
import { pendingOf } from '../src/engine/rules';
import type { BotLevel } from '../src/engine/types';
import { BOARD_IDS } from '../src/engine/types';
import { viewFor } from '../src/engine/view';
import { own, seats } from './helpers';

describe('bots', () => {
  it('play whole games on both boards with 2 to 8 players without illegal moves', () => {
    const levels: BotLevel[] = ['easy', 'normal', 'hard'];
    let trades = 0;
    for (const board of BOARD_IDS) {
      for (const n of [2, 3, 5, 8]) {
        for (let k = 0; k < 3; k++) {
          const r = playBotGame({ board, jackpot: k === 1, auctions: k !== 2 }, Array.from({ length: n }, (_, i) => levels[(i + k) % 3]), n * 100 + k);
          expect(r.state.phase.kind).toBe('gameOver');
          expect(r.guards).toBe(0);
          trades += r.events.tradeAccepted ?? 0;
        }
      }
    }
    expect(trades).toBeGreaterThan(0);
  });

  it('are deterministic for a seed', () => {
    const a = playBotGame({ board: 'compact' }, ['hard', 'normal', 'easy'], 77);
    const b = playBotGame({ board: 'compact' }, ['hard', 'normal', 'easy'], 77);
    expect(b.state).toEqual(a.state);
  });

  it('decide the same on a view as on the full state', () => {
    let g = createGame({}, seats(4, 'hard'), 3);
    for (let k = 0; k < 400 && g.phase.kind !== 'gameOver'; k++) {
      const pid = pendingOf(g)[0].playerId;
      const a = chooseBotAction(g, pid, 'hard', makeRng(k));
      expect(chooseBotAction(viewFor(g, pid), pid, 'hard', makeRng(k))).toEqual(a);
      const r = applyAction(g, a!);
      if ('error' in r) throw new Error(r.error);
      g = r.state;
    }
  });

  it('returns null when it is not their move', () => {
    const g = createGame({}, seats(2, 'normal'), 1);
    expect(chooseBotAction(g, 'p2', 'normal', makeRng(1))).toBeNull();
  });

  it('proposes a trade that completes its district and looks fair to the other side', () => {
    let g = createGame({}, seats(3, 'hard'), 1);
    g = own(g, 'p1', 6, 7, 1);
    g = own(g, 'p2', 9, 2);
    const offer = findTrade(g, 'p1', 'hard');
    expect(offer).not.toBeNull();
    expect(offer!.take.fields).toEqual([9]);
    expect(tradeValue(g, offer!, 'p2', PROFILES.hard)).toBeGreaterThan(PROFILES.hard.margin);
  });

  it('hard refuses to hand over a monopoly for nothing', () => {
    let g = createGame({}, seats(2, 'hard'), 1);
    g = own(g, 'p1', 6, 7);
    g = own(g, 'p2', 9);
    g.phase = { kind: 'trade', offer: { from: 'p1', to: 'p2', give: { fields: [], cash: 10, passes: 0 }, take: { fields: [9], cash: 0, passes: 0 } }, resume: { kind: 'roll' } };
    expect(chooseBotAction(g, 'p2', 'hard', makeRng(1))).toEqual({ type: 'declineTrade', playerId: 'p2' });
  });
});
