// A tiny observable value for sharing state between the session, the 3D scene and the UI.
import { useLayoutEffect, useReducer, useRef } from 'preact/hooks';

export class Store<T> {
  private listeners = new Set<() => void>();
  constructor(private v: T) {}

  get value(): T {
    return this.v;
  }

  set(v: T): void {
    this.v = v;
    for (const fn of [...this.listeners]) fn();
  }

  update(fn: (v: T) => T): void {
    this.set(fn(this.v));
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
}

/** Re-render the component whenever the store changes. */
export function useStore<T>(s: Store<T>): T {
  const [, force] = useReducer((x: number) => x + 1, 0);
  const seen = useRef<T>(s.value);
  seen.current = s.value;
  useLayoutEffect(() => {
    const off = s.subscribe(() => force(0));
    // a change between render and subscribing would otherwise be missed
    if (seen.current !== s.value) force(0);
    return off;
  }, [s]);
  return s.value;
}

/** Placeholder for "no store" in hooks that must always be called. */
export const NO_STORE = new Store(0);
