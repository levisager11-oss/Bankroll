// Public types of the Bankroll rules engine. These are the contract for the
// client, the bots and the hosts. Everything here is plain JSON.

export const BOARD_IDS = ['compact', 'big', 'seaside', 'ski', 'tech'] as const;
export type BoardId = (typeof BOARD_IDS)[number];
export type EndMode = 'lastStanding' | 'rounds';
export type StartMoney = 'low' | 'normal' | 'high';
export type Speed = 'slow' | 'normal' | 'fast';
export type BotLevel = 'easy' | 'normal' | 'hard';
export type DeckId = 'news' | 'luck';

/** The first 8 are open to everyone; the rest are unlocked by playing (client side). */
export const PIECES = ['taxi', 'foodtruck', 'scooter', 'tram', 'crane', 'helicopter', 'bus', 'van', 'sailboat', 'snowmobile', 'robot', 'limo'] as const;
export type PieceId = (typeof PIECES)[number];
export const COLORS = ['red', 'blue', 'green', 'yellow', 'purple', 'orange', 'teal', 'pink'] as const;
export type ColorId = (typeof COLORS)[number];
export const ROUND_OPTIONS = [12, 20, 30] as const;
/** A quick game: this many rounds, high start money, the richest wins. */
export const QUICK_ROUNDS = 12;

/** House rules chosen at game start. */
export interface GameConfig {
  board: BoardId;
  endMode: EndMode;
  /** Number of full rounds when endMode is 'rounds' (offer 12 / 20 / 30). */
  rounds: number;
  startMoney: StartMoney;
  /** Declined fields go to auction. Off: they just stay free. */
  auctions: boolean;
  /** Taxes, fees and card fines go into a pot won by landing on City Park. */
  jackpot: boolean;
  /** Seconds per decision for humans, 0 = off. Used by hosts only. */
  turnTimer: number;
  /** Animation hint for clients (hosts use it to pace bots). Engine ignores it. */
  speed: Speed;
  /** Quick game: QUICK_ROUNDS rounds with high start money (sets endMode, rounds, startMoney). Older rooms lack it. */
  quick?: boolean;
}

/** One seat at game start. `bot` null = human. */
export interface PlayerSetup {
  id: string;
  name: string;
  piece: PieceId;
  color: ColorId;
  bot: BotLevel | null;
}

// ---------- Board ----------

export type FieldKind =
  | 'start' // City Hall
  | 'impound' // Impound lot (just passing is harmless)
  | 'park' // City Park
  | 'towaway' // Tow-away zone: sends you to the Impound lot
  | 'property'
  | 'transit'
  | 'utility'
  | 'card'
  | 'tax'
  /** A square with a board rule of its own (Lucky Wheel, Weather Station, Stock Exchange). */
  | 'special';

/** What a special square does. */
export type SpecialId = 'wheel' | 'storm' | 'exchange';
/** Districts whose rent follows the board's rule: seasons (seaside) or the market (tech city). */
export type DistrictTag = 'summer' | 'winter' | 'startup';
export type Season = 'summer' | 'winter';
export type MarketMood = 'boom' | 'bust';

export interface FieldDef {
  index: number;
  /** Stable id, also the key of its name in the texts. */
  id: string;
  kind: FieldKind;
  /** Property only. */
  district?: string;
  /** Buy price (property, transit, utility). */
  price?: number;
  /** Property only: rent with 0..4 shops, then with a tower (6 numbers). */
  rent?: number[];
  /** Property only: cost of one shop / the tower. */
  buildCost?: number;
  /** Card fields. */
  deck?: DeckId;
  /** Tax fields. */
  tax?: number;
  /** Special fields. */
  special?: SpecialId;
}

export interface DistrictDef {
  id: string;
  /** Display color (hex). */
  color: string;
  fields: number[];
  tag?: DistrictTag;
}

export interface BoardDef {
  id: BoardId;
  size: number;
  fields: FieldDef[];
  districts: DistrictDef[];
  salary: number;
  /** Rent by number of transit lines owned (index 0 = one line). */
  transitRent: number[];
  /** Utility rent = dice sum × factor; index 0 = one owned, 1 = both. */
  utilityFactor: number[];
  impoundFine: number;
  startMoney: Record<StartMoney, number>;
  impoundIndex: number;
  parkIndex: number;
  /** Hard cap on rounds for every game (net worth decides then). */
  maxRounds: number;
  /** The board's own rule: summer and winter rents, snowstorms, or a boom-and-bust market. */
  rule: 'seasons' | 'snow' | 'market' | null;
}

// ---------- Cards ----------

export type CardTarget = 'start' | 'park' | 'priciest' | 'cheapest' | 'nearestTransit' | 'nearestUtility';

export type CardEffect =
  | { k: 'gain'; amount: number }
  | { k: 'pay'; amount: number }
  | { k: 'moveTo'; target: CardTarget }
  | { k: 'back'; steps: number }
  | { k: 'forward'; steps: number }
  | { k: 'repairs'; perShop: number; perTower: number }
  | { k: 'collectEach'; amount: number }
  | { k: 'payEach'; amount: number }
  | { k: 'pass' }
  | { k: 'impound' }
  /** The next district ahead of the player is snowed in. */
  | { k: 'snowstorm' }
  /** All snow is cleared and the player collects `amount`. */
  | { k: 'plow'; amount: number }
  | { k: 'market'; mood: MarketMood };

export interface CardDef {
  id: string;
  deck: DeckId;
  effect: CardEffect;
  /** Only in the decks of these boards (default: every board). */
  boards?: BoardId[];
}

// ---------- State ----------

export interface PlayerStats {
  rentCollected: number;
  rentPaid: number;
  biggestRent: number;
  fieldsBought: number;
  auctionsWon: number;
  tradesMade: number;
  buildingsBuilt: number;
  timesImpounded: number;
  doublesRolled: number;
  jackpotsWon: number;
  jackpotTotal: number;
  laps: number;
  salaryCollected: number;
  cardsDrawn: number;
  taxesPaid: number;
}

export interface PlayerState {
  id: string;
  name: string;
  piece: PieceId;
  color: ColorId;
  bot: BotLevel | null;
  cash: number;
  position: number;
  impounded: boolean;
  /** Failed roll attempts while impounded. */
  impoundTries: number;
  /** Release passes held, by the deck they came from. */
  passes: DeckId[];
  bankrupt: boolean;
  /** Value of `turns` when the player went bankrupt (orders the losers). */
  bankruptAt: number | null;
  stats: PlayerStats;
}

export interface FieldState {
  /** Owner id or null (also null for non-ownable fields). */
  owner: string | null;
  /** 0..4 shops, 5 = tower. */
  buildings: number;
  mortgaged: boolean;
  /** Snowed in (no rent, no building) up to and including this round. */
  snow?: number;
}

export interface TradeSide {
  fields: number[];
  cash: number;
  passes: number;
}

/** `give` goes from proposer to target, `take` from target to proposer. */
export interface TradeOffer {
  from: string;
  to: string;
  give: TradeSide;
  take: TradeSide;
}

export type Phase =
  /** Current player must roll (or pay the fine / use a pass when impounded). */
  | { kind: 'roll' }
  /** Current player landed on a free field: buy or decline. */
  | { kind: 'buy'; field: number }
  /** Open ascending auction; `bidders` are still in (leader included). */
  | { kind: 'auction'; field: number; high: number; leader: string | null; bidders: string[] }
  /** Current player's move is over: manage, trade, end turn. */
  | { kind: 'endTurn' }
  /** `debtor` must raise `amount` and pay, or go bankrupt. creditor null = bank. */
  | { kind: 'debt'; debtor: string; creditor: string | null; amount: number; reason: ChargeReason; toPot: boolean; field: number | null }
  /** `offer.to` must accept or decline; then `resume` is restored. */
  | { kind: 'trade'; offer: TradeOffer; resume: Phase }
  | { kind: 'gameOver' };

export type ChargeReason = 'rent' | 'tax' | 'card' | 'fine' | 'repairs';

/** Internal work queue of a turn (pauses for decisions, debts, auctions). */
export type Step =
  | { t: 'land' }
  | { t: 'charge'; from: string; to: string | null; amount: number; reason: ChargeReason; toPot: boolean; field?: number }
  | { t: 'move'; to: number; salary: boolean; back?: boolean }
  | { t: 'auction'; field: number };

export interface TurnState {
  /** Index into players of whose turn it is. */
  current: number;
  doubles: number;
  /** Roll again after resolving (doubles). */
  again: boolean;
  dice: [number, number] | null;
  /** Trade proposals made this turn, by player id. */
  proposals: Record<string, number>;
}

export interface GameState {
  v: 1;
  config: GameConfig;
  players: PlayerState[];
  fields: FieldState[];
  phase: Phase;
  queue: Step[];
  turn: TurnState;
  /** 1-based round number. */
  round: number;
  /** Total player-turns started. */
  turns: number;
  /** Increments with every applied action. */
  seq: number;
  jackpot: number;
  /** Money flow with the bank (for audits): paid out / taken in. */
  bank: { paid: number; received: number };
  winner: string | null;
  endReason: 'lastStanding' | 'rounds' | 'cap' | null;
  /** Tech city: a boom or a bust up to and including round `until` (missing in older games). */
  market?: { mood: MarketMood; until: number } | null;
  /** Hidden: draw order of each deck (front = next). */
  decks: Record<DeckId, string[]>;
  /** Hidden: RNG state. */
  rng: number;
}

/** What everyone may see. */
export type PublicGame = Omit<GameState, 'decks' | 'rng'>;

export type PendingKind = 'roll' | 'buy' | 'bid' | 'endTurn' | 'debt' | 'trade';

/** Who must (or may) act now, and how. */
export interface Pending {
  playerId: string;
  kind: PendingKind;
}

export interface GameView extends PublicGame {
  /** The viewer's player id, or null for a spectator. */
  you: string | null;
  pending: Pending[];
  deckSizes: Record<DeckId, number>;
}

// ---------- Actions ----------

export type TimeoutKind = 'auction' | 'trade' | 'turn';

export type Action =
  | { type: 'roll'; playerId: string }
  | { type: 'payFine'; playerId: string }
  | { type: 'usePass'; playerId: string }
  | { type: 'buy'; playerId: string }
  | { type: 'decline'; playerId: string }
  | { type: 'bid'; playerId: string; amount: number }
  | { type: 'passAuction'; playerId: string }
  | { type: 'build'; playerId: string; field: number }
  | { type: 'sell'; playerId: string; field: number }
  | { type: 'mortgage'; playerId: string; field: number }
  | { type: 'lift'; playerId: string; field: number }
  | { type: 'proposeTrade'; playerId: string; offer: TradeOffer }
  | { type: 'acceptTrade'; playerId: string }
  | { type: 'declineTrade'; playerId: string }
  | { type: 'payDebt'; playerId: string }
  | { type: 'bankrupt'; playerId: string }
  | { type: 'endTurn'; playerId: string }
  /** Host-only. 'turn' plays autoAction for the pending player until their decision is done. */
  | { type: 'timeout'; kind: TimeoutKind };

// ---------- Events ----------

export interface Standing {
  playerId: string;
  rank: number;
  netWorth: number;
  bankrupt: boolean;
}

export type GameEvent =
  | { t: 'gameStarted'; players: string[]; board: BoardId }
  | { t: 'roundStarted'; round: number }
  | { t: 'turnStarted'; playerId: string; round: number }
  | { t: 'diceRolled'; playerId: string; dice: [number, number]; doubles: boolean }
  | { t: 'moved'; playerId: string; from: number; to: number; path: number[]; passedStart: boolean; backwards: boolean }
  | { t: 'salary'; playerId: string; amount: number }
  | { t: 'landed'; playerId: string; field: number }
  | { t: 'bought'; playerId: string; field: number; price: number }
  | { t: 'declined'; playerId: string; field: number }
  | { t: 'auctionStarted'; field: number; bidders: string[] }
  | { t: 'bid'; playerId: string; field: number; amount: number }
  | { t: 'auctionPassed'; playerId: string; field: number }
  | { t: 'auctionWon'; playerId: string; field: number; amount: number }
  | { t: 'auctionUnsold'; field: number }
  | { t: 'rentPaid'; from: string; to: string; field: number; amount: number }
  | { t: 'cardDrawn'; playerId: string; deck: DeckId; card: string }
  | { t: 'cardCash'; playerId: string; amount: number } // + gained from bank, - paid
  | { t: 'paidPlayer'; from: string; to: string; amount: number; reason: ChargeReason }
  /** Paid to the bank, or into the jackpot pot when toPot. */
  | { t: 'feePaid'; playerId: string; amount: number; toPot: boolean; reason: ChargeReason; field?: number }
  | { t: 'jackpotWon'; playerId: string; amount: number }
  | { t: 'built'; playerId: string; field: number; buildings: number; cost: number }
  | { t: 'sold'; playerId: string; field: number; buildings: number; refund: number }
  | { t: 'mortgaged'; playerId: string; field: number; amount: number }
  | { t: 'lifted'; playerId: string; field: number; cost: number }
  | { t: 'impounded'; playerId: string; reason: 'towaway' | 'doubles' | 'card' }
  | { t: 'released'; playerId: string; how: 'doubles' | 'fine' | 'pass' | 'forced' }
  | { t: 'stayImpounded'; playerId: string; tries: number }
  | { t: 'passGained'; playerId: string; deck: DeckId }
  | { t: 'tradeProposed'; offer: TradeOffer }
  | { t: 'tradeAccepted'; offer: TradeOffer }
  | { t: 'tradeDeclined'; offer: TradeOffer; timeout: boolean }
  | { t: 'debt'; playerId: string; creditor: string | null; amount: number }
  | { t: 'debtPaid'; playerId: string; creditor: string | null; amount: number }
  | { t: 'bankrupt'; playerId: string; creditor: string | null }
  | { t: 'fieldFreed'; field: number }
  | { t: 'turnEnded'; playerId: string }
  | { t: 'autoPlayed'; playerId: string }
  /** Seaside: a new season begins (also at the start); it lasts up to and including round `until`. */
  | { t: 'season'; season: Season; until: number }
  /** Lucky Wheel: + won from the bank, - to pay. */
  | { t: 'wheel'; playerId: string; amount: number }
  | { t: 'snowstorm'; district: string; until: number; playerId: string | null }
  /** Snow melted (district) or was cleared by a plow (district null = everywhere). */
  | { t: 'snowCleared'; district: string | null }
  /** Tech city: the market turns (calm = back to normal). */
  | { t: 'market'; mood: MarketMood | 'calm'; until: number }
  | { t: 'gameOver'; reason: 'lastStanding' | 'rounds' | 'cap'; winner: string | null; standings: Standing[] };

export type ApplyResult = { state: GameState; events: GameEvent[] } | { error: string };

/** What a player may do right now; for UIs (buttons) and bots. */
export interface LegalInfo {
  roll: boolean;
  /** Fine to leave the impound lot, if allowed now. */
  payFine: number | null;
  usePass: boolean;
  buy: { field: number; price: number; affordable: boolean } | null;
  decline: boolean;
  /** Auction bid limits; steps are the quick raise buttons. */
  bid: { field: number; min: number; max: number; steps: number[] } | null;
  passAuction: boolean;
  build: { field: number; cost: number }[];
  sell: { field: number; refund: number }[];
  mortgage: { field: number; amount: number }[];
  lift: { field: number; cost: number }[];
  /** Trades: who can be asked and how many proposals are left this turn. */
  trade: { targets: string[]; left: number } | null;
  answerTrade: boolean;
  payDebt: { amount: number; canPay: boolean } | null;
  bankrupt: boolean;
  endTurn: boolean;
}
