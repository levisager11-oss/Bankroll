// 2.0 on the client: profiles from 1.x, unlocks, the new achievements and lists.
import { describe, expect, it } from 'vitest';
import { createGame } from '../../src/engine/game';
import { viewFor } from '../../src/engine/view';
import { getBoard } from '../../src/engine/boards';
import type { BoardId, GameView } from '../../src/engine/types';
import { BOARD_IDS, COLORS, PIECES } from '../../src/engine/types';
import { allUnlocked, isUnlocked, LOOKS, lookOf, newlyUnlocked, usablePiece } from '../../src/client/core/looks';
import { defaultProfile, emptyStats, parseProfile } from '../../src/client/core/profile';
import { endOfGame, liveAchievements } from '../../src/client/core/rewards';

function finished(board: BoardId, opts: { quick?: boolean; winner?: string } = {}): GameView {
  const setups = ['p1', 'p2', 'p3'].map((id, i) => ({ id, name: id, piece: PIECES[i], color: COLORS[i], bot: i ? ('normal' as const) : null }));
  const v = viewFor(createGame({ board, quick: opts.quick }, setups, 4), 'p1');
  v.phase = { kind: 'gameOver' };
  v.winner = opts.winner ?? 'p1';
  v.endReason = 'rounds';
  return v;
}
const ctx = { me: 'p1', online: false, abandoned: false };

describe('profiles from 1.x', () => {
  it('load with the new fields filled in and keep the old choices', () => {
    const old = JSON.stringify({ v: 1, name: 'Sam', piece: 'bus', color: 'red', stats: { games: 4, wins: 2, scoredWins: 2 }, setup: { board: 'big', levels: ['hard'], endMode: 'lastStanding', rounds: 20 } });
    const p = parseProfile(old);
    expect(p.name).toBe('Sam');
    expect(p.stats).toMatchObject({ games: 4, wins: 2, quickGames: 0, boardsPlayed: [], boardsWon: [] });
    expect(p.setup).toMatchObject({ board: 'big', quick: false, endMode: 'lastStanding' });
    expect(p).toMatchObject({ dice: 'ivory', table: 'oak', tips: [], showTips: true });
  });

  it('new players start with the quick game on the small town', () => {
    expect(defaultProfile().setup).toMatchObject({ quick: true, board: 'compact' });
    expect(parseProfile(null).setup.quick).toBe(true);
  });

  it('ignores broken looks, boards and tips', () => {
    const p = parseProfile(JSON.stringify({ dice: 'diamond', table: 5, tips: [1, 'buy'], stats: { boardsPlayed: ['ski', 'moon', 'big'] }, setup: { board: 'moon', quick: true } }));
    expect(p.dice).toBe('ivory');
    expect(p.table).toBe('oak');
    expect(p.tips).toEqual(['buy']);
    expect(p.stats.boardsPlayed).toEqual(['big', 'ski']);
    expect(p.setup.board).toBe('big');
  });
});

describe('pieces and looks', () => {
  it('the eight old vehicles and the plain dice and table are open from the start', () => {
    const s = emptyStats();
    expect(LOOKS.filter((l) => isUnlocked(l, s)).map((l) => l.id)).toEqual([...PIECES.slice(0, 8), 'ivory', 'oak']);
    expect(usablePiece('limo', s)).toBe('taxi');
    expect(allUnlocked(s)).toBe(false);
  });

  it('every look can be earned, and finishing a theme board opens its vehicle', () => {
    const all = { ...emptyStats(), games: 99, wins: 99, quickWins: 99, boardsPlayed: [...BOARD_IDS], boardsWon: [...BOARD_IDS] };
    expect(allUnlocked(all)).toBe(true);
    for (const p of PIECES) expect(lookOf('piece', p)).toBeTruthy();
    const after = { ...emptyStats(), games: 1, boardsPlayed: ['ski' as const] };
    expect(newlyUnlocked(emptyStats(), after).map((l) => l.id)).toEqual(['snowmobile', 'ruby']);
  });
});

describe('2.0 rewards', () => {
  it('a won quick game on a theme board: achievements, lists and unlocks', () => {
    const r = endOfGame(finished('seaside', { quick: true }), ctx, emptyStats());
    expect(r.achievements).toEqual(expect.arrayContaining(['first-game', 'first-win', 'win-seaside', 'quick-win', 'new-look']));
    expect(r.achievements).not.toContain('win-big');
    expect(r.scores.map((s) => s.board)).toEqual(expect.arrayContaining(['', 'wins', 'quick-fortune', 'seaside-fortune']));
    expect(r.stats).toMatchObject({ games: 1, wins: 1, quickGames: 1, quickWins: 1, quickScored: 1, boardsPlayed: ['seaside'], boardsWon: ['seaside'] });
    expect(r.unlocked.map((l) => l.id)).toEqual(['sailboat', 'ruby', 'ocean']);
  });

  it('a lost quick game still counts for the quick list, and the world tour needs all five boards', () => {
    const lost = endOfGame(finished('big', { quick: true, winner: 'p2' }), ctx, emptyStats());
    expect(lost.scores).toEqual([{ board: 'quick-fortune', points: lost.fortune }]);
    const before = { ...emptyStats(), boardsWon: BOARD_IDS.filter((b) => b !== 'tech') };
    expect(endOfGame(finished('tech'), ctx, before).achievements).toContain('world-tour');
    expect(endOfGame(finished('ski'), ctx, before).achievements).not.toContain('world-tour');
  });

  it('live achievements of the theme boards', () => {
    const v = finished('ski');
    v.phase = { kind: 'endTurn' };
    const chalets = getBoard('ski').districts.find((d) => d.id === 'chalets')!;
    v.fields[chalets.fields[0]].owner = 'p2';
    expect(liveAchievements([{ t: 'snowstorm', district: 'chalets', until: 2, playerId: 'p1' }], v, 'p1')).toContain('storm-maker');
    expect(liveAchievements([{ t: 'snowstorm', district: 'chalets', until: 2, playerId: 'p2' }], v, 'p1')).not.toContain('storm-maker');
    expect(liveAchievements([{ t: 'wheel', playerId: 'p1', amount: 150 }], v, 'p1')).toContain('big-spin');
    const t = finished('tech');
    t.phase = { kind: 'endTurn' };
    const garage = getBoard('tech').districts.find((d) => d.id === 'garage')!.fields[0];
    t.fields[garage].owner = 'p1';
    t.market = { mood: 'boom', until: 3 };
    t.round = 2;
    expect(liveAchievements([{ t: 'rentPaid', from: 'p2', to: 'p1', field: garage, amount: 20 }], t, 'p1')).toContain('to-the-moon');
    t.market = { mood: 'bust', until: 3 };
    expect(liveAchievements([{ t: 'rentPaid', from: 'p2', to: 'p1', field: garage, amount: 20 }], t, 'p1')).not.toContain('to-the-moon');
  });
});
