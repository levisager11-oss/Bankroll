// One Durable Object per room. It drives the pure room reducer (src/host/roomCore.ts):
// every socket message, disconnect and alarm becomes one `roomStep`, the outgoing messages
// go to the right sockets, the state is saved once per step that changed it, and the
// single alarm is set to the next due time (bot move, clock, or cleanup).
//
// Hibernation: sockets are accepted with ctx.acceptWebSocket and carry their seat in an
// attachment; pings are answered by the runtime (auto-response) without waking the object.
// Everything needed after an eviction is in storage ('room') and the socket attachments.
import { DurableObject } from 'cloudflare:workers';
import { createRoom, MAX_SEATS, roomStep, roomWakeAt, type Outgoing, type RoomInput, type RoomResult, type RoomState } from '../../src/host/roomCore';
import type { ClientMessage, HostMessage } from '../../src/host/protocol';
import { CLOSE, LIMITS, RateLimiter, json, msVar, parseMessage } from './http';

export interface Env {
  ROOM: DurableObjectNamespace<Room>;
  ALLOWED_ORIGINS?: string;
  DEV?: string;
  /** Seconds without any connected human before the room is deleted (default 1800). */
  IDLE_TIMEOUT_S?: string;
  /** Seconds after game over (no rematch) before the room is deleted (default 900). */
  GAMEOVER_TIMEOUT_S?: string;
}

/** What is stored under the single key 'room'. */
interface Stored {
  code: string;
  room: RoomState;
  /** Since when no human is connected (null while someone is). */
  idleSince: number | null;
  /** When the current game ended (null while not over). */
  overAt: number | null;
  /** Usage counters (written along with the room, never on their own). */
  stats: Stats;
}

interface Stats {
  created: number;
  steps: number;
  writes: number;
  alarmSets: number;
  alarmsFired: number;
  errors: number;
}

/** Per-socket data that survives hibernation. */
interface Attachment {
  at: number;
  token?: string;
  seatId?: string;
  /** Closed by the server (replaced, kicked, limits): ignore its close event. */
  closed?: boolean;
}

const KEY = 'room';

export class Room extends DurableObject<Env> {
  private rec: Stored | null = null;
  /** JSON of what is in storage (without stats), to skip writes for no-op steps. */
  private savedKey = '';
  /** Alarm time as stored (undefined = unknown). */
  private alarmAt: number | null | undefined = undefined;
  private reconciled = false;
  private limiters = new WeakMap<WebSocket, RateLimiter>();
  private readonly idleMs: number;
  private readonly overMs: number;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.idleMs = msVar(env.IDLE_TIMEOUT_S, 1800);
    this.overMs = msVar(env.GAMEOVER_TIMEOUT_S, 900);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    const raw = ctx.storage.kv.get<string>(KEY);
    if (typeof raw === 'string') {
      try {
        this.rec = JSON.parse(raw) as Stored;
        this.savedKey = keyOf(this.rec);
      } catch (e) {
        console.error('room: bad stored state, starting fresh', e);
      }
    }
    if (env.DEV === '1') console.log(`room ${this.rec?.code ?? '(new)'}: object started, ${ctx.getWebSockets().length} sockets`);
    void ctx.blockConcurrencyWhile(async () => {
      this.alarmAt = await ctx.storage.getAlarm();
    });
  }

  // ---------- HTTP (from the Worker) ----------

  override async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const code = request.headers.get('X-Room-Code') ?? '';
    if (url.pathname === '/info') {
      const r = this.rec?.room;
      const seats = r?.seats.length ?? 0;
      return json({ exists: seats > 0, phase: r?.phase ?? null, seats, full: seats >= MAX_SEATS });
    }
    if (url.pathname === '/debug') {
      // only routed under wrangler dev (DEV=1)
      return json({
        exists: !!this.rec,
        stats: this.rec?.stats ?? null,
        sockets: this.ctx.getWebSockets().length,
        alarmAt: this.alarmAt ?? (await this.ctx.storage.getAlarm()),
        idleSince: this.rec?.idleSince ?? null,
        overAt: this.rec?.overAt ?? null,
        seats: this.rec?.room.seats.map(({ token: _t, ...s }) => s) ?? [],
      });
    }
    if (url.pathname === '/ws') return this.accept(code);
    return new Response('not found', { status: 404 });
  }

  private accept(code: string): Response {
    this.ready();
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    const open = this.ctx.getWebSockets().filter((ws) => !att(ws).closed);
    if (open.length >= LIMITS.maxSockets) {
      // too many connections: a plain (non-hibernating) socket that says why and closes
      server.accept();
      this.sendTo(server, { type: 'error', code: 'room-full', message: 'Too many connections to this room.' });
      server.close(CLOSE.refused, 'room-full');
      return new Response(null, { status: 101, webSocket: client });
    }
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ at: Date.now() } satisfies Attachment);
    if (!this.rec) this.pendingCode = code;
    return new Response(null, { status: 101, webSocket: client });
  }

  private pendingCode = '';

  // ---------- WebSocket events (hibernation API) ----------

  override async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    this.ready();
    const a = att(ws);
    if (a.closed) return;
    let limiter = this.limiters.get(ws);
    if (!limiter) this.limiters.set(ws, (limiter = new RateLimiter()));
    if (!limiter.hit(Date.now())) {
      this.sendTo(ws, { type: 'error', code: 'rate-limit', message: 'Too many messages.' });
      this.closeSocket(ws, CLOSE.rateLimit, 'rate-limit');
      return this.afterStep();
    }
    const p = parseMessage(data);
    if (!p.ok) {
      if (p.reason === 'too-big') {
        this.closeSocket(ws, CLOSE.tooBig, 'too-big');
        return this.afterStep();
      }
      if (p.reason === 'bad-json') this.sendTo(ws, { type: 'error', code: 'bad-json', message: 'Messages must be JSON objects.' });
      return; // unknown types are ignored
    }
    const msg = p.msg as unknown as ClientMessage;
    if (msg.type === 'join') {
      const token = typeof msg.token === 'string' ? msg.token : '';
      if (a.seatId && a.token !== token) {
        this.sendTo(ws, { type: 'error', code: 'already-joined', message: 'This connection already has a seat.' });
        return;
      }
      // a second connection with the same token takes over: close the old one quietly
      for (const other of this.ctx.getWebSockets()) {
        if (other === ws) continue;
        const o = att(other);
        if (!o.closed && o.token === token && token) {
          this.sendTo(other, { type: 'error', code: 'replaced', message: 'This seat was opened somewhere else.' });
          this.closeSocket(other, CLOSE.replaced, 'replaced', false);
        }
      }
      a.token = token;
      ws.serializeAttachment(a);
      const res = this.step({ type: 'join', token, name: msg.name, piece: msg.piece, color: msg.color, dice: msg.dice, table: msg.table }, ws);
      if (res && !res.seatId) {
        const err = res.out.find((o) => o.msg.type === 'error');
        const reason = err && err.msg.type === 'error' ? err.msg.code : 'refused';
        this.closeSocket(ws, CLOSE.refused, reason, false);
      }
      return this.afterStep();
    }
    if (!a.seatId) {
      this.sendTo(ws, { type: 'error', code: 'not-joined', message: 'Send join first.' });
      return;
    }
    this.step({ type: 'message', seatId: a.seatId, msg }, ws);
    if (msg.type === 'leave') {
      // the seat is given up; this socket may join again with a new join
      const now = att(ws);
      if (!now.closed) {
        delete now.seatId;
        ws.serializeAttachment(now);
      }
    }
    return this.afterStep();
  }

  override async webSocketClose(ws: WebSocket, code: number, _reason: string, _clean: boolean): Promise<void> {
    this.ready();
    this.detach(ws);
    try {
      ws.close(code === 1005 || code === 1006 || code < 1000 ? 1000 : code, 'bye');
    } catch {
      /* already closed */
    }
    return this.afterStep();
  }

  override async webSocketError(ws: WebSocket, _error: unknown): Promise<void> {
    this.ready();
    this.detach(ws);
    return this.afterStep();
  }

  // ---------- alarm ----------

  override async alarm(): Promise<void> {
    this.alarmAt = null;
    this.ready();
    const rec = this.rec;
    if (!rec) return;
    rec.stats.alarmsFired++;
    const now = Date.now();
    const cleanupAt = this.cleanupAt(rec);
    if (cleanupAt !== null && now >= cleanupAt) return this.cleanup();
    this.sweepDeadSockets(now);
    const wake = roomWakeAt(rec.room);
    if (wake !== null && now >= wake) this.step({ type: 'tick' });
    else this.persist(); // counters only if something else changed
    return this.afterStep();
  }

  // ---------- internals ----------

  /** After an eviction: humans marked connected without an open socket are disconnected. */
  private ready(): void {
    if (this.reconciled) return;
    this.reconciled = true;
    const rec = this.rec;
    if (!rec) return;
    const live = new Set(
      this.ctx
        .getWebSockets()
        .map(att)
        .filter((a) => !a.closed && a.seatId)
        .map((a) => a.seatId!),
    );
    for (const s of rec.room.seats) {
      if (!s.bot && s.connected && !live.has(s.id)) this.step({ type: 'disconnect', seatId: s.id });
    }
  }

  /** One reducer step: state, delivery, storage. The alarm is set by afterStep(). */
  private step(input: RoomInput, sender?: WebSocket): RoomResult | null {
    const now = Date.now();
    let rec = this.rec;
    const fresh = !rec;
    if (!rec) {
      const seed = crypto.getRandomValues(new Uint32Array(1))[0];
      rec = {
        code: this.pendingCode,
        room: createRoom(seed),
        idleSince: null,
        overAt: null,
        stats: { created: now, steps: 0, writes: 0, alarmSets: 0, alarmsFired: 0, errors: 0 },
      };
    }
    let res: RoomResult;
    try {
      res = roomStep(rec.room, input, now);
    } catch (e) {
      console.error('roomStep failed', input.type, e);
      rec.stats.errors++;
      if (sender) this.sendTo(sender, { type: 'error', code: 'server-error', message: 'The room could not handle that.' });
      return null;
    }
    if (fresh && res.room.seats.length === 0) {
      // nothing to keep (e.g. a refused join on an unknown code): deliver, store nothing
      this.deliver(res.out);
      return res;
    }
    rec.room = res.room;
    rec.stats.steps++;
    const humans = rec.room.seats.some((s) => !s.bot && s.connected);
    rec.idleSince = humans ? null : (rec.idleSince ?? now);
    rec.overAt = rec.room.game?.phase.kind === 'gameOver' && rec.room.phase === 'game' ? (rec.overAt ?? now) : null;
    this.rec = rec;
    if (input.type === 'join' && res.seatId && sender) {
      const a = att(sender);
      a.seatId = res.seatId;
      sender.serializeAttachment(a);
    }
    this.deliver(res.out);
    this.persist();
    return res;
  }

  private persist(): void {
    const rec = this.rec;
    if (!rec) return;
    const key = keyOf(rec);
    if (key === this.savedKey) return;
    rec.stats.writes++;
    this.ctx.storage.kv.put(KEY, JSON.stringify(rec));
    this.savedKey = key;
  }

  private deliver(out: Outgoing[]): void {
    if (!out.length) return;
    const socks = this.ctx
      .getWebSockets()
      .map((ws) => ({ ws, a: att(ws) }))
      .filter((x) => !x.a.closed);
    const kicked: string[] = [];
    for (const o of out) {
      const data = JSON.stringify(o.msg);
      const token = o.to.startsWith('token:') ? o.to.slice(6) : null;
      for (const { ws, a } of socks) {
        const hit = o.to === '*' ? !!a.seatId : token !== null ? a.token === token && !a.seatId : a.seatId === o.to;
        if (hit) safeSend(ws, data);
      }
      if (o.msg.type === 'kicked') kicked.push(o.to);
    }
    for (const seatId of kicked) {
      for (const { ws, a } of socks) if (a.seatId === seatId) this.closeSocket(ws, CLOSE.kicked, 'kicked', false);
    }
  }

  private sendTo(ws: WebSocket, msg: HostMessage): void {
    safeSend(ws, JSON.stringify(msg));
  }

  /** Server-side close. With `disconnect` the seat is marked gone at once (no close event needed). */
  private closeSocket(ws: WebSocket, code: number, reason: string, disconnect = true): void {
    if (disconnect) this.detach(ws);
    const a = att(ws);
    a.closed = true;
    try {
      ws.serializeAttachment(a);
    } catch {
      /* socket already gone */
    }
    try {
      ws.close(code, reason);
    } catch {
      /* already closed */
    }
  }

  /** A socket is gone: its seat is disconnected unless another open socket holds it. */
  private detach(ws: WebSocket): void {
    const a = att(ws);
    if (a.closed) return;
    a.closed = true;
    try {
      ws.serializeAttachment(a);
    } catch {
      /* ignore */
    }
    const rec = this.rec;
    if (!a.seatId || !rec) return;
    const others = this.ctx.getWebSockets().some((o) => o !== ws && !att(o).closed && att(o).seatId === a.seatId);
    if (others) return;
    const seat = rec.room.seats.find((s) => s.id === a.seatId);
    if (!seat || seat.bot || seat.token !== a.token || !seat.connected) return;
    this.step({ type: 'disconnect', seatId: a.seatId });
  }

  /** Sockets that have not pinged for a long time are closed (dead connections). */
  private sweepDeadSockets(now: number): void {
    for (const ws of this.ctx.getWebSockets()) {
      const a = att(ws);
      if (a.closed) continue;
      const ping = this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0;
      if (now - Math.max(ping, a.at) > LIMITS.deadSocketMs) this.closeSocket(ws, CLOSE.idle, 'idle');
    }
  }

  private cleanupAt(rec: Stored): number | null {
    const t = [rec.idleSince !== null ? rec.idleSince + this.idleMs : null, rec.overAt !== null ? rec.overAt + this.overMs : null].filter(
      (x): x is number => x !== null,
    );
    return t.length ? Math.min(...t) : null;
  }

  /** Delete everything: storage, alarm, sockets. A later join with the code starts a new room. */
  private async cleanup(): Promise<void> {
    if (this.env.DEV === '1') console.log(`room ${this.rec?.code}: cleanup (idleSince ${this.rec?.idleSince}, overAt ${this.rec?.overAt})`);
    for (const ws of this.ctx.getWebSockets()) {
      if (att(ws).closed) continue;
      this.sendTo(ws, { type: 'error', code: 'room-closed', message: 'This room was closed.' });
      const a = att(ws);
      a.closed = true;
      try {
        ws.serializeAttachment(a);
        ws.close(CLOSE.roomClosed, 'room-closed');
      } catch {
        /* ignore */
      }
    }
    this.rec = null;
    this.savedKey = '';
    this.alarmAt = null;
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  /** Set the single alarm to the next due time; never leaves a stored room without one. */
  private async afterStep(): Promise<void> {
    const rec = this.rec;
    const now = Date.now();
    let want: number | null = null;
    if (rec) {
      const times = [roomWakeAt(rec.room), this.cleanupAt(rec)].filter((x): x is number => x !== null);
      if (times.length) want = Math.min(...times);
      // humans connected and nothing due: a slow sweep for dead sockets and lost close events
      else want = this.alarmAt && this.alarmAt > now ? this.alarmAt : now + this.idleMs;
    }
    if (want === this.alarmAt) return;
    this.alarmAt = want;
    try {
      if (want === null) await this.ctx.storage.deleteAlarm();
      else {
        if (rec) rec.stats.alarmSets++;
        await this.ctx.storage.setAlarm(want);
      }
    } catch (e) {
      this.alarmAt = undefined; // unknown: set again next time
      console.error('setAlarm failed', e);
    }
  }
}

function att(ws: WebSocket): Attachment {
  try {
    return (ws.deserializeAttachment() as Attachment | null) ?? { at: 0 };
  } catch {
    return { at: 0, closed: true };
  }
}

function safeSend(ws: WebSocket, data: string): void {
  try {
    ws.send(data);
  } catch {
    /* socket closing; its close event cleans up */
  }
}

function keyOf(rec: Stored): string {
  return JSON.stringify([rec.code, rec.room, rec.idleSince, rec.overAt]);
}
