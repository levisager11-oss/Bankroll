// The Bankroll rules engine: createGame + applyAction. Pure and deterministic.
// applyAction never mutates its input; it works on a clone.
import { autoAction } from './auto';
import { getBoard } from './boards';
import { deckCards, getCard, passCardOf } from './cards';
import { canProposeNow, manageRight } from './legal';
import { rngStep } from './rng';
import {
  AUCTION_MIN_BID,
  AUCTION_MIN_RAISE,
  MAX_DOUBLES,
  MAX_IMPOUND_TRIES,
  alivePlayers,
  boardOf,
  canBuildOn,
  canLift,
  canMortgage,
  canSellOn,
  currentPlayer,
  fieldDef,
  isOwnable,
  liftCost,
  mortgageValue,
  ownedFields,
  pendingOf,
  playerById,
  rentFor,
  seasonOf,
  seasonUntil,
  sellRefund,
  snowedIn,
  standings,
  validateTrade,
  WHEEL,
} from './rules';
import type {
  Action,
  ApplyResult,
  CardTarget,
  ChargeReason,
  DeckId,
  GameConfig,
  GameEvent,
  GameState,
  PlayerSetup,
  PlayerState,
  PlayerStats,
  Step,
  TradeOffer,
} from './types';
import { BOARD_IDS, COLORS, PIECES, QUICK_ROUNDS } from './types';

export const DEFAULT_CONFIG: GameConfig = {
  board: 'big',
  endMode: 'lastStanding',
  rounds: 20,
  startMoney: 'normal',
  auctions: true,
  jackpot: false,
  turnTimer: 0,
  speed: 'normal',
  quick: false,
};

/** Fill in defaults and clamp a (partial, untrusted) config. */
export function normalizeConfig(c: Partial<GameConfig> = {}): GameConfig {
  const x = { ...DEFAULT_CONFIG, ...c };
  const quick = x.quick === true;
  return {
    board: BOARD_IDS.includes(x.board) ? x.board : 'big',
    endMode: quick || x.endMode === 'rounds' ? 'rounds' : 'lastStanding',
    rounds: quick ? QUICK_ROUNDS : Math.max(1, Math.min(200, Math.floor(Number(x.rounds) || 20))),
    startMoney: quick ? 'high' : x.startMoney === 'low' || x.startMoney === 'high' ? x.startMoney : 'normal',
    auctions: !!x.auctions,
    jackpot: !!x.jackpot,
    turnTimer: Math.max(0, Math.min(600, Math.floor(Number(x.turnTimer) || 0))),
    speed: x.speed === 'slow' || x.speed === 'fast' ? x.speed : 'normal',
    quick,
  };
}

function emptyStats(): PlayerStats {
  return {
    rentCollected: 0,
    rentPaid: 0,
    biggestRent: 0,
    fieldsBought: 0,
    auctionsWon: 0,
    tradesMade: 0,
    buildingsBuilt: 0,
    timesImpounded: 0,
    doublesRolled: 0,
    jackpotsWon: 0,
    jackpotTotal: 0,
    laps: 0,
    salaryCollected: 0,
    cardsDrawn: 0,
    taxesPaid: 0,
  };
}

function rand(g: GameState): number {
  const [s, f] = rngStep(g.rng);
  g.rng = s;
  return f;
}

function shuffle<T>(g: GameState, list: T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand(g) * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Later seats start with a little more cash to make up for moving later
 * (3 % of the start money per seat; none in two-player games). Tuned by simulation.
 */
export function seatBonus(startMoney: number, players: number, seat: number): number {
  if (players < 3) return 0;
  return seat * Math.round((startMoney * 0.03) / 10) * 10;
}

/** Start a game. Seats play in the given order. Throws on invalid setup. */
export function createGame(config: Partial<GameConfig>, players: PlayerSetup[], seed: number): GameState {
  const cfg = normalizeConfig(config);
  if (players.length < 2 || players.length > 8) throw new Error('2 to 8 players');
  if (new Set(players.map((p) => p.id)).size !== players.length) throw new Error('duplicate player id');
  const board = getBoard(cfg.board);
  const money = board.startMoney[cfg.startMoney];
  const g: GameState = {
    v: 1,
    config: cfg,
    players: players.map((s, i) => ({
      id: s.id,
      name: s.name,
      piece: PIECES.includes(s.piece) ? s.piece : PIECES[i % PIECES.length],
      color: COLORS.includes(s.color) ? s.color : COLORS[i % COLORS.length],
      bot: s.bot,
      cash: money + seatBonus(money, players.length, i),
      position: 0,
      impounded: false,
      impoundTries: 0,
      passes: [],
      bankrupt: false,
      bankruptAt: null,
      stats: emptyStats(),
    })),
    fields: board.fields.map(() => ({ owner: null, buildings: 0, mortgaged: false })),
    phase: { kind: 'roll' },
    queue: [],
    turn: { current: 0, doubles: 0, again: false, dice: null, proposals: {} },
    round: 1,
    turns: 1,
    seq: 0,
    jackpot: 0,
    bank: { paid: 0, received: 0 },
    winner: null,
    endReason: null,
    market: null,
    decks: { news: [], luck: [] },
    rng: seed >>> 0,
  };
  g.decks.news = shuffle(g, deckCards('news', cfg.board));
  g.decks.luck = shuffle(g, deckCards('luck', cfg.board));
  return g;
}

/** Events that describe the opening of a fresh game (for the first update). */
export function openingEvents(g: GameState): GameEvent[] {
  const ev: GameEvent[] = [
    { t: 'gameStarted', players: g.players.map((p) => p.id), board: g.config.board },
    { t: 'roundStarted', round: g.round },
  ];
  if (boardOf(g).rule === 'seasons') ev.push({ t: 'season', season: seasonOf(g.round), until: seasonUntil(g.round) });
  ev.push({ t: 'turnStarted', playerId: currentPlayer(g).id, round: g.round });
  return ev;
}

/** What changes with a new round on the theme boards: seasons turn, snow melts, the market calms. */
function newRoundRules(g: GameState, ev: GameEvent[]): void {
  const b = boardOf(g);
  if (b.rule === 'seasons' && seasonOf(g.round) !== seasonOf(g.round - 1)) ev.push({ t: 'season', season: seasonOf(g.round), until: seasonUntil(g.round) });
  const melted = new Set<string>();
  g.fields.forEach((fs, i) => {
    if (typeof fs.snow === 'number' && fs.snow < g.round) {
      delete fs.snow;
      melted.add(b.fields[i].district ?? '');
    }
  });
  for (const d of melted) ev.push({ t: 'snowCleared', district: d });
  if (g.market && g.market.until < g.round) {
    g.market = null;
    ev.push({ t: 'market', mood: 'calm', until: g.round });
  }
}

/** Snow in a district for the rest of this round and the next. */
function snowIn(g: GameState, district: string, by: string | null, ev: GameEvent[]): void {
  const until = g.round + 1;
  for (const i of boardOf(g).districts.find((d) => d.id === district)?.fields ?? []) g.fields[i].snow = Math.max(g.fields[i].snow ?? 0, until);
  ev.push({ t: 'snowstorm', district, until, playerId: by });
}

function setMarket(g: GameState, mood: 'boom' | 'bust', ev: GameEvent[]): void {
  g.market = { mood, until: g.round + 1 };
  ev.push({ t: 'market', mood, until: g.market.until });
}

/** A special square: the Lucky Wheel, the Weather Station or the Stock Exchange. */
function special(g: GameState, p: PlayerState, i: number, ev: GameEvent[]): void {
  const b = boardOf(g);
  switch (fieldDef(g, i).special) {
    case 'wheel': {
      const amount = WHEEL[Math.floor(rand(g) * WHEEL.length)];
      ev.push({ t: 'wheel', playerId: p.id, amount });
      if (amount > 0) bankPay(g, p, amount);
      else g.queue.unshift(charge(p.id, null, -amount, 'card', g.config.jackpot));
      return;
    }
    case 'storm': {
      // a district with streets that someone owns (else any), not snowed in already
      const free = b.districts.filter((d) => !d.fields.some((f) => snowedIn(g, f)));
      const owned = free.filter((d) => d.fields.some((f) => g.fields[f].owner));
      const list = owned.length ? owned : free;
      if (list.length) snowIn(g, list[Math.floor(rand(g) * list.length)].id, p.id, ev);
      return;
    }
    case 'exchange':
      setMarket(g, rand(g) < 0.5 ? 'boom' : 'bust', ev);
      return;
  }
}

// ---------- money ----------

function bankPay(g: GameState, p: PlayerState, amount: number): void {
  p.cash += amount;
  g.bank.paid += amount;
}

function bankTake(g: GameState, p: PlayerState, amount: number, toPot: boolean): void {
  p.cash -= amount;
  if (toPot) g.jackpot += amount;
  else g.bank.received += amount;
}

/** Make a payment that the payer can afford. */
function pay(g: GameState, ev: GameEvent[], from: PlayerState, to: string | null, amount: number, reason: ChargeReason, toPot: boolean, field?: number): void {
  const target = to ? playerById(g, to) : undefined;
  if (target && !target.bankrupt) {
    from.cash -= amount;
    target.cash += amount;
    if (reason === 'rent' && field !== undefined) {
      from.stats.rentPaid += amount;
      target.stats.rentCollected += amount;
      target.stats.biggestRent = Math.max(target.stats.biggestRent, amount);
      ev.push({ t: 'rentPaid', from: from.id, to: target.id, field, amount });
    } else {
      ev.push({ t: 'paidPlayer', from: from.id, to: target.id, amount, reason });
    }
  } else {
    bankTake(g, from, amount, toPot);
    if (reason === 'tax') from.stats.taxesPaid += amount;
    ev.push({ t: 'feePaid', playerId: from.id, amount, toPot, reason, ...(field !== undefined ? { field } : {}) });
  }
}

// ---------- flow ----------

/** Placeholder phase while the queue is being worked off (run() settles it). */
function running(g: GameState): void {
  g.phase = { kind: 'endTurn' };
}

/** Work off the queue until a decision is needed, then settle the turn. */
function run(g: GameState, ev: GameEvent[]): void {
  while (g.queue.length) {
    if (g.phase.kind === 'gameOver') break;
    const step = g.queue.shift()!;
    if (execStep(g, step, ev)) return;
  }
  if (g.phase.kind === 'gameOver') {
    g.queue = [];
    return;
  }
  const cur = currentPlayer(g);
  if (cur.bankrupt) nextTurn(g, ev);
  else g.phase = g.turn.again && !cur.impounded ? { kind: 'roll' } : { kind: 'endTurn' };
}

/** Execute one step; true if it opened a decision. */
function execStep(g: GameState, s: Step, ev: GameEvent[]): boolean {
  const b = boardOf(g);
  const cur = currentPlayer(g);
  switch (s.t) {
    case 'move': {
      if (cur.bankrupt) return false;
      const from = cur.position;
      const path: number[] = [];
      let i = from;
      while (i !== s.to) {
        i = s.back ? (i - 1 + b.size) % b.size : (i + 1) % b.size;
        path.push(i);
      }
      const passedStart = !s.back && path.includes(0);
      cur.position = s.to;
      ev.push({ t: 'moved', playerId: cur.id, from, to: s.to, path, passedStart, backwards: !!s.back });
      if (passedStart) {
        cur.stats.laps++;
        if (s.salary) {
          bankPay(g, cur, b.salary);
          cur.stats.salaryCollected += b.salary;
          ev.push({ t: 'salary', playerId: cur.id, amount: b.salary });
        }
      }
      g.queue.unshift({ t: 'land' });
      return false;
    }
    case 'land':
      return cur.bankrupt ? false : land(g, cur, ev);
    case 'charge': {
      const from = playerById(g, s.from);
      if (!from || from.bankrupt || s.amount <= 0) return false;
      let to = s.to;
      if (to && playerById(g, to)?.bankrupt) to = null;
      const toPot = s.toPot && !to;
      if (from.cash >= s.amount) {
        pay(g, ev, from, to, s.amount, s.reason, toPot, s.field);
        return false;
      }
      g.phase = { kind: 'debt', debtor: from.id, creditor: to, amount: s.amount, reason: s.reason, toPot, field: s.field ?? null };
      ev.push({ t: 'debt', playerId: from.id, creditor: to, amount: s.amount });
      return true;
    }
    case 'auction': {
      if (g.fields[s.field].owner) return false;
      const bidders = alivePlayers(g).map((p) => p.id);
      if (bidders.length < 2) return false;
      g.phase = { kind: 'auction', field: s.field, high: 0, leader: null, bidders };
      ev.push({ t: 'auctionStarted', field: s.field, bidders });
      return true;
    }
  }
}

function charge(from: string, to: string | null, amount: number, reason: ChargeReason, toPot: boolean, field?: number): Step {
  const s: Step = { t: 'charge', from, to, amount, reason, toPot };
  if (field !== undefined) s.field = field;
  return s;
}

/** Resolve the field the current player stands on; true if a decision opened. */
function land(g: GameState, p: PlayerState, ev: GameEvent[]): boolean {
  const i = p.position;
  const def = fieldDef(g, i);
  const potRule = g.config.jackpot;
  ev.push({ t: 'landed', playerId: p.id, field: i });
  if (isOwnable(def)) {
    const fs = g.fields[i];
    if (!fs.owner) {
      g.phase = { kind: 'buy', field: i };
      return true;
    }
    if (fs.owner !== p.id) {
      const dice = g.turn.dice ? g.turn.dice[0] + g.turn.dice[1] : 7;
      const rent = rentFor(g, i, dice);
      if (rent > 0) g.queue.unshift(charge(p.id, fs.owner, rent, 'rent', false, i));
    }
    return false;
  }
  switch (def.kind) {
    case 'card':
      drawCard(g, p, def.deck!, ev);
      return false;
    case 'tax':
      g.queue.unshift(charge(p.id, null, def.tax!, 'tax', potRule, i));
      return false;
    case 'towaway':
      impound(g, p, 'towaway', ev);
      return false;
    case 'special':
      special(g, p, i, ev);
      return false;
    case 'park':
      if (potRule && g.jackpot > 0) {
        const amount = g.jackpot;
        p.cash += amount;
        g.jackpot = 0;
        p.stats.jackpotsWon++;
        p.stats.jackpotTotal += amount;
        ev.push({ t: 'jackpotWon', playerId: p.id, amount });
      }
      return false;
    default:
      return false;
  }
}

function impound(g: GameState, p: PlayerState, reason: 'towaway' | 'doubles' | 'card', ev: GameEvent[]): void {
  p.position = boardOf(g).impoundIndex;
  p.impounded = true;
  p.impoundTries = 0;
  p.stats.timesImpounded++;
  g.turn.again = false;
  g.queue = g.queue.filter((s) => s.t !== 'move' && s.t !== 'land');
  ev.push({ t: 'impounded', playerId: p.id, reason });
}

function cardTarget(g: GameState, from: number, target: CardTarget): number {
  const b = boardOf(g);
  const props = b.fields.filter((f) => f.kind === 'property');
  const nextOf = (kind: string) => {
    for (let k = 1; k <= b.size; k++) {
      const i = (from + k) % b.size;
      if (b.fields[i].kind === kind) return i;
    }
    return from;
  };
  switch (target) {
    case 'start':
      return 0;
    case 'park':
      return b.parkIndex;
    case 'priciest':
      return props.reduce((a, f) => (f.price! >= a.price! ? f : a)).index;
    case 'cheapest':
      return props.reduce((a, f) => (f.price! < a.price! ? f : a)).index;
    case 'nearestTransit':
      return nextOf('transit');
    case 'nearestUtility':
      return nextOf('utility');
  }
}

function drawCard(g: GameState, p: PlayerState, deck: DeckId, ev: GameEvent[]): void {
  const id = g.decks[deck].shift();
  if (!id) return; // every card of the deck is held as a pass (cannot happen with one pass per deck)
  const card = getCard(id);
  if (card.effect.k !== 'pass') g.decks[deck].push(id);
  p.stats.cardsDrawn++;
  ev.push({ t: 'cardDrawn', playerId: p.id, deck, card: id });
  const e = card.effect;
  const b = boardOf(g);
  const pot = g.config.jackpot;
  const others = alivePlayers(g).filter((x) => x.id !== p.id);
  switch (e.k) {
    case 'gain':
      bankPay(g, p, e.amount);
      ev.push({ t: 'cardCash', playerId: p.id, amount: e.amount });
      break;
    case 'pay':
      g.queue.unshift(charge(p.id, null, e.amount, 'card', pot));
      break;
    case 'moveTo':
      g.queue.unshift({ t: 'move', to: cardTarget(g, p.position, e.target), salary: true });
      break;
    case 'forward':
      g.queue.unshift({ t: 'move', to: (p.position + e.steps) % b.size, salary: true });
      break;
    case 'back':
      g.queue.unshift({ t: 'move', to: (p.position - e.steps + b.size) % b.size, salary: false, back: true });
      break;
    case 'repairs': {
      let amount = 0;
      for (const i of ownedFields(g, p.id)) {
        const n = g.fields[i].buildings;
        amount += n === 5 ? e.perTower : n * e.perShop;
      }
      if (amount > 0) g.queue.unshift(charge(p.id, null, amount, 'repairs', pot));
      break;
    }
    case 'collectEach':
      g.queue.unshift(...others.map((o) => charge(o.id, p.id, e.amount, 'card', false)));
      break;
    case 'payEach':
      g.queue.unshift(...others.map((o) => charge(p.id, o.id, e.amount, 'card', false)));
      break;
    case 'pass':
      p.passes.push(deck);
      ev.push({ t: 'passGained', playerId: p.id, deck });
      break;
    case 'impound':
      impound(g, p, 'card', ev);
      break;
    case 'snowstorm': {
      // the next district ahead of the player
      for (let k = 1; k <= b.size; k++) {
        const f = b.fields[(p.position + k) % b.size];
        if (f.kind === 'property' && f.district) {
          snowIn(g, f.district, p.id, ev);
          break;
        }
      }
      break;
    }
    case 'plow': {
      let any = false;
      for (const fs of g.fields) {
        if (fs.snow !== undefined) {
          delete fs.snow;
          any = true;
        }
      }
      if (any) ev.push({ t: 'snowCleared', district: null });
      bankPay(g, p, e.amount);
      ev.push({ t: 'cardCash', playerId: p.id, amount: e.amount });
      break;
    }
    case 'market':
      setMarket(g, e.mood, ev);
      break;
  }
}

function endGame(g: GameState, reason: 'lastStanding' | 'rounds' | 'cap', ev: GameEvent[]): void {
  const st = standings(g);
  g.phase = { kind: 'gameOver' };
  g.queue = [];
  g.endReason = reason;
  g.winner = st[0]?.playerId ?? null;
  ev.push({ t: 'gameOver', reason, winner: g.winner, standings: st });
}

function nextTurn(g: GameState, ev: GameEvent[]): void {
  const n = g.players.length;
  const prev = g.turn.current;
  ev.push({ t: 'turnEnded', playerId: g.players[prev].id });
  let next = prev;
  let wrapped = false;
  for (let k = 0; k < n; k++) {
    next = (next + 1) % n;
    if (next <= prev) wrapped = true;
    if (!g.players[next].bankrupt) break;
  }
  if (wrapped) {
    g.round++;
    const cap = g.config.endMode === 'rounds' ? g.config.rounds : boardOf(g).maxRounds;
    if (g.round > cap) {
      g.round = cap;
      endGame(g, g.config.endMode === 'rounds' ? 'rounds' : 'cap', ev);
      return;
    }
    ev.push({ t: 'roundStarted', round: g.round });
    newRoundRules(g, ev);
  }
  g.turn = { current: next, doubles: 0, again: false, dice: null, proposals: {} };
  g.turns++;
  g.phase = { kind: 'roll' };
  ev.push({ t: 'turnStarted', playerId: g.players[next].id, round: g.round });
}

function goBankrupt(g: GameState, p: PlayerState, creditorId: string | null, ev: GameEvent[]): void {
  const creditor = creditorId ? playerById(g, creditorId) : undefined;
  const toPlayer = creditor && !creditor.bankrupt ? creditor : undefined;
  const fields = ownedFields(g, p.id);
  // buildings go back to the bank at half price
  for (const i of fields) {
    const fs = g.fields[i];
    if (fs.buildings > 0) {
      bankPay(g, p, fs.buildings * sellRefund(fieldDef(g, i)));
      fs.buildings = 0;
    }
  }
  if (toPlayer) {
    toPlayer.cash += p.cash;
    for (const i of fields) g.fields[i].owner = toPlayer.id;
    toPlayer.passes.push(...p.passes);
  } else {
    g.bank.received += p.cash;
    for (const i of fields) {
      g.fields[i] = { owner: null, buildings: 0, mortgaged: false };
      ev.push({ t: 'fieldFreed', field: i });
    }
    for (const d of p.passes) g.decks[d].push(passCardOf(d));
  }
  p.cash = 0;
  p.passes = [];
  p.bankrupt = true;
  p.bankruptAt = g.turns;
  p.impounded = false;
  ev.push({ t: 'bankrupt', playerId: p.id, creditor: toPlayer ? toPlayer.id : null });
  if (alivePlayers(g).length <= 1) {
    endGame(g, 'lastStanding', ev);
    return;
  }
  if (!toPlayer && g.config.auctions) {
    g.queue.unshift(...fields.map((field) => ({ t: 'auction' as const, field })));
  }
}

function finishAuction(g: GameState, ev: GameEvent[]): void {
  const ph = g.phase;
  if (ph.kind !== 'auction') return;
  const winner = ph.leader ? playerById(g, ph.leader) : undefined;
  if (winner && winner.cash >= ph.high) {
    bankTake(g, winner, ph.high, false);
    g.fields[ph.field].owner = winner.id;
    winner.stats.auctionsWon++;
    winner.stats.fieldsBought++;
    ev.push({ t: 'auctionWon', playerId: winner.id, field: ph.field, amount: ph.high });
  } else {
    ev.push({ t: 'auctionUnsold', field: ph.field });
  }
  running(g);
  run(g, ev);
}

function moveBy(g: GameState, p: PlayerState, steps: number): void {
  g.queue.push({ t: 'move', to: (p.position + steps) % boardOf(g).size, salary: true });
}

function doRoll(g: GameState, p: PlayerState, ev: GameEvent[]): void {
  const d1 = 1 + Math.floor(rand(g) * 6);
  const d2 = 1 + Math.floor(rand(g) * 6);
  const doubles = d1 === d2;
  g.turn.dice = [d1, d2];
  ev.push({ t: 'diceRolled', playerId: p.id, dice: [d1, d2], doubles });
  if (doubles) p.stats.doublesRolled++;
  running(g);
  if (p.impounded) {
    g.turn.again = false;
    if (doubles) {
      p.impounded = false;
      p.impoundTries = 0;
      ev.push({ t: 'released', playerId: p.id, how: 'doubles' });
      moveBy(g, p, d1 + d2);
    } else {
      p.impoundTries++;
      if (p.impoundTries >= MAX_IMPOUND_TRIES) {
        p.impounded = false;
        p.impoundTries = 0;
        ev.push({ t: 'released', playerId: p.id, how: 'forced' });
        g.queue.push(charge(p.id, null, boardOf(g).impoundFine, 'fine', g.config.jackpot));
        moveBy(g, p, d1 + d2);
      } else {
        ev.push({ t: 'stayImpounded', playerId: p.id, tries: p.impoundTries });
      }
    }
  } else if (doubles && g.turn.doubles + 1 >= MAX_DOUBLES) {
    g.turn.doubles++;
    impound(g, p, 'doubles', ev);
  } else {
    if (doubles) g.turn.doubles++;
    g.turn.again = doubles;
    moveBy(g, p, d1 + d2);
  }
  run(g, ev);
}

function transferTrade(g: GameState, o: TradeOffer): void {
  const from = playerById(g, o.from)!;
  const to = playerById(g, o.to)!;
  from.cash += o.take.cash - o.give.cash;
  to.cash += o.give.cash - o.take.cash;
  for (const i of o.give.fields) g.fields[i].owner = to.id;
  for (const i of o.take.fields) g.fields[i].owner = from.id;
  const given = from.passes.splice(from.passes.length - o.give.passes, o.give.passes);
  const taken = to.passes.splice(to.passes.length - o.take.passes, o.take.passes);
  to.passes.push(...given);
  from.passes.push(...taken);
  from.stats.tradesMade++;
  to.stats.tradesMade++;
}

function cleanSide(s: unknown): { fields: number[]; cash: number; passes: number } {
  const x = (s ?? {}) as Record<string, unknown>;
  return {
    fields: Array.isArray(x.fields) ? x.fields.map(Number) : [],
    cash: Number(x.cash ?? 0),
    passes: Number(x.passes ?? 0),
  };
}

// ---------- actions ----------

/** Apply one action. Returns the new state and events, or an error (state untouched). */
export function applyAction(state: GameState, action: Action): ApplyResult {
  if (state.phase.kind === 'gameOver') return { error: 'game over' };
  if (!action || typeof action !== 'object') return { error: 'bad action' };
  const g = structuredClone(state);
  const ev: GameEvent[] = [];
  let err: string | null;
  try {
    err = dispatch(g, action, ev);
  } catch (e) {
    err = `rejected: ${e instanceof Error ? e.message : String(e)}`;
  }
  if (err) return { error: err };
  g.seq++;
  return { state: g, events: ev };
}

function dispatch(g: GameState, a: Action, ev: GameEvent[]): string | null {
  const ph = g.phase;
  const b = boardOf(g);
  const cur = currentPlayer(g);
  if (a.type === 'timeout') {
    if (ph.kind === 'auction' && (a.kind === 'auction' || a.kind === 'turn')) {
      finishAuction(g, ev);
      return null;
    }
    if (ph.kind === 'trade' && (a.kind === 'trade' || a.kind === 'turn')) {
      g.phase = ph.resume;
      ev.push({ t: 'tradeDeclined', offer: ph.offer, timeout: true });
      return null;
    }
    if (a.kind === 'turn') return autoPlay(g, ev);
    return 'nothing to time out';
  }
  const p = playerById(g, (a as { playerId: string }).playerId);
  if (!p || p.bankrupt) return 'unknown player';
  const isCur = p.id === cur.id;
  if ('field' in a && !(Number.isInteger(a.field) && a.field >= 0 && a.field < b.size)) return 'bad field';

  switch (a.type) {
    case 'roll':
      if (ph.kind !== 'roll' || !isCur) return 'not your roll';
      doRoll(g, p, ev);
      return null;
    case 'payFine':
      if (ph.kind !== 'roll' || !isCur || !p.impounded) return 'not impounded';
      if (p.cash < b.impoundFine) return 'not enough cash';
      pay(g, ev, p, null, b.impoundFine, 'fine', g.config.jackpot);
      p.impounded = false;
      p.impoundTries = 0;
      ev.push({ t: 'released', playerId: p.id, how: 'fine' });
      return null;
    case 'usePass': {
      if (ph.kind !== 'roll' || !isCur || !p.impounded || !p.passes.length) return 'no pass';
      const deck = p.passes.pop()!;
      g.decks[deck].push(passCardOf(deck));
      p.impounded = false;
      p.impoundTries = 0;
      ev.push({ t: 'released', playerId: p.id, how: 'pass' });
      return null;
    }
    case 'buy': {
      if (ph.kind !== 'buy' || !isCur) return 'nothing to buy';
      const price = fieldDef(g, ph.field).price!;
      if (p.cash < price) return 'not enough cash';
      bankTake(g, p, price, false);
      g.fields[ph.field].owner = p.id;
      p.stats.fieldsBought++;
      ev.push({ t: 'bought', playerId: p.id, field: ph.field, price });
      running(g);
      run(g, ev);
      return null;
    }
    case 'decline':
      if (ph.kind !== 'buy' || !isCur) return 'nothing to decline';
      ev.push({ t: 'declined', playerId: p.id, field: ph.field });
      running(g);
      if (g.config.auctions) g.queue.unshift({ t: 'auction', field: ph.field });
      run(g, ev);
      return null;
    case 'bid': {
      if (ph.kind !== 'auction' || !ph.bidders.includes(p.id) || ph.leader === p.id) return 'cannot bid';
      const min = ph.leader ? ph.high + AUCTION_MIN_RAISE : AUCTION_MIN_BID;
      const amount = Number(a.amount);
      if (!Number.isInteger(amount) || amount < min) return 'bid too low';
      if (amount > p.cash) return 'not enough cash';
      ph.high = amount;
      ph.leader = p.id;
      ev.push({ t: 'bid', playerId: p.id, field: ph.field, amount });
      if (ph.bidders.every((x) => x === p.id)) finishAuction(g, ev);
      return null;
    }
    case 'passAuction':
      if (ph.kind !== 'auction' || !ph.bidders.includes(p.id) || ph.leader === p.id) return 'cannot pass';
      ph.bidders = ph.bidders.filter((x) => x !== p.id);
      ev.push({ t: 'auctionPassed', playerId: p.id, field: ph.field });
      if (ph.bidders.every((x) => x === ph.leader)) finishAuction(g, ev);
      return null;
    case 'build': {
      if (manageRight(g, p.id) !== 'full') return 'cannot build now';
      if (!canBuildOn(g, p.id, a.field)) return 'cannot build here';
      const def = fieldDef(g, a.field);
      if (p.cash < def.buildCost!) return 'not enough cash';
      bankTake(g, p, def.buildCost!, false);
      const fs = g.fields[a.field];
      fs.buildings++;
      p.stats.buildingsBuilt++;
      ev.push({ t: 'built', playerId: p.id, field: a.field, buildings: fs.buildings, cost: def.buildCost! });
      return null;
    }
    case 'sell': {
      if (!manageRight(g, p.id)) return 'cannot sell now';
      if (!canSellOn(g, p.id, a.field)) return 'cannot sell here';
      const refund = sellRefund(fieldDef(g, a.field));
      bankPay(g, p, refund);
      const fs = g.fields[a.field];
      fs.buildings--;
      ev.push({ t: 'sold', playerId: p.id, field: a.field, buildings: fs.buildings, refund });
      return null;
    }
    case 'mortgage': {
      if (!manageRight(g, p.id)) return 'cannot mortgage now';
      if (!canMortgage(g, p.id, a.field)) return 'cannot mortgage';
      const amount = mortgageValue(fieldDef(g, a.field));
      bankPay(g, p, amount);
      g.fields[a.field].mortgaged = true;
      ev.push({ t: 'mortgaged', playerId: p.id, field: a.field, amount });
      return null;
    }
    case 'lift': {
      if (manageRight(g, p.id) !== 'full') return 'cannot lift now';
      if (!canLift(g, p.id, a.field)) return 'not mortgaged';
      const cost = liftCost(fieldDef(g, a.field));
      if (p.cash < cost) return 'not enough cash';
      bankTake(g, p, cost, false);
      g.fields[a.field].mortgaged = false;
      ev.push({ t: 'lifted', playerId: p.id, field: a.field, cost });
      return null;
    }
    case 'proposeTrade': {
      if (!canProposeNow(g, p.id)) return 'cannot trade now';
      const raw = a.offer as TradeOffer | undefined;
      if (!raw) return 'bad offer';
      const offer: TradeOffer = { from: p.id, to: String(raw.to), give: cleanSide(raw.give), take: cleanSide(raw.take) };
      const bad = validateTrade(g, offer);
      if (bad) return bad;
      g.turn.proposals[p.id] = (g.turn.proposals[p.id] ?? 0) + 1;
      g.phase = { kind: 'trade', offer, resume: ph };
      ev.push({ t: 'tradeProposed', offer });
      return null;
    }
    case 'acceptTrade': {
      if (ph.kind !== 'trade' || ph.offer.to !== p.id) return 'no trade to answer';
      g.phase = ph.resume;
      if (validateTrade(g, ph.offer)) {
        ev.push({ t: 'tradeDeclined', offer: ph.offer, timeout: false });
        return null;
      }
      transferTrade(g, ph.offer);
      ev.push({ t: 'tradeAccepted', offer: ph.offer });
      return null;
    }
    case 'declineTrade':
      if (ph.kind !== 'trade' || ph.offer.to !== p.id) return 'no trade to answer';
      g.phase = ph.resume;
      ev.push({ t: 'tradeDeclined', offer: ph.offer, timeout: false });
      return null;
    case 'payDebt': {
      if (ph.kind !== 'debt' || ph.debtor !== p.id) return 'no debt';
      if (p.cash < ph.amount) return 'not enough cash';
      pay(g, ev, p, ph.creditor, ph.amount, ph.reason, ph.toPot, ph.field ?? undefined);
      ev.push({ t: 'debtPaid', playerId: p.id, creditor: ph.creditor, amount: ph.amount });
      running(g);
      run(g, ev);
      return null;
    }
    case 'bankrupt':
      if (ph.kind !== 'debt' || ph.debtor !== p.id) return 'no debt';
      running(g);
      goBankrupt(g, p, ph.creditor, ev);
      run(g, ev);
      return null;
    case 'endTurn':
      if (ph.kind !== 'endTurn' || !isCur) return 'cannot end turn now';
      nextTurn(g, ev);
      return null;
    default:
      return 'unknown action';
  }
}

/** Timeout of a human decision: play autoAction until that decision is done. */
function autoPlay(g: GameState, ev: GameEvent[]): string | null {
  const first = pendingOf(g)[0];
  if (!first) return 'nobody to play for';
  ev.push({ t: 'autoPlayed', playerId: first.playerId });
  for (let k = 0; k < 100; k++) {
    if (g.phase.kind === 'gameOver') break;
    const a = autoAction(g, first.playerId);
    if (!a) break;
    const err = dispatch(g, a, ev);
    if (err) return err;
    if (!['sell', 'mortgage'].includes(a.type)) break;
  }
  return null;
}
