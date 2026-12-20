// Pure rule helpers shared by the engine, the views, the bots and the hosts.
// They only read public state, so they work on GameState and GameView alike.
import { getBoard } from './boards';
import type { BoardDef, FieldDef, Pending, PlayerState, PublicGame, Season, Standing, TradeOffer, TradeSide } from './types';

export const AUCTION_MIN_BID = 10;
export const AUCTION_MIN_RAISE = 10;
export const AUCTION_STEPS = [10, 50, 100];
export const MAX_PROPOSALS_PER_TURN = 3;
export const MAX_DOUBLES = 3;
export const MAX_IMPOUND_TRIES = 3;
/** Buildings per field: 4 shops, then the tower (5). */
export const TOWER = 5;
/** Seaside: rounds per season (summer first). */
export const SEASON_ROUNDS = 3;
/** Rent factor of a district in its own season, and out of it. */
export const SEASON_UP = 1.5;
export const SEASON_DOWN = 0.5;
/** Tech city: rent factor of start-up districts in a boom and in a bust. */
export const BOOM = 2;
export const BUST = 0.5;
/** Lucky Wheel: + from the bank, - to pay (one is picked at random). */
export const WHEEL = [150, 100, 50, 25, -50, -100];

export function seasonOf(round: number): Season {
  return Math.floor((Math.max(1, round) - 1) / SEASON_ROUNDS) % 2 === 0 ? 'summer' : 'winter';
}

/** Last round of the season that `round` is in. */
export function seasonUntil(round: number): number {
  return (Math.floor((Math.max(1, round) - 1) / SEASON_ROUNDS) + 1) * SEASON_ROUNDS;
}

/** Is the street snowed in right now (no rent, no building)? */
export function snowedIn(g: PublicGame, index: number): boolean {
  const s = g.fields[index]?.snow;
  return typeof s === 'number' && s >= g.round;
}

/** The market mood that applies now (null = calm). */
export function marketNow(g: PublicGame): 'boom' | 'bust' | null {
  return g.market && g.market.until >= g.round ? g.market.mood : null;
}

/** Rent factor of a property from the board's rule (seasons, market); 1 for everything else. */
export function rentFactor(g: PublicGame, index: number): number {
  const def = fieldDef(g, index);
  if (def.kind !== 'property') return 1;
  const b = boardOf(g);
  const tag = b.districts.find((d) => d.id === def.district)?.tag;
  if ((tag === 'summer' || tag === 'winter') && b.rule === 'seasons') return seasonOf(g.round) === tag ? SEASON_UP : SEASON_DOWN;
  if (tag === 'startup' && b.rule === 'market') {
    const m = marketNow(g);
    return m === 'boom' ? BOOM : m === 'bust' ? BUST : 1;
  }
  return 1;
}

export function boardOf(g: PublicGame): BoardDef {
  return getBoard(g.config.board);
}

export function fieldDef(g: PublicGame, index: number): FieldDef {
  return boardOf(g).fields[index];
}

export function playerById(g: PublicGame, id: string): PlayerState | undefined {
  return g.players.find((p) => p.id === id);
}

export function currentPlayer(g: PublicGame): PlayerState {
  return g.players[g.turn.current];
}

export function alivePlayers(g: PublicGame): PlayerState[] {
  return g.players.filter((p) => !p.bankrupt);
}

export function isOwnable(def: FieldDef): boolean {
  return def.kind === 'property' || def.kind === 'transit' || def.kind === 'utility';
}

/** Field indexes of a district. */
export function districtFields(g: PublicGame, district: string): number[] {
  return boardOf(g).districts.find((d) => d.id === district)?.fields ?? [];
}

/** Does `owner` own every field of the district? */
export function ownsDistrict(g: PublicGame, district: string, owner: string): boolean {
  return districtFields(g, district).every((i) => g.fields[i].owner === owner);
}

export function ownedFields(g: PublicGame, owner: string): number[] {
  const out: number[] = [];
  g.fields.forEach((f, i) => f.owner === owner && out.push(i));
  return out;
}

function countKind(g: PublicGame, owner: string, kind: 'transit' | 'utility'): number {
  const b = boardOf(g);
  return b.fields.filter((f) => f.kind === kind && g.fields[f.index].owner === owner).length;
}

/** Rent due when landing on field `index` (0 if free, mortgaged or not ownable). */
export function rentFor(g: PublicGame, index: number, diceSum: number): number {
  const def = fieldDef(g, index);
  const fs = g.fields[index];
  if (!fs.owner || fs.mortgaged || !isOwnable(def)) return 0;
  const b = boardOf(g);
  if (def.kind === 'property') {
    if (snowedIn(g, index)) return 0;
    const raw = fs.buildings > 0 ? def.rent![fs.buildings] : ownsDistrict(g, def.district!, fs.owner) ? def.rent![0] * 2 : def.rent![0];
    const f = rentFactor(g, index);
    return f === 1 ? raw : Math.max(1, Math.round(raw * f));
  }
  if (def.kind === 'transit') {
    const n = countKind(g, fs.owner, 'transit');
    return b.transitRent[Math.min(n, b.transitRent.length) - 1];
  }
  const n = countKind(g, fs.owner, 'utility');
  return diceSum * b.utilityFactor[Math.min(n, b.utilityFactor.length) - 1];
}

export function mortgageValue(def: FieldDef): number {
  return Math.floor((def.price ?? 0) / 2);
}

/** Lifting a mortgage costs the mortgage value plus 10 %. */
export function liftCost(def: FieldDef): number {
  return Math.ceil(mortgageValue(def) * 1.1);
}

export function sellRefund(def: FieldDef): number {
  return Math.floor((def.buildCost ?? 0) / 2);
}

export function canBuildOn(g: PublicGame, pid: string, index: number): boolean {
  const def = fieldDef(g, index);
  const fs = g.fields[index];
  if (def.kind !== 'property' || fs.owner !== pid || fs.buildings >= TOWER) return false;
  const fields = districtFields(g, def.district!);
  if (!fields.every((i) => g.fields[i].owner === pid && !g.fields[i].mortgaged)) return false;
  if (fields.some((i) => snowedIn(g, i))) return false;
  const min = Math.min(...fields.map((i) => g.fields[i].buildings));
  return fs.buildings === min;
}

export function canSellOn(g: PublicGame, pid: string, index: number): boolean {
  const def = fieldDef(g, index);
  const fs = g.fields[index];
  if (def.kind !== 'property' || fs.owner !== pid || fs.buildings === 0) return false;
  const max = Math.max(...districtFields(g, def.district!).map((i) => g.fields[i].buildings));
  return fs.buildings === max;
}

/** True if no field of the field's district has buildings (always true for non-properties). */
export function districtClear(g: PublicGame, index: number): boolean {
  const def = fieldDef(g, index);
  if (def.kind !== 'property') return true;
  return districtFields(g, def.district!).every((i) => g.fields[i].buildings === 0);
}

export function canMortgage(g: PublicGame, pid: string, index: number): boolean {
  const fs = g.fields[index];
  return isOwnable(fieldDef(g, index)) && fs.owner === pid && !fs.mortgaged && districtClear(g, index);
}

export function canLift(g: PublicGame, pid: string, index: number): boolean {
  const fs = g.fields[index];
  return fs.owner === pid && fs.mortgaged;
}

/** Cash + field prices (mortgaged: half) + buildings at cost. */
export function netWorth(g: PublicGame, pid: string): number {
  const p = playerById(g, pid);
  if (!p || p.bankrupt) return 0;
  let total = p.cash;
  for (const i of ownedFields(g, pid)) {
    const def = fieldDef(g, i);
    const fs = g.fields[i];
    total += fs.mortgaged ? mortgageValue(def) : def.price ?? 0;
    total += fs.buildings * (def.buildCost ?? 0);
  }
  return total;
}

/** Most cash a player could raise right now by selling all buildings and mortgaging everything. */
export function liquidValue(g: PublicGame, pid: string): number {
  const p = playerById(g, pid);
  if (!p) return 0;
  let total = p.cash;
  for (const i of ownedFields(g, pid)) {
    const def = fieldDef(g, i);
    const fs = g.fields[i];
    total += fs.buildings * sellRefund(def);
    if (!fs.mortgaged) total += mortgageValue(def);
  }
  return total;
}

/** Ranking: players still in by net worth, then the bankrupt ones (later bankrupt ranks higher). */
export function standings(g: PublicGame): Standing[] {
  const seat = (id: string) => g.players.findIndex((p) => p.id === id);
  const alive = alivePlayers(g)
    .map((p) => ({ p, w: netWorth(g, p.id) }))
    .sort((a, b) => b.w - a.w || b.p.cash - a.p.cash || seat(a.p.id) - seat(b.p.id));
  const out = g.players
    .filter((p) => p.bankrupt)
    .sort((a, b) => (b.bankruptAt ?? 0) - (a.bankruptAt ?? 0) || seat(a.id) - seat(b.id));
  const list: Standing[] = alive.map((x, i) => ({ playerId: x.p.id, rank: i + 1, netWorth: x.w, bankrupt: false }));
  out.forEach((p, i) => list.push({ playerId: p.id, rank: alive.length + i + 1, netWorth: 0, bankrupt: true }));
  // equal net worth shares a rank
  for (let i = 1; i < alive.length; i++) {
    if (list[i].netWorth === list[i - 1].netWorth) list[i].rank = list[i - 1].rank;
  }
  return list;
}

/** Who must (or may) act now. */
export function pendingOf(g: PublicGame): Pending[] {
  const ph = g.phase;
  const cur = currentPlayer(g).id;
  switch (ph.kind) {
    case 'gameOver':
      return [];
    case 'roll':
      return [{ playerId: cur, kind: 'roll' }];
    case 'buy':
      return [{ playerId: cur, kind: 'buy' }];
    case 'endTurn':
      return [{ playerId: cur, kind: 'endTurn' }];
    case 'auction':
      return ph.bidders.filter((b) => b !== ph.leader).map((b) => ({ playerId: b, kind: 'bid' as const }));
    case 'debt':
      return [{ playerId: ph.debtor, kind: 'debt' }];
    case 'trade':
      return [{ playerId: ph.offer.to, kind: 'trade' }];
  }
}

function sideValid(g: PublicGame, owner: string, side: TradeSide): string | null {
  const p = playerById(g, owner)!;
  if (!Number.isInteger(side.cash) || side.cash < 0) return 'bad cash';
  if (side.cash > p.cash) return 'not enough cash';
  if (!Number.isInteger(side.passes) || side.passes < 0 || side.passes > p.passes.length) return 'not enough passes';
  if (new Set(side.fields).size !== side.fields.length) return 'duplicate field';
  for (const i of side.fields) {
    if (!Number.isInteger(i) || i < 0 || i >= g.fields.length) return 'bad field';
    if (g.fields[i].owner !== owner) return 'field not owned';
    if (!districtClear(g, i)) return 'district has buildings';
  }
  return null;
}

/** Null if the offer is valid right now, else a reason. */
export function validateTrade(g: PublicGame, offer: TradeOffer): string | null {
  if (!offer || !offer.give || !offer.take) return 'bad offer';
  const from = playerById(g, offer.from);
  const to = playerById(g, offer.to);
  if (!from || !to || from.bankrupt || to.bankrupt || from.id === to.id) return 'bad players';
  const empty = (s: TradeSide) => s.fields.length === 0 && s.cash === 0 && s.passes === 0;
  if (empty(offer.give) && empty(offer.take)) return 'empty offer';
  const bad = sideValid(g, from.id, offer.give) ?? sideValid(g, to.id, offer.take);
  if (bad) return bad;
  // Someone who owes money may only trade to pay it: no handing everything to a friend first.
  const debt = g.phase.kind === 'debt' ? g.phase : g.phase.kind === 'trade' && g.phase.resume.kind === 'debt' ? g.phase.resume : null;
  if (debt && debt.debtor === from.id && from.cash + offer.take.cash - offer.give.cash < debt.amount) return 'must cover debt';
  return null;
}
