// Integration test of the rooms Worker: starts `wrangler dev --local` with DEV=1 and short cleanup
// times, then plays real games over WebSockets. Run: npm run test:rooms
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chooseBotAction } from '../../src/bots/bot';
import { autoAction } from '../../src/engine/auto';
import { legalActions } from '../../src/engine/legal';
import { makeRng } from '../../src/engine/rng';
import type { Action, GameEvent, GameView } from '../../src/engine/types';
import type { ClientMessage, HostMessage, SeatInfo } from '../../src/host/protocol';
import { WsHost, type SocketCtor } from '../../src/net/wsHost';

const ORIGIN = 'http://localhost:5173';
const WORKER_DIR = new URL('..', import.meta.url).pathname;
const IDLE_S = 4;
const OVER_S = 3;
/** Pause between actions of one test client (keeps it under 30 messages / 10 s). */
const PACE = 340;

let base = '';
let port = 0;
let wrangler: ChildProcess | null = null;
const persistDir = mkdtempSync(join(tmpdir(), 'bankroll-rooms-'));
const results: string[] = [];
let failures = 0;

// ---------- tiny test kit ----------

function ok(cond: unknown, what: string): void {
  if (!cond) throw new Error(`FAILED: ${what}`);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function until<T>(f: () => T | null | undefined | false, what: string | (() => string), ms = 20_000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = f();
    if (v) return v;
    if (Date.now() > end) throw new Error(`timeout waiting for: ${typeof what === 'string' ? what : what()}`);
    await sleep(20);
  }
}

async function step(name: string, fn: () => Promise<void>): Promise<void> {
  // ONLY=C npm run test:rooms runs only the steps whose name starts with C (debugging)
  if (process.env.ONLY && !name.startsWith(process.env.ONLY)) return;
  const t = Date.now();
  try {
    await fn();
    results.push(`  ok   ${name} (${((Date.now() - t) / 1000).toFixed(1)} s)`);
    console.log(`ok   ${name}`);
  } catch (e) {
    failures++;
    results.push(`  FAIL ${name}: ${(e as Error).message}`);
    console.log(`FAIL ${name}: ${(e as Error).stack}`);
  }
}

async function freePort(): Promise<number> {
  return new Promise((res) => {
    const s = createServer();
    s.listen(0, '127.0.0.1', () => {
      const p = (s.address() as { port: number }).port;
      s.close(() => res(p));
    });
  });
}

async function startServer(): Promise<void> {
  wrangler = spawn(
    'npx',
    [
      'wrangler', 'dev', '--local', '--port', String(port), '--ip', '127.0.0.1', '--persist-to', persistDir,
      '--var', 'DEV:1', '--var', `IDLE_TIMEOUT_S:${IDLE_S}`, '--var', `GAMEOVER_TIMEOUT_S:${OVER_S}`,
    ],
    { cwd: WORKER_DIR, env: { ...process.env, WRANGLER_SEND_METRICS: 'false', NO_COLOR: '1' }, stdio: ['ignore', 'pipe', 'pipe'], detached: true },
  );
  let log = '';
  const sink = (d: Buffer) => {
    log += d;
    if (process.env.ROOMS_LOG) process.stdout.write(`[wrangler] ${d}`);
  };
  wrangler.stdout!.on('data', sink);
  wrangler.stderr!.on('data', sink);
  const end = Date.now() + 60_000;
  for (;;) {
    try {
      const r = await fetch(`${base}/room/PING1`);
      if (r.ok) return;
    } catch {
      /* not up yet */
    }
    if (Date.now() > end) throw new Error(`wrangler dev did not start:\n${log}`);
    await sleep(300);
  }
}

function stopServer(): Promise<void> {
  const w = wrangler;
  wrangler = null;
  if (!w || w.exitCode !== null) return Promise.resolve();
  return new Promise((res) => {
    w.once('exit', () => res());
    try {
      process.kill(-w.pid!, 'SIGTERM');
    } catch {
      w.kill('SIGTERM');
    }
    setTimeout(() => {
      try {
        process.kill(-w.pid!, 'SIGKILL');
      } catch {
        /* gone */
      }
    }, 3000);
  });
}

const get = async <T>(path: string, headers: Record<string, string> = {}): Promise<{ status: number; body: T; headers: Headers }> => {
  const r = await fetch(`${base}${path}`, { headers });
  const text = await r.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    /* plain text */
  }
  return { status: r.status, body: body as T, headers: r.headers };
};

interface Debug {
  exists: boolean;
  stats: { steps: number; writes: number; alarmSets: number; alarmsFired: number; errors: number } | null;
  sockets: number;
  seats: SeatInfo[];
}
const debug = async (code: string) => (await get<Debug>(`/room/${code}/debug`)).body;

/** Node's WebSocket with the Origin header a browser would send. */
function socketCtor(origin = ORIGIN): SocketCtor {
  return class extends WebSocket {
    constructor(url: string) {
      super(url, { headers: { Origin: origin } } as unknown as string[]);
    }
  } as unknown as SocketCtor;
}

/** Counts messages sent by all test clients (for the request estimate). */
let sentMessages = 0;

/** A player: a WsHost (the real client code) plus a little brain that answers when it is pending. */
class Player {
  host: WsHost;
  msgs: HostMessage[] = [];
  closes: number[] = [];
  seat: string | null = null;
  view: GameView | null = null;
  lobby: Extract<HostMessage, { type: 'lobby' }> | null = null;
  timer: Extract<HostMessage, { type: 'timer' }> | null = null;
  events: { at: number; e: GameEvent }[] = [];
  errors: Extract<HostMessage, { type: 'error' }>[] = [];
  /** Decides an action when this seat is pending (null = stay silent). */
  policy: ((v: GameView, me: string) => Action | null) | null = null;
  private actedSeq = -1;
  private actTimer: ReturnType<typeof setTimeout> | null = null;
  private lastAct = 0;
  private rng = makeRng(Math.floor(Math.random() * 1e9));

  constructor(
    public code: string,
    public name: string,
    public token: string = `tok-${name}-${Math.random().toString(36).slice(2)}`,
  ) {
    this.host = new WsHost(code, base, { WebSocket: socketCtor(), heartbeatMs: 5000 });
    this.host.subscribe((m) => this.onMsg(m));
  }

  connect(): this {
    this.host.connect();
    this.send({ type: 'join', name: this.name, token: this.token });
    return this;
  }

  send(m: ClientMessage): void {
    sentMessages++;
    this.host.send(m);
  }

  bot(level: 'easy' | 'normal' | 'hard' = 'normal'): this {
    this.policy = (v, me) => chooseBotAction(v, me, level, this.rng) ?? autoAction(v, me);
    return this;
  }

  auto(): this {
    this.policy = (v, me) => autoAction(v, me);
    return this;
  }

  pending(): boolean {
    return !!(this.view && this.seat && this.view.pending.some((p) => p.playerId === this.seat));
  }

  private onMsg(m: HostMessage): void {
    this.msgs.push(m);
    if (m.type === 'welcome') this.seat = m.seatId;
    if (m.type === 'lobby') this.lobby = m;
    if (m.type === 'timer') this.timer = m;
    if (m.type === 'error') this.errors.push(m);
    if (m.type === 'update') {
      this.view = m.view;
      for (const e of m.events) this.events.push({ at: Date.now(), e });
      if (m.events.length === 0) this.actedSeq = -1; // resync: decide again
    }
    this.schedule();
  }

  /** Act on the latest view after the pacing delay. */
  schedule(): void {
    if (this.actTimer) return;
    const wait = Math.max(0, this.lastAct + PACE - Date.now());
    this.actTimer = setTimeout(() => {
      this.actTimer = null;
      this.act();
    }, wait);
  }

  private act(): void {
    const v = this.view;
    if (!v || !this.seat || !this.policy || this.host.status !== 'open') return;
    if (v.phase.kind === 'gameOver' || !this.pending() || this.actedSeq === v.seq) return;
    const a = this.policy(v, this.seat);
    if (!a) return;
    this.actedSeq = v.seq;
    this.lastAct = Date.now();
    this.send({ type: 'action', action: a });
  }

  /** Re-check after a policy change. */
  kick(): void {
    this.actedSeq = -1;
    this.schedule();
  }

  close(): void {
    if (this.actTimer) clearTimeout(this.actTimer);
    this.policy = null;
    this.host.close();
  }

  hasEvent(t: GameEvent['t'], since = 0): GameEvent | undefined {
    return this.events.find((x) => x.e.t === t && x.at >= since)?.e;
  }
}

/** A bare socket for the limit tests. */
function rawSocket(code: string, origin = ORIGIN): Promise<{ ws: WebSocket; msgs: HostMessage[]; closed: Promise<{ code: number; reason: string }> }> {
  return new Promise((res, rej) => {
    const ws = new WebSocket(`${base.replace('http', 'ws')}/room/${code}/ws`, { headers: { Origin: origin } } as unknown as string[]);
    const msgs: HostMessage[] = [];
    const closed = new Promise<{ code: number; reason: string }>((r) => ws.addEventListener('close', (e) => r({ code: e.code, reason: e.reason })));
    ws.addEventListener('message', (e) => {
      if (typeof e.data === 'string' && e.data !== 'pong') msgs.push(JSON.parse(e.data) as HostMessage);
    });
    ws.addEventListener('open', () => res({ ws, msgs, closed }));
    ws.addEventListener('error', () => rej(new Error('socket error')));
  });
}

/** Status of a raw WebSocket handshake (node:http, so the Origin header is exactly what we say). */
function upgradeStatus(code: string, origin: string | null): Promise<number> {
  return new Promise((res, rej) => {
    const headers: Record<string, string> = { Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==', 'Sec-WebSocket-Version': '13' };
    if (origin) headers.Origin = origin;
    const req = httpRequest({ host: '127.0.0.1', port, path: `/room/${code}/ws`, headers });
    req.on('upgrade', (r, socket) => {
      socket.destroy();
      res(r.statusCode ?? 0);
    });
    req.on('response', (r) => {
      r.resume();
      res(r.statusCode ?? 0);
    });
    req.on('error', rej);
    req.end();
  });
}

// ---------- scenarios ----------

const numbers: Record<string, string | number> = {};

async function main(): Promise<void> {
  port = await freePort();
  base = `http://127.0.0.1:${port}`;
  console.log(`starting wrangler dev on ${base} …`);
  await startServer();

  await step('HTTP: /new, /room/:code, CORS, bad codes, wrong origin refused', async () => {
    const n = await get<{ code: string }>('/new', { Origin: ORIGIN });
    ok(/^[2-9A-HJKMNP-Z]{5}$/.test(n.body.code), `code format ${n.body.code}`);
    ok(n.headers.get('access-control-allow-origin') === ORIGIN, 'CORS for dev origin');
    const evil = await get('/new', { Origin: 'https://evil.example' });
    ok(evil.headers.get('access-control-allow-origin') === null, 'no CORS for other origins');
    const info = await get<{ exists: boolean }>(`/room/${n.body.code}`);
    ok(info.body.exists === false, 'fresh code is not in use');
    ok((await get('/room/O0/ws')).status === 400, 'bad code 400');
    ok((await upgradeStatus(n.body.code, 'https://evil.example')) === 403, 'wrong origin → 403');
    ok((await upgradeStatus(n.body.code, null)) === 403, 'no origin → 403');
    ok((await upgradeStatus(n.body.code, ORIGIN)) === 101, 'dev origin → 101');
    let refused = false;
    try {
      await rawSocket(n.body.code, 'https://evil.example');
    } catch {
      refused = true;
    }
    ok(refused, 'WebSocket from another origin is refused');
  });

  // ----- A: two humans + a computer, a whole game -----
  let codeA = '';
  const ann = { p: null as unknown as Player };
  const bob = { p: null as unknown as Player };
  await step('A: create + join by code, lobby changes, start', async () => {
    codeA = (await get<{ code: string }>('/new')).body.code;
    ann.p = new Player(codeA, 'Ann').connect();
    await until(() => ann.p.seat, 'Ann welcome');
    ok((await get<{ exists: boolean; phase: string; seats: number }>(`/room/${codeA}`)).body.exists, 'room exists after join');
    bob.p = new Player(codeA.toLowerCase(), 'Bob').connect(); // typed in lower case
    await until(() => bob.p.seat, 'Bob welcome');
    await until(() => ann.p.lobby?.seats.length === 2, 'Ann sees Bob');
    ann.p.send({ type: 'setConfig', config: { board: 'compact', endMode: 'rounds', rounds: 12, speed: 'fast', turnTimer: 0 } });
    bob.p.send({ type: 'setSeat', name: 'Bobby\u0007‮', color: 'green' });
    ann.p.send({ type: 'addBot', level: 'normal' });
    bob.p.send({ type: 'setConfig', config: { rounds: 99 } }); // not the host
    await until(() => bob.p.errors.some((e) => e.code === 'not-allowed'), 'non-host config refused');
    const lob = await until(() => (ann.p.lobby?.seats.length === 3 && ann.p.lobby.seats.find((s) => s.id === bob.p.seat)?.name === 'Bobby' ? ann.p.lobby : null), () => `lobby with bot and renamed Bob; Ann has ${JSON.stringify(ann.p.lobby)}, errors ${JSON.stringify([...ann.p.errors, ...bob.p.errors])}, status ${ann.p.host.status}`);
    ok(lob.config.rounds === 12 && lob.config.board === 'compact', 'config applied');
    ok(lob.hostSeat === ann.p.seat, 'Ann hosts');
    ok(lob.seats.find((s) => s.id === bob.p.seat)?.color === 'green', 'Bob green');
    ann.p.bot('normal');
    bob.p.bot('hard');
    ann.p.send({ type: 'start' });
    await until(() => ann.p.view && bob.p.view, 'game started');
    numbers.gameStart = Date.now();
  });

  await step('A: a seat cannot act for another', async () => {
    const v = await until(() => (ann.p.view && ann.p.view.phase.kind === 'roll' && ann.p.view.players[ann.p.view.turn.current].id !== bob.p.seat ? ann.p.view : null), 'someone else to roll', 30_000);
    const cur = v.players[v.turn.current].id;
    const before = bob.p.errors.length;
    bob.p.send({ type: 'action', action: { type: 'roll', playerId: cur } });
    await until(() => bob.p.errors.slice(before).some((e) => e.code === 'illegal'), 'illegal for Bob');
    bob.p.send({ type: 'kick', seatId: cur });
    await until(() => bob.p.errors.slice(before).some((e) => e.code === 'not-allowed'), 'Bob cannot kick');
  });

  await step('A: disconnect + rejoin by token mid-game (full resync), the room plays for the gone player', async () => {
    await until(() => (ann.p.view?.turns ?? 0) >= 6, 'a few turns', 120_000);
    const token = bob.p.token;
    bob.p.close();
    await until(() => ann.p.lobby?.seats.find((s) => s.name === 'Bobby')?.away === true, 'Bob away');
    const since = Date.now();
    await until(() => ann.p.events.some((x) => x.at >= since && x.e.t === 'diceRolled' && x.e.playerId === bob.p.seat), 'the room rolls for Bob while he is gone', 60_000);
    const seat = bob.p.seat;
    bob.p = new Player(codeA, 'Bobby', token).bot('hard').connect();
    await until(() => bob.p.seat, 'Bob back');
    ok(bob.p.seat === seat, 'same seat');
    const resync = bob.p.msgs.find((m) => m.type === 'update');
    ok(resync && resync.type === 'update' && resync.events.length === 0, 'full resync (events [])');
    ok(bob.p.msgs.some((m) => m.type === 'timer'), 'timer sent on rejoin');
    await until(() => ann.p.lobby?.seats.find((s) => s.id === seat)?.connected === true && !ann.p.lobby.seats.find((s) => s.id === seat)!.away, 'Bob connected again');
  });

  await step('A: same token connects twice → the old connection is replaced', async () => {
    const old = bob.p;
    const twin = new Player(codeA, 'Bobby', old.token).bot('hard').connect();
    await until(() => twin.seat, 'twin welcome');
    ok(twin.seat === old.seat, 'twin got the seat');
    await until(() => old.host.status === 'closed', 'old closed');
    ok(old.host.endReason === 'replaced', `old endReason ${old.host.endReason}`);
    ok(old.errors.some((e) => e.code === 'replaced'), 'old got replaced error');
    bob.p = twin;
    await sleep(500);
    ok(ann.p.lobby?.seats.find((s) => s.id === twin.seat)?.connected === true, 'seat still connected after the old socket closed');
  });

  await step('A: server restart mid-game (object evicted, sockets dropped): clients reconnect and resync', async () => {
    const seq = ann.p.view!.seq;
    await stopServer();
    await until(() => ann.p.host.status === 'reconnecting' && bob.p.host.status === 'reconnecting', 'clients reconnecting');
    await startServer();
    await until(() => ann.p.host.status === 'open' && bob.p.host.status === 'open', 'clients open again', 30_000);
    await until(() => (ann.p.view?.seq ?? 0) > seq + 3, 'game moves on after restart', 30_000);
  });

  await step('A: whole game to the end (computer seat included)', async () => {
    const over = await until(() => (ann.p.view?.phase.kind === 'gameOver' ? ann.p.view : null), 'game over', 600_000);
    numbers.gameSeconds = ((Date.now() - (numbers.gameStart as number)) / 1000).toFixed(1);
    numbers.gameSeq = over.seq;
    numbers.gameRounds = over.round;
    numbers.gameTurns = over.turns;
    const d = await debug(codeA);
    numbers.gameSteps = d.stats!.steps;
    numbers.gameWrites = d.stats!.writes;
    numbers.gameAlarmSets = d.stats!.alarmSets;
    numbers.gameAlarmsFired = d.stats!.alarmsFired;
    numbers.gameErrors = d.stats!.errors;
    numbers.gameClientMessages = sentMessages;
    ok(d.stats!.errors === 0, 'no reducer errors');
    ok(bob.p.view?.phase.kind === 'gameOver', 'Bob sees game over');
    ok(over.players.some((p) => p.bot), 'had a computer seat');
  });

  await step('A: room is deleted after game over (cleanup timer)', async () => {
    await until(() => ann.p.host.status === 'closed', 'Ann closed by cleanup', (OVER_S + 10) * 1000);
    ok(ann.p.host.endReason === 'room-closed', `endReason ${ann.p.host.endReason}`);
    ok(ann.p.errors.some((e) => e.code === 'room-closed'), 'room-closed error');
    const info = await get<{ exists: boolean }>(`/room/${codeA}`);
    ok(info.body.exists === false, 'room gone');
    ok((await debug(codeA)).exists === false, 'storage empty');
  });

  // ----- B: two humans, turn timer, auctions, trade -----
  const codeB = 'FRND7'; // typed by friends, never handed out by /new
  const A = new Player(codeB, 'Cleo');
  const B = new Player(codeB, 'Dan');
  let bPlayer: Player = B;
  await step('B: friends room by typed code, turn timer expiry plays for a silent player', async () => {
    A.connect();
    await until(() => A.seat, 'Cleo welcome');
    B.connect();
    await until(() => B.seat, 'Dan welcome');
    A.send({ type: 'setConfig', config: { board: 'compact', turnTimer: 2, speed: 'fast', auctions: true } });
    await until(() => A.lobby?.config.turnTimer === 2, 'config');
    A.send({ type: 'start' });
    const t = await until(() => (A.timer?.kind === 'turn' ? A.timer : null), 'turn timer running');
    const started = Date.now();
    ok(t.endsAt! - t.now === 2000, 'two seconds');
    const e = await until(() => A.hasEvent('autoPlayed'), 'autoPlayed after timeout', 6000);
    const took = Date.now() - started;
    numbers.turnTimeoutMs = took;
    ok(took >= 1800 && took < 3500, `timeout after ${took} ms`);
    ok(e.t === 'autoPlayed' && e.playerId === t.playerId, 'played for the timed-out player');
  });

  const decliner = (v: GameView, me: string): Action | null => (v.phase.kind === 'buy' ? { type: 'decline', playerId: me } : v.phase.kind === 'auction' ? null : autoAction(v, me));

  await step('B: auction with two bidders ends by the 8 s timeout', async () => {
    A.policy = decliner;
    B.policy = decliner;
    A.kick();
    B.kick();
    const v = await until(() => (A.view?.phase.kind === 'auction' ? A.view : null), 'an auction', 60_000);
    A.policy = B.policy = null;
    const ph = v.phase as Extract<GameView['phase'], { kind: 'auction' }>;
    const [first, second] = A.seat === v.players[v.turn.current].id ? [A, B] : [B, A];
    ok(ph.bidders.includes(A.seat!) && ph.bidders.includes(B.seat!), 'both bid');
    first.send({ type: 'action', action: { type: 'bid', playerId: first.seat!, amount: legalActions(v, first.seat!).bid!.min } });
    const v2 = await until(() => (A.view?.phase.kind === 'auction' && A.view.phase.leader === first.seat ? A.view : null), 'first leads');
    second.send({ type: 'action', action: { type: 'bid', playerId: second.seat!, amount: legalActions(v2, second.seat!).bid!.min } });
    await until(() => A.view?.phase.kind === 'auction' && A.view.phase.leader === second.seat, 'second leads');
    const t0 = Date.now();
    ok(A.timer?.kind === 'auction', 'auction clock');
    const won = await until(() => A.hasEvent('auctionWon', t0), 'auction won', 12_000);
    const took = Date.now() - t0;
    numbers.auctionTimeoutMs = took;
    ok(took >= 7500 && took < 9500, `auction ended after ${took} ms`);
    ok(won.t === 'auctionWon' && won.playerId === second.seat, 'second bidder won');
  });

  await step('B: leave + rejoin mid-auction gives a full resync of the auction', async () => {
    A.policy = decliner;
    B.policy = decliner;
    A.kick();
    B.kick();
    await until(() => (A.view?.phase.kind === 'auction' && A.view.phase.leader === null ? A.view : null), 'another auction', 90_000);
    A.policy = B.policy = null;
    const token = B.token;
    const seat = B.seat;
    B.close();
    const B2 = new Player(codeB, 'Dan', token);
    B2.connect();
    await until(() => B2.seat, 'Dan back');
    ok(B2.seat === seat, 'same seat');
    const up = B2.msgs.find((m) => m.type === 'update');
    ok(up?.type === 'update' && up.events.length === 0 && up.view.phase.kind === 'auction', 'resync shows the auction');
    const tm = B2.msgs.find((m) => m.type === 'timer');
    ok(tm?.type === 'timer' && tm.kind === 'auction' && tm.endsAt! > tm.now, 'auction clock resent');
    bPlayer = B2;
    B2.auto();
    A.auto();
    B2.kick();
    A.kick();
    await until(() => A.view?.phase.kind !== 'auction', 'auction over', 15_000);
  });

  await step('B: trade proposed and accepted', async () => {
    const other = bPlayer;
    let proposed = false;
    const proposer = (P: Player, O: Player) => (v: GameView, me: string): Action | null => {
      if (!proposed && v.phase.kind === 'endTurn' && v.players[v.turn.current].id === me && legalActions(v, me).trade) {
        proposed = true;
        return { type: 'proposeTrade', playerId: me, offer: { from: me, to: O.seat!, give: { fields: [], cash: 10, passes: 0 }, take: { fields: [], cash: 0, passes: 0 } } };
      }
      void P;
      return autoAction(v, me);
    };
    const accepter = (v: GameView, me: string): Action | null => (v.phase.kind === 'trade' && v.phase.offer.to === me ? { type: 'acceptTrade', playerId: me } : autoAction(v, me));
    A.policy = (v, me) => (v.phase.kind === 'trade' ? accepter(v, me) : proposer(A, other)(v, me));
    other.policy = (v, me) => (v.phase.kind === 'trade' ? accepter(v, me) : proposer(other, A)(v, me));
    A.kick();
    other.kick();
    const t0 = Date.now();
    const e = await until(() => A.hasEvent('tradeAccepted', t0), 'trade accepted', 60_000);
    ok(e.t === 'tradeAccepted' && e.offer.give.cash === 10, 'cash trade');
    A.close();
    other.close();
  });

  await step('B: room is deleted when no human is connected', async () => {
    const end = Date.now() + (IDLE_S + 10) * 1000;
    let exists = true;
    while (exists && Date.now() < end) {
      exists = (await get<{ exists: boolean }>(`/room/${codeB}`)).body.exists;
      await sleep(500);
    }
    ok(!exists, 'idle room cleaned up');
  });

  // ----- C: limits -----
  await step('C: oversized message, flooding, bad JSON, unknown types, 12-socket limit, kick', async () => {
    const code = (await get<{ code: string }>('/new')).body.code;
    const host = await rawSocket(code);
    host.ws.send(JSON.stringify({ type: 'join', name: 'Host', token: 'host-token' }));
    await until(() => host.msgs.some((m) => m.type === 'welcome'), 'host welcome');
    host.ws.send('not json');
    await until(() => host.msgs.some((m) => m.type === 'error' && m.code === 'bad-json'), 'bad-json error');
    host.ws.send(JSON.stringify({ type: 'evilThing' }));
    host.ws.send(JSON.stringify({ type: 'join', name: 'X', token: 'other-token' }));
    await until(() => host.msgs.some((m) => m.type === 'error' && m.code === 'already-joined'), 'second join refused');

    const big = await rawSocket(code);
    big.ws.send(JSON.stringify({ type: 'join', name: 'Big', token: 'big-token' }));
    await until(() => big.msgs.some((m) => m.type === 'welcome'), 'big welcome');
    big.ws.send(JSON.stringify({ type: 'setSeat', name: 'x'.repeat(20_000) }));
    const bc = await big.closed;
    ok(bc.code === 1009, `oversized → close ${bc.code}`);

    const flood = await rawSocket(code);
    flood.ws.send(JSON.stringify({ type: 'join', name: 'Flood', token: 'flood-token' }));
    for (let i = 0; i < 60; i++) flood.ws.send(JSON.stringify({ type: 'setSeat', name: `F${i}` }));
    const fc = await flood.closed;
    ok(fc.code === 4008, `flood → close ${fc.code}`);
    ok(flood.msgs.some((m) => m.type === 'error' && m.code === 'rate-limit'), 'rate-limit error');
    await until(() => host.msgs.some((m) => m.type === 'lobby' && m.seats.find((s) => s.name.startsWith('F'))?.connected === false), 'flooder disconnected');

    // the room keeps at most 12 sockets
    const extra = [];
    for (let i = 0; i < 12; i++) extra.push(await rawSocket(code));
    const refusedSock = extra[extra.length - 1];
    const rc = await Promise.race([refusedSock.closed, sleep(5000).then(() => ({ code: 0, reason: 'no close event' }))]);
    ok(rc.code === 4003 && refusedSock.msgs.some((m) => m.type === 'error' && m.code === 'room-full'), `13th socket refused (${rc.code})`);
    ok((await debug(code)).sockets <= 13, 'socket count');
    for (const s of extra) s.ws.close();

    // kick: the kicked player is closed and cannot come back with the same token
    const guest = new Player(code, 'Guest');
    guest.connect();
    await until(() => guest.seat, 'guest welcome');
    host.ws.send(JSON.stringify({ type: 'kick', seatId: guest.seat }));
    await until(() => guest.host.status === 'closed', `guest closed (host got ${JSON.stringify(host.msgs.filter((m) => m.type === 'error'))}, guest got ${JSON.stringify(guest.msgs.map((m) => m.type))})`);
    ok(guest.host.endReason === 'kicked', `guest endReason ${guest.host.endReason}`);
    const again = new Player(code, 'Guest', guest.token);
    again.connect();
    await until(() => again.host.status === 'closed', 'kicked token refused');
    ok(again.errors.some((e) => e.code === 'kicked'), 'kicked error on rejoin');
    host.ws.close();
  });

  await step('C: a full room refuses new players (8 seats), a running game refuses newcomers', async () => {
    const code = (await get<{ code: string }>('/new')).body.code;
    const h = new Player(code, 'H').connect();
    await until(() => h.seat, 'h');
    for (let i = 0; i < 7; i++) h.send({ type: 'addBot', level: 'easy' });
    await until(() => h.lobby?.seats.length === 8, '8 seats');
    const info = await get<{ full: boolean; seats: number }>(`/room/${code}`);
    ok(info.body.full && info.body.seats === 8, 'info says full');
    const late = new Player(code, 'Late').connect();
    await until(() => late.host.status === 'closed', 'late refused');
    ok(late.host.endReason === 'room-full', `late endReason ${late.host.endReason}`);
    h.send({ type: 'removeBot', seatId: h.lobby!.seats[7].id });
    h.send({ type: 'start' });
    await until(() => h.view, 'started');
    const later = new Player(code, 'Later').connect();
    await until(() => later.host.status === 'closed', 'later refused');
    ok(later.host.endReason === 'game-running', `later endReason ${later.host.endReason}`);
    h.close();
  });
}

main()
  .catch((e) => {
    failures++;
    console.error(e);
  })
  .finally(async () => {
    await stopServer();
    rmSync(persistDir, { recursive: true, force: true });
    console.log('\nResults:\n' + results.join('\n'));
    console.log('\nNumbers:', JSON.stringify(numbers, null, 2));
    console.log(failures ? `\n${failures} FAILED` : '\nall passed');
    process.exit(failures ? 1 : 0);
  });
