// Views: everything is public except the RNG state and the deck order.
import { pendingOf } from './rules';
import type { GameState, GameView } from './types';

export function viewFor(state: GameState, playerId: string | null): GameView {
  const { decks, rng: _rng, ...pub } = state;
  const copy = structuredClone(pub);
  return {
    ...copy,
    you: playerId,
    pending: pendingOf(state),
    deckSizes: { news: decks.news.length, luck: decks.luck.length },
  };
}
