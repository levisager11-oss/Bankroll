// The online side of the client: a GameHost over a WebSocket to the rooms server.
// `src/net/wsHost.ts` implements this; the client only imports from `src/net/index.ts`.
import type { GameHost } from '../host/protocol';

export type NetStatus = 'connecting' | 'open' | 'reconnecting' | 'closed';

/** A GameHost that talks to one online room. It reconnects by itself and joins again with the same token. */
export interface OnlineHost extends GameHost, OnlineHostExtras {
  readonly code: string;
  readonly status: NetStatus;
  /** Called now and whenever the connection state changes. Returns an unsubscribe function. */
  onStatus(fn: (status: NetStatus) => void): () => void;
  /** Host clock minus this device's clock in ms (from timer messages), for countdowns. */
  readonly clockOffset: number;
}

export interface NetApi extends NetApiExtras {
  /** Base address of the rooms server, e.g. https://bankroll-rooms.levisager.workers.dev */
  readonly baseUrl: string;
  /** Asks the server for a fresh room code (letters and digits, 5 characters). */
  newRoomCode(): Promise<string>;
  /** Whether a room with this code exists and can be joined (unknown codes: false). */
  roomExists(code: string): Promise<boolean>;
  /** A host for the room with this code. Call connect(), then send 'join'. */
  openRoom(code: string): OnlineHost;
}

// ---------- Additions (all optional, so other implementations stay valid) ----------
//
// How the end of an online room reaches the UI:
// - Before closing for good the server always sends a protocol message, which subscribers get as usual:
//     { type: 'error', code: 'room-full' | 'game-running' | 'bad-token' | 'kicked' }  join refused
//     { type: 'kicked' }                                                             removed by the host
//     { type: 'error', code: 'replaced' }      the same token connected from another tab / device
//     { type: 'error', code: 'room-closed' }   the room was cleaned up (idle, or long after game over)
//   These codes are only ever sent for a refused join or right before the end. Other error codes
//   (e.g. 'illegal', 'not-allowed', 'no-free-seat' for addBot, 'rate-limit', 'bad-json') are not terminal.
// - Then the socket closes with a 4xxx code, the host stops reconnecting, `status` becomes 'closed'
//   and `endReason` says why. A code with a bad format never connects: endReason 'bad-code' and a
//   synthesized { type: 'error', code: 'bad-code' } message.
// - close() by the app: status 'closed', endReason 'closed'.
// Server close codes: 4000 replaced, 4001 kicked, 4003 join refused (reason = error code),
// 4008 too many messages (reconnects after a pause), 4010 room closed, 4011 idle, 1009 message too big.

/** Why an OnlineHost stopped for good. */
export type NetEndReason = 'closed' | 'bad-code' | 'room-full' | 'game-running' | 'bad-token' | 'kicked' | 'replaced' | 'room-closed';

/** GET /room/:code without game state. */
export interface RoomInfo {
  /** A room with at least one seat exists under this code. */
  exists: boolean;
  phase: 'lobby' | 'game' | null;
  /** Number of seats taken (humans and computers). */
  seats: number;
  /** All seats are taken. */
  full: boolean;
}

export interface OnlineHostExtras {
  /** Set when status turned 'closed' for good (null while running). */
  readonly endReason?: NetEndReason | null;
}

export interface NetApiExtras {
  /** Details of a room (roomExists is `exists && phase === 'lobby' && !full`). Rejoining with a saved token works in any phase: just openRoom. */
  roomInfo?(code: string): Promise<RoomInfo>;
}
