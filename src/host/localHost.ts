// Offline host: runs the room in the browser for games against computer players.
// Built on roomCore, so offline and online behave the same.
import type { GameConfig } from '../engine/types';
import type { ClientMessage, GameHost, HostMessage } from './protocol';
import { createRoom, roomStep, type RoomInput, type RoomState } from './roomCore';

/** Injectable time source (tests use a manual clock). */
export interface Clock {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export const realClock: Clock = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (h) => globalThis.clearTimeout(h as ReturnType<typeof setTimeout>),
};

export interface LocalHostOptions {
  /** Seed for the room (the client may pass e.g. a random number). */
  seed: number;
  config?: Partial<GameConfig>;
  clock?: Clock;
}

export class LocalHost implements GameHost {
  private room: RoomState;
  private clock: Clock;
  private listeners = new Set<(msg: HostMessage) => void>();
  private seatId: string | null = null;
  private token: string | null = null;
  private timer: unknown = null;
  private inbox: RoomInput[] = [];
  private busy = false;
  private closed = false;

  constructor(opts: LocalHostOptions, room?: RoomState) {
    this.clock = opts.clock ?? realClock;
    this.room = room ?? createRoom(opts.seed, opts.config);
  }

  /** Resume from snapshot(). Send 'join' with the same token afterwards. */
  static restore(snapshot: string, opts: Omit<LocalHostOptions, 'seed'> = {}): LocalHost {
    const room = JSON.parse(snapshot) as RoomState;
    // after a reload every human is back and nothing is due in the past
    for (const s of room.seats) if (!s.bot) s.connected = false;
    room.act = null;
    room.clock = null;
    return new LocalHost({ ...opts, seed: room.seed }, room);
  }

  connect(): void {
    this.closed = false;
  }

  send(msg: ClientMessage): void {
    if (this.closed) return;
    if (msg.type === 'join') {
      this.token = msg.token;
      this.push({ type: 'join', token: msg.token, name: msg.name, piece: msg.piece, color: msg.color, dice: msg.dice, table: msg.table });
    } else if (this.seatId) {
      this.push({ type: 'message', seatId: this.seatId, msg });
    }
  }

  subscribe(fn: (msg: HostMessage) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  close(): void {
    if (this.seatId) this.push({ type: 'disconnect', seatId: this.seatId });
    this.closed = true;
    if (this.timer !== null) this.clock.clearTimeout(this.timer);
    this.timer = null;
  }

  /** Full room state as JSON (save & resume via localStorage). */
  snapshot(): string {
    return JSON.stringify(this.room);
  }

  /** Read-only access for debugging and tests. */
  get state(): RoomState {
    return this.room;
  }

  private push(input: RoomInput): void {
    this.inbox.push(input);
    if (this.busy) return;
    this.busy = true;
    try {
      while (this.inbox.length) this.step(this.inbox.shift()!);
    } finally {
      this.busy = false;
    }
  }

  private step(input: RoomInput): void {
    const res = roomStep(this.room, input, this.clock.now());
    this.room = res.room;
    if (res.seatId) this.seatId = res.seatId;
    for (const o of res.out) {
      const mine = o.to === '*' || o.to === this.seatId || (this.token !== null && o.to === `token:${this.token}`);
      if (mine) for (const fn of [...this.listeners]) fn(o.msg);
    }
    if (this.timer !== null) this.clock.clearTimeout(this.timer);
    this.timer = null;
    if (res.wakeAt !== null && !this.closed) {
      const ms = Math.max(0, res.wakeAt - this.clock.now());
      this.timer = this.clock.setTimeout(() => {
        this.timer = null;
        this.push({ type: 'tick' });
      }, ms);
    }
  }
}
