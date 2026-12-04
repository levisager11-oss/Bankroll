// The two card decks. Texts live in ./texts keyed by card id.
import type { CardDef, DeckId } from './types';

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
];

const BY_ID: Record<string, CardDef> = Object.fromEntries(CARDS.map((c) => [c.id, c]));

export function getCard(id: string): CardDef {
  return BY_ID[id];
}

export function deckCards(deck: DeckId): string[] {
  return CARDS.filter((c) => c.deck === deck).map((c) => c.id);
}

/** Card id of the release pass in a deck. */
export function passCardOf(deck: DeckId): string {
  return CARDS.find((c) => c.deck === deck && c.effect.k === 'pass')!.id;
}
