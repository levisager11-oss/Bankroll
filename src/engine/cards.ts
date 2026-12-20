// The two card decks. Texts live in ./texts keyed by card id. Cards with `boards` are only
// shuffled into the decks of those boards (the theme boards get a few of their own).
import type { BoardId, CardDef, DeckId } from './types';

export const CARDS: CardDef[] = [
  // City News
  { id: 'news-grant', deck: 'news', effect: { k: 'gain', amount: 150 } },
  { id: 'news-refund', deck: 'news', effect: { k: 'gain', amount: 50 } },
  { id: 'news-award', deck: 'news', effect: { k: 'gain', amount: 100 } },
  { id: 'news-coupon', deck: 'news', effect: { k: 'gain', amount: 25 } },
  { id: 'news-pothole', deck: 'news', effect: { k: 'pay', amount: 50 } },
  { id: 'news-insurance', deck: 'news', effect: { k: 'pay', amount: 100 } },
  { id: 'news-roadworks', deck: 'news', effect: { k: 'back', steps: 3 } },
  { id: 'news-inspection', deck: 'news', effect: { k: 'repairs', perShop: 25, perTower: 100 } },
  { id: 'news-parade', deck: 'news', effect: { k: 'collectEach', amount: 20 } },
  { id: 'news-blockparty', deck: 'news', effect: { k: 'payEach', amount: 25 } },
  { id: 'news-amnesty', deck: 'news', effect: { k: 'pass' } },
  { id: 'news-towed', deck: 'news', effect: { k: 'impound' } },
  { id: 'news-ceremony', deck: 'news', effect: { k: 'moveTo', target: 'start' } },
  { id: 'news-commute', deck: 'news', effect: { k: 'moveTo', target: 'nearestTransit' } },
  { id: 'news-fleamarket', deck: 'news', effect: { k: 'moveTo', target: 'cheapest' } },
  { id: 'news-detour', deck: 'news', effect: { k: 'forward', steps: 2 } },
  // Lucky Break
  { id: 'luck-lottery', deck: 'luck', effect: { k: 'gain', amount: 200 } },
  { id: 'luck-tip', deck: 'luck', effect: { k: 'gain', amount: 50 } },
  { id: 'luck-heirloom', deck: 'luck', effect: { k: 'gain', amount: 100 } },
  { id: 'luck-birthday', deck: 'luck', effect: { k: 'collectEach', amount: 25 } },
  { id: 'luck-speedcam', deck: 'luck', effect: { k: 'pay', amount: 75 } },
  { id: 'luck-dinner', deck: 'luck', effect: { k: 'payEach', amount: 20 } },
  { id: 'luck-renovation', deck: 'luck', effect: { k: 'repairs', perShop: 40, perTower: 115 } },
  { id: 'luck-rooftop', deck: 'luck', effect: { k: 'moveTo', target: 'priciest' } },
  { id: 'luck-picnic', deck: 'luck', effect: { k: 'moveTo', target: 'park' } },
  { id: 'luck-powercut', deck: 'luck', effect: { k: 'moveTo', target: 'nearestUtility' } },
  { id: 'luck-express', deck: 'luck', effect: { k: 'moveTo', target: 'nearestTransit' } },
  { id: 'luck-shortcut', deck: 'luck', effect: { k: 'forward', steps: 3 } },
  { id: 'luck-wrongturn', deck: 'luck', effect: { k: 'back', steps: 2 } },
  { id: 'luck-goodlawyer', deck: 'luck', effect: { k: 'pass' } },
  { id: 'luck-towed', deck: 'luck', effect: { k: 'impound' } },
  { id: 'luck-homecoming', deck: 'luck', effect: { k: 'moveTo', target: 'start' } },
  // Sunny Bay
  { id: 'sea-sandcastle', deck: 'news', effect: { k: 'gain', amount: 75 }, boards: ['seaside'] },
  { id: 'sea-jellyfish', deck: 'news', effect: { k: 'pay', amount: 50 }, boards: ['seaside'] },
  { id: 'sea-surf', deck: 'luck', effect: { k: 'moveTo', target: 'nearestTransit' }, boards: ['seaside'] },
  { id: 'sea-bottle', deck: 'luck', effect: { k: 'gain', amount: 100 }, boards: ['seaside'] },
  // Snowpeak
  { id: 'ski-storm', deck: 'news', effect: { k: 'snowstorm' }, boards: ['ski'] },
  { id: 'ski-avalanche', deck: 'news', effect: { k: 'back', steps: 3 }, boards: ['ski'] },
  { id: 'ski-plow', deck: 'luck', effect: { k: 'plow', amount: 50 }, boards: ['ski'] },
  { id: 'ski-medal', deck: 'luck', effect: { k: 'gain', amount: 100 }, boards: ['ski'] },
  // Byte City
  { id: 'tech-ipo', deck: 'news', effect: { k: 'market', mood: 'boom' }, boards: ['tech'] },
  { id: 'tech-bubble', deck: 'news', effect: { k: 'market', mood: 'bust' }, boards: ['tech'] },
  { id: 'tech-bounty', deck: 'luck', effect: { k: 'gain', amount: 100 }, boards: ['tech'] },
  { id: 'tech-repair', deck: 'luck', effect: { k: 'pay', amount: 50 }, boards: ['tech'] },
];

const BY_ID: Record<string, CardDef> = Object.fromEntries(CARDS.map((c) => [c.id, c]));

export function getCard(id: string): CardDef {
  return BY_ID[id];
}

/** The cards of a deck on a board, in list order. */
export function deckCards(deck: DeckId, board?: BoardId): string[] {
  return CARDS.filter((c) => c.deck === deck && (!c.boards || (board && c.boards.includes(board)))).map((c) => c.id);
}

/** Card id of the release pass in a deck. */
export function passCardOf(deck: DeckId): string {
  return CARDS.find((c) => c.deck === deck && c.effect.k === 'pass' && !c.boards)!.id;
}
