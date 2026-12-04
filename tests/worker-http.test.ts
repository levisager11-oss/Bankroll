import { describe, expect, it } from 'vitest';
import { cleanName, createRoom, roomStep, type RoomState } from '../src/host/roomCore';
import { CODE_ALPHABET, corsHeaders, msVar, normalizeCode, originAllowed, parseMessage, randomCode, RateLimiter, route } from '../worker/src/http';

describe('worker routing and codes', () => {
  it('random codes use the alphabet without look-alikes', () => {
    expect(CODE_ALPHABET).not.toMatch(/[01OIL]/);
    for (let i = 0; i < 500; i++) expect(randomCode()).toMatch(/^[2-9A-HJKMNP-Z]{5}$/);
    // rejection sampling: bytes >= 248 are skipped
    let n = 0;
    const bytes = (k: number) => Uint8Array.from({ length: k }, () => (n++ % 2 ? 255 : 0));
    expect(randomCode(bytes)).toBe('22222');
  });

  it('routes', () => {
    expect(route('/new')).toEqual({ kind: 'new' });
    expect(route('/room/abcd2')).toEqual({ kind: 'info', code: 'ABCD2' });
    expect(route('/room/abcd2/ws')).toEqual({ kind: 'ws', code: 'ABCD2' });
    expect(route('/room/abcd2/debug')).toEqual({ kind: 'debug', code: 'ABCD2' });
    expect(route('/room/ab/ws')).toEqual({ kind: 'badCode' });
    expect(route('/room/abcdefghi')).toEqual({ kind: 'badCode' });
    expect(route('/room/ab%20cd')).toEqual({ kind: 'badCode' });
    expect(route('/room/abcd2/x')).toEqual({ kind: 'notFound' });
    expect(route('/')).toEqual({ kind: 'notFound' });
    expect(normalizeCode(' k7m2p ')).toBe('K7M2P');
  });

  it('origins', () => {
    const prod = { ALLOWED_ORIGINS: 'https://bankroll.playtoki.app' };
    const dev = { ...prod, DEV: '1' };
    expect(originAllowed('https://bankroll.playtoki.app', prod)).toBe(true);
    expect(originAllowed('https://evil.example', prod)).toBe(false);
    expect(originAllowed(null, prod)).toBe(false);
    expect(originAllowed('http://localhost:5173', prod)).toBe(false);
    expect(originAllowed('http://localhost:5173', dev)).toBe(true);
    expect(originAllowed('http://127.0.0.1:8080', dev)).toBe(true);
    expect(originAllowed('http://localhost.evil.example', dev)).toBe(false);
    expect(corsHeaders('https://evil.example', prod)).toEqual({});
    expect(corsHeaders('https://bankroll.playtoki.app', prod)['Access-Control-Allow-Origin']).toBe('https://bankroll.playtoki.app');
  });

  it('parses messages with limits', () => {
    expect(parseMessage('{"type":"start"}')).toEqual({ ok: true, msg: { type: 'start' } });
    expect(parseMessage('{"type":"hack"}')).toEqual({ ok: false, reason: 'ignored' });
    expect(parseMessage('[1]')).toEqual({ ok: false, reason: 'bad-json' });
    expect(parseMessage('nope')).toEqual({ ok: false, reason: 'bad-json' });
    expect(parseMessage(new ArrayBuffer(4))).toEqual({ ok: false, reason: 'bad-json' });
    expect(parseMessage(JSON.stringify({ type: 'setSeat', name: 'x'.repeat(17000) }))).toEqual({ ok: false, reason: 'too-big' });
    // 6000 three-byte characters: under 16 k UTF-16 units but over 16 kB
    expect(parseMessage(JSON.stringify({ type: 'setSeat', name: '€'.repeat(6000) }))).toEqual({ ok: false, reason: 'too-big' });
  });

  it('rate limiter and vars', () => {
    const r = new RateLimiter(3, 1000);
    expect([r.hit(0), r.hit(1), r.hit(2), r.hit(3)]).toEqual([true, true, true, false]);
    expect(r.hit(1000)).toBe(true);
    expect(msVar('5', 1800)).toBe(5000);
    expect(msVar(undefined, 1800)).toBe(1_800_000);
    expect(msVar('x', 2)).toBe(2000);
  });
});

describe('roomCore hardening', () => {
  it('names lose control and direction characters and are cut by characters', () => {
    expect(cleanName('A‮b\u0000c​d', 'P')).toBe('Abcd');
    expect(cleanName('  a \n\t b  ', 'P')).toBe('a b');
    expect(cleanName('\u0007\u0008', 'P')).toBe('P');
    expect(cleanName('😀'.repeat(30), 'P')).toBe('😀'.repeat(20));
    expect(cleanName({ toString: () => 'x' }, 'P')).toBe('x');
  });

  it('tokens must be short strings', () => {
    const room = createRoom(1);
    expect(roomStep(room, { type: 'join', token: 'x'.repeat(65), name: 'A' }, 0).out[0].msg).toMatchObject({ type: 'error', code: 'bad-token' });
    expect(roomStep(room, { type: 'join', token: 42 as unknown as string, name: 'A' }, 0).out[0].msg).toMatchObject({ type: 'error', code: 'bad-token' });
  });

  it('a kicked token cannot take a new seat in the lobby', () => {
    let r: RoomState = createRoom(1);
    r = roomStep(r, { type: 'join', token: 'a', name: 'A' }, 0).room;
    r = roomStep(r, { type: 'join', token: 'b', name: 'B' }, 0).room;
    r = roomStep(r, { type: 'message', seatId: 's1', msg: { type: 'kick', seatId: 's2' } }, 0).room;
    expect(r.seats.map((s) => s.id)).toEqual(['s1']);
    const res = roomStep(r, { type: 'join', token: 'b', name: 'B' }, 0);
    expect(res.seatId).toBeUndefined();
    expect(res.out[0]).toEqual({ to: 'token:b', msg: { type: 'error', code: 'kicked', message: 'You were removed from this room.' } });
  });

  it('a seat cannot act for another seat', () => {
    let r: RoomState = createRoom(3, { board: 'compact' });
    r = roomStep(r, { type: 'join', token: 'a', name: 'A' }, 0).room;
    r = roomStep(r, { type: 'join', token: 'b', name: 'B' }, 0).room;
    r = roomStep(r, { type: 'message', seatId: 's1', msg: { type: 'start' } }, 0).room;
    const cur = r.game!.players[r.game!.turn.current].id;
    const other = cur === 's1' ? 's2' : 's1';
    // the other seat sends a roll claiming to be the current player: playerId is overwritten
    const res = roomStep(r, { type: 'message', seatId: other, msg: { type: 'action', action: { type: 'roll', playerId: cur } } }, 0);
    expect(res.out).toEqual([{ to: other, msg: { type: 'error', code: 'illegal', message: 'not your roll' } }]);
    expect(res.room.game!.seq).toBe(r.game!.seq);
    // a trade "from" someone else is rewritten to the sender
    const t = roomStep(r, {
      type: 'message',
      seatId: cur,
      msg: { type: 'action', action: { type: 'proposeTrade', playerId: other, offer: { from: other, to: other, give: { fields: [], cash: 10, passes: 0 }, take: { fields: [], cash: 0, passes: 0 } } } },
    }, 0);
    const ph = t.room.game!.phase;
    expect(ph.kind).toBe('trade');
    if (ph.kind === 'trade') expect(ph.offer.from).toBe(cur);
  });
});
