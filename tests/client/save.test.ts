import { describe, expect, it } from 'vitest';
import { autoAction } from '../../src/engine/auto';
import type { GameView } from '../../src/engine/types';
import { LocalHost, type Clock } from '../../src/host/localHost';
import type { HostMessage } from '../../src/host/protocol';
import { decodeSave, encodeSave } from '../../src/client/core/save';
import { defaultProfile, parseProfile, withToken } from '../../src/client/core/profile';

class ManualClock implements Clock {
  t = 1_000_000;
  private timers: { id: number; at: number; fn: () => void }[] = [];
  private id = 1;
  now() {
    return this.t;
  }
  setTimeout(fn: () => void, ms: number) {
    this.timers.push({ id: this.id, at: this.t + ms, fn });
    return this.id++;
  }
  clearTimeout(h: unknown) {
    this.timers = this.timers.filter((x) => x.id !== h);
  }
  advance(ms: number) {
    const end = this.t + ms;
    for (;;) {
      const due = this.timers.filter((x) => x.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      this.timers = this.timers.filter((x) => x !== due);
      this.t = due.at;
      due.fn();
    }
    this.t = end;
  }
}

function attach(host: LocalHost, token: string, auto: boolean) {
  const st = { seat: null as string | null, view: null as GameView | null, msgs: [] as HostMessage[] };
  host.subscribe((m) => {
    st.msgs.push(m);
    if (m.type === 'welcome') st.seat = m.seatId;
    if (m.type === 'update') {
      st.view = m.view;
      if (auto && st.seat && m.view.pending.some((p) => p.playerId === st.seat)) {
        const a = autoAction(m.view, st.seat);
        if (a) host.send({ type: 'action', action: a });
      }
    }
  });
  host.connect();
  host.send({ type: 'join', token, name: 'Me', piece: 'van', color: 'green' });
  return st;
}

describe('saved game', () => {
  it('encode/decode round trip, and broken data is ignored', () => {
    const clock = new ManualClock();
    const host = new LocalHost({ seed: 7, clock });
    attach(host, 'tok', false);
    host.send({ type: 'addBot', level: 'normal' });
    host.send({ type: 'start' });
    const raw = encodeSave('tok', host.snapshot(), 123);
    const back = decodeSave(raw)!;
    expect(back.token).toBe('tok');
    expect(back.at).toBe(123);
    expect(JSON.parse(back.snapshot)).toEqual(JSON.parse(host.snapshot()));
    for (const bad of [null, '', '{', '[]', '{"v":2}', '{"v":1,"k":"tok","t":1,"r":{"v":1,"phase":"lobby"}}', raw.replace('"tok"', '"other"'), raw.slice(0, raw.length / 2)]) {
      expect(decodeSave(bad)).toBeNull();
    }
  });

  it('restores exactly the same game, also in the middle of an auction', () => {
    const clock = new ManualClock();
    const host = new LocalHost({ seed: 3, clock });
    const me = attach(host, 'tok', false);
    host.send({ type: 'setConfig', config: { board: 'compact', speed: 'fast', auctions: true } });
    host.send({ type: 'addBot', level: 'normal' });
    host.send({ type: 'start' });
    // play until an auction is running (decline everything we could buy)
    for (let i = 0; i < 4000 && me.view?.phase.kind !== 'auction' && me.view?.phase.kind !== 'gameOver'; i++) {
      const v = me.view!;
      if (v.pending.some((p) => p.playerId === me.seat)) {
        const a = v.phase.kind === 'buy' && v.pending.some((p) => p.playerId === me.seat) ? { type: 'decline', playerId: me.seat } : autoAction(v, me.seat!);
        if (a) host.send({ type: 'action', action: a as never });
      } else clock.advance(500);
    }
    expect(me.view!.phase.kind).toBe('auction');
    const saved = decodeSave(encodeSave('tok', host.snapshot(), Date.now()))!;
    const before = me.view!;
    host.close();

    const again = LocalHost.restore(saved.snapshot, { clock });
    const me2 = attach(again, saved.token, false);
    expect(me2.seat).toBe(me.seat);
    const v = me2.view!;
    expect(v.phase).toEqual(before.phase);
    expect(v.players.map((p) => [p.id, p.cash, p.position])).toEqual(before.players.map((p) => [p.id, p.cash, p.position]));
    expect(v.fields).toEqual(before.fields);
    // a resync update has no events (the client snaps)
    const last = me2.msgs.filter((m) => m.type === 'update').at(-1) as Extract<HostMessage, { type: 'update' }>;
    expect(last.events).toEqual([]);
  });
});

describe('profile', () => {
  it('survives broken or odd data', () => {
    const d = defaultProfile();
    for (const raw of [null, '', 'nope', '[]', '{"v":1,"name":5,"stats":"x","tokens":[1,2]}', '{"piece":"rocket","color":"#fff","speed":"warp","lang":"fr"}']) {
      const p = parseProfile(raw);
      expect(p.piece).toBe(d.piece);
      expect(typeof p.name).toBe('string');
      expect(p.stats.games).toBe(0);
      expect(['en', 'de', null]).toContain(p.lang);
      expect(['slow', 'normal', 'fast']).toContain(p.speed);
    }
  });

  it('keeps known values and at most 6 room tokens', () => {
    let p = parseProfile(JSON.stringify({ ...defaultProfile(), name: 'Ann', piece: 'tram', lang: 'de' }));
    expect(p).toMatchObject({ name: 'Ann', piece: 'tram', lang: 'de' });
    for (let i = 0; i < 9; i++) p = withToken(p, `ROOM${i}`, `t${i}`);
    expect(Object.keys(p.tokens).length).toBe(6);
    expect(p.tokens.ROOM8).toBe('t8');
    expect(parseProfile(JSON.stringify(p)).tokens.ROOM8).toBe('t8');
  });
});

describe('one-tap quick game computers', () => {
  it('uses easy computers for a first-time profile and the chosen levels afterwards', async () => {
    const { quickLevels } = await import('../../src/client/core/profile');
    const fresh = defaultProfile();
    expect(quickLevels(fresh)).toEqual(['easy', 'easy', 'easy']);
    const played = { ...fresh, stats: { ...fresh.stats, games: 1 } };
    expect(quickLevels(played)).toEqual(['normal', 'normal', 'normal']);
    const started = { ...fresh, tips: ['start'] };
    expect(quickLevels(started)).toEqual(['normal', 'normal', 'normal']);
    const quickPlayed = { ...fresh, stats: { ...fresh.stats, quickGames: 1 } };
    expect(quickLevels(quickPlayed)).toEqual(['normal', 'normal', 'normal']);
  });
});
