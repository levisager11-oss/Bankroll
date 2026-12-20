// High scores and achievements for Toki. Pure functions: they read engine events and views.
//
// When does a game count for the high score lists?
//  - it ended normally (game over reached, not left or abandoned on the way),
//  - the player is still seated in it (not replaced by a computer),
//  - at least one opponent is a human or a normal/hard computer (games against easy
//    computers only are too easy to compare).
// Lists:
//  - main list ("")       biggest fortune (net worth at the end) in a won game        (high)
//  - "wins"               total number of counted wins                                  (high)
//  - "hard-fortune"       biggest fortune in a won game where every computer is hard   (high)
//                         (at least one hard computer; humans may also be at the table)
//  - "fastest-win"        fewest rounds to win a last-one-standing game                (low)
//  - "quick-fortune"      fortune at the end of a quick game (won or not)              (high)
//  - "seaside-fortune", "ski-fortune", "tech-fortune"
//                         biggest fortune in a won game on that theme board            (high)
import type { BoardId, GameEvent, GameView, PlayerState } from '../../engine/types';
import { BOARD_IDS } from '../../engine/types';
import { BOOM, ownsDistrict, boardOf, rentFactor, standings } from '../../engine/rules';
import { allUnlocked, isUnlocked, LOOKS, newlyUnlocked, type Look } from './looks';
import type { LifeStats } from './profile';

export interface AchievementDef {
  id: string;
  icon: string;
  en: [string, string];
  de: [string, string];
}

/** Achievements from easy to hard. Ids are also listed in toki.json. */
export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first-field', icon: '🔑', en: ['Landlord', 'Buy your first field.'], de: ['Vermieter', 'Kaufe dein erstes Feld.'] },
  { id: 'auction-win', icon: '🔨', en: ['Going, going, gone', 'Win an auction.'], de: ['Zum Ersten, zum Zweiten', 'Gewinne eine Versteigerung.'] },
  { id: 'trade', icon: '🤝', en: ['Deal!', 'Make a trade with another player.'], de: ['Abgemacht!', 'Mache einen Tausch mit einem anderen Spieler.'] },
  { id: 'district', icon: '🏘️', en: ['Whole block', 'Own every field of a district.'], de: ['Ganzer Block', 'Besitze alle Felder eines Viertels.'] },
  { id: 'tower', icon: '🏙️', en: ['Sky high', 'Build a tower.'], de: ['Hoch hinaus', 'Baue einen Turm.'] },
  { id: 'jackpot', icon: '🌳', en: ['Picnic money', 'Win the City Park jackpot.'], de: ['Picknickgeld', 'Gewinne den Jackpot im Stadtpark.'] },
  { id: 'big-rent', icon: '💰', en: ['Rent day', 'Collect 500 or more rent at once.'], de: ['Zahltag', 'Kassiere 500 oder mehr Miete auf einmal.'] },
  { id: 'bankrupt-someone', icon: '📉', en: ['Hostile takeover', 'Make another player go bankrupt.'], de: ['Übernahme', 'Bringe einen anderen Spieler in den Bankrott.'] },
  { id: 'first-win', icon: '🏆', en: ['First win', 'Win a game.'], de: ['Erster Sieg', 'Gewinne ein Spiel.'] },
  { id: 'win-compact', icon: '🗺️', en: ['Small town hero', 'Win on the small board (28 fields).'], de: ['Kleinstadtheld', 'Gewinne auf dem kleinen Brett (28 Felder).'] },
  { id: 'win-big', icon: '🌆', en: ['Big city boss', 'Win on the big board (40 fields).'], de: ['Grossstadtboss', 'Gewinne auf dem grossen Brett (40 Felder).'] },
  { id: 'clean-win', icon: '🚗', en: ['Never towed', 'Win without ever going to the Impound Lot.'], de: ['Nie abgeschleppt', 'Gewinne, ohne je auf den Abschlepphof zu müssen.'] },
  { id: 'win-online', icon: '🌐', en: ['Among friends', 'Win an online game against another person.'], de: ['Unter Freunden', 'Gewinne ein Online-Spiel gegen eine andere Person.'] },
  { id: 'beat-hard', icon: '🧠', en: ['Outsmarted', 'Win against a hard computer.'], de: ['Ausgetrickst', 'Gewinne gegen einen schweren Computer.'] },
  { id: 'wins-5', icon: '⭐', en: ['Regular', 'Win 5 games that count for the high scores.'], de: ['Stammgast', 'Gewinne 5 Spiele, die für die Bestenliste zählen.'] },
  { id: 'wins-25', icon: '👑', en: ['City tycoon', 'Win 25 games that count for the high scores.'], de: ['Stadtmogul', 'Gewinne 25 Spiele, die für die Bestenliste zählen.'] },
  // 2.0: quick games, theme boards, pieces and looks
  { id: 'first-game', icon: '🎲', en: ['Game night', 'Play a game to the end.'], de: ['Spieleabend', 'Spiele ein Spiel bis zum Ende.'] },
  { id: 'new-look', icon: '🎨', en: ['Fresh paint', 'Unlock a new vehicle, dice or table.'], de: ['Frische Farbe', 'Schalte ein neues Fahrzeug, neue Würfel oder einen neuen Tisch frei.'] },
  { id: 'quick-win', icon: '⏱️', en: ['Quick thinker', 'Win a quick game.'], de: ['Schnelldenker', 'Gewinne ein schnelles Spiel.'] },
  { id: 'big-spin', icon: '🎡', en: ['Big spin', 'Win 150 on the Lucky Wheel in Sunny Bay.'], de: ['Volltreffer', 'Gewinne 150 am Glücksrad in Sunny Bay.'] },
  { id: 'high-season', icon: '☀️', en: ['High season', 'Collect 200 or more rent at once from a street in its best season.'], de: ['Hochsaison', 'Kassiere 200 oder mehr Miete auf einmal von einer Strasse in ihrer besten Saison.'] },
  { id: 'storm-maker', icon: '❄️', en: ['Storm maker', "Snow in a district another player owns streets in."], de: ['Sturmmacher', 'Lass ein Viertel einschneien, in dem jemand anderes Strassen besitzt.'] },
  { id: 'to-the-moon', icon: '📈', en: ['To the moon', 'Collect rent from a start-up during a boom in Byte City.'], de: ['Zum Mond', 'Kassiere in Byte City während eines Booms Miete von einem Start-up.'] },
  { id: 'win-seaside', icon: '🏖️', en: ['Beach boss', 'Win on Sunny Bay.'], de: ['Strandboss', 'Gewinne in Sunny Bay.'] },
  { id: 'win-ski', icon: '⛷️', en: ['King of the mountain', 'Win on Snowpeak.'], de: ['König der Berge', 'Gewinne in Snowpeak.'] },
  { id: 'win-tech', icon: '🦄', en: ['Unicorn', 'Win in Byte City.'], de: ['Einhorn', 'Gewinne in Byte City.'] },
  { id: 'quick-fortune-5k', icon: '💎', en: ['Five grand', 'End a quick game with a fortune of 5,000 or more.'], de: ['Fünf Riesen', "Beende ein schnelles Spiel mit einem Vermögen von 5'000 oder mehr."] },
  { id: 'quick-5', icon: '🏁', en: ['Speed tycoon', 'Win 5 quick games that count for the high scores.'], de: ['Tempo-Mogul', 'Gewinne 5 schnelle Spiele, die für die Bestenliste zählen.'] },
  { id: 'world-tour', icon: '🌍', en: ['World tour', 'Win on all five boards.'], de: ['Weltreise', 'Gewinne auf allen fünf Brettern.'] },
  { id: 'collector', icon: '🧳', en: ['Collector', 'Unlock every vehicle, dice and table.'], de: ['Sammler', 'Schalte alle Fahrzeuge, Würfel und Tische frei.'] },
];

/** The theme boards and their achievement / list ids. */
export const THEME_WIN: Partial<Record<BoardId, string>> = { seaside: 'win-seaside', ski: 'win-ski', tech: 'win-tech' };
export const QUICK_FORTUNE_ACH = 5000;

export const SCORE_BOARDS = [
  { id: '', en: 'Biggest fortune', de: 'Grösstes Vermögen', order: 'high' },
  { id: 'wins', en: 'Most wins', de: 'Meiste Siege', order: 'high' },
  { id: 'hard-fortune', en: 'Fortune vs hard computers', de: 'Vermögen gegen schwere Computer', order: 'high' },
  { id: 'fastest-win', en: 'Fastest knockout win (rounds)', de: 'Schnellster K.-o.-Sieg (Runden)', order: 'low' },
  { id: 'quick-fortune', en: 'Quick game fortune', de: 'Vermögen im schnellen Spiel', order: 'high' },
  { id: 'seaside-fortune', en: 'Sunny Bay fortune', de: 'Vermögen in Sunny Bay', order: 'high' },
  { id: 'ski-fortune', en: 'Snowpeak fortune', de: 'Vermögen in Snowpeak', order: 'high' },
  { id: 'tech-fortune', en: 'Byte City fortune', de: 'Vermögen in Byte City', order: 'high' },
] as const;

export const BIG_RENT = 500;

/** Achievements earned by `me` from one batch of events (view = the state after them). */
export function liveAchievements(events: GameEvent[], view: GameView, me: string): string[] {
  const out = new Set<string>();
  for (const e of events) {
    switch (e.t) {
      case 'bought':
        if (e.playerId === me) out.add('first-field');
        break;
      case 'auctionWon':
        if (e.playerId === me) {
          out.add('auction-win');
          out.add('first-field');
        }
        break;
      case 'tradeAccepted':
        if (e.offer.from === me || e.offer.to === me) out.add('trade');
        break;
      case 'built':
        if (e.playerId === me && e.buildings === 5) out.add('tower');
        break;
      case 'jackpotWon':
        if (e.playerId === me) out.add('jackpot');
        break;
      case 'rentPaid':
        if (e.to === me && e.amount >= BIG_RENT) out.add('big-rent');
        if (e.to === me) {
          const rule = boardOf(view).rule;
          const f = rentFactor(view, e.field);
          if (rule === 'seasons' && f > 1 && e.amount >= 200) out.add('high-season');
          if (rule === 'market' && f === BOOM) out.add('to-the-moon');
        }
        break;
      case 'wheel':
        if (e.playerId === me && e.amount >= 150) out.add('big-spin');
        break;
      case 'snowstorm': {
        if (e.playerId !== me) break;
        const fields = boardOf(view).districts.find((d) => d.id === e.district)?.fields ?? [];
        if (fields.some((i) => view.fields[i].owner && view.fields[i].owner !== me)) out.add('storm-maker');
        break;
      }
      case 'bankrupt':
        if (e.creditor === me && e.playerId !== me) out.add('bankrupt-someone');
        break;
    }
  }
  // a district can come from buying, an auction, a trade or a bankruptcy
  if (events.some((e) => ['bought', 'auctionWon', 'tradeAccepted', 'bankrupt'].includes(e.t))) {
    if (boardOf(view).districts.some((d) => ownsDistrict(view, d.id, me))) out.add('district');
  }
  return [...out];
}

export interface GameContext {
  me: string;
  online: boolean;
  /** The player left before the end (or the game was not seen to the end). */
  abandoned: boolean;
  /** People the host played for during most of the game (SeatInfo.auto): they don't count as opponents. */
  absent?: string[];
}

export interface GameResult {
  /** Did this game count for the high scores? */
  counts: boolean;
  won: boolean;
  fortune: number;
  scores: { board: string; points: number }[];
  achievements: string[];
  stats: LifeStats;
  /** Pieces and looks this game unlocked. */
  unlocked: Look[];
}

function opponents(view: GameView, me: string): PlayerState[] {
  return view.players.filter((p) => p.id !== me);
}

/** Does a finished game count for the high score lists? (rule at the top of this file) */
export function gameCounts(view: GameView, ctx: GameContext): boolean {
  if (view.phase.kind !== 'gameOver' || ctx.abandoned) return false;
  const meP = view.players.find((p) => p.id === ctx.me);
  if (!meP || meP.bot) return false;
  return opponents(view, ctx.me).some((p) => p.bot !== 'easy' && !isAbsent(p, ctx));
}

/** A person the host played for during most of the game is no real opponent. */
function isAbsent(p: PlayerState, ctx: GameContext): boolean {
  return !p.bot && !!ctx.absent?.includes(p.id);
}

/** From this many moves made for them by the host, a person counts as absent. */
export const ABSENT_AFTER = 8;

/** Scores, achievements and new lifetime stats at game over. */
export function endOfGame(view: GameView, ctx: GameContext, before: LifeStats): GameResult {
  const stats: LifeStats = { ...before, boardsPlayed: [...before.boardsPlayed], boardsWon: [...before.boardsWon] };
  const none: GameResult = { counts: false, won: false, fortune: 0, scores: [], achievements: [], stats, unlocked: [] };
  if (view.phase.kind !== 'gameOver') return none;
  const meP = view.players.find((p) => p.id === ctx.me);
  if (!meP || meP.bot || ctx.abandoned) return none;
  const st = standings(view);
  const mine = st.find((s) => s.playerId === ctx.me);
  const fortune = mine?.netWorth ?? 0;
  const won = view.winner === ctx.me && view.players.length > 1;
  const counts = gameCounts(view, ctx);
  const opp = opponents(view, ctx.me);
  const ach: string[] = [];
  const scores: { board: string; points: number }[] = [];

  const board = view.config.board;
  const quick = !!view.config.quick;
  const addBoard = (list: BoardId[]) => (list.includes(board) ? list : BOARD_IDS.filter((b) => b === board || list.includes(b)));
  stats.games++;
  stats.boardsPlayed = addBoard(stats.boardsPlayed);
  ach.push('first-game');
  if (quick) {
    stats.quickGames++;
    if (fortune >= QUICK_FORTUNE_ACH) ach.push('quick-fortune-5k');
    if (counts) scores.push({ board: 'quick-fortune', points: fortune });
  }
  if (won) {
    stats.wins++;
    stats.boardsWon = addBoard(stats.boardsWon);
    ach.push('first-win');
    if (board === 'compact') ach.push('win-compact');
    else if (board === 'big') ach.push('win-big');
    else ach.push(THEME_WIN[board]!);
    if (quick) {
      stats.quickWins++;
      ach.push('quick-win');
    }
    if (stats.boardsWon.length >= BOARD_IDS.length) ach.push('world-tour');
    if (meP.stats.timesImpounded === 0) ach.push('clean-win');
    if (ctx.online && opp.some((p) => !p.bot && !isAbsent(p, ctx))) ach.push('win-online');
    if (opp.some((p) => p.bot === 'hard')) ach.push('beat-hard');
  }
  if (won && counts) {
    stats.scoredWins++;
    stats.bestFortune = Math.max(stats.bestFortune, fortune);
    scores.push({ board: '', points: fortune });
    scores.push({ board: 'wins', points: stats.scoredWins });
    const bots = opp.filter((p) => p.bot);
    if (bots.length && bots.every((p) => p.bot === 'hard')) {
      stats.bestHard = Math.max(stats.bestHard, fortune);
      scores.push({ board: 'hard-fortune', points: fortune });
    }
    if (view.endReason === 'lastStanding') {
      stats.fastestWin = stats.fastestWin ? Math.min(stats.fastestWin, view.round) : view.round;
      scores.push({ board: 'fastest-win', points: view.round });
    }
    if (THEME_WIN[board]) scores.push({ board: `${board}-fortune`, points: fortune });
    if (quick) stats.quickScored++;
    if (stats.scoredWins >= 5) ach.push('wins-5');
    if (stats.scoredWins >= 25) ach.push('wins-25');
    if (stats.quickScored >= 5) ach.push('quick-5');
  }
  const unlocked = newlyUnlocked(before, stats);
  // players from before 2.0 get these for what they had already earned, at their next game
  if (LOOKS.some((l) => l.need.k !== 'start' && isUnlocked(l, stats))) ach.push('new-look');
  if (allUnlocked(stats)) ach.push('collector');
  return { counts, won, fortune, scores, achievements: ach, stats, unlocked };
}
