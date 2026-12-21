// Minimal animation clock: tweens advance in the render loop and resolve promises.
export type Ease = (t: number) => number;

export const ease = {
  linear: (t: number) => t,
  inOut: (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2),
  out: (t: number) => 1 - (1 - t) ** 3,
  in: (t: number) => t * t,
  backOut: (t: number) => {
    const c = 1.4;
    return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
  },
};

interface Tween {
  start: number;
  dur: number;
  fn: (t: number) => void;
  ease: Ease;
  done: () => void;
}

export class Tweens {
  private list = new Set<Tween>();
  private waits = new Set<() => void>();
  /** Counts every step a tween takes (something on the table moved: its shadow has to follow). */
  version = 0;

  get active(): boolean {
    return this.list.size > 0;
  }

  /** Run fn(0..1) over `ms`. ms <= 0 applies the end state at once. */
  run(ms: number, fn: (t: number) => void, e: Ease = ease.inOut): Promise<void> {
    if (ms <= 0) {
      fn(1);
      this.version++;
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.list.add({ start: -1, dur: ms, fn, ease: e, done: resolve });
    });
  }

  /** A pause that can be cut short with finishAll(). */
  wait(ms: number): Promise<void> {
    if (ms <= 0) return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(h);
        this.waits.delete(done);
        resolve();
      };
      const h = setTimeout(done, ms);
      this.waits.add(done);
    });
  }

  tick(now: number): void {
    for (const tw of [...this.list]) {
      if (tw.start < 0) tw.start = now;
      const raw = Math.min(1, (now - tw.start) / tw.dur);
      tw.fn(tw.ease(raw));
      this.version++;
      if (raw >= 1) {
        this.list.delete(tw);
        tw.done();
      }
    }
  }

  /** Jump every tween to its end and resolve all waits. */
  finishAll(): void {
    for (const tw of [...this.list]) {
      tw.fn(1);
      this.version++;
      this.list.delete(tw);
      tw.done();
    }
    for (const w of [...this.waits]) w();
  }
}
