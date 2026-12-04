// Regression tests for bugs an independent review found before the first release.
import { describe, expect, it } from 'vitest';
import { ABSENT_AFTER, gameCounts } from '../src/client/core/rewards';
import { applyAction, createGame } from '../src/engine/game';
import type { Action, GameState, PlayerSetup } from '../src/engine/types';
import { viewFor } from '../src/engine/view';
import type { ClientMessage } from '../src/host/protocol';
import { createRoom, roomStep, type RoomInput, type RoomState } from '../src/host/roomCore';

const P = (id: string): PlayerSetup => ({ id, name: id, piece: 'taxi', color: 'red', bot: null });
type Loose = Record<string, unknown>;

function table(seed: number, config: Loose = {}) {
  const t = { r: createRoom(seed, config as never) as RoomState, now: 0 };
  const step = (i: RoomInput) => {
    const res = roomStep(t.r, i, t.now);
    t.r = res.room;
    return res;
  };
  const say = (seatId: string, msg: Loose) => step({ type: 'message', seatId, msg: msg as ClientMessage });
  const act = (seatId: string, action: Loose) => say(seatId, { type: 'action', action });
  return { t, step, say, act };
}

describe('review fixes: engine', () => {
  it('someone in debt cannot give everything away before going bankrupt', () => {
    let g: GameState = createGame({ board: 'big' }, [P('a'), P('b'), P('c')], 5);
    for (const f of [1, 3, 6]) g.fields[f].owner = 'a';
    g.players[0].cash = 10;
    g.phase = { kind: 'debt', debtor: 'a', creditor: 'b', amount: 5000, reason: 'rent', toPot: false, field: 5 } as GameState['phase'];
    const gift = applyAction(g, { type: 'proposeTrade', playerId: 'a', offer: { from: 'a', to: 'c', give: { fields: [1, 3, 6], cash: 10, passes: 0 }, take: { fields: [], cash: 0, passes: 0 } } } as Action);
    expect(gift).toMatchObject({ error: 'must cover debt' });
    // selling a field for enough cash to pay is still fine
    g.phase = { ...g.phase, amount: 300 } as GameState['phase'];
    g.players[2].cash = 2000;
    const sale = applyAction(g, { type: 'proposeTrade', playerId: 'a', offer: { from: 'a', to: 'c', give: { fields: [1], cash: 0, passes: 0 }, take: { fields: [], cash: 300, passes: 0 } } } as Action);
    expect('error' in sale).toBe(false);
    if ('error' in sale) return;
    g = sale.state;
    const done = applyAction(g, { type: 'acceptTrade', playerId: 'c' } as Action);
    expect('error' in done).toBe(false);
  });

  it('swapping one pass for one pass really swaps them', () => {
    const g = createGame({ board: 'big' }, [P('a'), P('b')], 5);
    g.players[0].passes = ['news'];
    g.players[1].passes = ['luck'];
    const offer = applyAction(g, { type: 'proposeTrade', playerId: 'a', offer: { from: 'a', to: 'b', give: { fields: [], cash: 0, passes: 1 }, take: { fields: [], cash: 0, passes: 1 } } } as Action);
    if ('error' in offer) throw new Error(offer.error);
    const done = applyAction(offer.state, { type: 'acceptTrade', playerId: 'b' } as Action);
    if ('error' in done) throw new Error(done.error);
    expect(done.state.players[0].passes).toEqual(['luck']);
    expect(done.state.players[1].passes).toEqual(['news']);
  });
});

describe('review fixes: rooms', () => {
  it('a game never waits for someone who left the lobby before the start', () => {
    const { t, step, say, act } = table(1);
    step({ type: 'join', token: 'A', name: 'A' });
    step({ type: 'join', token: 'B', name: 'B' });
    step({ type: 'disconnect', seatId: 's2' });
    say('s1', { type: 'start' });
    expect(t.r.seats[1]).toMatchObject({ connected: false, away: true });
    const turnsBefore = t.r.game!.turns;
    for (let i = 0; i < 200 && t.r.game!.turns < turnsBefore + 4; i++) {
      const g = t.r.game!;
      const cur = g.players[g.turn.current].id;
      const k = g.phase.kind;
      if (cur === 's1' && (k === 'roll' || k === 'buy' || k === 'endTurn')) act('s1', { type: k === 'roll' ? 'roll' : k === 'buy' ? 'decline' : 'endTurn' });
      else if (k === 'auction') act('s1', { type: 'passAuction' });
      else if (k === 'debt' && (g.phase as Loose).debtor === 's1') act('s1', { type: 'payDebt' });
      t.now += 5000;
      step({ type: 'tick' });
    }
    // B's turns were played for them: the game moved on several turns
    expect(t.r.game!.turns).toBeGreaterThanOrEqual(turnsBefore + 4);
    // and B can still come back into the seat
    expect(step({ type: 'join', token: 'B', name: 'B' }).seatId).toBe('s2');
    expect(t.r.seats[1]).toMatchObject({ connected: true, away: false });
  });

  it('a win against someone who left does not count for the high scores', () => {
    const { t, step, say, act } = table(3, { board: 'compact', endMode: 'rounds', rounds: 12 });
    step({ type: 'join', token: 'A', name: 'A' });
    step({ type: 'join', token: 'B', name: 'B' });
    say('s1', { type: 'start' });
    say('s2', { type: 'leave' });
    step({ type: 'disconnect', seatId: 's2' });
    let lobbyBeforeEnd = false;
    for (let i = 0; i < 3000 && t.r.game!.phase.kind !== 'gameOver'; i++) {
      const g = t.r.game!;
      const ph = g.phase as Loose & { kind: string };
      const cur = g.players[g.turn.current].id;
      let res;
      if (cur === 's1' && (ph.kind === 'roll' || ph.kind === 'endTurn')) res = act('s1', { type: ph.kind });
      else if (cur === 's1' && ph.kind === 'buy') res = act('s1', { type: 'decline' });
      else if (ph.kind === 'auction' && (ph.bidders as string[]).includes('s1') && ph.leader !== 's1') res = act('s1', { type: 'passAuction' });
      else if (ph.kind === 'debt' && ph.debtor === 's1') {
        res = act('s1', { type: 'payDebt' });
        if (res.out.some((o) => o.msg.type === 'error')) res = act('s1', { type: 'bankrupt' });
      } else {
        t.now += 5000;
        res = step({ type: 'tick' });
      }
      const types = res.out.map((o) => o.msg.type);
      const over = res.out.findIndex((o) => o.msg.type === 'update' && o.msg.events.some((e) => e.t === 'gameOver'));
      if (over >= 0) lobbyBeforeEnd = types.slice(0, over).includes('lobby');
    }
    expect(t.r.game!.phase.kind).toBe('gameOver');
    // clients learn who was absent before they learn the game is over
    expect(lobbyBeforeEnd).toBe(true);
    const b = t.r.seats.find((s) => s.id === 's2')!;
    expect(b.auto ?? 0).toBeGreaterThanOrEqual(ABSENT_AFTER);
    const v = viewFor(t.r.game!, null);
    expect(gameCounts(v, { me: 's1', online: true, abandoned: false, absent: ['s2'] })).toBe(false);
    expect(gameCounts(v, { me: 's1', online: true, abandoned: false, absent: [] })).toBe(true);
    // a rematch does not deal in the person who left
    expect(say('s1', { type: 'rematch' }).out[0].msg).toMatchObject({ type: 'error', code: 'need-two-players' });
    say('s1', { type: 'addBot', level: 'normal' });
  });

  it("what a person does never switches the computers' thinking off", () => {
    const { t, step, say, act } = table(9, { board: 'big' });
    step({ type: 'join', token: 'A', name: 'A' });
    say('s1', { type: 'addBot', level: 'hard' });
    say('s1', { type: 'start' });
    t.r.game!.fields[1].owner = 's1';
    t.r.game!.phase = { kind: 'roll' } as GameState['phase'];
    for (let i = 0; i < 90; i++) {
      act('s1', { type: 'mortgage', field: 1 });
      act('s1', { type: 'lift', field: 1 });
    }
    expect(t.r.guard.count).toBe(0);
  });
});
