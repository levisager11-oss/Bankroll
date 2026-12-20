// The theme boards (seaside, ski town, tech city), their rules, and the quick game.
import { describe, expect, it } from 'vitest';
import { playBotGame } from '../src/bots/autoplay';
import { CARDS, deckCards } from '../src/engine/cards';
import { getBoard } from '../src/engine/boards';
import { createGame, normalizeConfig, openingEvents } from '../src/engine/game';
import { canBuildOn, rentFor, seasonOf, seasonUntil, snowedIn, rentFactor, BOOM, BUST, SEASON_DOWN, SEASON_UP } from '../src/engine/rules';
import { TEXTS } from '../src/engine/texts/index';
import type { GameState } from '../src/engine/types';
import { BOARD_IDS, QUICK_ROUNDS } from '../src/engine/types';
import { act, clone, moneyBalance, own, rigDice, seats } from './helpers';

const fieldOf = (g: GameState, id: string) => getBoard(g.config.board).fields.find((f) => f.id === id)!.index;
const district = (g: GameState, id: string) => getBoard(g.config.board).districts.find((d) => d.id === id)!;

/** Non-double rolls: each gives a different RNG state after the dice. */
const ROLLS: [number, number][] = [];
for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) if (a !== b) ROLLS.push([a, b]);

/** Put the current player before `field` and roll exactly the steps to land there (k picks the roll). */
function landOn(g: GameState, field: number, k = 0) {
  const c = clone(g);
  const size = getBoard(c.config.board).size;
  const p = c.players[c.turn.current];
  const [d1, d2] = ROLLS[k % ROLLS.length];
  p.position = (field - d1 - d2 + size) % size;
  return act(rigDice(c, d1, d2), { type: 'roll', playerId: p.id });
}

describe('theme boards', () => {
  it('every board has its names, cards and districts in both languages', () => {
    for (const id of BOARD_IDS) {
      const b = getBoard(id);
      expect(b.size % 4).toBe(0);
      expect(b.fields[b.impoundIndex].kind).toBe('impound');
      for (const f of b.fields) {
        for (const l of ['en', 'de'] as const) {
          if (f.kind !== 'card') expect(TEXTS[l].fields[f.id], `${l} ${f.id}`).toBeTruthy();
          if (f.district) expect(TEXTS[l].districts[f.district], `${l} ${f.district}`).toBeTruthy();
        }
      }
      for (const d of b.districts) expect(d.fields.length).toBeGreaterThanOrEqual(2);
      for (const deck of ['news', 'luck'] as const) expect(deckCards(deck, id).length).toBeGreaterThanOrEqual(16);
    }
    for (const c of CARDS) for (const l of ['en', 'de'] as const) expect(TEXTS[l].cards[c.id], `${l} ${c.id}`).toBeTruthy();
    for (const id of ['seaside', 'ski', 'tech'] as const) expect(getBoard(id).size).toBe(32);
  });

  it('old boards keep exactly their decks', () => {
    expect(deckCards('news', 'big')).toEqual(deckCards('news'));
    expect(deckCards('luck', 'compact').every((c) => c.startsWith('luck-'))).toBe(true);
    expect(deckCards('news', 'ski')).toContain('ski-storm');
    expect(deckCards('news', 'tech')).not.toContain('ski-storm');
  });

  it('seasons: summer streets earn more in summer and less in winter', () => {
    expect([1, 2, 3, 4, 6, 7].map(seasonOf)).toEqual(['summer', 'summer', 'summer', 'winter', 'winter', 'summer']);
    expect(seasonUntil(1)).toBe(3);
    expect(seasonUntil(5)).toBe(6);
    let g = createGame({ board: 'seaside' }, seats(2), 3);
    expect(openingEvents(g).some((e) => e.t === 'season' && e.season === 'summer')).toBe(true);
    const dune = fieldOf(g, 'dune-path');
    const spa = fieldOf(g, 'thermal-baths');
    const net = fieldOf(g, 'anchor-lane');
    g = own(g, 'p2', dune, spa, net);
    const base = (i: number) => getBoard('seaside').fields[i].rent![0];
    expect(rentFor(g, dune, 7)).toBe(Math.round(base(dune) * SEASON_UP));
    expect(rentFor(g, spa, 7)).toBe(Math.round(base(spa) * SEASON_DOWN));
    expect(rentFor(g, net, 7)).toBe(base(net));
    g = { ...g, round: 4 };
    expect(rentFactor(g, dune)).toBe(SEASON_DOWN);
    expect(rentFactor(g, spa)).toBe(SEASON_UP);
  });

  it('a new season is announced when its first round starts', () => {
    let g = createGame({ board: 'seaside' }, seats(2), 5);
    g = { ...g, round: 3, turn: { ...g.turn, current: 1 }, phase: { kind: 'endTurn' } };
    const r = act(g, { type: 'endTurn', playerId: 'p2' });
    expect(r.state.round).toBe(4);
    expect(r.events).toContainEqual({ t: 'season', season: 'winter', until: 6 });
  });

  it('the Lucky Wheel pays out or takes money, and money adds up', () => {
    const g = createGame({ board: 'seaside' }, seats(2), 9);
    const before = moneyBalance(g);
    const seen = new Set<number>();
    for (let k = 0; k < ROLLS.length; k++) {
      const r = landOn(g, fieldOf(g, 'lucky-wheel'), k);
      const w = r.events.find((e) => e.t === 'wheel');
      expect(w).toBeTruthy();
      if (w?.t === 'wheel') seen.add(Math.sign(w.amount));
      expect(moneyBalance(r.state)).toBe(before);
    }
    expect(seen).toEqual(new Set([1, -1]));
  });

  it('the Weather Station snows a district in: no rent, no building, melts after the next round', () => {
    let g = createGame({ board: 'ski' }, seats(2), 11);
    const d = district(g, 'chalets');
    g = own(g, 'p2', ...d.fields);
    g.players[1].cash = 5000;
    const r = landOn(g, fieldOf(g, 'weather-station'));
    const storm = r.events.find((e) => e.t === 'snowstorm');
    // the only owned district is picked
    expect(storm).toEqual({ t: 'snowstorm', district: 'chalets', until: 2, playerId: 'p1' });
    let s = r.state;
    expect(d.fields.every((i) => snowedIn(s, i))).toBe(true);
    expect(rentFor(s, d.fields[0], 7)).toBe(0);
    expect(canBuildOn(s, 'p2', d.fields[0])).toBe(false);
    // round 2: still snowed in; round 3: melted
    s = { ...s, round: 2 };
    expect(snowedIn(s, d.fields[0])).toBe(true);
    s = { ...s, phase: { kind: 'endTurn' }, turn: { ...s.turn, current: 1 } };
    const r3 = act(s, { type: 'endTurn', playerId: 'p2' });
    expect(r3.state.round).toBe(3);
    expect(r3.events).toContainEqual({ t: 'snowCleared', district: 'chalets' });
    expect(snowedIn(r3.state, d.fields[0])).toBe(false);
    expect(r3.state.fields[d.fields[0]].snow).toBeUndefined();
    expect(rentFor(r3.state, d.fields[0], 7)).toBeGreaterThan(0);
    expect(canBuildOn(r3.state, 'p2', d.fields[0])).toBe(true);
  });

  it('the Stock Exchange makes start-up rents boom or bust, then the market calms down', () => {
    let g = createGame({ board: 'tech' }, seats(2), 13);
    const garage = fieldOf(g, 'hack-garage');
    const chip = fieldOf(g, 'silicon-street');
    g = own(g, 'p2', garage, chip);
    const base = getBoard('tech').fields[garage].rent![0];
    const moods = new Set<string>();
    for (let k = 0; k < ROLLS.length; k++) {
      const r = landOn(g, fieldOf(g, 'stock-exchange'), k);
      const m = r.state.market!;
      moods.add(m.mood);
      expect(m.until).toBe(2);
      expect(rentFor(r.state, garage, 7)).toBe(Math.max(1, Math.round(base * (m.mood === 'boom' ? BOOM : BUST))));
      expect(rentFactor(r.state, chip)).toBe(1);
    }
    expect(moods).toEqual(new Set(['boom', 'bust']));
    const s = { ...g, market: { mood: 'boom' as const, until: 1 }, phase: { kind: 'endTurn' as const }, turn: { ...g.turn, current: 1 } };
    const r2 = act(s, { type: 'endTurn', playerId: 'p2' });
    expect(r2.state.market).toBeNull();
    expect(r2.events).toContainEqual({ t: 'market', mood: 'calm', until: 2 });
  });

  it('games without the new fields (older saves and rooms) still play', () => {
    const g = createGame({ board: 'big' }, seats(2), 2) as Partial<GameState>;
    delete g.market;
    const r = act(g as GameState, { type: 'roll', playerId: 'p1' });
    expect(r.state.round).toBe(1);
  });
});

describe('quick game', () => {
  it('sets a fixed number of rounds and high start money', () => {
    const c = normalizeConfig({ quick: true, endMode: 'lastStanding', rounds: 30, startMoney: 'low', board: 'seaside' });
    expect(c).toMatchObject({ quick: true, endMode: 'rounds', rounds: QUICK_ROUNDS, startMoney: 'high', board: 'seaside' });
    expect(normalizeConfig({ board: 'nope' as never }).board).toBe('big');
    expect(normalizeConfig({}).quick).toBe(false);
  });

  it('ends after the set rounds with the richest player as winner, on every board', () => {
    for (const board of BOARD_IDS) {
      const r = playBotGame({ board, quick: true }, ['normal', 'normal', 'hard'], 21);
      expect(r.state.phase.kind).toBe('gameOver');
      expect(r.state.round).toBeLessThanOrEqual(QUICK_ROUNDS);
      expect(r.state.winner).toBeTruthy();
    }
  });
});
