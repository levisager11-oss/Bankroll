// The running game against computers, saved in ONE localStorage key after every update.
// It holds the LocalHost snapshot (the whole room) plus the seat token to rejoin with.
export const SAVE_KEY = 'bankroll.save';

export interface SavedGame {
  token: string;
  /** LocalHost.snapshot() */
  snapshot: string;
  /** When it was saved (ms). */
  at: number;
}

function store(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** Build the stored text without parsing the snapshot again (it is already JSON). */
export function encodeSave(token: string, snapshot: string, at: number): string {
  return `{"v":1,"k":${JSON.stringify(token)},"t":${Math.floor(at)},"r":${snapshot}}`;
}

/** Null for missing, old, finished or broken saves. */
export function decodeSave(raw: string | null): SavedGame | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw) as { v?: number; k?: unknown; t?: unknown; r?: Record<string, unknown> };
    if (o?.v !== 1 || typeof o.k !== 'string' || !o.r || typeof o.r !== 'object') return null;
    const r = o.r as { v?: number; phase?: string; seats?: unknown; game?: { v?: number; phase?: { kind?: string }; players?: unknown } };
    if (r.v !== 1 || r.phase !== 'game' || !Array.isArray(r.seats) || !r.game || r.game.v !== 1) return null;
    if (!Array.isArray(r.game.players) || r.game.phase?.kind === 'gameOver') return null;
    if (!(r.seats as { token?: string }[]).some((s) => s.token === o.k)) return null;
    return { token: o.k, snapshot: JSON.stringify(o.r), at: typeof o.t === 'number' ? o.t : 0 };
  } catch {
    return null;
  }
}

export function loadSave(): SavedGame | null {
  const s = store();
  const raw = s?.getItem(SAVE_KEY) ?? null;
  const save = decodeSave(raw);
  if (raw && !save) clearSave();
  return save;
}

export function writeSave(token: string, snapshot: string): boolean {
  try {
    store()?.setItem(SAVE_KEY, encodeSave(token, snapshot, Date.now()));
    return true;
  } catch {
    return false;
  }
}

export function clearSave(): void {
  try {
    store()?.removeItem(SAVE_KEY);
  } catch {
    // ignore
  }
}
