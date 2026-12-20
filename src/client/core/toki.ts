// The Toki game site injects `window.toki` when the game runs in its iframe.
// Outside Toki it is undefined, so every call is optional and guarded.
export interface TokiApi {
  name?: string | null;
  onName?(fn: (name: string | null) => void): void;
  room?(code: string | null): void;
  onHost?(fn: () => void): void;
  score?(points: number, board?: string): void;
  achievement?(id: string): void;
  event?(name: string): void;
}

export function toki(): TokiApi | undefined {
  try {
    return (globalThis as { toki?: TokiApi }).toki;
  } catch {
    return undefined;
  }
}

/** Call a Toki function without ever breaking the game. */
export function tokiCall(fn: (t: TokiApi) => void): void {
  const t = toki();
  if (!t) return;
  try {
    fn(t);
  } catch {
    // Toki problems must not stop the game
  }
}

/**
 * Stats moments for Toki's stats page (each counted once per player and day by Toki).
 * The names are listed in the README; keep them the same.
 */
export type TokiEvent =
  | 'game-started'
  | 'quick-started'
  | 'custom-started'
  | 'board-seaside'
  | 'board-ski'
  | 'board-tech'
  | 'first-roll'
  | 'first-buy'
  | 'first-rent'
  | 'district-owned'
  | 'first-build'
  | 'first-trade'
  | 'round-6'
  | 'game-finished'
  | 'game-won'
  | 'look-unlocked'
  | 'collection-opened'
  | 'room-opened'
  | 'room-joined';

const sentEvents = new Set<string>();

/** Send a stats moment once per page load. */
export function tokiEvent(name: TokiEvent): void {
  if (sentEvents.has(name)) return;
  sentEvents.add(name);
  tokiCall((t) => t.event?.(name));
}
