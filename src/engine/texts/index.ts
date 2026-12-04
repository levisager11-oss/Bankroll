// Player-facing names of fields, districts, decks and cards, in English and German.
import { getCard } from '../cards';
import type { DeckId, FieldDef } from '../types';
import { de } from './de';
import { en } from './en';

export type Lang = 'en' | 'de';

export interface Texts {
  decks: Record<DeckId, string>;
  districts: Record<string, string>;
  fields: Record<string, string>;
  /** [title, one sentence] */
  cards: Record<string, [string, string]>;
}

export const TEXTS: Record<Lang, Texts> = { en, de };

export function fieldName(lang: Lang, field: FieldDef): string {
  if (field.kind === 'card' && field.deck) return TEXTS[lang].decks[field.deck];
  return TEXTS[lang].fields[field.id] ?? field.id;
}

/** Card title and sentence with its numbers filled in. */
export function cardText(lang: Lang, cardId: string): { title: string; text: string } {
  const [title, raw] = TEXTS[lang].cards[cardId] ?? [cardId, ''];
  const e = getCard(cardId)?.effect as Record<string, unknown> | undefined;
  const text = raw
    .replace('{amount}', String(e?.amount ?? ''))
    .replace('{steps}', String(e?.steps ?? ''))
    .replace('{shop}', String(e?.perShop ?? ''))
    .replace('{tower}', String(e?.perTower ?? ''));
  return { title, text };
}
