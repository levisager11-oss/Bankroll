// Bulk bot-only games for balancing.
// Usage: npm run simulate -- [--games 200] [--board compact,big] [--players 2,4,6,8]
//   [--mode lastStanding|rounds] [--rounds 20] [--auctions on|off] [--jackpot on|off] [--money low|normal|high]
import { playBotGame } from '../src/bots/autoplay';
import type { BoardId, BotLevel, EndMode } from '../src/engine/types';

const args = process.argv.slice(2);
const arg = (name: string, def: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : def;
};
const GAMES = Number(arg('games', '200'));
const boards = arg('board', 'compact,big').split(',') as BoardId[];
const counts = arg('players', '2,4,6,8').split(',').map(Number);
const mode = arg('mode', 'lastStanding') as EndMode;
const rules = { endMode: mode, rounds: Number(arg('rounds', '20')), auctions: arg('auctions', 'on') === 'on', jackpot: arg('jackpot', 'off') === 'on', startMoney: arg('money', 'normal') as 'low' | 'normal' | 'high' };

const pct = (xs: number[], q: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};
const fmt = (x: number) => (x * 100).toFixed(1).padStart(5) + '%';

for (const board of boards) {
  for (const n of counts) {
    const t0 = Date.now();
    // 1) identical normal bots: length, end reason, seat advantage
    const rounds: number[] = [];
    const turns: number[] = [];
    let bankrupt = 0;
    let firstWins = 0;
    let trades = 0;
    let auctions = 0;
    let guards = 0;
    const seatWins = Array(n).fill(0);
    for (let k = 0; k < GAMES; k++) {
      const r = playBotGame({ board, ...rules }, Array(n).fill('normal'), 1000 + k * 7919 + n);
      rounds.push(r.state.round);
      turns.push(r.state.turns);
      if (r.state.endReason === 'lastStanding') bankrupt++;
      if (r.state.winner === 'p1') firstWins++;
      seatWins[Number(r.state.winner!.slice(1)) - 1]++;
      trades += r.events.tradeAccepted ?? 0;
      auctions += r.events.auctionStarted ?? 0;
      guards += r.guards;
    }
    // 2) mixed tables: hard / normal / easy, seats rotated
    const order: BotLevel[] = ['hard', 'normal', 'easy'];
    const wins: Record<BotLevel, number> = { easy: 0, normal: 0, hard: 0 };
    const seatsOf: Record<BotLevel, number> = { easy: 0, normal: 0, hard: 0 };
    const pairs = n === 2;
    const duel: Record<string, number> = {};
    for (let k = 0; k < GAMES; k++) {
      let levels: BotLevel[];
      if (pairs) {
        const pair: BotLevel[][] = [['hard', 'normal'], ['normal', 'easy'], ['hard', 'easy']];
        levels = pair[k % 3];
        if (Math.floor(k / 3) % 2) levels = [levels[1], levels[0]];
      } else {
        levels = Array.from({ length: n }, (_, i) => order[(i + k) % 3]);
      }
      const r = playBotGame({ board, ...rules }, levels, 5000 + k * 104729 + n);
      levels.forEach((l) => seatsOf[l]++);
      const wi = Number(r.state.winner!.slice(1)) - 1;
      wins[levels[wi]]++;
      if (pairs) {
        const key = [...levels].sort().join('-');
        duel[key] = (duel[key] ?? 0) + (levels[wi] === order.find((l) => levels.includes(l)) ? 1 : 0);
        duel[key + '#'] = (duel[key + '#'] ?? 0) + 1;
      }
    }
    const rate = (l: BotLevel) => (seatsOf[l] ? wins[l] / seatsOf[l] : 0);
    console.log(
      [
        `${board.padEnd(7)} ${n}p`,
        `bankrupt-end ${fmt(bankrupt / GAMES)}`,
        `rounds med ${pct(rounds, 0.5)} p90 ${pct(rounds, 0.9)}`,
        `turns med ${pct(turns, 0.5)} p90 ${pct(turns, 0.9)}`,
        `seat1 win ${fmt(firstWins / GAMES)} (fair ${fmt(1 / n)})`,
        `trades ${(trades / GAMES).toFixed(1)} auctions ${(auctions / GAMES).toFixed(1)}`,
        pairs
          ? `duels H>N ${fmt(duel['hard-normal'] / duel['hard-normal#'])} N>E ${fmt(duel['easy-normal'] / duel['easy-normal#'])} H>E ${fmt(duel['easy-hard'] / duel['easy-hard#'])}`
          : `win/seat H ${fmt(rate('hard'))} N ${fmt(rate('normal'))} E ${fmt(rate('easy'))}`,
        `seats ${seatWins.map((w) => Math.round((100 * w) / GAMES)).join('/')}`,
        guards ? `guards ${guards}` : '',
        `${((Date.now() - t0) / 1000).toFixed(1)}s`,
      ].join(' | '),
    );
  }
}

