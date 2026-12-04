// OnlineHost over a WebSocket to the rooms Worker (worker/). No DOM/UI code here: the
// "page is visible again / back online" signals come in through `onWake` (default: the
// document and window events if they exist).
import type { ClientMessage, HostMessage } from '../host/protocol';
import type { NetApi, NetEndReason, NetStatus, OnlineHost, RoomInfo } from './types';

export const DEFAULT_ROOMS_URL = 'https://bankroll-rooms.levisager.workers.dev';
export const CODE_RE = /^[A-Z0-9]{4,8}$/;

/** Close codes of the server (see worker/src/http.ts). */
const TERMINAL_CLOSE: Record<number, NetEndReason | 'reason'> = {
  4000: 'replaced',
  4001: 'kicked',
  4003: 'reason', // join refused: the close reason is the error code
  4010: 'room-closed',
};
const RATE_LIMIT_CLOSE = 4008;

/** Minimal WebSocket surface used here (the browser's WebSocket fits; tests pass a fake). */
export interface SocketLike {
  readonly readyState: number;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onclose: ((ev: { code: number; reason: string }) => void) | null;
  onerror: ((ev: unknown) => void) | null;
  send(data: string): void;
  close(code?: number, reason?: string): void;
}
export type SocketCtor = new (url: string) => SocketLike;

export interface WsHostOptions {
  WebSocket?: SocketCtor;
  /** Subscribe to "check the connection now" signals; returns an unsubscribe function. */
  onWake?: (fn: () => void) => () => void;
  /** Jitter source for the backoff (tests: () => 0). */
  random?: () => number;
  /** Ping interval (ms). A ping without any answer by the next check counts as a dead connection. */
  heartbeatMs?: number;
}

export const BACKOFF = { first: 500, max: 8000 } as const;
/** Queued while offline: actions older than this are dropped on reconnect (state moved on). */
export const STALE_ACTION_MS = 3000;
/** Other queued messages (lobby changes) older than this are dropped. */
export const STALE_OTHER_MS = 30_000;
const MAX_QUEUE = 50;
/** After a wake signal on an open socket: wait this long for the pong. */
const WAKE_PONG_MS = 5000;

const OPEN = 1;
const CLOSED = 3;

export function normalizeRoomCode(code: string): string | null {
  const c = String(code ?? '').trim().toUpperCase();
  return CODE_RE.test(c) ? c : null;
}

/** ws(s):// address of a room's socket. */
export function socketUrl(baseUrl: string, code: string): string {
  return `${baseUrl.replace(/\/+$/, '').replace(/^http/i, 'ws')}/room/${encodeURIComponent(code)}/ws`;
}

function defaultWake(fn: () => void): () => void {
  const g = globalThis as unknown as {
    document?: { visibilityState?: string; addEventListener?: (t: string, f: () => void) => void; removeEventListener?: (t: string, f: () => void) => void };
    addEventListener?: (t: string, f: () => void) => void;
    removeEventListener?: (t: string, f: () => void) => void;
  };
  const doc = g.document;
  const onVisible = () => {
    if (doc?.visibilityState === 'visible') fn();
  };
  doc?.addEventListener?.('visibilitychange', onVisible);
  g.addEventListener?.('online', fn);
  return () => {
    doc?.removeEventListener?.('visibilitychange', onVisible);
    g.removeEventListener?.('online', fn);
  };
}

export class WsHost implements OnlineHost {
  readonly code: string;
  private readonly url: string | null;
  private readonly Ctor: SocketCtor | undefined;
  private readonly wakeSource: (fn: () => void) => () => void;
  private readonly random: () => number;
  private readonly heartbeatMs: number;

  private _status: NetStatus = 'closed';
  private _clockOffset = 0;
  private _endReason: NetEndReason | null = null;
  private ws: SocketLike | null = null;
  private listeners = new Set<(msg: HostMessage) => void>();
  private statusListeners = new Set<(s: NetStatus) => void>();
  private lastJoin: Extract<ClientMessage, { type: 'join' }> | null = null;
  private queue: { msg: ClientMessage; at: number }[] = [];
  private attempt = 0;
  private running = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private beatTimer: ReturnType<typeof setInterval> | null = null;
  private wakeCheck: ReturnType<typeof setTimeout> | null = null;
  private lastSeen = 0;
  private pingAt = 0;
  private unwake: (() => void) | null = null;

  constructor(code: string, baseUrl: string, opts: WsHostOptions = {}) {
    const c = normalizeRoomCode(code);
    this.code = c ?? String(code ?? '');
    this.url = c ? socketUrl(baseUrl, c) : null;
    this.Ctor = opts.WebSocket ?? (globalThis as { WebSocket?: SocketCtor }).WebSocket;
    this.wakeSource = opts.onWake ?? defaultWake;
    this.random = opts.random ?? Math.random;
    this.heartbeatMs = opts.heartbeatMs ?? 15_000;
  }

  get status(): NetStatus {
    return this._status;
  }
  get clockOffset(): number {
    return this._clockOffset;
  }
  get endReason(): NetEndReason | null {
    return this._endReason;
  }

  connect(): void {
    if (this.running) return;
    if (!this.url || !this.Ctor) {
      this._endReason = 'bad-code';
      this.emit({ type: 'error', code: 'bad-code', message: 'This room code is not valid.' });
      this.setStatus('closed');
      return;
    }
    this.running = true;
    this._endReason = null;
    this.attempt = 0;
    this.unwake = this.wakeSource(() => this.wake());
    this.open();
  }

  send(msg: ClientMessage): void {
    if (!msg || this._endReason) return;
    if (msg.type === 'join') {
      this.lastJoin = msg;
      if (this.isOpen()) this.raw(msg);
      return;
    }
    if (this.isOpen()) {
      this.raw(msg);
      return;
    }
    this.queue.push({ msg, at: Date.now() });
    if (this.queue.length > MAX_QUEUE) this.queue.shift();
  }

  subscribe(fn: (msg: HostMessage) => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  onStatus(fn: (status: NetStatus) => void): () => void {
    this.statusListeners.add(fn);
    fn(this._status);
    return () => {
      this.statusListeners.delete(fn);
    };
  }

  close(): void {
    this.stop('closed');
  }

  // ---------- internals ----------

  private isOpen(): boolean {
    return this._status === 'open' && !!this.ws && this.ws.readyState === OPEN;
  }

  private raw(data: ClientMessage | string): void {
    try {
      this.ws?.send(typeof data === 'string' ? data : JSON.stringify(data));
    } catch {
      /* the close event follows */
    }
  }

  private setStatus(s: NetStatus): void {
    if (s === this._status) return;
    this._status = s;
    for (const fn of [...this.statusListeners]) fn(s);
  }

  private emit(msg: HostMessage): void {
    for (const fn of [...this.listeners]) fn(msg);
  }

  private open(): void {
    this.clearRetry();
    this.setStatus(this.attempt === 0 && this._status !== 'reconnecting' ? 'connecting' : 'reconnecting');
    let ws: SocketLike;
    try {
      ws = new this.Ctor!(this.url!);
    } catch {
      this.retry();
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.attempt = 0;
      this.lastSeen = Date.now();
      this.pingAt = 0;
      this.setStatus('open');
      if (this.lastJoin) this.raw(this.lastJoin);
      this.flush();
      this.startBeat();
    };
    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      this.lastSeen = Date.now();
      if (typeof ev.data !== 'string' || ev.data === 'pong') return;
      let msg: HostMessage;
      try {
        msg = JSON.parse(ev.data) as HostMessage;
      } catch {
        return;
      }
      if (msg.type === 'timer' && typeof msg.now === 'number') this._clockOffset = msg.now - Date.now();
      if (msg.type === 'kicked') this._endReason = 'kicked';
      this.emit(msg);
    };
    ws.onerror = () => {
      // Browsers follow an error with a close event; some runtimes (e.g. a refused handshake in
      // Node's undici) may not. Make sure the socket counts as closed either way.
      setTimeout(() => {
        if (this.ws === ws && ws.readyState !== OPEN) this.closed(ws, 1006, '');
      }, ws.readyState === CLOSED ? 0 : 2000);
    };
    ws.onclose = (ev) => this.closed(ws, ev.code, ev.reason);
  }

  /** A socket closed (once per socket): end for good on terminal codes, else reconnect. */
  private closed(ws: SocketLike, code: number, reason: string): void {
    if (this.ws !== ws) return;
    this.ws = null;
    ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null;
    this.stopBeat();
    const t = TERMINAL_CLOSE[code];
    if (t) {
      const why = t === 'reason' ? (asReason(reason) ?? 'room-full') : t;
      return this.stop(this._endReason ?? why);
    }
    if (this._endReason) return this.stop(this._endReason);
    this.retry(code === RATE_LIMIT_CLOSE);
  }

  /** Re-send queued messages that are still worth sending. */
  private flush(): void {
    const now = Date.now();
    const q = this.queue;
    this.queue = [];
    for (const { msg, at } of q) {
      const age = now - at;
      if (msg.type === 'action' ? age > STALE_ACTION_MS : age > STALE_OTHER_MS) continue;
      this.raw(msg);
    }
  }

  private retry(slow = false): void {
    if (!this.running) return;
    this.setStatus('reconnecting');
    const base = slow ? BACKOFF.max : Math.min(BACKOFF.max, BACKOFF.first * 2 ** this.attempt);
    const delay = Math.round(base * (1 + 0.2 * this.random()));
    this.attempt++;
    this.clearRetry();
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.running) this.open();
    }, delay);
  }

  private clearRetry(): void {
    if (this.retryTimer !== null) clearTimeout(this.retryTimer);
    this.retryTimer = null;
  }

  private startBeat(): void {
    this.stopBeat();
    this.beatTimer = setInterval(() => this.beat(), this.heartbeatMs);
  }

  private stopBeat(): void {
    if (this.beatTimer !== null) clearInterval(this.beatTimer);
    this.beatTimer = null;
    if (this.wakeCheck !== null) clearTimeout(this.wakeCheck);
    this.wakeCheck = null;
  }

  /** Ping; a ping still unanswered at the next beat means the connection is dead. */
  private beat(): void {
    if (!this.isOpen()) return;
    if (this.pingAt && this.lastSeen < this.pingAt) return this.dead();
    this.pingAt = Date.now();
    this.raw('ping');
  }

  /** Drop a dead socket and reconnect at once. */
  private dead(): void {
    const ws = this.ws;
    this.ws = null;
    this.stopBeat();
    if (ws) {
      ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null;
      try {
        ws.close(4100, 'dead');
      } catch {
        /* ignore */
      }
    }
    this.attempt = 0;
    this.setStatus('reconnecting');
    this.open();
  }

  /** Page visible again / back online: reconnect now, or check an open socket with a ping. */
  private wake(): void {
    if (!this.running) return;
    if (this.retryTimer !== null) {
      this.attempt = 0;
      this.open();
      return;
    }
    if (this.isOpen() && this.wakeCheck === null) {
      const sent = Date.now();
      this.pingAt = sent;
      this.raw('ping');
      this.wakeCheck = setTimeout(() => {
        this.wakeCheck = null;
        if (this.isOpen() && this.lastSeen < sent) this.dead();
      }, WAKE_PONG_MS);
    }
  }

  private stop(reason: NetEndReason): void {
    const wasRunning = this.running;
    this.running = false;
    this._endReason = reason;
    this.clearRetry();
    this.stopBeat();
    this.unwake?.();
    this.unwake = null;
    this.queue = [];
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null;
      try {
        ws.close(1000, 'bye');
      } catch {
        /* ignore */
      }
    }
    if (wasRunning || this._status !== 'closed') this.setStatus('closed');
  }
}

function asReason(r: string): NetEndReason | null {
  return r === 'room-full' || r === 'game-running' || r === 'bad-token' || r === 'kicked' ? r : null;
}

export interface NetOptions extends WsHostOptions {
  fetch?: typeof fetch;
}

export function createNet(baseUrl: string, opts: NetOptions = {}): NetApi {
  const base = baseUrl.replace(/\/+$/, '');
  const get = async <T>(path: string): Promise<T> => {
    const f = opts.fetch ?? globalThis.fetch.bind(globalThis);
    const res = await f(`${base}${path}`);
    if (!res.ok) throw new Error(`rooms server: ${res.status}`);
    return (await res.json()) as T;
  };
  const roomInfo = async (code: string): Promise<RoomInfo> => {
    const c = normalizeRoomCode(code);
    if (!c) return { exists: false, phase: null, seats: 0, full: false };
    return get<RoomInfo>(`/room/${c}`);
  };
  return {
    baseUrl: base,
    async newRoomCode() {
      return (await get<{ code: string }>('/new')).code;
    },
    async roomExists(code: string) {
      const i = await roomInfo(code);
      return i.exists && i.phase === 'lobby' && !i.full;
    },
    roomInfo,
    openRoom(code: string) {
      return new WsHost(code, base, opts);
    },
  };
}
