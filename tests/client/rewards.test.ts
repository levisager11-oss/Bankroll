import { describe, expect, it } from 'vitest';
import { createGame } from '../../src/engine/game';
import { viewFor } from '../../src/engine/view';
import { boardOf, districtFields } from '../../src/engine/rules';
import type { BotLevel, GameView } from '../../src/engine/types';
import { COLORS, PIECES } from '../../src/engine/types';
import { ACHIEVEMENTS, SCORE_BOARDS, endOfGame, gameCounts, liveAchievements } from '../../src/client/core/rewards';
import { defaultProfile } from '../../src/client/core/profile';
import toki from '../../toki.json';

/** A finished game: me = p1 (human), opponents with the given levels (null = human). */
function finished(opp: (BotLevel | null)[], opts: { winner?: string; board?: 'big' | 'compact'; reason?: 'lastStanding' | 'rounds'; round?: number } = {}): GameView {
  const setups = [null, ...opp].map((bot, i) => ({ id: `p${i + 1}`, name: `P${i + 1}`, piece: PIECES[i], color: COLORS[i], bot }));
  const v = viewFor(createGame({ board: opts.board ?? 'big' }, setups, 1), 'p1');
  v.phase = { kind: 'gameOver' };
  v.winner = opts.winner ?? 'p1';
  v.endReason = opts.reason ?? 'rounds';
  v.round = opts.round ?? 12;
  return v;
}

const stats = () => defaultProfile().stats;
const ctx = { me: 'p1', online: false, abandoned: false };

describe('which games count', () => {
  it('needs a finished game, a human me and a not-easy opponent', () => {
    expect(gameCounts(finished(['normal']), ctx)).toBe(true);
    expect(gameCounts(finished(['easy', 'easy']), ctx)).toBe(false);
    expect(gameCounts(finished(['easy', 'hard']), ctx)).toBe(true);
    expect(gameCounts(finished([null]), { ...ctx, online: true })).toBe(true);
    expect(gameCounts(finished(['normal']), { ...ctx, abandoned: true })).toBe(false);
    const running = finished(['normal']);
    running.phase = { kind: 'roll' } as GameView['phase'];
    expect(gameCounts(running, ctx)).toBe(false);
  });
});

describe('end of game', () => {
  it('a counted win posts fortune and wins and updates stats', () => {
    const r = endOfGame(finished(['normal', 'hard']), ctx, stats());
    expect(r.counts).toBe(true);
    expect(r.won).toBe(true);
    expect(r.fortune).toBeGreaterThan(0);
    expect(r.scores).toEqual([
      { board: '', points: r.fortune },
      { board: 'wins', points: 1 },
    ]);
    expect(r.achievements).toEqual(expect.arrayContaining(['first-win', 'win-big', 'clean-win', 'beat-hard']));
    expect(r.stats).toMatchObject({ games: 1, wins: 1, scoredWins: 1, bestFortune: r.fortune });
  });

  it('hard-only and knockout boards', () => {
    const r = endOfGame(finished(['hard', 'hard'], { reason: 'lastStanding', round: 9, board: 'compact' }), ctx, stats());
    expect(r.scores.map((s) => s.board)).toEqual(['', 'wins', 'hard-fortune', 'fastest-win']);
    expect(r.scores.find((s) => s.board === 'fastest-win')!.points).toBe(9);
    expect(r.achievements).toContain('win-compact');
    const before = { ...stats(), fastestWin: 5 };
    expect(endOfGame(finished(['hard'], { reason: 'lastStanding', round: 9 }), ctx, before).stats.fastestWin).toBe(5);
  });

  it('a win against easy computers gives achievements but no scores', () => {
    const r = endOfGame(finished(['easy']), ctx, stats());
    expect(r.won).toBe(true);
    expect(r.counts).toBe(false);
    expect(r.scores).toEqual([]);
    expect(r.achievements).toContain('first-win');
    expect(r.stats.scoredWins).toBe(0);
  });

  it('a loss posts nothing; online wins need a human opponent', () => {
    const lost = endOfGame(finished(['normal'], { winner: 'p2' }), ctx, stats());
    expect(lost.won).toBe(false);
    expect(lost.scores).toEqual([]);
    expect(lost.stats.games).toBe(1);
    expect(endOfGame(finished([null]), { ...ctx, online: true }, stats()).achievements).toContain('win-online');
    expect(endOfGame(finished(['normal']), { ...ctx, online: true }, stats()).achievements).not.toContain('win-online');
  });

  it('wins-5 after five counted wins', () => {
    const r = endOfGame(finished(['normal']), ctx, { ...stats(), scoredWins: 4 });
    expect(r.achievements).toContain('wins-5');
    expect(r.achievements).not.toContain('wins-25');
  });
});

describe('live achievements', () => {
  it('reads events for me only', () => {
    const v = finished(['normal']);
    expect(liveAchievements([{ t: 'bought', playerId: 'p1', field: 1, price: 60 }] as never, v, 'p1')).toContain('first-field');
    expect(liveAchievements([{ t: 'bought', playerId: 'p2', field: 1, price: 60 }] as never, v, 'p1')).toEqual([]);
    expect(liveAchievements([{ t: 'rentPaid', from: 'p2', to: 'p1', field: 1, amount: 500 }] as never, v, 'p1')).toEqual(['big-rent']);
    expect(liveAchievements([{ t: 'rentPaid', from: 'p2', to: 'p1', field: 1, amount: 499 }] as never, v, 'p1')).toEqual([]);
    expect(liveAchievements([{ t: 'built', playerId: 'p1', field: 1, buildings: 5, cost: 100 }] as never, v, 'p1')).toEqual(['tower']);
    expect(liveAchievements([{ t: 'bankrupt', playerId: 'p2', creditor: 'p1' }] as never, v, 'p1')).toContain('bankrupt-someone');
  });

  it('district when every field of one is mine', () => {
    const v = finished(['normal']);
    const first = boardOf(v).districts[0].id;
    for (const i of districtFields(v, first)) v.fields[i].owner = 'p1';
    const got = liveAchievements([{ t: 'bought', playerId: 'p1', field: 3, price: 60 }] as never, v, 'p1');
    expect(got).toContain('district');
  });
});

describe('toki.json', () => {
  it('lists the same achievements and boards as the game', () => {
    expect(toki.achievements.map((a) => a.id)).toEqual(ACHIEVEMENTS.map((a) => a.id));
    expect(toki.boards.map((b) => b.id)).toEqual(SCORE_BOARDS.map((b) => b.id));
    for (const a of toki.achievements) {
      expect(a.id).toMatch(/^[a-z0-9-]{1,32}$/);
      expect(a.name.length).toBeLessThanOrEqual(40);
      expect(a.name_de.length).toBeLessThanOrEqual(40);
      expect(a.description.length).toBeLessThanOrEqual(120);
      expect(a.description_de.length).toBeLessThanOrEqual(120);
      expect(a.description).not.toContain('\n');
    }
    expect(JSON.stringify(toki)).not.toContain('ß');
    expect(toki).toMatchObject({ title: 'Bankroll', slug: 'bankroll', category: 'strategy', engine: 'Three.js', folder: 'dist', max_players: 8, multiplayer: true });
  });
});
