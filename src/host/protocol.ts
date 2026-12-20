// Messages between a client and any host (local in the browser, or the online Worker).
// The client code is the same for both: it only talks to a GameHost.
import type { Action, BotLevel, ColorId, GameConfig, GameEvent, GameView, PieceId } from '../engine/types';

/** Dice and table looks a player can unlock (the first is everyone's). Shown to the whole table. */
export const DICE_LOOKS = ['ivory', 'ruby', 'ocean', 'gold', 'neon'] as const;
export type DiceLook = (typeof DICE_LOOKS)[number];
export const TABLE_LOOKS = ['oak', 'walnut', 'cherry', 'mint', 'midnight'] as const;
export type TableLook = (typeof TABLE_LOOKS)[number];

/** A seat as everyone sees it (tokens are never sent). */
export interface SeatInfo {
  id: string;
  name: string;
  piece: PieceId;
  color: ColorId;
  /** Computer player level, null = human. */
  bot: BotLevel | null;
  connected: boolean;
  /** Human who is gone or timed out repeatedly: the host plays safe moves for them. */
  away: boolean;
  /** Moves the host made for this human in the current game (while away or out of time). */
  auto?: number;
  /** The player's dice and table looks (older rooms lack them). The room shows the host's table. */
  dice?: DiceLook;
  table?: TableLook;
}

export type ClientMessage =
  /** First message on a connection. The same token later rejoins the same seat. */
  | { type: 'join'; name: string; token: string; piece?: PieceId; color?: ColorId; dice?: DiceLook; table?: TableLook }
  /** A game action; the host sets playerId to the sender's seat. */
  | { type: 'action'; action: Action }
  // lobby (host seat only, except setSeat/leave)
  | { type: 'setConfig'; config: Partial<GameConfig> }
  | { type: 'setSeat'; name?: string; piece?: PieceId; color?: ColorId; dice?: DiceLook; table?: TableLook }
  | { type: 'addBot'; level: BotLevel }
  | { type: 'removeBot'; seatId: string }
  | { type: 'setBotLevel'; seatId: string; level: BotLevel }
  /** In the lobby the seat is removed; during a game a computer takes it over. */
  | { type: 'kick'; seatId: string }
  | { type: 'start' }
  /** After game over: same seats and rules, new game. */
  | { type: 'rematch' }
  | { type: 'leave' };

export type TimerKind = 'turn' | 'auction' | 'trade';

export type HostMessage =
  /** Sent once after join: your seat. */
  | { type: 'welcome'; seatId: string }
  | { type: 'lobby'; phase: 'lobby' | 'game'; seats: SeatInfo[]; hostSeat: string | null; config: GameConfig }
  /** New game state with the events that led to it (events [] = full resync). view.you is null: use your seat id. */
  | { type: 'update'; seq: number; view: GameView; events: GameEvent[] }
  /** The running clock, if any. endsAt and now are on the host's clock: time left = endsAt - now when sent. */
  | { type: 'timer'; kind: TimerKind | null; playerId: string | null; endsAt: number | null; now: number }
  | { type: 'error'; code: string; message: string }
  | { type: 'kicked' };

/** Implemented by the local host and the WebSocket host. */
export interface GameHost {
  /** Open the connection; send 'join' afterwards. */
  connect(): void | Promise<void>;
  send(msg: ClientMessage): void;
  /** Returns an unsubscribe function. */
  subscribe(fn: (msg: HostMessage) => void): () => void;
  close(): void;
}

/** Host timings (ms). */
export const TIMINGS = {
  /** Bot thinking delay per action, by game speed. */
  bot: { slow: 1500, normal: 900, fast: 400 },
  /** An auction ends this long after the last bid. */
  auction: 8000,
  /** Time to answer a trade offer. */
  trade: 30000,
  /** Delay before the host plays for an away human. */
  away: 1500,
  /** Consecutive turn timeouts after which a human counts as away. */
  missedTurnsAway: 3,
} as const;
