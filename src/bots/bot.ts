// Computer players. chooseBotAction is deterministic given its rng and never
// returns an illegal action (it falls back to the engine's autoAction).
import { autoAction, raiseCashStep } from '../engine/auto';
import { legalActions } from '../engine/legal';
import {
  boardOf,
  districtFields,
  fieldDef,
    liquidValue,
  ownsDistrict,
  pendingOf,
  playerById,
  validateTrade,
} from '../engine/rules';
import type { Action, BotLevel, LegalInfo, PublicGame, TradeOffer } from '../engine/types';
import {
  PROFILES,
  type Profile,
  fieldWorth,
  freeShare,
  levelOf,
  priceOf,
  reserveFor,
  tradeValue,
} from './value';

/**
 * Choose the next action for computer player `pid`. Works on a GameState or a GameView.
 * Returns null when the player has nothing to decide right now.
 */
export function chooseBotAction(g: PublicGame, pid: string, level: BotLevel, rng: () => number): Action | null {
  if (!pendingOf(g).some((p) => p.playerId === pid)) return null;
  try {
    const a = decide(g, pid, level, rng);
    if (a && isPlausible(g, pid, a)) return a;
  } catch {
    // fall through to the safe policy
  }
  return autoAction(g, pid);
}

/** Cheap legality check against legalActions (trades are validated separately). */
function isPlausible(g: PublicGame, pid: string, a: Action): boolean {
  const L = legalActions(g, pid);
  switch (a.type) {
    case 'roll':
      return L.roll;
    case 'payFine':
      return L.payFine !== null;
    case 'usePass':
      return L.usePass;
    case 'buy':
      return !!L.buy?.affordable;
    case 'decline':
      return L.decline;
    case 'bid':
      return !!L.bid && a.amount >= L.bid.min && a.amount <= L.bid.max;
    case 'passAuction':
      return L.passAuction;
    case 'build':
      return L.build.some((x) => x.field === a.field);
    case 'sell':
      return L.sell.some((x) => x.field === a.field);
    case 'mortgage':
      return L.mortgage.some((x) => x.field === a.field);
    case 'lift':
      return L.lift.some((x) => x.field === a.field);
    case 'proposeTrade':
      return !!L.trade && L.trade.left > 0 && validateTrade(g, a.offer) === null;
    case 'acceptTrade':
    case 'declineTrade':
      return L.answerTrade;
    case 'payDebt':
      return !!L.payDebt?.canPay;
    case 'bankrupt':
      return L.bankrupt;
    case 'endTurn':
      return L.endTurn;
    default:
      return false;
  }
}

function decide(g: PublicGame, pid: string, level: BotLevel, rng: () => number): Action | null {
  const prof = PROFILES[level];
  const L = legalActions(g, pid);
  const p = playerById(g, pid)!;
  const ph = g.phase;
  const reserve = reserveFor(g, pid, level);

  switch (ph.kind) {
    case 'buy': {
      const price = priceOf(g, ph.field);
      if (!L.buy?.affordable) return raiseForBuy(g, pid, level, ph.field) ?? { type: 'decline', playerId: pid };
      const worth = fieldWorth(g, pid, ph.field, prof);
      const left = p.cash - price;
      if (level === 'easy') return rng() < 0.7 ? { type: 'buy', playerId: pid } : { type: 'decline', playerId: pid };
      const key = worth > price * 1.6 || blocks(g, pid, ph.field);
      if (left >= reserve || (key && left >= 0)) return { type: 'buy', playerId: pid };
      // with auctions on, a decline may still get it cheaper
      return { type: 'decline', playerId: pid };
    }
    case 'auction': {
      if (!L.bid) return { type: 'passAuction', playerId: pid };
      const max = maxBid(g, pid, level, ph.field, rng);
      if (L.bid.min > max) return { type: 'passAuction', playerId: pid };
      const headroom = max - L.bid.min;
      const amount = L.bid.min + (headroom > 150 ? 40 : 0);
      return { type: 'bid', playerId: pid, amount: Math.min(amount, L.bid.max) };
    }
    case 'trade': {
      const v = tradeValue(g, ph.offer, pid, prof);
      const noise = level === 'easy' ? (rng() - 0.5) * 80 : 0;
      return v + noise > prof.margin ? { type: 'acceptTrade', playerId: pid } : { type: 'declineTrade', playerId: pid };
    }
    case 'debt': {
      if (L.payDebt?.canPay) return { type: 'payDebt', playerId: pid };
      if (liquidValue(g, pid) < ph.amount) return { type: 'bankrupt', playerId: pid };
      return raiseCashStep(g, pid) ?? { type: 'bankrupt', playerId: pid };
    }
    case 'roll': {
      if (p.impounded) {
        const out = leaveImpound(g, pid, level, L, rng);
        if (out) return out;
      }
      return manage(g, pid, level, prof, L, rng) ?? { type: 'roll', playerId: pid };
    }
    case 'endTurn':
      return manage(g, pid, level, prof, L, rng) ?? { type: 'endTurn', playerId: pid };
    default:
      return null;
  }
}

/** Would buying i stop an opponent from completing a district? */
function blocks(g: PublicGame, pid: string, i: number): boolean {
  const def = fieldDef(g, i);
  if (def.kind !== 'property') return false;
  const others = districtFields(g, def.district!).filter((k) => k !== i);
  const owners = new Set(others.map((k) => g.fields[k].owner));
  return owners.size === 1 && !owners.has(null) && !owners.has(pid);
}

function maxBid(g: PublicGame, pid: string, level: BotLevel, field: number, rng: () => number): number {
  const prof = PROFILES[level];
  const p = playerById(g, pid)!;
  const price = priceOf(g, field);
  let worth = fieldWorth(g, pid, field, prof);
  if (level === 'easy') worth = price * (0.5 + rng() * 0.9);
  if (level === 'hard') {
    for (const o of g.players) {
      if (o.id === pid || o.bankrupt) continue;
      worth = Math.max(worth, 0.75 * fieldWorth(g, o.id, field, prof));
    }
  }
  const keep = level === 'easy' ? 0 : reserveFor(g, pid, level) * 0.6;
  return Math.min(worth * prof.bidFactor, p.cash - keep);
}

function leaveImpound(g: PublicGame, pid: string, level: BotLevel, L: LegalInfo, rng: () => number): Action | null {
  const p = playerById(g, pid)!;
  const early = freeShare(g) > 0.3;
  if (level === 'easy') {
    if (L.usePass) return { type: 'usePass', playerId: pid };
    return L.payFine !== null && rng() < 0.5 ? { type: 'payFine', playerId: pid } : null;
  }
  const wantOut = level === 'hard' ? early : early || p.cash > 600;
  if (!wantOut) return null;
  if (L.usePass) return { type: 'usePass', playerId: pid };
  if (L.payFine !== null && p.cash - L.payFine >= reserveFor(g, pid, level)) return { type: 'payFine', playerId: pid };
  return null;
}

/** Mortgage a loose field so a key purchase becomes affordable (hard only). */
function raiseForBuy(g: PublicGame, pid: string, level: BotLevel, field: number): Action | null {
  if (level !== 'hard') return null;
  const prof = PROFILES[level];
  const worth = fieldWorth(g, pid, field, prof);
  const price = priceOf(g, field);
  if (worth < price * 1.6) return null;
  if (liquidValue(g, pid) < price + 50) return null;
  const L = legalActions(g, pid);
  const loose = L.mortgage.filter((m) => !inOwnDistrict(g, pid, m.field)).sort((a, b) => a.amount - b.amount);
  return loose[0] ? { type: 'mortgage', playerId: pid, field: loose[0].field } : null;
}

function inOwnDistrict(g: PublicGame, pid: string, i: number): boolean {
  const def = fieldDef(g, i);
  return !!def.district && ownsDistrict(g, def.district, pid);
}

/** Lift, build and trade while it is our turn; null = nothing to do. */
function manage(g: PublicGame, pid: string, level: BotLevel, prof: Profile, L: LegalInfo, rng: () => number): Action | null {
  const p = playerById(g, pid)!;
  const reserve = reserveFor(g, pid, level);
  // 1. lift mortgages inside complete districts (lets us build)
  const keyLift = L.lift.filter((x) => inOwnDistrict(g, pid, x.field)).sort((a, b) => a.cost - b.cost)[0];
  if (keyLift && p.cash - keyLift.cost >= reserve) return { type: 'lift', playerId: pid, field: keyLift.field };
  // 2. build
  const build = chooseBuild(g, pid, level, prof, L, reserve, rng);
  if (build) return build;
  // 3. hard: mortgage loose fields to fund the first shops of a fresh district
  if (level === 'hard') {
    const fund = fundBuilding(g, pid, L);
    if (fund) return fund;
  }
  // 4. trade
  if (L.trade && L.trade.left > 0 && prof.proposeChance > 0 && (g.turn.proposals[pid] ?? 0) < 1) {
    const offer = findTrade(g, pid, level);
    if (offer && rng() < (playerById(g, offer.to)!.bot ? prof.proposeChance : prof.proposeChance * 0.5)) {
      return { type: 'proposeTrade', playerId: pid, offer };
    }
  }
  // 5. lift other mortgages with spare cash
  const lift = [...L.lift].sort((a, b) => a.cost - b.cost)[0];
  if (lift && p.cash - lift.cost >= reserve * 2 + 100) return { type: 'lift', playerId: pid, field: lift.field };
  return null;
}

/** Cash a bot keeps when building: hard rushes to 3 shops with a thin reserve. */
function buildReserve(g: PublicGame, level: BotLevel, field: number, reserve: number): number {
  const early = g.fields[field].buildings < 3;
  if (level === 'hard' && early) return Math.min(reserve, 80);
  if (level === 'normal' && early) return Math.min(reserve, 150);
  if (level === 'easy') return 200; // underbuilds
  return reserve;
}

function chooseBuild(g: PublicGame, pid: string, level: BotLevel, prof: Profile, L: LegalInfo, reserve: number, rng: () => number): Action | null {
  const p = playerById(g, pid)!;
  let options = L.build.filter((x) => g.fields[x.field].buildings < prof.buildCap && p.cash - x.cost >= buildReserve(g, level, x.field, reserve));
  if (level === 'easy' && rng() < 0.6) return null;
  if (!options.length) return null;
  // best rent gain per cost; prefer reaching 3 shops (the steep step)
  const gain = (i: number) => {
    const def = fieldDef(g, i);
    const n = g.fields[i].buildings;
    return (def.rent![n + 1] - (n === 0 ? def.rent![0] * 2 : def.rent![n])) / def.buildCost!;
  };
  options = options.sort((a, b) => gain(b.field) - gain(a.field) || a.field - b.field);
  return { type: 'build', playerId: pid, field: options[0].field };
}

/** Hard bots mortgage fields outside their districts to put shops on a bare complete district. */
function fundBuilding(g: PublicGame, pid: string, L: LegalInfo): Action | null {
  const p = playerById(g, pid)!;
  const b = boardOf(g);
  const target = b.districts.find(
    (d) => ownsDistrict(g, d.id, pid) && d.fields.every((i) => !g.fields[i].mortgaged) && d.fields.some((i) => g.fields[i].buildings < 3),
  );
  if (!target) return null;
  const cost = b.fields[target.fields[0]].buildCost!;
  if (p.cash >= cost + 80) return null;
  const loose = L.mortgage
    .filter((m) => {
      const def = fieldDef(g, m.field);
      return !(def.district && ownsDistrict(g, def.district, pid));
    })
    .sort((a, b2) => a.amount - b2.amount);
  if (!loose.length) return null;
  const total = loose.reduce((s, m) => s + m.amount, 0);
  if (p.cash + total < cost + 80) return null;
  return { type: 'mortgage', playerId: pid, field: loose[0].field };
}

/** A trade that completes one of our districts and looks fair to the other side. */
export function findTrade(g: PublicGame, pid: string, level: BotLevel): TradeOffer | null {
  const prof = PROFILES[level];
  const me = playerById(g, pid)!;
  const b = boardOf(g);
  const reserve = reserveFor(g, pid, level);
  let best: { offer: TradeOffer; v: number } | null = null;
  for (const d of b.districts) {
    const mine = d.fields.filter((i) => g.fields[i].owner === pid);
    if (!mine.length || mine.length === d.fields.length) continue;
    const missing = d.fields.filter((i) => g.fields[i].owner !== pid);
    const owners = new Set(missing.map((i) => g.fields[i].owner));
    if (owners.size !== 1 || owners.has(null)) continue;
    const other = [...owners][0]!;
    const them = playerById(g, other)!;
    if (them.bankrupt) continue;
    const themProf = PROFILES[levelOf(g, other)];
    // sweeteners: a field of ours that completes one of their districts, or loose fields
    const ours = g.fields
      .map((f, i) => i)
      .filter((i) => g.fields[i].owner === pid && !d.fields.includes(i));
    const candidates: number[][] = [[]];
    for (const i of ours) {
      const def = fieldDef(g, i);
      if (def.kind === 'property' && def.district) {
        const rest = districtFields(g, def.district).filter((k) => k !== i);
        if (rest.every((k) => g.fields[k].owner === other)) candidates.push([i]);
        else if (!rest.some((k) => g.fields[k].owner === pid)) candidates.push([i]);
      } else candidates.push([i]);
    }
    const missingPrice = missing.reduce((s, i) => s + priceOf(g, i), 0);
    const cashSteps = [0, 0.5, 1, 1.5, 2, 2.5, 3].map((m) => Math.round((missingPrice * m) / 10) * 10);
    for (const give of candidates.slice(0, 8)) {
      for (const cash of cashSteps) {
        if (cash > Math.max(0, me.cash - reserve * 0.5)) break;
        const offer: TradeOffer = { from: pid, to: other, give: { fields: give, cash, passes: 0 }, take: { fields: missing, cash: 0, passes: 0 } };
        if (validateTrade(g, offer)) break;
        const theirV = tradeValue(g, offer, other, themProf);
        if (theirV <= themProf.margin + 10) continue;
        const myV = tradeValue(g, offer, pid, prof);
        if (myV > prof.margin && (!best || myV > best.v)) best = { offer, v: myV };
        break; // the smallest acceptable cash for this sweetener
      }
    }
  }
  return best?.offer ?? null;
}
