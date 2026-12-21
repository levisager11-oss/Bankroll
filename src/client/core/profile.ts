// The player's profile in ONE localStorage key: name, piece, color, settings, lifetime stats,
// the achievements already sent and the seat tokens of online rooms. Toki syncs localStorage
// to the player's account, so this stays small and survives old or broken data.
import type { BoardId, BotLevel, ColorId, EndMode, PieceId, Speed, StartMoney } from '../../engine/types';
import { BOARD_IDS, COLORS, PIECES } from '../../engine/types';
import { DICE_LOOKS, TABLE_LOOKS, type DiceLook, type TableLook } from '../../host/protocol';

export const PROFILE_KEY = 'bankroll.profile';

export type Lang = 'en' | 'de';

export interface LifeStats {
  /** Finished games (not abandoned). */
  games: number;
  /** All wins (any opponents). */
  wins: number;
  /** Wins that count for scores (see rewards.ts). */
  scoredWins: number;
  /** Biggest fortune in a won game that counts. */
  bestFortune: number;
  /** Biggest fortune in a won game against hard computers only. */
  bestHard: number;
  /** Fewest rounds to win a last-one-standing game that counts (0 = none yet). */
  fastestWin: number;
  /** Quick games finished / won (any opponents). */
  quickGames: number;
  quickWins: number;
  /** Quick games won that count for the high scores. */
  quickScored: number;
  /** Boards with at least one finished game / one win. */
  boardsPlayed: BoardId[];
  boardsWon: BoardId[];
}

/** Last choices on the "play vs computers" screen. */
export interface SetupPrefs {
  board: BoardId;
  /** One entry per computer player (1 to 7). */
  levels: BotLevel[];
  endMode: EndMode;
  rounds: number;
  startMoney: StartMoney;
  auctions: boolean;
  jackpot: boolean;
  turnTimer: number;
  /** Quick game (12 rounds) instead of the ending above. */
  quick: boolean;
}

export interface Profile {
  v: 1;
  name: string;
  piece: PieceId;
  color: ColorId;
  /** null = follow the browser. */
  lang: Lang | null;
  sound: boolean;
  speed: Speed;
  stats: LifeStats;
  /** Achievement ids already sent to Toki. */
  sent: string[];
  /** Seat tokens by room code (last few rooms only). */
  tokens: Record<string, string>;
  /** Device token for local games. */
  localToken: string;
  setup: SetupPrefs;
  /** Dice and table looks (unlocked by playing, see looks.ts). */
  dice: DiceLook;
  table: TableLook;
  /** Tips of the guided first games already shown. */
  tips: string[];
  /** Show tips while playing. */
  showTips: boolean;
  /** Battery saver: the 3D table draws 30 frames a second with less detail (drawing only, never the game). */
  batterySaver: boolean;
  /** Looks and pieces the player was already told about (so "new!" shows once). */
  seen: string[];
}

export const DEFAULT_SETUP: SetupPrefs = {
  board: 'compact',
  levels: ['normal', 'normal', 'normal'],
  endMode: 'lastStanding',
  rounds: 20,
  startMoney: 'normal',
  auctions: true,
  jackpot: false,
  turnTimer: 0,
  quick: true,
};

/** True until the player has started or finished any game (the tips are shown from the first game on). */
export function isFirstGame(p: Pick<Profile, 'stats' | 'tips'>): boolean {
  return p.stats.games === 0 && p.stats.quickGames === 0 && p.tips.length === 0;
}

/** Computers for the one-tap quick game: easy ones for a player's very first game, then the chosen levels. */
export function quickLevels(p: Pick<Profile, 'stats' | 'tips' | 'setup'>): BotLevel[] {
  return isFirstGame(p) ? p.setup.levels.map((): BotLevel => 'easy') : [...p.setup.levels];
}

export function randomToken(): string {
  const a = new Uint8Array(12);
  globalThis.crypto?.getRandomValues?.(a);
  let s = '';
  for (const x of a) s += (x || Math.floor(Math.random() * 256)).toString(16).padStart(2, '0');
  return s;
}

export function emptyStats(): LifeStats {
  return { games: 0, wins: 0, scoredWins: 0, bestFortune: 0, bestHard: 0, fastestWin: 0, quickGames: 0, quickWins: 0, quickScored: 0, boardsPlayed: [], boardsWon: [] };
}

export function defaultProfile(): Profile {
  return {
    v: 1,
    name: '',
    piece: 'taxi',
    color: 'blue',
    lang: null,
    sound: true,
    speed: 'normal',
    stats: emptyStats(),
    sent: [],
    tokens: {},
    localToken: randomToken(),
    setup: { ...DEFAULT_SETUP, levels: [...DEFAULT_SETUP.levels] },
    dice: 'ivory',
    table: 'oak',
    tips: [],
    showTips: true,
    batterySaver: false,
    seen: [],
  };
}

const num = (x: unknown, d: number, min = 0, max = 1e9) => (typeof x === 'number' && Number.isFinite(x) ? Math.max(min, Math.min(max, Math.floor(x))) : d);
const pick = <T extends string>(x: unknown, list: readonly T[], d: T): T => (list.includes(x as T) ? (x as T) : d);
const boardList = (x: unknown): BoardId[] => (Array.isArray(x) ? BOARD_IDS.filter((b) => x.includes(b)) : []);
const idList = (x: unknown, max: number): string[] => (Array.isArray(x) ? (x.filter((y) => typeof y === 'string' && y.length <= 32) as string[]).slice(0, max) : []);

/** Parse stored JSON into a valid profile; anything broken falls back to defaults field by field. */
export function parseProfile(raw: string | null): Profile {
  const d = defaultProfile();
  if (!raw) return d;
  let o: Record<string, unknown>;
  try {
    o = JSON.parse(raw);
    if (!o || typeof o !== 'object') return d;
  } catch {
    return d;
  }
  const st = (o.stats ?? {}) as Record<string, unknown>;
  const su = (o.setup ?? {}) as Record<string, unknown>;
  const tokens: Record<string, string> = {};
  if (o.tokens && typeof o.tokens === 'object') {
    for (const [k, v] of Object.entries(o.tokens as Record<string, unknown>).slice(-6)) {
      if (typeof v === 'string' && /^[A-Za-z0-9]{3,12}$/.test(k) && v.length <= 64) tokens[k] = v;
    }
  }
  return {
    v: 1,
    name: typeof o.name === 'string' ? o.name.slice(0, 20) : '',
    piece: pick(o.piece, PIECES, d.piece),
    color: pick(o.color, COLORS, d.color),
    lang: o.lang === 'en' || o.lang === 'de' ? o.lang : null,
    sound: typeof o.sound === 'boolean' ? o.sound : true,
    speed: pick(o.speed, ['slow', 'normal', 'fast'] as const, 'normal'),
    stats: {
      games: num(st.games, 0),
      wins: num(st.wins, 0),
      scoredWins: num(st.scoredWins, 0),
      bestFortune: num(st.bestFortune, 0),
      bestHard: num(st.bestHard, 0),
      fastestWin: num(st.fastestWin, 0),
      quickGames: num(st.quickGames, 0),
      quickWins: num(st.quickWins, 0),
      quickScored: num(st.quickScored, 0),
      boardsPlayed: boardList(st.boardsPlayed),
      boardsWon: boardList(st.boardsWon),
    },
    sent: Array.isArray(o.sent) ? (o.sent.filter((x) => typeof x === 'string' && x.length <= 32) as string[]).slice(0, 64) : [],
    tokens,
    localToken: typeof o.localToken === 'string' && /^[a-f0-9]{8,64}$/.test(o.localToken) ? o.localToken : d.localToken,
    setup: {
      // players from before the quick game keep their board and ending; new players start quick
      board: pick(su.board, BOARD_IDS, o.setup ? 'big' : DEFAULT_SETUP.board),
      levels:
        Array.isArray(su.levels) && su.levels.length >= 1 && su.levels.length <= 7
          ? su.levels.map((x) => pick(x, ['easy', 'normal', 'hard'] as const, 'normal'))
          : [...DEFAULT_SETUP.levels],
      endMode: pick(su.endMode, ['lastStanding', 'rounds'] as const, DEFAULT_SETUP.endMode),
      rounds: [12, 20, 30].includes(su.rounds as number) ? (su.rounds as number) : DEFAULT_SETUP.rounds,
      startMoney: pick(su.startMoney, ['low', 'normal', 'high'] as const, DEFAULT_SETUP.startMoney),
      auctions: typeof su.auctions === 'boolean' ? su.auctions : DEFAULT_SETUP.auctions,
      jackpot: typeof su.jackpot === 'boolean' ? su.jackpot : DEFAULT_SETUP.jackpot,
      turnTimer: [0, 30, 60, 90].includes(su.turnTimer as number) ? (su.turnTimer as number) : 0,
      quick: typeof su.quick === 'boolean' ? su.quick : !o.setup,
    },
    dice: pick(o.dice, DICE_LOOKS, 'ivory'),
    table: pick(o.table, TABLE_LOOKS, 'oak'),
    tips: idList(o.tips, 40),
    showTips: typeof o.showTips === 'boolean' ? o.showTips : true,
    batterySaver: o.batterySaver === true,
    seen: idList(o.seen, 40),
  };
}

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function loadProfile(): Profile {
  try {
    return parseProfile(storage()?.getItem(PROFILE_KEY) ?? null);
  } catch {
    return defaultProfile();
  }
}

export function saveProfile(p: Profile): void {
  try {
    storage()?.setItem(PROFILE_KEY, JSON.stringify(p));
  } catch {
    // storage full or blocked: the game still works, it just forgets
  }
}

/** Remember the seat token for a room (keeps the last 6 rooms). */
export function withToken(p: Profile, code: string, token: string): Profile {
  const tokens = { ...p.tokens };
  delete tokens[code];
  tokens[code] = token;
  const keys = Object.keys(tokens);
  for (const k of keys.slice(0, Math.max(0, keys.length - 6))) delete tokens[k];
  return { ...p, tokens };
}
