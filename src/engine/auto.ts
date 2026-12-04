// Turn-timeout policy: a sensible legal move for an absent human.
import { legalActions } from './legal';
import { fieldDef, liquidValue, ownsDistrict, pendingOf } from './rules';
import type { Action, PublicGame } from './types';

/** Cheapest step towards paying a debt: mortgage loose fields first, then sell buildings. */
export function raiseCashStep(g: PublicGame, pid: string): Action | null {
  const L = legalActions(g, pid);
  if (L.mortgage.length) {
    // lowest value first; fields of complete districts last
    const score = (i: number) => {
      const def = fieldDef(g, i);
      const full = def.district && ownsDistrict(g, def.district, pid) ? 10000 : 0;
      return full + (def.price ?? 0);
    };
    const best = [...L.mortgage].sort((a, b) => score(a.field) - score(b.field))[0];
    return { type: 'mortgage', playerId: pid, field: best.field };
  }
  if (L.sell.length) {
    const best = [...L.sell].sort((a, b) => a.refund - b.refund || a.field - b.field)[0];
    return { type: 'sell', playerId: pid, field: best.field };
  }
  return null;
}

/** A legal action for `pid` (null if they have nothing to decide now). */
export function autoAction(g: PublicGame, pid: string): Action | null {
  if (!pendingOf(g).some((p) => p.playerId === pid)) return null;
  const ph = g.phase;
  const L = legalActions(g, pid);
  switch (ph.kind) {
    case 'roll':
      return { type: 'roll', playerId: pid };
    case 'buy':
      return L.buy?.affordable ? { type: 'buy', playerId: pid } : { type: 'decline', playerId: pid };
    case 'auction':
      return { type: 'passAuction', playerId: pid };
    case 'trade':
      return { type: 'declineTrade', playerId: pid };
    case 'endTurn':
      return { type: 'endTurn', playerId: pid };
    case 'debt': {
      if (L.payDebt?.canPay) return { type: 'payDebt', playerId: pid };
      if (liquidValue(g, pid) < ph.amount) return { type: 'bankrupt', playerId: pid };
      return raiseCashStep(g, pid) ?? { type: 'bankrupt', playerId: pid };
    }
    default:
      return null;
  }
}
