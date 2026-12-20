import { describe, expect, it } from 'vitest';
import { applyAction, createGame } from '../src/engine/game';
import { legalActions } from '../src/engine/legal';
import { makeRng } from '../src/engine/rng';
import { boardOf, ownedFields, pendingOf } from '../src/engine/rules';
import type { Action, GameState } from '../src/engine/types';
import { BOARD_IDS } from '../src/engine/types';
import { moneyBalance, seats } from './helpers';

function pickOne<T>(rng: () => number, xs: T[]): T {
  return xs[Math.floor(rng() * xs.length)];
}

function randomAction(g: GameState, rng: () => number): Action {
  if (rng() < 0.03) return { type: 'timeout', kind: pickOne(rng, ['auction', 'trade', 'turn'] as const) };
  const pid = pickOne(rng, pendingOf(g)).playerId;
  if (rng() < 0.03) {
    // garbage from a random player: must be rejected cleanly or be legal
    const other = pickOne(rng, g.players).id;
    return pickOne(rng, [
      { type: 'roll', playerId: other },
      { type: 'build', playerId: other, field: Math.floor(rng() * 50) - 5 },
      { type: 'bid', playerId: other, amount: Math.floor(rng() * 3000) - 100 },
      { type: 'payDebt', playerId: other },
      { type: 'proposeTrade', playerId: other, offer: { from: other, to: 'nobody', give: { fields: [1, 1], cash: -5, passes: 9 }, take: { fields: [], cash: 0, passes: 0 } } },
    ] as Action[]);
  }
  const L = legalActions(g, pid);
  const opts: Action[] = [];
  const add = (a: Action, w = 1) => {
    for (let i = 0; i < w; i++) opts.push(a);
  };
  if (L.roll) add({ type: 'roll', playerId: pid }, 6);
  if (L.payFine !== null) add({ type: 'payFine', playerId: pid });
  if (L.usePass) add({ type: 'usePass', playerId: pid });
  if (L.buy?.affordable) add({ type: 'buy', playerId: pid }, 4);
  if (L.decline) add({ type: 'decline', playerId: pid }, 2);
  if (L.bid) add({ type: 'bid', playerId: pid, amount: L.bid.min + Math.floor(rng() * Math.min(200, L.bid.max - L.bid.min + 1)) }, 2);
  if (L.passAuction) add({ type: 'passAuction', playerId: pid }, 2);
  for (const b of L.build) add({ type: 'build', playerId: pid, field: b.field }, 2);
  for (const s of L.sell) add({ type: 'sell', playerId: pid, field: s.field });
  for (const m of L.mortgage) add({ type: 'mortgage', playerId: pid, field: m.field });
  for (const l of L.lift) add({ type: 'lift', playerId: pid, field: l.field });
  if (L.trade && rng() < 0.3) {
    const to = pickOne(rng, L.trade.targets);
    const mine = ownedFields(g, pid).filter(() => rng() < 0.3);
    const theirs = ownedFields(g, to).filter(() => rng() < 0.3);
    const me = g.players.find((p) => p.id === pid)!;
    const them = g.players.find((p) => p.id === to)!;
    add({
      type: 'proposeTrade',
      playerId: pid,
      offer: {
        from: pid,
        to,
        give: { fields: mine, cash: Math.floor(rng() * me.cash * 0.3), passes: me.passes.length && rng() < 0.5 ? 1 : 0 },
        take: { fields: theirs, cash: Math.floor(rng() * them.cash * 0.3), passes: 0 },
      },
    });
  }
  if (L.answerTrade) {
    add({ type: 'acceptTrade', playerId: pid }, 2);
    add({ type: 'declineTrade', playerId: pid });
  }
  if (L.payDebt?.canPay) add({ type: 'payDebt', playerId: pid }, 4);
  if (L.bankrupt && (!opts.length || rng() < 0.2)) add({ type: 'bankrupt', playerId: pid });
  if (L.endTurn) add({ type: 'endTurn', playerId: pid }, 5);
  return opts.length ? pickOne(rng, opts) : { type: 'timeout', kind: 'turn' };
}

function checkInvariants(g: GameState, balance: number): void {
  expect(moneyBalance(g)).toBe(balance);
  const b = boardOf(g);
  for (const p of g.players) {
    expect(p.cash).toBeGreaterThanOrEqual(0);
    expect(Number.isInteger(p.cash)).toBe(true);
    if (p.bankrupt) expect(ownedFields(g, p.id)).toEqual([]);
  }
  for (const d of b.districts) {
    const fs = d.fields.map((i) => g.fields[i]);
    const counts = fs.map((f) => f.buildings);
    if (Math.max(...counts) > 0) {
      expect(new Set(fs.map((f) => f.owner)).size).toBe(1);
      expect(fs.some((f) => f.mortgaged)).toBe(false);
      expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
    }
  }
  if (g.phase.kind !== 'gameOver') expect(pendingOf(g).length).toBeGreaterThan(0);
}

describe('fuzz', () => {
  it('random legal and illegal actions never break the rules and every game ends', () => {
    let total = 0;
    for (let k = 0; k < 30; k++) {
      const rng = makeRng(1234 + k);
      const n = 2 + (k % 7);
      let g = createGame(
        { board: BOARD_IDS[k % BOARD_IDS.length], jackpot: k % 3 === 0, auctions: k % 4 !== 1, endMode: k % 5 === 0 ? 'rounds' : 'lastStanding', rounds: 12 },
        seats(n),
        k,
      );
      const balance = moneyBalance(g);
      let steps = 0;
      while (g.phase.kind !== 'gameOver') {
        const a = randomAction(g, rng);
        const r = applyAction(g, a);
        steps++;
        if ('error' in r) {
          expect(r.error).not.toMatch(/^rejected/); // an exception inside the engine
          continue;
        }
        g = r.state;
        total++;
        checkInvariants(g, balance);
        if (total % 97 === 0) expect(JSON.parse(JSON.stringify(g))).toStrictEqual(g);
        if (steps > 60000) throw new Error(`game ${k} did not end`);
      }
      expect(g.winner).not.toBeNull();
    }
    expect(total).toBeGreaterThan(5000);
  }, 60000);
});
