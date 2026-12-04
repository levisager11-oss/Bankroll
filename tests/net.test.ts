import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ClientMessage, HostMessage } from '../src/host/protocol';
import type { NetStatus } from '../src/net/types';
import { createNet, socketUrl, WsHost, type SocketLike } from '../src/net/wsHost';

class FakeSocket implements SocketLike {
  static all: FakeSocket[] = [];
  readyState = 0;
  sent: string[] = [];
  closedWith: [number?, string?] | null = null;
  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onclose: ((ev: { code: number; reason: string }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  constructor(public url: string) {
    FakeSocket.all.push(this);
  }
  send(data: string) {
    if (this.readyState !== 1) throw new Error('not open');
    this.sent.push(data);
  }
  close(code?: number, reason?: string) {
    this.closedWith = [code, reason];
    this.readyState = 3;
  }
  // test controls
  open() {
    this.readyState = 1;
    this.onopen?.({});
  }
  recv(msg: HostMessage | string) {
    this.onmessage?.({ data: typeof msg === 'string' ? msg : JSON.stringify(msg) });
  }
  drop(code = 1006, reason = '') {
    this.readyState = 3;
    this.onclose?.({ code, reason });
  }
  json() {
    return this.sent.filter((s) => s !== 'ping').map((s) => JSON.parse(s) as ClientMessage);
  }
}

const last = () => FakeSocket.all[FakeSocket.all.length - 1];
let wakeFns: (() => void)[] = [];

function host(code = 'abcde', heartbeatMs = 1000) {
  const h = new WsHost(code, 'https://rooms.example', {
    WebSocket: FakeSocket,
    random: () => 0,
    heartbeatMs,
    onWake: (fn) => {
      wakeFns.push(fn);
      return () => (wakeFns = wakeFns.filter((f) => f !== fn));
    },
  });
  const statuses: NetStatus[] = [];
  const msgs: HostMessage[] = [];
  h.onStatus((s) => statuses.push(s));
  h.subscribe((m) => msgs.push(m));
  return { h, statuses, msgs };
}

const join: ClientMessage = { type: 'join', name: 'Ann', token: 't1' };

beforeEach(() => {
  FakeSocket.all = [];
  wakeFns = [];
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

describe('OnlineHost (WsHost)', () => {
  it('derives the socket url', () => {
    expect(socketUrl('https://x.workers.dev/', 'ABCDE')).toBe('wss://x.workers.dev/room/ABCDE/ws');
    expect(socketUrl('http://127.0.0.1:8787', 'ABCDE')).toBe('ws://127.0.0.1:8787/room/ABCDE/ws');
    const { h } = host('abcde');
    h.connect();
    expect(h.code).toBe('ABCDE');
    expect(last().url).toBe('wss://rooms.example/room/ABCDE/ws');
  });

  it('connects, sends join once open, delivers messages, ignores pong', () => {
    const { h, statuses, msgs } = host();
    h.connect();
    h.send(join);
    expect(h.status).toBe('connecting');
    last().open();
    expect(h.status).toBe('open');
    expect(last().json()).toEqual([join]);
    last().recv({ type: 'welcome', seatId: 's1' });
    last().recv('pong');
    expect(msgs).toEqual([{ type: 'welcome', seatId: 's1' }]);
    expect(statuses).toEqual(['closed', 'connecting', 'open']);
  });

  it('reconnects with backoff 0.5 s → 8 s and joins again each time', () => {
    const { h } = host();
    h.connect();
    h.send(join);
    last().open();
    const delays: number[] = [];
    for (let i = 0; i < 6; i++) {
      const before = FakeSocket.all.length;
      last().drop();
      expect(h.status).toBe('reconnecting');
      let waited = 0;
      while (FakeSocket.all.length === before) {
        vi.advanceTimersByTime(100);
        waited += 100;
      }
      delays.push(waited);
    }
    expect(delays).toEqual([500, 1000, 2000, 4000, 8000, 8000]);
    last().open();
    expect(h.status).toBe('open');
    expect(last().json()).toEqual([join]);
    // after a successful open the backoff starts again at 0.5 s
    last().drop();
    vi.advanceTimersByTime(500);
    expect(FakeSocket.all.length).toBe(8);
  });

  it('queues messages while reconnecting and drops stale actions', () => {
    const { h } = host();
    h.connect();
    h.send(join);
    last().open();
    last().drop();
    h.send({ type: 'action', action: { type: 'roll', playerId: 's1' } }); // will be stale
    h.send({ type: 'setSeat', name: 'Bo' }); // lobby change, kept
    vi.advanceTimersByTime(4000);
    h.send({ type: 'action', action: { type: 'endTurn', playerId: 's1' } }); // fresh
    // first retry (0.5 s) already opened a socket: let it fail, then open the next one
    last().drop();
    vi.advanceTimersByTime(1000);
    last().open();
    expect(last().json()).toEqual([join, { type: 'setSeat', name: 'Bo' }, { type: 'action', action: { type: 'endTurn', playerId: 's1' } }]);
  });

  it('heartbeat: pings, and a missing pong reconnects', () => {
    const { h } = host();
    h.connect();
    h.send(join);
    const first = last();
    first.open();
    vi.advanceTimersByTime(1000);
    expect(first.sent.filter((s) => s === 'ping').length).toBe(1);
    first.recv('pong');
    vi.advanceTimersByTime(1000);
    expect(first.sent.filter((s) => s === 'ping').length).toBe(2);
    // no answer this time: the next beat declares the socket dead and opens a new one
    vi.advanceTimersByTime(1000);
    expect(first.closedWith?.[0]).toBe(4100);
    expect(FakeSocket.all.length).toBe(2);
    expect(h.status).toBe('reconnecting');
    last().open();
    expect(last().json()).toEqual([join]);
  });

  it('wake signal reconnects at once and checks an open socket', () => {
    const { h } = host('abcde', 600_000);
    h.connect();
    h.send(join);
    last().open();
    last().drop();
    vi.advanceTimersByTime(500);
    last().drop(); // now waiting 1 s
    const n = FakeSocket.all.length;
    wakeFns.forEach((f) => f());
    expect(FakeSocket.all.length).toBe(n + 1);
    last().open();
    // open socket + wake: ping, and no pong within 5 s means dead
    wakeFns.forEach((f) => f());
    expect(last().sent).toContain('ping');
    const s = last();
    vi.advanceTimersByTime(900);
    s.recv('pong');
    vi.advanceTimersByTime(5000);
    expect(s.closedWith).toBeNull();
    wakeFns.forEach((f) => f());
    vi.advanceTimersByTime(5000);
    expect(s.closedWith?.[0]).toBe(4100);
  });

  it('a failed handshake with only an error event still reconnects', () => {
    const { h } = host();
    h.connect();
    const s = last();
    s.readyState = 3;
    s.onerror?.({});
    vi.advanceTimersByTime(0);
    expect(h.status).toBe('reconnecting');
    vi.advanceTimersByTime(500);
    expect(FakeSocket.all.length).toBe(2);
    s.onclose?.({ code: 1006, reason: '' }); // late close of the old socket is ignored
    expect(FakeSocket.all.length).toBe(2);
  });

  it('clock offset from timer messages', () => {
    const { h } = host();
    h.connect();
    last().open();
    vi.setSystemTime(1_000_000);
    last().recv({ type: 'timer', kind: 'turn', playerId: 's1', endsAt: 1_032_500, now: 1_002_500 });
    expect(h.clockOffset).toBe(2500);
  });

  it('terminal closes stop reconnecting', () => {
    for (const [code, reason, want] of [
      [4003, 'room-full', 'room-full'],
      [4003, 'game-running', 'game-running'],
      [4000, 'replaced', 'replaced'],
      [4010, 'room-closed', 'room-closed'],
      [4001, 'kicked', 'kicked'],
    ] as const) {
      FakeSocket.all = [];
      const { h, statuses } = host();
      h.connect();
      last().open();
      last().drop(code, reason);
      vi.advanceTimersByTime(20_000);
      expect(FakeSocket.all.length).toBe(1);
      expect(h.status).toBe('closed');
      expect(h.endReason).toBe(want);
      expect(statuses[statuses.length - 1]).toBe('closed');
    }
  });

  it('kicked message ends the host even on a normal close', () => {
    const { h, msgs } = host();
    h.connect();
    last().open();
    last().recv({ type: 'kicked' });
    last().drop(1000);
    vi.advanceTimersByTime(20_000);
    expect(FakeSocket.all.length).toBe(1);
    expect(h.endReason).toBe('kicked');
    expect(msgs).toEqual([{ type: 'kicked' }]);
  });

  it('rate-limit close reconnects slowly', () => {
    const { h } = host();
    h.connect();
    last().open();
    last().drop(4008, 'rate-limit');
    vi.advanceTimersByTime(7900);
    expect(FakeSocket.all.length).toBe(1);
    vi.advanceTimersByTime(200);
    expect(FakeSocket.all.length).toBe(2);
    expect(h.status).toBe('reconnecting');
  });

  it('bad code never connects', () => {
    const { h, msgs } = host('no!');
    h.connect();
    expect(FakeSocket.all.length).toBe(0);
    expect(h.status).toBe('closed');
    expect(h.endReason).toBe('bad-code');
    expect(msgs[0]).toMatchObject({ type: 'error', code: 'bad-code' });
  });

  it('close() by the app stops everything', () => {
    const { h } = host();
    h.connect();
    last().open();
    h.close();
    expect(last().closedWith?.[0]).toBe(1000);
    expect(h.status).toBe('closed');
    expect(h.endReason).toBe('closed');
    expect(wakeFns.length).toBe(0);
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.all.length).toBe(1);
    h.send({ type: 'start' }); // ignored
  });

  it('net api: codes and room info', async () => {
    const calls: string[] = [];
    const fetch = (async (url: string) => {
      calls.push(url);
      const body = url.endsWith('/new') ? { code: 'K7M2P' } : { exists: true, phase: url.includes('GAME1') ? 'game' : 'lobby', seats: 2, full: false };
      return new Response(JSON.stringify(body));
    }) as unknown as typeof globalThis.fetch;
    const net = createNet('https://rooms.example/', { fetch, WebSocket: FakeSocket });
    expect(net.baseUrl).toBe('https://rooms.example');
    expect(await net.newRoomCode()).toBe('K7M2P');
    expect(await net.roomExists('abcd2')).toBe(true);
    expect(await net.roomExists('game1')).toBe(false);
    expect(await net.roomExists('bad code')).toBe(false);
    expect(calls).toEqual(['https://rooms.example/new', 'https://rooms.example/room/ABCD2', 'https://rooms.example/room/GAME1']);
    expect(net.openRoom('k7m2p').code).toBe('K7M2P');
  });
});
