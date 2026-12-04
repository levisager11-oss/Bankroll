// Position valuation used by the bots (buying, bidding, trading).
import { boardOf, fieldDef, mortgageValue, playerById, rentFor } from '../engine/rules';
import type { BotLevel, PublicGame, TradeOffer } from '../engine/types';

export interface Profile {
  /** Extra value of a complete district, as a share of its prices. */
  monoBonus: number;
  /** How much the other side's gain counts against a trade (before table-size scaling). */
  envy: number;
  /** Minimum net gain to accept a trade. */
  margin: number;
  /** Max shops/tower a bot builds per field. */
  buildCap: number;
  /** Bid up to this share of the field's worth. */
  bidFactor: number;
  /** Chance to propose a trade when one is found. */
  proposeChance: number;
}

export const PROFILES: Record<BotLevel, Profile> = {
  easy: { monoBonus: 0.5, envy: 0.15, margin: -40, buildCap: 2, bidFactor: 0.85, proposeChance: 0 },
  normal: { monoBonus: 1.1, envy: 0.7, margin: 15, buildCap: 5, bidFactor: 0.95, proposeChance: 0.5 },
  hard: { monoBonus: 1.6, envy: 0.8, margin: 20, buildCap: 5, bidFactor: 1.05, proposeChance: 0.9 },
};

export function levelOf(g: PublicGame, pid: string): BotLevel {
  return playerById(g, pid)?.bot ?? 'normal';
}

/** Value of everything `pid` holds, from the point of view of a profile. */
export function positionScore(g: PublicGame, pid: string, prof: Profile): number {
  const b = boardOf(g);
  const p = playerById(g, pid);
  if (!p) return 0;
  let s = p.cash + p.passes.length * 30;
  for (const d of b.districts) {
    const mine = d.fields.filter((i) => g.fields[i].owner === pid);
    if (!mine.length) continue;
    let base = 0;
    let prices = 0;
    for (const i of mine) {
      const def = b.fields[i];
      const fs = g.fields[i];
      base += (fs.mortgaged ? mortgageValue(def) : def.price!) + fs.buildings * def.buildCost!;
      prices += def.price!;
    }
    if (mine.length === d.fields.length) s += base + prof.monoBonus * prices;
    else {
      // still completable if the rest is free
      const rest = d.fields.filter((i) => g.fields[i].owner !== pid);
      const open = rest.every((i) => !g.fields[i].owner);
      s += base * (1 + (open ? 0.25 : 0.1) * (mine.length / d.fields.length));
    }
  }
  for (const kind of ['transit', 'utility'] as const) {
    const mine = b.fields.filter((f) => f.kind === kind && g.fields[f.index].owner === pid);
    const bonus = kind === 'transit' ? 0.25 * (mine.length - 1) : mine.length > 1 ? 0.2 : 0;
    for (const f of mine) s += (g.fields[f.index].mortgaged ? mortgageValue(f) : f.price!) * (1 + bonus);
  }
  return s;
}

/** A copy of the public game with ownership/cash changed as by the trade. */
export function afterTrade(g: PublicGame, o: TradeOffer): PublicGame {
  const fields = g.fields.map((f) => ({ ...f }));
  for (const i of o.give.fields) fields[i].owner = o.to;
  for (const i of o.take.fields) fields[i].owner = o.from;
  const players = g.players.map((p) => {
    if (p.id === o.from) return { ...p, cash: p.cash - o.give.cash + o.take.cash, passes: p.passes.slice(0, p.passes.length - o.give.passes).concat(Array(o.take.passes).fill('news')) };
    if (p.id === o.to) return { ...p, cash: p.cash + o.give.cash - o.take.cash, passes: p.passes.slice(0, p.passes.length - o.take.passes).concat(Array(o.give.passes).fill('news')) };
    return p;
  });
  return { ...g, fields, players };
}

/** A copy where `pid` owns field i (and paid nothing). */
export function withOwner(g: PublicGame, i: number, pid: string): PublicGame {
  const fields = g.fields.map((f, k) => (k === i ? { ...f, owner: pid } : f));
  return { ...g, fields };
}

/** How much owning field i is worth to pid (marginal score). */
export function fieldWorth(g: PublicGame, pid: string, i: number, prof: Profile): number {
  return positionScore(withOwner(g, i, pid), pid, prof) - positionScore(g, pid, prof);
}

/** Envy weight shrinks with the number of opponents (helping one of many rivals is less bad). */
export function envyWeight(g: PublicGame, prof: Profile): number {
  const opponents = Math.max(1, g.players.filter((p) => !p.bankrupt).length - 1);
  return (prof.envy * 2) / (opponents + 1);
}

/** Net value of a trade for `me` (positive = good for me). */
export function tradeValue(g: PublicGame, o: TradeOffer, me: string, prof: Profile): number {
  const other = me === o.from ? o.to : o.from;
  const h = afterTrade(g, o);
  const mine = positionScore(h, me, prof) - positionScore(g, me, prof);
  const theirs = positionScore(h, other, prof) - positionScore(g, other, prof);
  return mine - envyWeight(g, prof) * theirs;
}

/** Highest rent an opponent's field could charge `pid` now (dice 7). */
export function threat(g: PublicGame, pid: string): number {
  let max = 0;
  g.fields.forEach((f, i) => {
    if (f.owner && f.owner !== pid) max = Math.max(max, rentFor(g, i, 7));
  });
  return max;
}

/** Cash a bot wants to keep. */
export function reserveFor(g: PublicGame, pid: string, level: BotLevel): number {
  const t = threat(g, pid);
  if (level === 'easy') return 0;
  if (level === 'normal') return Math.min(350, 80 + 0.35 * t);
  return Math.min(450, 50 + 0.45 * t);
}

/** Share of ownable fields that are still free. */
export function freeShare(g: PublicGame): number {
  const b = boardOf(g);
  const own = b.fields.filter((f) => f.price);
  return own.filter((f) => !g.fields[f.index].owner).length / own.length;
}

export function priceOf(g: PublicGame, i: number): number {
  return fieldDef(g, i).price ?? 0;
}
