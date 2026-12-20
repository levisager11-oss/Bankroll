import { describe, expect, it } from 'vitest';
import { autoAction } from '../src/engine/auto';
import type { GameView } from '../src/engine/types';
import { LocalHost, type Clock } from '../src/host/localHost';
import type { HostMessage } from '../src/host/protocol';
import { TIMINGS } from '../src/host/protocol';
import { createRoom, roomStep, type RoomState } from '../src/host/roomCore';

class ManualClock implements Clock {
  t = 1_000_000;
  private timers: { id: number; at: number; fn: () => void }[] = [];
  private nextId = 1;
  now() {
    return this.t;
  }
  setTimeout(fn: () => void, ms: number) {
    const id = this.nextId++;
    this.timers.push({ id, at: this.t + ms, fn });
    return id;
  }
  clearTimeout(h: unknown) {
    this.timers = this.timers.filter((x) => x.id !== h);
  }
  advance(ms: number) {
    const end = this.t + ms;
    for (;;) {
      const due = this.timers.filter((x) => x.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      this.timers = this.timers.filter((x) => x !== due);
      this.t = due.at;
      due.fn();
    }
    this.t = end;
  }
  /** Advance in steps until pred holds (or the time budget runs out). */
  runUntil(pred: () => boolean, budget = 50_000_000, step = 1000) {
    for (let used = 0; used < budget && !pred(); used += step) this.advance(step);
  }
}

interface Client {
  msgs: HostMessage[];
  seat: () => string | null;
  view: () => GameView | null;
}

/** A client that records messages; with `auto` it plays safe moves at once. */
function client(host: LocalHost, token = 'me', auto = false): Client {
  const msgs: HostMessage[] = [];
  let seat: string | null = null;
  let view: GameView | null = null;
  host.subscribe((m) => {
    msgs.push(m);
    if (m.type === 'welcome') seat = m.seatId;
    if (m.type === 'update') {
      view = m.view;
      if (auto && seat && view.pending.some((p) => p.playerId === seat)) {
        const a = autoAction(view, seat);
        if (a) host.send({ type: 'action', action: a });
      }
    }
  });
  host.connect();
  host.send({ type: 'join', name: 'Ann', token, piece: 'tram', color: 'teal' });
  return { msgs, seat: () => seat, view: () => view };
}

function botsGame(opts: { auto?: boolean; turnTimer?: number; bots?: number; board?: 'compact' | 'big'; seed?: number } = {}) {
  const clock = new ManualClock();
  const host = new LocalHost({ seed: opts.seed ?? 42, clock });
  const c = client(host, 'me', opts.auto ?? false);
  host.send({ type: 'setConfig', config: { board: opts.board ?? 'compact', turnTimer: opts.turnTimer ?? 0, speed: 'fast' } });
  for (let i = 0; i < (opts.bots ?? 3); i++) host.send({ type: 'addBot', level: (['easy', 'normal', 'hard'] as const)[i % 3] });
  host.send({ type: 'start' });
  return { clock, host, c };
}

describe('roomCore lobby', () => {
  it('join, host seat, bots, config, start', () => {
    let room: RoomState = createRoom(1);
    let res = roomStep(room, { type: 'join', token: 'a', name: '  Ann  ', piece: 'tram' }, 0);
    expect(res.seatId).toBe('s1');
    expect(res.out[0]).toEqual({ to: 's1', msg: { type: 'welcome', seatId: 's1' } });
    room = res.room;
    res = roomStep(room, { type: 'join', token: 'b', name: 'Bob', piece: 'tram' }, 0);
    room = res.room;
    expect(room.seats.map((s) => [s.name, s.piece])).toEqual([['Ann', 'tram'], ['Bob', 'taxi']]);
    expect(room.hostSeat).toBe('s1');
    res = roomStep(room, { type: 'message', seatId: 's2', msg: { type: 'setConfig', config: { board: 'compact' } } }, 0);
    expect(res.out[0].msg).toMatchObject({ type: 'error', code: 'not-allowed' });
    room = roomStep(room, { type: 'message', seatId: 's1', msg: { type: 'setConfig', config: { board: 'compact', rounds: 30, endMode: 'rounds' } } }, 0).room;
    room = roomStep(room, { type: 'message', seatId: 's1', msg: { type: 'addBot', level: 'hard' } }, 0).room;
    expect(room.seats[2]).toMatchObject({ name: 'Computer 1', bot: 'hard', token: null });
    const lobbyMsg = roomStep(room, { type: 'message', seatId: 's1', msg: { type: 'setSeat', name: 'Anna' } }, 0).out[0].msg;
    expect(JSON.stringify(lobbyMsg)).not.toContain('"token"');
    res = roomStep(room, { type: 'message', seatId: 's1', msg: { type: 'start' } }, 0);
    room = res.room;
    expect(room.phase).toBe('game');
    expect(room.game!.config).toMatchObject({ board: 'compact', rounds: 30, endMode: 'rounds' });
    const upd = res.out.find((o) => o.msg.type === 'update')!.msg as Extract<HostMessage, { type: 'update' }>;
    expect(upd.events[0]).toMatchObject({ t: 'gameStarted' });
    // nobody new during a game, but the same token rejoins
    expect(roomStep(room, { type: 'join', token: 'zzz', name: 'Late' }, 0).out[0].msg).toMatchObject({ code: 'game-running' });
    expect(roomStep(room, { type: 'join', token: 'b', name: 'Bob' }, 0).seatId).toBe('s2');
    // actions are always for the sender's own seat
    const bad = roomStep(room, { type: 'message', seatId: 's2', msg: { type: 'action', action: { type: 'roll', playerId: 's1' } } }, 0);
    expect(bad.out[0].msg).toMatchObject({ type: 'error', code: 'illegal' });
    const timeout = roomStep(room, { type: 'message', seatId: 's1', msg: { type: 'action', action: { type: 'timeout', kind: 'turn' } } }, 0);
    expect(timeout.out[0].msg).toMatchObject({ type: 'error', code: 'bad-action' });
  });

  it('two players never share a name', () => {
    let room: RoomState = createRoom(1);
    for (const token of ['a', 'b', 'c']) room = roomStep(room, { type: 'join', token, name: 'Player' }, 0).room;
    expect(room.seats.map((s) => s.name)).toEqual(['Player', 'Player 2', 'Player 3']);
    room = roomStep(room, { type: 'message', seatId: 's3', msg: { type: 'setSeat', name: 'player' } }, 0).room;
    expect(room.seats[2].name).toBe('player 3');
    room = roomStep(room, { type: 'message', seatId: 's3', msg: { type: 'setSeat', name: 'Twenty characters ok' } }, 0).room;
    room = roomStep(room, { type: 'message', seatId: 's2', msg: { type: 'setSeat', name: 'Twenty characters ok' } }, 0).room;
    expect(room.seats[1].name).toBe('Twenty characters 2');
    // keeping your own name is fine
    room = roomStep(room, { type: 'message', seatId: 's1', msg: { type: 'setSeat', name: 'Player' } }, 0).room;
    expect(room.seats[0].name).toBe('Player');
  });

  it('kick during a game hands the seat to a computer player', () => {
    let room = createRoom(1);
    room = roomStep(room, { type: 'join', token: 'a', name: 'A' }, 0).room;
    room = roomStep(room, { type: 'join', token: 'b', name: 'B' }, 0).room;
    room = roomStep(room, { type: 'message', seatId: 's1', msg: { type: 'start' } }, 0).room;
    const res = roomStep(room, { type: 'message', seatId: 's1', msg: { type: 'kick', seatId: 's2' } }, 0);
    expect(res.out[0]).toEqual({ to: 's2', msg: { type: 'kicked' } });
    expect(res.room.seats[1]).toMatchObject({ bot: 'normal', token: null });
    expect(res.room.game!.players[1].bot).toBe('normal');
  });
});

describe('local host', () => {
  it('plays a whole game against computer players', () => {
    const { clock, c } = botsGame({ auto: true });
    clock.runUntil(() => c.view()?.phase.kind === 'gameOver');
    const v = c.view()!;
    expect(v.phase.kind).toBe('gameOver');
    expect(v.winner).not.toBeNull();
    expect(c.msgs.filter((m) => m.type === 'error')).toEqual([]);
  });

  it('bots wait their natural delay', () => {
    const { clock, host, c } = botsGame({ auto: false });
    // human seat s1 moves first: roll by hand
    host.send({ type: 'action', action: { type: 'roll', playerId: 'x' } });
    const seqAfterHuman = () => c.view()!.seq;
    // finish the human's turn with safe moves
    for (let k = 0; k < 10 && c.view()!.pending.some((p) => p.playerId === c.seat()); k++) {
      host.send({ type: 'action', action: autoAction(c.view()!, c.seat()!)! });
    }
    const s0 = seqAfterHuman();
    expect(c.view()!.turn.current).toBe(1);
    clock.advance(TIMINGS.bot.fast - 1);
    expect(c.view()!.seq).toBe(s0);
    clock.advance(1);
    expect(c.view()!.seq).toBe(s0 + 1);
  });

  it('turn timer: timeouts play for the human; after 3 misses they count as away', () => {
    const { clock, c, host } = botsGame({ turnTimer: 10 });
    const timer = c.msgs.filter((m) => m.type === 'timer').at(-1)!;
    expect(timer).toMatchObject({ kind: 'turn', playerId: 's1', endsAt: clock.now() + 10000 });
    clock.advance(10000);
    const upd = c.msgs.filter((m) => m.type === 'update').at(-1) as Extract<HostMessage, { type: 'update' }>;
    expect(upd.events[0]).toEqual({ t: 'autoPlayed', playerId: 's1' });
    clock.runUntil(() => host.state.seats[0].away, 5_000_000);
    expect(host.state.seats[0].away).toBe(true);
    // the human acts again: no longer away
    clock.runUntil(() => !!c.view()!.pending.some((p) => p.playerId === 's1' && p.kind !== 'bid'), 5_000_000);
    host.send({ type: 'action', action: autoAction(c.view()!, 's1')! });
    expect(host.state.seats[0].away).toBe(false);
  });

  it('a disconnected human is played for and can come back', () => {
    const { clock, host, c } = botsGame();
    host.close();
    expect(host.state.seats[0]).toMatchObject({ connected: false, away: true });
    const before = host.state.game!.seq;
    clock.advance(TIMINGS.away);
    expect(host.state.game!.seq).toBe(before); // paused: no human connected
    host.connect();
    host.send({ type: 'join', name: 'Ann', token: 'me' });
    expect(host.state.seats[0]).toMatchObject({ connected: true, away: false });
    expect(c.msgs.filter((m) => m.type === 'welcome').length).toBe(2);
    expect(c.msgs.at(-1)).toMatchObject({ type: 'timer' });
  });

  it('auction ends by timeout when the human does not bid', () => {
    const { clock, host, c } = botsGame({ bots: 1, board: 'big' });
    // decline whatever we land on until an auction starts
    clock.runUntil(() => {
      const v = c.view()!;
      const me = v.pending.find((p) => p.playerId === 's1');
      if (me?.kind === 'buy') host.send({ type: 'action', action: { type: 'decline', playerId: 's1' } });
      else if (me && me.kind !== 'bid') host.send({ type: 'action', action: autoAction(v, 's1')! });
      return c.view()!.phase.kind === 'auction' && c.view()!.pending.some((p) => p.playerId === 's1');
    }, 10_000_000, 100);
    const v = c.view()!;
    expect(v.phase.kind).toBe('auction');
    const t = c.msgs.filter((m) => m.type === 'timer').at(-1);
    expect(t).toMatchObject({ kind: 'auction' });
    const from = c.msgs.length;
    clock.runUntil(() => c.view()!.phase.kind !== 'auction', 100_000, 500);
    const events = c.msgs.slice(from).flatMap((m) => (m.type === 'update' ? m.events : []));
    expect(events.some((e) => e.t === 'auctionWon' || e.t === 'auctionUnsold')).toBe(true);
    expect(events.some((e) => e.t === 'auctionPassed' && e.playerId === 's1')).toBe(false);
  });

  it('snapshot and restore continue the same game', () => {
    const a = botsGame({ auto: true, seed: 9 });
    a.clock.runUntil(() => (a.c.view()?.round ?? 0) >= 4);
    const snap = a.host.snapshot();
    a.clock.runUntil(() => a.c.view()?.phase.kind === 'gameOver');
    const clock = new ManualClock();
    clock.t = 5;
    const b = LocalHost.restore(snap, { clock });
    const cb = client(b, 'me', true);
    expect(cb.view()!.round).toBeGreaterThanOrEqual(4);
    clock.runUntil(() => cb.view()?.phase.kind === 'gameOver');
    expect(cb.view()).toEqual(a.c.view());
  });

  it('computer players answer trade offers', () => {
    const { clock, host, c } = botsGame({ bots: 1, board: 'big' });
    clock.advance(1);
    const me = c.seat()!;
    host.send({ type: 'action', action: { type: 'proposeTrade', playerId: me, offer: { from: me, to: 's2', give: { fields: [], cash: 10, passes: 0 }, take: { fields: [], cash: 0, passes: 0 } } } });
    expect(c.view()!.phase.kind).toBe('trade');
    clock.advance(TIMINGS.bot.fast);
    expect(c.view()!.phase.kind).toBe('roll');
    const upd = c.msgs.filter((m) => m.type === 'update').at(-1) as Extract<HostMessage, { type: 'update' }>;
    expect(upd.events[0].t).toBe('tradeAccepted'); // free money
  });
});

describe('seat looks (2.0)', () => {
  it('dice and table looks travel with the seat; unknown ones are ignored', () => {
    let r = createRoom(1);
    r = roomStep(r, { type: 'join', token: 'aaaa', name: 'Ann', dice: 'gold', table: 'walnut' }, 0).room;
    r = roomStep(r, { type: 'join', token: 'bbbb', name: 'Bo', dice: 'diamond' as never, table: 'oak' }, 0).room;
    expect(r.seats.map((s) => [s.dice, s.table])).toEqual([
      ['gold', 'walnut'],
      [undefined, 'oak'],
    ]);
    const res = roomStep(r, { type: 'message', seatId: 's2', msg: { type: 'setSeat', dice: 'neon' } }, 0);
    const lobby = res.out.find((o) => o.msg.type === 'lobby')!.msg as Extract<HostMessage, { type: 'lobby' }>;
    expect(lobby.seats[1].dice).toBe('neon');
    expect(JSON.stringify(lobby)).not.toContain('bbbb');
  });

  it('a quick game set by the host starts with its rounds and money; theme boards start too', () => {
    let r = createRoom(2);
    r = roomStep(r, { type: 'join', token: 'aaaa', name: 'Ann' }, 0).room;
    r = roomStep(r, { type: 'message', seatId: 's1', msg: { type: 'setConfig', config: { quick: true, board: 'ski' } } }, 0).room;
    r = roomStep(r, { type: 'message', seatId: 's1', msg: { type: 'addBot', level: 'normal' } }, 0).room;
    r = roomStep(r, { type: 'message', seatId: 's1', msg: { type: 'start' } }, 0).room;
    expect(r.game?.config).toMatchObject({ quick: true, board: 'ski', endMode: 'rounds', rounds: 12, startMoney: 'high' });
    expect(r.game?.players[0].cash).toBe(1850);
  });
});
