// The online side of the client: a GameHost over a WebSocket to the rooms server.
// `src/net/wsHost.ts` implements this; the client only imports from `src/net/index.ts`.
import type { GameHost } from '../host/protocol';

export type NetStatus = 'connecting' | 'open' | 'reconnecting' | 'closed';

/** A GameHost that talks to one online room. It reconnects by itself and joins again with the same token. */
export interface OnlineHost extends GameHost {
  readonly code: string;
  readonly status: NetStatus;
  /** Called now and whenever the connection state changes. Returns an unsubscribe function. */
  onStatus(fn: (status: NetStatus) => void): () => void;
  /** Host clock minus this device's clock in ms (from timer messages), for countdowns. */
  readonly clockOffset: number;
}

export interface NetApi {
  /** Base address of the rooms server, e.g. https://bankroll-rooms.levisager.workers.dev */
  readonly baseUrl: string;
  /** Asks the server for a fresh room code (letters and digits, 5 characters). */
  newRoomCode(): Promise<string>;
  /** Whether a room with this code exists and can be joined (unknown codes: false). */
  roomExists(code: string): Promise<boolean>;
  /** A host for the room with this code. Call connect(), then send 'join'. */
  openRoom(code: string): OnlineHost;
}
