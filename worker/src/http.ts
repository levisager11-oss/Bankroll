// Pure helpers of the rooms Worker (routing, codes, origins, limits). No Cloudflare types here,
// so they run under Vitest in Node as well.

/** Alphabet of room codes: no look-alikes (0/O, 1/I/L). */
export const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const CODE_LENGTH = 5;
/** Codes friends may type (any room is created on first join). */
export const CODE_RE = /^[A-Z0-9]{4,8}$/;

/** Upper-cased code, or null if it is not a valid room code. */
export function normalizeCode(raw: string): string | null {
  const c = decodeURIComponentSafe(raw).trim().toUpperCase();
  return CODE_RE.test(c) ? c : null;
}

function decodeURIComponentSafe(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** A random code from CODE_ALPHABET (rejection sampling, no modulo bias). */
export function randomCode(random: (n: number) => Uint8Array = cryptoBytes, length = CODE_LENGTH): string {
  const n = CODE_ALPHABET.length;
  const limit = 256 - (256 % n);
  let out = '';
  while (out.length < length) {
    for (const b of random(length * 2)) {
      if (b < limit && out.length < length) out += CODE_ALPHABET[b % n];
    }
  }
  return out;
}

function cryptoBytes(n: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(n));
}

export type Route =
  | { kind: 'new' }
  | { kind: 'info'; code: string }
  | { kind: 'ws'; code: string }
  | { kind: 'debug'; code: string }
  | { kind: 'badCode' }
  | { kind: 'notFound' };

/** Maps a path (no query) to a route. */
export function route(pathname: string): Route {
  const parts = pathname.split('/').filter(Boolean);
  if (parts.length === 1 && parts[0] === 'new') return { kind: 'new' };
  if (parts[0] !== 'room' || parts.length < 2 || parts.length > 3) return { kind: 'notFound' };
  const code = normalizeCode(parts[1]);
  const tail = parts[2];
  if (tail !== undefined && tail !== 'ws' && tail !== 'debug') return { kind: 'notFound' };
  if (!code) return { kind: 'badCode' };
  if (tail === 'ws') return { kind: 'ws', code };
  if (tail === 'debug') return { kind: 'debug', code };
  return { kind: 'info', code };
}

export interface OriginEnv {
  /** Comma-separated list of allowed origins (exact match). */
  ALLOWED_ORIGINS?: string;
  /** "1" only under `wrangler dev`: also allow http://localhost:* and http://127.0.0.1:*. */
  DEV?: string;
}

const DEV_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/;

export function originAllowed(origin: string | null, env: OriginEnv): boolean {
  if (!origin) return false;
  const list = (env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (list.includes(origin)) return true;
  return env.DEV === '1' && DEV_ORIGIN.test(origin);
}

/** CORS headers for an allowed origin (none otherwise: the browser then blocks the response). */
export function corsHeaders(origin: string | null, env: OriginEnv): Record<string, string> {
  if (!origin || !originAllowed(origin, env)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers },
  });
}

// ---------- WebSocket limits and close codes (also documented in src/net/types.ts) ----------

export const LIMITS = {
  /** Largest accepted message in bytes (UTF-16 length is checked first, then UTF-8 bytes). */
  maxMessage: 16 * 1024,
  /** Messages per socket per window before it is closed. */
  rateCount: 30,
  rateWindowMs: 10_000,
  /** Open sockets per room. */
  maxSockets: 12,
  /** At the idle sweep, sockets that sent nothing (not even a ping) for this long are closed. */
  deadSocketMs: 5 * 60_000,
} as const;

export const CLOSE = {
  /** Another connection with the same token took the seat. Terminal. */
  replaced: 4000,
  /** Removed by the host. Terminal. */
  kicked: 4001,
  /** Join refused (reason = error code: room-full, game-running, bad-token, kicked). Terminal. */
  refused: 4003,
  /** Too many messages. The client may reconnect after a pause. */
  rateLimit: 4008,
  /** The room was cleaned up (idle, or long after game over). Terminal. */
  roomClosed: 4010,
  /** Message too big. */
  tooBig: 1009,
  /** Connection looked dead at the sweep. */
  idle: 4011,
} as const;

/** Client message types the server passes to the room; anything else is ignored. */
export const MESSAGE_TYPES = new Set([
  'join',
  'action',
  'setConfig',
  'setSeat',
  'addBot',
  'removeBot',
  'setBotLevel',
  'kick',
  'start',
  'rematch',
  'leave',
]);

export type Parsed = { ok: true; msg: { type: string } & Record<string, unknown> } | { ok: false; reason: 'too-big' | 'bad-json' | 'ignored' };

/** Parse one WebSocket message with the size and shape limits. */
export function parseMessage(data: string | ArrayBuffer): Parsed {
  if (typeof data !== 'string') return { ok: false, reason: 'bad-json' };
  if (data.length > LIMITS.maxMessage || new TextEncoder().encode(data).length > LIMITS.maxMessage) return { ok: false, reason: 'too-big' };
  let v: unknown;
  try {
    v = JSON.parse(data);
  } catch {
    return { ok: false, reason: 'bad-json' };
  }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return { ok: false, reason: 'bad-json' };
  const type = (v as { type?: unknown }).type;
  if (typeof type !== 'string' || !MESSAGE_TYPES.has(type)) return { ok: false, reason: 'ignored' };
  return { ok: true, msg: v as { type: string } & Record<string, unknown> };
}

/** Sliding-window-ish counter: true while the socket is within its budget. */
export class RateLimiter {
  private start = 0;
  private count = 0;
  constructor(
    private readonly max: number = LIMITS.rateCount,
    private readonly windowMs: number = LIMITS.rateWindowMs,
  ) {}
  hit(now: number): boolean {
    if (now - this.start >= this.windowMs) {
      this.start = now;
      this.count = 0;
    }
    this.count++;
    return this.count <= this.max;
  }
}

/** Seconds from a var ("30" → 30000 ms), with a default. */
export function msVar(v: string | undefined, fallbackSeconds: number): number {
  const n = Number(v);
  return Math.round((Number.isFinite(n) && n > 0 ? n : fallbackSeconds) * 1000);
}
