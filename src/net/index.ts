// The online side for the client: `net.openRoom(code)` gives a GameHost for an online room.
import type { NetApi } from './types';
import { createNet, DEFAULT_ROOMS_URL } from './wsHost';

export * from './types';
export { createNet, WsHost, normalizeRoomCode, socketUrl, DEFAULT_ROOMS_URL } from './wsHost';

/** Rooms server: VITE_ROOMS_URL at build time, else the deployed Worker. */
export const net: NetApi = createNet(import.meta.env?.VITE_ROOMS_URL || DEFAULT_ROOMS_URL);
