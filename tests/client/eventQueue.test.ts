import { describe, expect, it } from 'vitest';
import { createGame, applyAction } from '../../src/engine/game';
import { viewFor } from '../../src/engine/view';
import { autoAction } from '../../src/engine/auto';
import type { GameEvent, GameState, GameView } from '../../src/engine/types';
import { COLORS, PIECES } from '../../src/engine/types';
import { EventQueue, type Animator } from '../../src/client/core/eventQueue';

/** Real updates from a short game between two auto players. */
function updates(n: number): { view: GameView; events: GameEvent[] }[] {
  let g: GameState = createGame(
    { board: 'compact' },
    [0, 1].map((i) => ({ id: `p${i + 1}`, name: `P${i + 1}`, piece: PIECES[i], color: COLORS[i], bot: null })),
    5,
  );
  const out: { view: GameView; events: GameEvent[] }[] = [];
  for (let i = 0; out.length < n && i < n * 10; i++) {
    const v = viewFor(g, 'p1');
    const who = v.pending[0]?.playerId;
    if (!who) break;
    const a = autoAction(v, who);
    if (!a) break;
    const r = applyAction(g, a);
    if ('error' in r) throw new Error(r.error);
    g = r.state;
    out.push({ view: viewFor(g, 'p1'), events: r.events });
  }
  return out;
}

class FakeAnimator implements Animator {
  played: string[] = [];
  renders: { v: GameView; settled: boolean }[] = [];
  delay = 0;
  async play(e: GameEvent) {
    this.played.push(e.t);
    if (this.delay) await new Promise((r) => setTimeout(r, this.delay));
  }
  render(v: GameView, settled: boolean) {
    this.renders.push({ v: structuredClone(v), settled });
  }
}

const idle = async (q: EventQueue) => {
  for (let i = 0; i < 1000 && q.busy; i++) await new Promise((r) => setTimeout(r, 1));
};

describe('event queue', () => {
  it('plays every event in order and always ends on the host view', async () => {
    const ups = updates(30);
    expect(ups.length).toBeGreaterThan(10);
    const anim = new FakeAnimator();
    const q = new EventQueue(anim);
    q.push({ view: ups[0].view, events: [] });
    for (const u of ups.slice(1)) q.push(u);
    expect(q.busy).toBe(true);
    await idle(q);
    expect(q.busy).toBe(false);
    expect(anim.played).toEqual(ups.slice(1).flatMap((u) => u.events.map((e) => e.t)));
    const last = anim.renders.at(-1)!;
    expect(last.settled).toBe(true);
    expect(last.v).toEqual(ups.at(-1)!.view);
    expect(q.display).toEqual(ups.at(-1)!.view);
    // every update ends with a settled render of exactly its view
    const settled = anim.renders.filter((r) => r.settled).map((r) => r.v);
    for (const u of ups) expect(settled).toContainEqual(u.view);
  });

  it('a resync (no events) drops what is queued and snaps', async () => {
    const ups = updates(12);
    const anim = new FakeAnimator();
    anim.delay = 5;
    const q = new EventQueue(anim);
    q.push({ view: ups[0].view, events: [] });
    for (const u of ups.slice(1, 8)) q.push(u);
    const target = ups[11].view;
    q.push({ view: target, events: [] });
    expect(q.display).toEqual(target);
    await idle(q);
    expect(anim.renders.at(-1)!.v).toEqual(target);
    expect(q.display).toEqual(target);
    expect(q.latest).toEqual(target);
  });

  it('an animation that throws does not stop the queue', async () => {
    const ups = updates(5);
    const q = new EventQueue({
      play() {
        throw new Error('boom');
      },
      render() {},
    });
    q.push({ view: ups[0].view, events: [] });
    for (const u of ups.slice(1)) q.push(u);
    await idle(q);
    expect(q.display).toEqual(ups.at(-1)!.view);
  });

  it('flush finishes at once', () => {
    const ups = updates(6);
    const anim = new FakeAnimator();
    anim.delay = 50;
    const q = new EventQueue(anim);
    q.push({ view: ups[0].view, events: [] });
    for (const u of ups.slice(1)) q.push(u);
    q.flush();
    expect(q.display).toEqual(ups.at(-1)!.view);
  });
});

describe('event queue waiting for the 3D table', () => {
  it('holds updates while the animator is not ready and then plays all of them in order', async () => {
    const ups = updates(12);
    const anim = new FakeAnimator() as FakeAnimator & { whenReady?: () => Promise<void> | undefined };
    let open!: () => void;
    const gate = new Promise<void>((r) => (open = r));
    let ready = false;
    anim.whenReady = () => (ready ? undefined : gate);
    const q = new EventQueue(anim);
    q.push({ view: ups[0].view, events: [] });
    for (const u of ups.slice(1)) q.push(u);
    await new Promise((r) => setTimeout(r, 20));
    expect(anim.played).toEqual([]);
    expect(q.busy).toBe(true);
    // the screen still shows the first view (nothing was applied yet)
    expect(q.display).toEqual(ups[0].view);
    ready = true;
    open();
    await idle(q);
    expect(anim.played).toEqual(ups.slice(1).flatMap((u) => u.events.map((e) => e.t)));
    expect(anim.renders.at(-1)!.v).toEqual(ups.at(-1)!.view);
  });
});
