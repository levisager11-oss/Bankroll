// Pieces, dice and table looks that are earned by playing. Pure: everything is worked out from
// the lifetime stats, so nothing extra is stored and old profiles unlock what they already earned.
import type { BoardId, PieceId } from '../../engine/types';
import { BOARD_IDS, PIECES } from '../../engine/types';
import type { DiceLook, TableLook } from '../../host/protocol';
import type { LifeStats } from './profile';

export type LookKind = 'piece' | 'dice' | 'table';

export type Need =
  | { k: 'start' }
  | { k: 'games'; n: number }
  | { k: 'wins'; n: number }
  | { k: 'quickWins'; n: number }
  | { k: 'board'; board: BoardId }
  | { k: 'boardsWon'; n: number };

export interface Look {
  kind: LookKind;
  id: string;
  need: Need;
}

/** The eight vehicles everyone has. */
export const START_PIECES: PieceId[] = PIECES.slice(0, 8) as PieceId[];

export const LOOKS: Look[] = [
  ...START_PIECES.map((id) => ({ kind: 'piece' as const, id, need: { k: 'start' as const } })),
  { kind: 'piece', id: 'sailboat', need: { k: 'board', board: 'seaside' } },
  { kind: 'piece', id: 'snowmobile', need: { k: 'board', board: 'ski' } },
  { kind: 'piece', id: 'robot', need: { k: 'board', board: 'tech' } },
  { kind: 'piece', id: 'limo', need: { k: 'wins', n: 10 } },
  { kind: 'dice', id: 'ivory', need: { k: 'start' } },
  { kind: 'dice', id: 'ruby', need: { k: 'games', n: 1 } },
  { kind: 'dice', id: 'ocean', need: { k: 'wins', n: 1 } },
  { kind: 'dice', id: 'gold', need: { k: 'quickWins', n: 3 } },
  { kind: 'dice', id: 'neon', need: { k: 'boardsWon', n: 3 } },
  { kind: 'table', id: 'oak', need: { k: 'start' } },
  { kind: 'table', id: 'walnut', need: { k: 'games', n: 2 } },
  { kind: 'table', id: 'cherry', need: { k: 'wins', n: 2 } },
  { kind: 'table', id: 'mint', need: { k: 'games', n: 5 } },
  { kind: 'table', id: 'midnight', need: { k: 'boardsWon', n: BOARD_IDS.length } },
];

export const lookKey = (l: Pick<Look, 'kind' | 'id'>) => `${l.kind}:${l.id}`;

/** How far the player is: [have, need] (need 1 for yes/no conditions). */
export function progress(need: Need, s: LifeStats): [number, number] {
  switch (need.k) {
    case 'start':
      return [1, 1];
    case 'games':
      return [Math.min(s.games, need.n), need.n];
    case 'wins':
      return [Math.min(s.wins, need.n), need.n];
    case 'quickWins':
      return [Math.min(s.quickWins, need.n), need.n];
    case 'board':
      return [s.boardsPlayed.includes(need.board) ? 1 : 0, 1];
    case 'boardsWon':
      return [Math.min(s.boardsWon.length, need.n), need.n];
  }
}

export function isUnlocked(l: Look, s: LifeStats): boolean {
  const [a, b] = progress(l.need, s);
  return a >= b;
}

export function unlockedOf(kind: LookKind, s: LifeStats): string[] {
  return LOOKS.filter((l) => l.kind === kind && isUnlocked(l, s)).map((l) => l.id);
}

export function lookOf(kind: LookKind, id: string): Look | undefined {
  return LOOKS.find((l) => l.kind === kind && l.id === id);
}

/** Looks unlocked by going from stats `a` to stats `b`. */
export function newlyUnlocked(a: LifeStats, b: LifeStats): Look[] {
  return LOOKS.filter((l) => !isUnlocked(l, a) && isUnlocked(l, b));
}

/** Everything that is not open from the start is unlocked. */
export function allUnlocked(s: LifeStats): boolean {
  return LOOKS.every((l) => isUnlocked(l, s));
}

/** A piece the player may use (locked ones fall back to the taxi). */
export function usablePiece(p: PieceId, s: LifeStats): PieceId {
  const l = lookOf('piece', p);
  return l && isUnlocked(l, s) ? p : 'taxi';
}

export function usableDice(d: DiceLook, s: LifeStats): DiceLook {
  const l = lookOf('dice', d);
  return l && isUnlocked(l, s) ? d : 'ivory';
}

export function usableTable(t: TableLook, s: LifeStats): TableLook {
  const l = lookOf('table', t);
  return l && isUnlocked(l, s) ? t : 'oak';
}
