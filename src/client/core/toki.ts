// The Toki game site injects `window.toki` when the game runs in its iframe.
// Outside Toki it is undefined, so every call is optional and guarded.
export interface TokiApi {
  name?: string | null;
  onName?(fn: (name: string | null) => void): void;
  room?(code: string | null): void;
  onHost?(fn: () => void): void;
  score?(points: number, board?: string): void;
  achievement?(id: string): void;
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
