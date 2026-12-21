// Plays host updates one after another. The host is faster than the animations, so updates
// wait here; each event is animated in order, and after the events of an update the screen
// always shows exactly that update's view. A full resync (no events) drops everything queued
// and snaps.
import type { GameEvent, GameView } from '../../engine/types';
import { applyEventToDisplay } from './displayState';

export interface QueueUpdate {
  view: GameView;
  events: GameEvent[];
}

export interface PlayInfo {
  /** Updates still waiting behind this one (animate faster when there are many). */
  backlog: number;
  /** The view this update ends on. */
  target: GameView;
}

export interface Animator {
  /** Animate one event. `display` already contains its effect. */
  play(e: GameEvent, display: GameView, info: PlayInfo): Promise<void> | void;
  /** Show this state. `settled` = it is a host view (not an in-between state). */
  render(display: GameView, settled: boolean): void;
  /** Cut running animations short (resync). */
  cancel?(): void;
  /** A promise while nothing can be shown yet (updates wait, in order); undefined when ready. */
  whenReady?(): Promise<void> | undefined;
}

const clone = <T>(x: T): T => structuredClone(x);

export class EventQueue {
  private queue: QueueUpdate[] = [];
  private running = false;
  private generation = 0;
  private listeners = new Set<() => void>();
  /** What the screen shows right now. */
  display: GameView | null = null;
  /** The newest view received from the host. */
  latest: GameView | null = null;

  constructor(private animator: Animator) {}

  /** True while something is still to be animated (hide action buttons then). */
  get busy(): boolean {
    return this.running || this.queue.length > 0;
  }

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify(): void {
    for (const fn of [...this.listeners]) fn();
  }

  push(u: QueueUpdate): void {
    this.latest = u.view;
    if (!u.events.length || !this.display) {
      this.snap(u.view);
      return;
    }
    this.queue.push(u);
    this.notify();
    void this.pump();
  }

  /** Drop everything waiting and show `view` now. */
  snap(view: GameView): void {
    this.queue = [];
    this.generation++;
    this.animator.cancel?.();
    this.latest = view;
    this.display = clone(view);
    this.animator.render(this.display, true);
    this.notify();
  }

  /** Finish all queued updates without animation (tab hidden, leaving). */
  flush(): void {
    if (this.latest && this.busy) this.snap(this.latest);
  }

  clear(): void {
    this.queue = [];
    this.generation++;
    this.animator.cancel?.();
    this.display = null;
    this.latest = null;
    this.notify();
  }

  private async pump(): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.notify();
    try {
      while (this.queue.length) {
        const wait = this.animator.whenReady?.();
        if (wait) {
          // look at the queue again afterwards: a snap may have emptied it meanwhile
          await wait;
          continue;
        }
        const u = this.queue.shift()!;
        const gen = this.generation;
        const display = this.display ? clone(this.display) : clone(u.view);
        for (const e of u.events) {
          applyEventToDisplay(display, e);
          this.display = display;
          try {
            await this.animator.play(e, display, { backlog: this.queue.length, target: u.view });
          } catch {
            // an animation error must never stop the game
          }
          if (gen !== this.generation) break;
          this.animator.render(display, false);
        }
        if (gen !== this.generation) continue;
        this.display = clone(u.view);
        this.animator.render(this.display, true);
        this.notify();
      }
    } finally {
      this.running = false;
      this.notify();
    }
  }
}
