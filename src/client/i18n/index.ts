// Language handling: texts, money format, names of fields and events in words.
import { fieldName, TEXTS, cardText } from '../../engine/texts/index';
import { boardOf, fieldDef } from '../../engine/rules';
import type { FieldDef, GameEvent, PublicGame } from '../../engine/types';
import { Store } from '../core/store';
import type { Lang } from '../core/profile';
import { de } from './de';
import { en, type TextKey } from './en';

export type { TextKey };
const DICT: Record<Lang, Record<TextKey, string>> = { en, de };

export function browserLang(): Lang {
  try {
    const list = navigator.languages?.length ? navigator.languages : [navigator.language];
    for (const l of list) {
      const k = String(l).toLowerCase().slice(0, 2);
      if (k === 'de') return 'de';
      if (k === 'en') return 'en';
    }
  } catch {
    // ignore
  }
  return 'en';
}

export const lang = new Store<Lang>('en');

export function t(key: TextKey, params?: Record<string, string | number>, l: Lang = lang.value): string {
  let s = DICT[l][key] ?? DICT.en[key] ?? key;
  if (params) for (const [k, v] of Object.entries(params)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

/** Money as printed on the bank notes: $1,250 / $1’250. */
export function money(n: number, l: Lang = lang.value): string {
  const abs = Math.abs(Math.round(n));
  const s = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, l === 'de' ? '’' : ',');
  return `${n < 0 ? '−' : ''}$${s}`;
}

export function fieldTitle(def: FieldDef, l: Lang = lang.value): string {
  return fieldName(l, def);
}

export function districtName(id: string, l: Lang = lang.value): string {
  return TEXTS[l].districts[id] ?? id;
}

export function deckName(deck: 'news' | 'luck', l: Lang = lang.value): string {
  return TEXTS[l].decks[deck];
}

export { cardText };

/** A player's name for texts ("You" for the viewer). */
export function who(g: PublicGame, id: string | null, me: string | null, l: Lang = lang.value): string {
  if (!id) return t('theBank', undefined, l);
  // names are used even for the viewer: "You" would break German verb forms
  return g.players.find((p) => p.id === id)?.name ?? '?';
}

/** One line in words for the log, or null for events not worth a line. */
export function describeEvent(e: GameEvent, g: PublicGame, me: string | null, l: Lang = lang.value): string | null {
  const n = (id: string | null) => who(g, id, me, l);
  const f = (i: number) => fieldName(l, fieldDef(g, i));
  const m = (x: number) => money(x, l);
  const T = (k: TextKey, p?: Record<string, string | number>) => t(k, p, l);
  switch (e.t) {
    case 'roundStarted':
      return T('ev_round', { n: e.round });
    case 'turnStarted':
      return e.playerId === me ? T('yourTurn') : T('ev_turn', { name: n(e.playerId) });
    case 'diceRolled':
      return e.doubles ? T('ev_rollDoubles', { name: n(e.playerId), a: e.dice[0] }) : T('ev_roll', { name: n(e.playerId), a: e.dice[0], b: e.dice[1] });
    case 'salary':
      return T('ev_salary', { name: n(e.playerId), amount: m(e.amount) });
    case 'bought':
      return T('ev_bought', { name: n(e.playerId), field: f(e.field), amount: m(e.price) });
    case 'declined':
      return T('ev_declined', { name: n(e.playerId), field: f(e.field) });
    case 'auctionStarted':
      return T('ev_auction', { field: f(e.field) });
    case 'bid':
      return T('ev_bid', { name: n(e.playerId), amount: m(e.amount) });
    case 'auctionPassed':
      return T('ev_auctionPass', { name: n(e.playerId) });
    case 'auctionWon':
      return T('ev_auctionWon', { name: n(e.playerId), field: f(e.field), amount: m(e.amount) });
    case 'auctionUnsold':
      return T('ev_unsold', { field: f(e.field) });
    case 'rentPaid':
      return T('ev_rent', { from: n(e.from), to: n(e.to), amount: m(e.amount) });
    case 'cardDrawn':
      return T('ev_card', { name: n(e.playerId), title: cardText(l, e.card).title });
    case 'paidPlayer':
      return T('ev_paid', { from: n(e.from), to: n(e.to), amount: m(e.amount) });
    case 'feePaid':
      return T(e.toPot ? 'ev_feePot' : 'ev_fee', { name: n(e.playerId), amount: m(e.amount) });
    case 'jackpotWon':
      return T('ev_jackpot', { name: n(e.playerId), amount: m(e.amount) });
    case 'built':
      return T(e.buildings === 5 ? 'ev_builtTower' : 'ev_built', { name: n(e.playerId), field: f(e.field) });
    case 'sold':
      return T('ev_sold', { name: n(e.playerId), field: f(e.field) });
    case 'mortgaged':
      return T('ev_mortgaged', { name: n(e.playerId), field: f(e.field) });
    case 'lifted':
      return T('ev_lifted', { name: n(e.playerId), field: f(e.field) });
    case 'impounded':
      return T('ev_impounded', { name: n(e.playerId) });
    case 'released': {
      const k = { fine: 'ev_releasedFine', pass: 'ev_releasedPass', doubles: 'ev_releasedDoubles', forced: 'ev_releasedForced' } as const;
      return T(k[e.how] ?? 'ev_released', { name: n(e.playerId) });
    }
    case 'stayImpounded':
      return T('ev_stay', { name: n(e.playerId) });
    case 'passGained':
      return T('ev_pass', { name: n(e.playerId) });
    case 'tradeProposed':
      return T('ev_tradeProposed', { from: n(e.offer.from), to: n(e.offer.to) });
    case 'tradeAccepted':
      return T('ev_tradeAccepted', { from: n(e.offer.from), to: n(e.offer.to) });
    case 'tradeDeclined':
      return T(e.timeout ? 'ev_tradeTimeout' : 'ev_tradeDeclined', { to: n(e.offer.to) });
    case 'debt':
      return T('ev_debt', { name: n(e.playerId), amount: m(e.amount) });
    case 'bankrupt':
      return T('ev_bankrupt', { name: n(e.playerId) });
    case 'fieldFreed':
      return T('ev_freed', { field: f(e.field) });
    case 'autoPlayed':
      return T('ev_auto', { name: n(e.playerId) });
    case 'gameOver':
      return e.winner ? T('ev_gameOver', { name: n(e.winner) }) : T('ev_gameOverNone');
    case 'season':
      return T(e.season === 'summer' ? 'ev_season_summer' : 'ev_season_winter');
    case 'wheel':
      return T(e.amount > 0 ? 'ev_wheelWin' : 'ev_wheelLose', { name: n(e.playerId), amount: m(Math.abs(e.amount)) });
    case 'snowstorm':
      return T('ev_snowstorm', { district: districtName(e.district, l), n: e.until });
    case 'snowCleared':
      return e.district ? T('ev_snowCleared', { district: districtName(e.district, l) }) : T('ev_snowPlowed');
    case 'market':
      return T(`ev_market_${e.mood}`, { n: e.until });
    default:
      return null;
  }
}

export function boardSize(g: PublicGame): number {
  return boardOf(g).size;
}
