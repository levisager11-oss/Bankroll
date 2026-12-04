// Development stand-in for the online rooms server (src/net is written by another engineer).
// Rooms live in the browser tab that created them and are shared with other tabs of the same
// browser through a BroadcastChannel, so two tabs can play "online" against each other.
// Built on roomCore, so it behaves like the real server.
import type { ClientMessage, HostMessage } from '../../host/protocol';
import { createRoom, roomStep, type RoomInput, type RoomState } from '../../host/roomCore';
import type { NetApi, NetStatus, OnlineHost } from '../../net/types';

type Wire =
  | { k: 'ask'; code: string; rid: string }
  | { k: 'here'; code: string; rid: string }
  | { k: 'c2s'; code: string; conn: string; msg: ClientMessage }
  | { k: 's2c'; code: string; conn: string; msg: HostMessage }
  | { k: 'disc'; code: string; conn: string };

const chan: BroadcastChannel | null = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('bankroll-loopback') : null;
const servers = new Map<string, Server>();
const clients = new Map<string, LoopHost>();
const waiting = new Map<string, () => void>();

const rid = () => Math.random().toString(36).slice(2, 10);

class Server {
  room: RoomState;
  conns = new Map<string, { seat: string | null; token: string | null }>();
  timer: ReturnType<typeof setTimeout> | null = null;
  constructor(public code: string) {
    this.room = createRoom((Math.random() * 2 ** 32) >>> 0);
  }
  input(conn: string, msg: ClientMessage | null): void {
    const c = this.conns.get(conn) ?? { seat: null, token: null };
    this.conns.set(conn, c);
    let inp: RoomInput;
    if (!msg) {
      if (!c.seat) return;
      inp = { type: 'disconnect', seatId: c.seat };
      this.conns.delete(conn);
    } else if (msg.type === 'join') {
      c.token = msg.token;
      inp = { type: 'join', token: msg.token, name: msg.name, piece: msg.piece, color: msg.color };
    } else if (c.seat) inp = { type: 'message', seatId: c.seat, msg };
    else return;
    this.step(inp);
  }
  step(inp: RoomInput): void {
    const res = roomStep(this.room, inp, Date.now());
    this.room = res.room;
    if (res.seatId && inp.type === 'join') for (const c of this.conns.values()) if (c.token === inp.token) c.seat = res.seatId;
    for (const o of res.out) {
      for (const [conn, c] of this.conns) {
        const hit = o.to === '*' ? !!c.seat : o.to === c.seat || (c.token !== null && o.to === `token:${c.token}`);
        if (hit) deliver(this.code, conn, o.msg);
      }
    }
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (res.wakeAt !== null) this.timer = setTimeout(() => this.step({ type: 'tick' }), Math.max(0, res.wakeAt - Date.now()));
  }
}

function deliver(code: string, conn: string, msg: HostMessage): void {
  const local = clients.get(conn);
  if (local) queueMicrotask(() => local.receive(msg));
  else chan?.postMessage({ k: 's2c', code, conn, msg } satisfies Wire);
}

chan?.addEventListener('message', (ev: MessageEvent<Wire>) => {
  const w = ev.data;
  if (w.k === 'ask' && servers.has(w.code)) chan.postMessage({ k: 'here', code: w.code, rid: w.rid } satisfies Wire);
  else if (w.k === 'here') waiting.get(w.rid)?.();
  else if (w.k === 'c2s') servers.get(w.code)?.input(w.conn, w.msg);
  else if (w.k === 'disc') servers.get(w.code)?.input(w.conn, null);
  else if (w.k === 's2c') clients.get(w.conn)?.receive(w.msg);
});

class LoopHost implements OnlineHost {
  private conn = rid();
  private listeners = new Set<(m: HostMessage) => void>();
  private statusFns = new Set<(s: NetStatus) => void>();
  status: NetStatus = 'connecting';
  clockOffset = 0;
  constructor(readonly code: string) {}
  connect(): void {
    clients.set(this.conn, this);
    this.setStatus('open');
  }
  send(msg: ClientMessage): void {
    const s = servers.get(this.code);
    if (s) queueMicrotask(() => s.input(this.conn, msg));
    else chan?.postMessage({ k: 'c2s', code: this.code, conn: this.conn, msg } satisfies Wire);
  }
  receive(msg: HostMessage): void {
    if (msg.type === 'timer') this.clockOffset = msg.now - Date.now();
    for (const fn of [...this.listeners]) fn(msg);
  }
  subscribe(fn: (m: HostMessage) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  onStatus(fn: (s: NetStatus) => void): () => void {
    this.statusFns.add(fn);
    fn(this.status);
    return () => this.statusFns.delete(fn);
  }
  private setStatus(s: NetStatus): void {
    this.status = s;
    for (const fn of [...this.statusFns]) fn(s);
  }
  close(): void {
    const s = servers.get(this.code);
    if (s) s.input(this.conn, null);
    else chan?.postMessage({ k: 'disc', code: this.code, conn: this.conn } satisfies Wire);
    clients.delete(this.conn);
    this.setStatus('closed');
  }
}

export const net: NetApi = {
  baseUrl: 'loopback:',
  async newRoomCode() {
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 5; i++) code += abc[Math.floor(Math.random() * abc.length)];
    servers.set(code, new Server(code));
    return code;
  },
  async roomExists(code: string) {
    if (servers.has(code)) return true;
    if (!chan) return false;
    const id = rid();
    return new Promise<boolean>((resolve) => {
      const t = setTimeout(() => {
        waiting.delete(id);
        resolve(false);
      }, 400);
      waiting.set(id, () => {
        clearTimeout(t);
        waiting.delete(id);
        resolve(true);
      });
      chan.postMessage({ k: 'ask', code, rid: id } satisfies Wire);
    });
  },
  openRoom(code: string) {
    return new LoopHost(code);
  },
};
