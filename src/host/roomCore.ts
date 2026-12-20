// The room: lobby + game + seats + clocks, as a pure reducer. The local host and the
// Cloudflare Durable Object both drive it: feed inputs with the current time, deliver
// the outgoing messages, and call again with { type: 'tick' } at `wakeAt`.
import { chooseBotAction } from '../bots/bot';
import { TURN_ACTION_GUARD } from '../bots/autoplay';
import { autoAction } from '../engine/auto';
import { applyAction, createGame, normalizeConfig, openingEvents } from '../engine/game';
import { makeRng, mixSeed } from '../engine/rng';
import { pendingOf } from '../engine/rules';
import type { Action, BotLevel, GameConfig, GameEvent, GameState, PlayerSetup } from '../engine/types';
import { COLORS, PIECES } from '../engine/types';
import { viewFor } from '../engine/view';
import { DICE_LOOKS, TABLE_LOOKS, TIMINGS, type ClientMessage, type HostMessage, type SeatInfo, type TimerKind } from './protocol';

export const MAX_SEATS = 8;

export interface RoomSeat extends SeatInfo {
  /** Secret of a human seat (never sent to clients); null for bots. */
  token: string | null;
  /** Left the room for good during a game (not sent to clients). */
  left?: boolean;
}

export interface RoomState {
  v: 1;
  seed: number;
  /** Games started in this room (seeds each game). */
  games: number;
  phase: 'lobby' | 'game';
  config: GameConfig;
  seats: RoomSeat[];
  hostSeat: string | null;
  /** Counter for seat ids. */
  nextSeat: number;
  game: GameState | null;
  /** Running clock (turn timer, auction, trade). */
  clock: { key: string; kind: TimerKind; playerId: string | null; at: number } | null;
  /** Next computer move (bot seat or away human). */
  act: { key: string; playerId: string; at: number } | null;
  /** Actions in the current turn (stops runaway bots). */
  guard: { turn: number; count: number };
  /** Consecutive turn timeouts per seat. */
  missed: Record<string, number>;
  /** Tokens of kicked humans: they cannot take a new seat (optional: older rooms lack it). */
  banned?: string[];
}

export type RoomInput =
  | { type: 'join'; token: string; name: string; piece?: SeatInfo['piece']; color?: SeatInfo['color']; dice?: SeatInfo['dice']; table?: SeatInfo['table'] }
  | { type: 'message'; seatId: string; msg: ClientMessage }
  | { type: 'disconnect'; seatId: string }
  | { type: 'tick' };

/** `to` is a seat id or '*' for everyone connected. */
export interface Outgoing {
  to: string;
  msg: HostMessage;
}

export interface RoomResult {
  room: RoomState;
  out: Outgoing[];
  /** When to send the next tick (null = nothing scheduled). */
  wakeAt: number | null;
  /** Seat of a successful join. */
  seatId?: string;
}

export function createRoom(seed: number, config: Partial<GameConfig> = {}): RoomState {
  return {
    v: 1,
    seed: seed >>> 0,
    games: 0,
    phase: 'lobby',
    config: normalizeConfig(config),
    seats: [],
    hostSeat: null,
    nextSeat: 1,
    game: null,
    clock: null,
    act: null,
    guard: { turn: -1, count: 0 },
    missed: {},
  };
}

/** Apply one input at time `now`. Never mutates the given room. */
export function roomStep(room: RoomState, input: RoomInput, now: number): RoomResult {
  const r = structuredClone(room);
  const out: Outgoing[] = [];
  const ctx: Ctx = { r, out, now };
  let seatId: string | undefined;
  switch (input.type) {
    case 'join':
      seatId = join(ctx, input);
      break;
    case 'message':
      onMessage(ctx, input.seatId, input.msg);
      break;
    case 'disconnect': {
      const s = seat(r, input.seatId);
      if (s && s.connected) {
        s.connected = false;
        if (r.phase === 'game') s.away = true;
        fixHost(r);
        lobby(ctx);
      }
      break;
    }
    case 'tick':
      tick(ctx);
      break;
  }
  schedule(ctx);
  return { room: r, out, wakeAt: roomWakeAt(r), ...(seatId ? { seatId } : {}) };
}

/** Lobby info as sent to clients. */
export function publicSeats(r: RoomState): SeatInfo[] {
  return r.seats.map(({ token: _t, left: _l, ...s }) => s);
}

// ---------- internals ----------

interface Ctx {
  r: RoomState;
  out: Outgoing[];
  now: number;
}

const seat = (r: RoomState, id: string) => r.seats.find((s) => s.id === id);

function send(ctx: Ctx, to: string, msg: HostMessage): void {
  ctx.out.push({ to, msg });
}

function error(ctx: Ctx, to: string, code: string, message = code): void {
  send(ctx, to, { type: 'error', code, message });
}

function lobby(ctx: Ctx): void {
  const r = ctx.r;
  send(ctx, '*', { type: 'lobby', phase: r.phase, seats: publicSeats(r), hostSeat: r.hostSeat, config: r.config });
}

function update(ctx: Ctx, events: GameEvent[], to = '*'): void {
  const g = ctx.r.game;
  if (g) send(ctx, to, { type: 'update', seq: g.seq, view: viewFor(g, null), events });
}

function timerMsg(r: RoomState, now: number): HostMessage {
  const c = r.clock;
  return { type: 'timer', kind: c?.kind ?? null, playerId: c?.playerId ?? null, endsAt: c?.at ?? null, now };
}

function fixHost(r: RoomState): void {
  const cur = r.hostSeat ? seat(r, r.hostSeat) : undefined;
  if (cur && !cur.bot && cur.connected) return;
  const next = r.seats.find((s) => !s.bot && s.connected) ?? r.seats.find((s) => !s.bot);
  r.hostSeat = next ? next.id : null;
}

function freePiece(r: RoomState, want?: string): SeatInfo['piece'] {
  const used = new Set(r.seats.map((s) => s.piece));
  if (want && PIECES.includes(want as never) && !used.has(want as never)) return want as SeatInfo['piece'];
  return PIECES.find((p) => !used.has(p)) ?? PIECES[0];
}

function freeColor(r: RoomState, want?: string): SeatInfo['color'] {
  const used = new Set(r.seats.map((s) => s.color));
  if (want && COLORS.includes(want as never) && !used.has(want as never)) return want as SeatInfo['color'];
  return COLORS.find((c) => !used.has(c)) ?? COLORS[0];
}

/** Longest accepted token (clients send random ids; anything longer is refused). */
export const MAX_TOKEN = 64;
export const MAX_NAME = 20;

/** Names: no control or text-direction characters, single spaces, at most 20 characters. */
export function cleanName(name: unknown, fallback: string): string {
  const s = String(name ?? '')
    .slice(0, 200)
    .replace(/\s+/g, ' ')
    .replace(/[\p{Cc}\u200B-\u200C\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF\uFFF9-\uFFFB]/gu, '')
    .trim();
  // cut by characters, not UTF-16 units, so emoji are not split in half
  return Array.from(s).slice(0, MAX_NAME).join('').trim() || fallback;
}

/** A name nobody else at the table has: "Sam", then "Sam 2", "Sam 3", … */
function uniqueName(r: RoomState, name: string, selfId?: string): string {
  const used = new Set(r.seats.filter((x) => x.id !== selfId).map((x) => x.name.toLowerCase()));
  if (!used.has(name.toLowerCase())) return name;
  for (let i = 2; ; i++) {
    const tail = ` ${i}`;
    const n = Array.from(name).slice(0, MAX_NAME - tail.length).join('').trim() + tail;
    if (!used.has(n.toLowerCase())) return n;
  }
}

/** Copy valid dice and table looks onto a seat (anything else is ignored). */
function setLooks(s: RoomSeat, dice: unknown, table: unknown): void {
  if (DICE_LOOKS.includes(dice as never)) s.dice = dice as SeatInfo['dice'];
  if (TABLE_LOOKS.includes(table as never)) s.table = table as SeatInfo['table'];
}

function botName(r: RoomState): string {
  const used = new Set(r.seats.map((s) => s.name));
  for (let i = 1; ; i++) if (!used.has(`Computer ${i}`)) return `Computer ${i}`;
}

function join(ctx: Ctx, input: Extract<RoomInput, { type: 'join' }>): string | undefined {
  const r = ctx.r;
  const token = typeof input.token === 'string' ? input.token : '';
  const to = `token:${token}`;
  if (!token || token.length > MAX_TOKEN) {
    error(ctx, to, 'bad-token');
    return undefined;
  }
  let s = r.seats.find((x) => x.token === token);
  if (!s) {
    if (r.banned?.includes(token)) {
      error(ctx, to, 'kicked', 'You were removed from this room.');
      return undefined;
    }
    if (r.phase === 'game') {
      error(ctx, to, 'game-running', 'This game has already started.');
      return undefined;
    }
    if (r.seats.length >= MAX_SEATS) {
      error(ctx, to, 'room-full', 'All seats are taken.');
      return undefined;
    }
    s = {
      id: `s${r.nextSeat++}`,
      name: uniqueName(r, cleanName(input.name, 'Player')),
      piece: freePiece(r, input.piece),
      color: freeColor(r, input.color),
      bot: null,
      connected: true,
      away: false,
      token,
    };
    r.seats.push(s);
  } else {
    s.connected = true;
    s.away = false;
    delete s.left;
    r.missed[s.id] = 0;
  }
  setLooks(s, input.dice, input.table);
  fixHost(r);
  send(ctx, s.id, { type: 'welcome', seatId: s.id });
  lobby(ctx);
  if (r.game) {
    update(ctx, [], s.id);
    send(ctx, s.id, timerMsg(r, ctx.now));
  }
  return s.id;
}

function onMessage(ctx: Ctx, seatId: string, msg: ClientMessage): void {
  const r = ctx.r;
  const s = seat(r, seatId);
  if (!s || !msg || typeof msg !== 'object') return;
  const isHost = r.hostSeat === seatId;
  const inLobby = r.phase === 'lobby';
  const deny = (code: string) => error(ctx, seatId, code);
  switch (msg.type) {
    case 'action': {
      if (!r.game || r.phase !== 'game') return deny('no-game');
      const a = msg.action as Action;
      if (!a || typeof a !== 'object' || a.type === 'timeout') return deny('bad-action');
      s.away = false;
      r.missed[seatId] = 0;
      play(ctx, { ...a, playerId: seatId } as Action, seatId);
      return;
    }
    case 'setConfig':
      if (!isHost || !inLobby) return deny('not-allowed');
      r.config = normalizeConfig({ ...r.config, ...msg.config });
      return lobby(ctx);
    case 'setSeat':
      if (!inLobby) return deny('not-allowed');
      if (msg.name !== undefined) s.name = uniqueName(r, cleanName(msg.name, s.name), s.id);
      if (msg.piece && msg.piece !== s.piece) {
        if (r.seats.some((x) => x.piece === msg.piece) || !PIECES.includes(msg.piece)) return deny('piece-taken');
        s.piece = msg.piece;
      }
      if (msg.color && msg.color !== s.color) {
        if (r.seats.some((x) => x.color === msg.color) || !COLORS.includes(msg.color)) return deny('color-taken');
        s.color = msg.color;
      }
      setLooks(s, msg.dice, msg.table);
      return lobby(ctx);
    case 'addBot': {
      if (!isHost || !inLobby) return deny('not-allowed');
      if (r.seats.length >= MAX_SEATS) return deny('no-free-seat');
      const level: BotLevel = msg.level === 'easy' || msg.level === 'hard' ? msg.level : 'normal';
      r.seats.push({ id: `s${r.nextSeat++}`, name: botName(r), piece: freePiece(r), color: freeColor(r), bot: level, connected: true, away: false, token: null });
      return lobby(ctx);
    }
    case 'removeBot': {
      if (!isHost || !inLobby) return deny('not-allowed');
      const t = seat(r, msg.seatId);
      if (!t?.bot) return deny('not-a-bot');
      r.seats = r.seats.filter((x) => x.id !== t.id);
      return lobby(ctx);
    }
    case 'setBotLevel': {
      if (!isHost || !inLobby) return deny('not-allowed');
      const t = seat(r, msg.seatId);
      if (!t?.bot) return deny('not-a-bot');
      t.bot = msg.level === 'easy' || msg.level === 'hard' ? msg.level : 'normal';
      return lobby(ctx);
    }
    case 'kick': {
      if (!isHost || msg.seatId === seatId) return deny('not-allowed');
      const t = seat(r, msg.seatId);
      if (!t) return deny('no-seat');
      send(ctx, t.id, { type: 'kicked' });
      if (t.token) r.banned = [...(r.banned ?? []), t.token].slice(-32);
      if (inLobby) r.seats = r.seats.filter((x) => x.id !== t.id);
      else takeOver(r, t);
      return lobby(ctx);
    }
    case 'leave':
      if (inLobby) {
        r.seats = r.seats.filter((x) => x.id !== seatId);
      } else {
        s.connected = false;
        s.away = true;
        s.left = true;
      }
      fixHost(r);
      return lobby(ctx);
    case 'start':
      if (!isHost || !inLobby) return deny('not-allowed');
      if (r.seats.length < 2) return deny('need-two-players');
      return startGame(ctx);
    case 'rematch':
      if (!isHost || r.game?.phase.kind !== 'gameOver') return deny('not-allowed');
      // people who left the room are not dealt in again
      if (r.seats.filter((x) => !x.left).length < 2) return deny('need-two-players');
      r.seats = r.seats.filter((x) => !x.left);
      return startGame(ctx);
    default:
      return deny('unknown-message');
  }
}

/** A computer player takes over a human seat for the rest of the game. */
function takeOver(r: RoomState, s: RoomSeat): void {
  s.bot = 'normal';
  s.token = null;
  s.away = false;
  s.connected = true;
  if (r.game) {
    const p = r.game.players.find((x) => x.id === s.id);
    if (p) p.bot = 'normal';
  }
  fixHost(r);
}

function startGame(ctx: Ctx): void {
  const r = ctx.r;
  // Someone who is not here when the game starts is played for until they come back,
  // so the table never waits for an empty chair.
  for (const s of r.seats) {
    if (!s.bot && !s.connected) s.away = true;
    delete s.auto;
  }
  const setups: PlayerSetup[] = r.seats.map((s) => ({ id: s.id, name: s.name, piece: s.piece, color: s.color, bot: s.bot }));
  r.games++;
  r.game = createGame(r.config, setups, mixSeed(r.seed, r.games));
  r.phase = 'game';
  r.clock = null;
  r.act = null;
  r.missed = {};
  r.guard = { turn: -1, count: 0 };
  lobby(ctx);
  update(ctx, openingEvents(r.game));
}

/** Apply an action; errors go back to `errTo`. */
function play(ctx: Ctx, a: Action, errTo: string | null, byComputer = false): boolean {
  const r = ctx.r;
  if (!r.game) return false;
  const res = applyAction(r.game, a);
  if ('error' in res) {
    if (errTo) error(ctx, errTo, 'illegal', res.error);
    return false;
  }
  r.game = res.state;
  // at the end, everyone first learns who really played (SeatInfo.auto)
  if (res.state.phase.kind === 'gameOver') lobby(ctx);
  // The guard only watches computer moves: what people do must never switch the computers off.
  if (r.guard.turn !== r.game.turns) r.guard = { turn: r.game.turns, count: 0 };
  if (byComputer) r.guard.count++;
  update(ctx, res.events);
  return true;
}

function tick(ctx: Ctx): void {
  const r = ctx.r;
  for (let k = 0; k < 20 && r.game && r.game.phase.kind !== 'gameOver'; k++) {
    if (r.act && ctx.now >= r.act.at) {
      const pid = r.act.playerId;
      r.act = null;
      computerMove(ctx, pid);
    } else if (r.clock && ctx.now >= r.clock.at) {
      const c = r.clock;
      r.clock = null;
      if (c.kind === 'turn' && c.playerId) {
        r.missed[c.playerId] = (r.missed[c.playerId] ?? 0) + 1;
        const s = seat(r, c.playerId);
        if (s && r.missed[c.playerId] >= TIMINGS.missedTurnsAway) s.away = true;
        if (s && !s.bot) s.auto = (s.auto ?? 0) + 1;
      }
      play(ctx, { type: 'timeout', kind: c.kind }, null);
      if (c.kind === 'turn') lobby(ctx);
    } else break;
    schedule(ctx);
  }
}

/** A bot seat or an away human makes one move. */
function computerMove(ctx: Ctx, pid: string): void {
  const r = ctx.r;
  const g = r.game!;
  const s = seat(r, pid);
  if (!s) return;
  let a: Action | null;
  const runaway = r.guard.turn === g.turns && r.guard.count > TURN_ACTION_GUARD;
  if (s.bot && !runaway) {
    const idx = r.seats.indexOf(s);
    a = chooseBotAction(g, pid, s.bot, makeRng(mixSeed(r.seed, r.games, g.seq, idx)));
  } else {
    a = autoAction(g, pid);
    if (!s.bot) s.auto = (s.auto ?? 0) + 1;
  }
  if (a && !play(ctx, a, null, true)) {
    const fallback = autoAction(g, pid);
    if (fallback) play(ctx, fallback, null, true);
  }
}

/** Set the next computer move and the running clock from the game's pending decisions. */
function schedule(ctx: Ctx): void {
  const r = ctx.r;
  const g = r.game;
  const before = JSON.stringify(r.clock);
  if (r.phase !== 'game' || !g || g.phase.kind === 'gameOver') {
    r.act = null;
    r.clock = null;
  } else {
    const pending = pendingOf(g);
    const computer = pending.filter((p) => {
      const s = seat(r, p.playerId);
      return s && (s.bot || s.away);
    });
    if (computer.length) {
      const pick = computer[g.seq % computer.length];
      const key = `${g.seq}:${pick.playerId}`;
      if (r.act?.key !== key) {
        const s = seat(r, pick.playerId)!;
        let delay: number = s.bot ? TIMINGS.bot[r.config.speed] : TIMINGS.away;
        if (g.phase.kind === 'auction') delay = Math.round(delay * 0.6);
        r.act = { key, playerId: pick.playerId, at: ctx.now + delay };
      }
    } else r.act = null;

    const ph = g.phase;
    const humanPending = pending.filter((p) => {
      const s = seat(r, p.playerId);
      return s && !s.bot && !s.away;
    });
    if (ph.kind === 'auction') {
      const key = `a:${g.turns}:${ph.field}:${ph.high}:${ph.leader}`;
      if (r.clock?.key !== key) r.clock = { key, kind: 'auction', playerId: null, at: ctx.now + TIMINGS.auction };
    } else if (ph.kind === 'trade' && humanPending.length) {
      const key = `t:${g.turns}:${JSON.stringify(ph.offer)}`;
      if (r.clock?.key !== key) r.clock = { key, kind: 'trade', playerId: ph.offer.to, at: ctx.now + TIMINGS.trade };
    } else if (r.config.turnTimer > 0 && humanPending.length && ph.kind !== 'trade') {
      const p = humanPending[0];
      const key = `u:${g.turns}:${g.turn.doubles}:${g.turn.dice?.join('') ?? ''}:${p.playerId}:${p.kind}`;
      if (r.clock?.key !== key) r.clock = { key, kind: 'turn', playerId: p.playerId, at: ctx.now + r.config.turnTimer * 1000 };
    } else r.clock = null;
  }
  if (JSON.stringify(r.clock) !== before) send(ctx, '*', timerMsg(r, ctx.now));
}

/** When the room needs its next tick (null = nothing due, or no human connected: paused). */
export function roomWakeAt(r: RoomState): number | null {
  // nobody human connected: pause the room until someone comes back
  if (!r.seats.some((s) => !s.bot && s.connected)) return null;
  const times = [r.act?.at, r.clock?.at].filter((x): x is number => typeof x === 'number');
  return times.length ? Math.min(...times) : null;
}
