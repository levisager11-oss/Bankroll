// What a player may do right now.
import {
  AUCTION_MIN_BID,
  AUCTION_MIN_RAISE,
  AUCTION_STEPS,
  MAX_PROPOSALS_PER_TURN,
  alivePlayers,
  boardOf,
  canBuildOn,
  canLift,
  canMortgage,
  canSellOn,
  currentPlayer,
  fieldDef,
  liftCost,
  mortgageValue,
  ownedFields,
  playerById,
  sellRefund,
} from './rules';
import type { LegalInfo, PublicGame } from './types';

export type ManageRight = 'full' | 'raise' | null;

/** May `pid` build/lift ('full') or only sell/mortgage ('raise') right now? */
export function manageRight(g: PublicGame, pid: string): ManageRight {
  const ph = g.phase;
  const cur = currentPlayer(g).id;
  if ((ph.kind === 'roll' || ph.kind === 'endTurn') && pid === cur) return 'full';
  if (ph.kind === 'buy' && pid === cur) return 'raise';
  if (ph.kind === 'debt' && pid === ph.debtor) return 'raise';
  return null;
}

/** May `pid` propose a trade now? */
export function canProposeNow(g: PublicGame, pid: string): boolean {
  const ph = g.phase;
  const p = playerById(g, pid);
  if (!p || p.bankrupt) return false;
  if ((g.turn.proposals[pid] ?? 0) >= MAX_PROPOSALS_PER_TURN) return false;
  if ((ph.kind === 'roll' || ph.kind === 'endTurn') && pid === currentPlayer(g).id) return true;
  return ph.kind === 'debt' && ph.debtor === pid;
}

export function emptyLegal(): LegalInfo {
  return {
    roll: false,
    payFine: null,
    usePass: false,
    buy: null,
    decline: false,
    bid: null,
    passAuction: false,
    build: [],
    sell: [],
    mortgage: [],
    lift: [],
    trade: null,
    answerTrade: false,
    payDebt: null,
    bankrupt: false,
    endTurn: false,
  };
}

export function legalActions(g: PublicGame, pid: string): LegalInfo {
  const L = emptyLegal();
  const p = playerById(g, pid);
  if (!p || p.bankrupt || g.phase.kind === 'gameOver') return L;
  const ph = g.phase;
  const isCur = currentPlayer(g).id === pid;
  const b = boardOf(g);

  if (ph.kind === 'roll' && isCur) {
    L.roll = true;
    if (p.impounded) {
      L.payFine = p.cash >= b.impoundFine ? b.impoundFine : null;
      L.usePass = p.passes.length > 0;
    }
  }
  if (ph.kind === 'buy' && isCur) {
    const price = fieldDef(g, ph.field).price!;
    L.buy = { field: ph.field, price, affordable: p.cash >= price };
    L.decline = true;
  }
  if (ph.kind === 'auction' && ph.bidders.includes(pid) && ph.leader !== pid) {
    const min = ph.leader ? ph.high + AUCTION_MIN_RAISE : AUCTION_MIN_BID;
    if (p.cash >= min) L.bid = { field: ph.field, min, max: p.cash, steps: AUCTION_STEPS };
    L.passAuction = true;
  }
  if (ph.kind === 'endTurn' && isCur) L.endTurn = true;
  if (ph.kind === 'debt' && ph.debtor === pid) {
    L.payDebt = { amount: ph.amount, canPay: p.cash >= ph.amount };
    L.bankrupt = true;
  }
  if (ph.kind === 'trade' && ph.offer.to === pid) L.answerTrade = true;

  const right = manageRight(g, pid);
  if (right) {
    for (const i of ownedFields(g, pid)) {
      const def = fieldDef(g, i);
      if (canSellOn(g, pid, i)) L.sell.push({ field: i, refund: sellRefund(def) });
      if (canMortgage(g, pid, i)) L.mortgage.push({ field: i, amount: mortgageValue(def) });
      if (right === 'full') {
        if (canBuildOn(g, pid, i) && p.cash >= def.buildCost!) L.build.push({ field: i, cost: def.buildCost! });
        if (canLift(g, pid, i) && p.cash >= liftCost(def)) L.lift.push({ field: i, cost: liftCost(def) });
      }
    }
  }
  if (canProposeNow(g, pid)) {
    const targets = alivePlayers(g).filter((x) => x.id !== pid).map((x) => x.id);
    if (targets.length) L.trade = { targets, left: MAX_PROPOSALS_PER_TURN - (g.turn.proposals[pid] ?? 0) };
  }
  return L;
}
