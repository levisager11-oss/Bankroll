import { describe, expect, it } from 'vitest';
import { BOARDS, rentTable } from '../src/engine/boards';
import { CARDS } from '../src/engine/cards';
import { applyAction, createGame, seatBonus } from '../src/engine/game';
import { legalActions } from '../src/engine/legal';
import { netWorth, rentFor, standings } from '../src/engine/rules';
import { TEXTS, cardText, fieldName } from '../src/engine/texts';
import type { GameState } from '../src/engine/types';
import { viewFor } from '../src/engine/view';
import { act, clone, expectError, moneyBalance, newGame, own, rigDice, roll, seats } from './helpers';

const B = BOARDS.big;

describe('boards and texts', () => {
  it('has the right sizes, corners and districts', () => {
    expect(BOARDS.compact.size).toBe(28);
    expect(B.size).toBe(40);
    for (const b of Object.values(BOARDS)) {
      const q = b.size / 4;
      expect([0, q, 2 * q, 3 * q].map((i) => b.fields[i].kind)).toEqual(['start', 'impound', 'park', 'towaway']);
      for (const d of b.districts) expect(d.fields.length === 2 || d.fields.length === 3).toBe(true);
      expect(b.fields.filter((f) => f.kind === 'utility').length).toBe(2);
      expect(b.fields.filter((f) => f.kind === 'card').map((f) => f.deck)).toContain('luck');
    }
  });

  it('names every field and card in English and German (no ß)', () => {
    for (const b of Object.values(BOARDS)) {
      for (const f of b.fields) {
        for (const lang of ['en', 'de'] as const) {
          const n = fieldName(lang, f);
          expect(n).not.toBe(f.id);
          expect(n).not.toContain('ß');
        }
      }
    }
    for (const c of CARDS) {
      for (const lang of ['en', 'de'] as const) {
        const t = cardText(lang, c.id);
        expect(t.text.length).toBeGreaterThan(5);
        expect(t.text).not.toMatch(/[{}ß]/);
      }
    }
    expect(Object.keys(TEXTS.de.cards).sort()).toEqual(Object.keys(TEXTS.en.cards).sort());
    expect(CARDS.filter((c) => c.deck === 'news').length).toBeGreaterThanOrEqual(14);
  });
});

describe('setup', () => {
  it('starts with start money, seat bonus from 3 players and shuffled decks', () => {
    const g = createGame({ board: 'compact' }, seats(4), 5);
    const m = BOARDS.compact.startMoney.normal;
    expect(g.players.map((p) => p.cash)).toEqual([0, 1, 2, 3].map((i) => m + seatBonus(m, 4, i)));
    expect(seatBonus(m, 2, 1)).toBe(0);
    expect(g.decks.news.length).toBe(16);
    expect(() => createGame({}, seats(1), 1)).toThrow();
    expect(() => createGame({}, seats(9), 1)).toThrow();
  });
});

describe('moving, salary, rent', () => {
  it('moves by the dice and pays salary when passing City Hall', () => {
    let g = newGame();
    g.players[0].position = 38;
    const cash = g.players[0].cash;
    const r = roll(g, 1, 3);
    g = r.state;
    expect(g.players[0].position).toBe(2);
    expect(r.events.find((e) => e.t === 'moved')).toMatchObject({ path: [39, 0, 1, 2], passedStart: true });
    expect(g.players[0].cash).toBe(cash + B.salary);
  });

  it('rent tables: base, district doubled, buildings, mortgage', () => {
    expect(rentTable(50, 1)).toEqual([4, 20, 60, 160, 210, 260]);
    let g = own(newGame(), 'p2', 1);
    expect(rentFor(g, 1, 7)).toBe(4);
    g = own(g, 'p2', 2);
    expect(rentFor(g, 1, 7)).toBe(8);
    g.fields[1].buildings = 3;
    expect(rentFor(g, 1, 7)).toBe(B.fields[1].rent![3]);
    g.fields[2].mortgaged = true;
    expect(rentFor(g, 2, 7)).toBe(0);
  });

  it('transit and utility rents grow with how many are owned', () => {
    let g = own(newGame(), 'p2', 5);
    expect(rentFor(g, 5, 7)).toBe(25);
    g = own(g, 'p2', 15, 25);
    expect(rentFor(g, 5, 7)).toBe(100);
    g = own(g, 'p2', 12);
    expect(rentFor(g, 12, 8)).toBe(32);
    g = own(g, 'p2', 28);
    expect(rentFor(g, 12, 8)).toBe(80);
  });

  it('landing on an owned field pays rent to the owner', () => {
    let g = own(newGame(), 'p2', 6);
    const r = roll(g, 2, 4);
    g = r.state;
    expect(r.events).toContainEqual({ t: 'rentPaid', from: 'p1', to: 'p2', field: 6, amount: rentFor(g, 6, 6) });
    expect(g.players[1].stats.rentCollected).toBe(rentFor(g, 6, 6));
    expect(g.phase.kind).toBe('endTurn');
  });
});

describe('doubles and the impound lot', () => {
  it('doubles roll again, the third double impounds', () => {
    let g = newGame();
    g = roll(g, 1, 1).state; // field 2: buy phase
    g = act(g, { type: 'decline', playerId: 'p1' }).state;
    expect(g.phase.kind).toBe('auction');
    g = act(g, { type: 'timeout', kind: 'auction' }).state;
    expect(g.phase.kind).toBe('roll');
    g = roll(g, 2, 2).state; // field 6
    g = act(g, { type: 'decline', playerId: 'p1' }).state;
    g = act(g, { type: 'timeout', kind: 'auction' }).state;
    const r = roll(g, 3, 3);
    expect(r.events.some((e) => e.t === 'impounded' && e.reason === 'doubles')).toBe(true);
    expect(r.state.players[0]).toMatchObject({ position: 10, impounded: true });
    expect(r.state.phase.kind).toBe('endTurn');
  });

  it('tow-away zone sends you to the impound lot; just passing is harmless', () => {
    let g = newGame();
    g.players[0].position = 25;
    g = roll(g, 2, 3).state;
    expect(g.players[0]).toMatchObject({ position: 10, impounded: true });
    let h = newGame();
    h.players[0].position = 7;
    h = roll(h, 1, 2).state;
    expect(h.players[0]).toMatchObject({ position: 10, impounded: false });
  });

  function impounded(): GameState {
    const g = newGame();
    g.players[0].position = 10;
    g.players[0].impounded = true;
    return g;
  }

  it('leave by paying the fine before rolling', () => {
    let g = impounded();
    const cash = g.players[0].cash;
    g = act(g, { type: 'payFine', playerId: 'p1' }).state;
    expect(g.players[0].impounded).toBe(false);
    expect(g.players[0].cash).toBe(cash - B.impoundFine);
    expect(g.phase.kind).toBe('roll');
  });

  it('leave with a release pass, which goes back to its deck', () => {
    let g = impounded();
    g.players[0].passes = ['news'];
    g.decks.news = g.decks.news.filter((c) => c !== 'news-amnesty');
    g = act(g, { type: 'usePass', playerId: 'p1' }).state;
    expect(g.players[0].passes).toEqual([]);
    expect(g.decks.news).toContain('news-amnesty');
  });

  it('doubles release without another roll; third failure pays and moves', () => {
    let g = roll(impounded(), 4, 4).state;
    expect(g.players[0]).toMatchObject({ impounded: false, position: 18 });
    expect(g.phase.kind).toBe('buy');
    let h = impounded();
    h.players[0].impoundTries = 2;
    const cash = h.players[0].cash;
    const r = roll(h, 1, 3);
    expect(r.events.some((e) => e.t === 'released' && e.how === 'forced')).toBe(true);
    expect(r.state.players[0].position).toBe(14);
    expect(r.state.players[0].cash).toBe(cash - B.impoundFine);
    let k = roll(impounded(), 1, 2).state;
    expect(k.players[0]).toMatchObject({ impounded: true, impoundTries: 1 });
    expect(k.phase.kind).toBe('endTurn');
  });
});

describe('buildings and mortgages', () => {
  function district(): GameState {
    const g = own(newGame(), 'p1', 6, 7, 9);
    g.phase = { kind: 'endTurn' };
    return g;
  }

  it('builds evenly and only on complete districts', () => {
    let g = own(newGame(), 'p1', 6, 7);
    g.phase = { kind: 'endTurn' };
    expectError(g, { type: 'build', playerId: 'p1', field: 6 });
    g = district();
    g = act(g, { type: 'build', playerId: 'p1', field: 6 }).state;
    expect(expectError(g, { type: 'build', playerId: 'p1', field: 6 })).toMatch(/cannot build/);
    g = act(g, { type: 'build', playerId: 'p1', field: 7 }).state;
    g = act(g, { type: 'build', playerId: 'p1', field: 9 }).state;
    g = act(g, { type: 'build', playerId: 'p1', field: 6 }).state;
    expect(g.fields[6].buildings).toBe(2);
    expect(legalActions(g, 'p1').sell.map((s) => s.field)).toEqual([6]);
    const cash = g.players[0].cash;
    g = act(g, { type: 'sell', playerId: 'p1', field: 6 }).state;
    expect(g.players[0].cash).toBe(cash + B.fields[6].buildCost! / 2);
    expect(g.players[0].stats.buildingsBuilt).toBe(4);
  });

  it('up to 4 shops then a tower', () => {
    let g = district();
    g.players[0].cash = 100000;
    for (let k = 0; k < 15; k++) g = act(g, { type: 'build', playerId: 'p1', field: [6, 7, 9][k % 3] }).state;
    expect(g.fields.filter((_, i) => [6, 7, 9].includes(i)).map((f) => f.buildings)).toEqual([5, 5, 5]);
    expectError(g, { type: 'build', playerId: 'p1', field: 6 });
    expect(rentFor(g, 6, 7)).toBe(B.fields[6].rent![5]);
  });

  it('mortgage for half, no mortgage with buildings, lift for +10 %', () => {
    let g = district();
    g = act(g, { type: 'build', playerId: 'p1', field: 6 }).state;
    expectError(g, { type: 'mortgage', playerId: 'p1', field: 7 });
    g = act(g, { type: 'sell', playerId: 'p1', field: 6 }).state;
    const cash = g.players[0].cash;
    g = act(g, { type: 'mortgage', playerId: 'p1', field: 7 }).state;
    expect(g.players[0].cash).toBe(cash + 45);
    expectError(g, { type: 'build', playerId: 'p1', field: 6 });
    g = act(g, { type: 'lift', playerId: 'p1', field: 7 }).state;
    expect(g.players[0].cash).toBe(cash + 45 - 50);
  });

  it('nobody else may manage outside their turn', () => {
    const g = district();
    expectError(own(g, 'p2', 1), { type: 'mortgage', playerId: 'p2', field: 1 });
  });
});

describe('buying and auctions', () => {
  it('buys at list price', () => {
    let g = roll(newGame(), 1, 5).state;
    expect(g.phase).toEqual({ kind: 'buy', field: 6 });
    g = act(g, { type: 'buy', playerId: 'p1' }).state;
    expect(g.fields[6].owner).toBe('p1');
    expect(g.players[0].stats.fieldsBought).toBe(1);
  });

  it('declined fields are auctioned; highest bid wins when the rest pass', () => {
    let g = newGame({}, 3);
    g = roll(g, 1, 5).state;
    g = act(g, { type: 'decline', playerId: 'p1' }).state;
    expect(g.phase).toMatchObject({ kind: 'auction', field: 6, bidders: ['p1', 'p2', 'p3'] });
    expectError(g, { type: 'bid', playerId: 'p2', amount: 5 });
    g = act(g, { type: 'bid', playerId: 'p2', amount: 10 }).state;
    expectError(g, { type: 'bid', playerId: 'p3', amount: 15 });
    expectError(g, { type: 'bid', playerId: 'p2', amount: 30 });
    g = act(g, { type: 'bid', playerId: 'p3', amount: 60 }).state;
    g = act(g, { type: 'passAuction', playerId: 'p1' }).state;
    const r = act(g, { type: 'passAuction', playerId: 'p2' });
    expect(r.events).toContainEqual({ t: 'auctionWon', playerId: 'p3', field: 6, amount: 60 });
    expect(r.state.fields[6].owner).toBe('p3');
    expect(r.state.phase.kind).toBe('endTurn');
  });

  it('timeout ends the auction; no bids leaves the field free', () => {
    let g = act(roll(newGame(), 1, 5).state, { type: 'decline', playerId: 'p1' }).state;
    let h = act(g, { type: 'bid', playerId: 'p1', amount: 20 }).state;
    h = act(h, { type: 'timeout', kind: 'auction' }).state;
    expect(h.fields[6].owner).toBe('p1');
    g = act(g, { type: 'timeout', kind: 'auction' }).state;
    expect(g.fields[6].owner).toBe(null);
  });

  it('with auctions off a declined field stays free', () => {
    let g = roll(newGame({ auctions: false }), 1, 5).state;
    g = act(g, { type: 'decline', playerId: 'p1' }).state;
    expect(g.phase.kind).toBe('endTurn');
    expect(g.fields[6].owner).toBe(null);
  });
});

describe('trading', () => {
  function tradeGame(): GameState {
    const g = own(newGame({}, 3), 'p1', 6, 7);
    return own(g, 'p2', 9, 1);
  }
  const offer = { from: 'p1', to: 'p2', give: { fields: [6], cash: 50, passes: 0 }, take: { fields: [9], cash: 0, passes: 0 } };

  it('proposes and accepts: fields and money change hands', () => {
    let g = tradeGame();
    g.fields[6].mortgaged = true;
    g.players[0].passes = ['luck'];
    g = act(g, { type: 'proposeTrade', playerId: 'p1', offer: { ...offer, give: { ...offer.give, passes: 1 } } }).state;
    expect(g.phase.kind).toBe('trade');
    expectError(g, { type: 'acceptTrade', playerId: 'p3' });
    const c1 = g.players[0].cash;
    const r = act(g, { type: 'acceptTrade', playerId: 'p2' });
    g = r.state;
    expect(g.fields[6]).toMatchObject({ owner: 'p2', mortgaged: true });
    expect(g.fields[9].owner).toBe('p1');
    expect(g.players[0].cash).toBe(c1 - 50);
    expect(g.players[1].passes).toEqual(['luck']);
    expect(g.phase.kind).toBe('roll');
    expect(g.players[0].stats.tradesMade).toBe(1);
  });

  it('decline and timeout restore the phase; 3 proposals per turn', () => {
    let g = tradeGame();
    g = act(g, { type: 'proposeTrade', playerId: 'p1', offer }).state;
    g = act(g, { type: 'declineTrade', playerId: 'p2' }).state;
    g = act(g, { type: 'proposeTrade', playerId: 'p1', offer }).state;
    g = act(g, { type: 'timeout', kind: 'trade' }).state;
    g = act(g, { type: 'proposeTrade', playerId: 'p1', offer }).state;
    g = act(g, { type: 'declineTrade', playerId: 'p2' }).state;
    expect(expectError(g, { type: 'proposeTrade', playerId: 'p1', offer })).toMatch(/cannot trade/);
    expect(g.phase.kind).toBe('roll');
  });

  it('rejects trades with buildings in the district, foreign fields, too much cash, other turns', () => {
    let g = own(tradeGame(), 'p1', 9);
    g.fields[6].buildings = 1;
    expect(expectError(g, { type: 'proposeTrade', playerId: 'p1', offer: { ...offer, take: { fields: [1], cash: 0, passes: 0 } } })).toMatch(/buildings/);
    const h = tradeGame();
    expect(expectError(h, { type: 'proposeTrade', playerId: 'p1', offer: { ...offer, give: { fields: [1], cash: 0, passes: 0 } } })).toMatch(/not owned/);
    expect(expectError(h, { type: 'proposeTrade', playerId: 'p1', offer: { ...offer, give: { fields: [], cash: 999999, passes: 0 } } })).toMatch(/cash/);
    expect(expectError(h, { type: 'proposeTrade', playerId: 'p2', offer: { ...offer, from: 'p2', to: 'p1' } })).toMatch(/cannot trade/);
  });
});

describe('debt and bankruptcy', () => {
  function broke(): GameState {
    let g = own(newGame({}, 3), 'p2', 6, 7, 9);
    g.fields[6].buildings = 3;
    g.fields[7].buildings = 3;
    g.fields[9].buildings = 3;
    g = own(g, 'p1', 1, 2);
    g.players[0].cash = 10;
    return g;
  }

  it('must raise money or go bankrupt; paying settles the debt', () => {
    let g = broke();
    g.players[0].cash = 100;
    g = roll(g, 2, 4).state;
    expect(g.phase).toMatchObject({ kind: 'debt', debtor: 'p1', creditor: 'p2' });
    expectError(g, { type: 'payDebt', playerId: 'p1' });
    expectError(g, { type: 'endTurn', playerId: 'p1' });
    const need = (g.phase as { amount: number }).amount;
    g = act(g, { type: 'mortgage', playerId: 'p1', field: 1 }).state;
    g = act(g, { type: 'mortgage', playerId: 'p1', field: 2 }).state;
    g.players[0].cash = need; // pretend a trade helped
    const r = act(g, { type: 'payDebt', playerId: 'p1' });
    expect(r.events.some((e) => e.t === 'rentPaid' && e.amount === need)).toBe(true);
    expect(r.state.phase.kind).toBe('endTurn');
  });

  it('bankrupt to a player: cash, fields and passes go to the creditor', () => {
    let g = broke();
    g.players[0].passes = ['news'];
    g.fields[1].mortgaged = true;
    g = roll(g, 2, 4).state;
    const c2 = g.players[1].cash;
    const r = act(g, { type: 'bankrupt', playerId: 'p1' });
    g = r.state;
    expect(g.players[0]).toMatchObject({ bankrupt: true, cash: 0, passes: [] });
    expect(g.fields[1]).toMatchObject({ owner: 'p2', mortgaged: true });
    expect(g.players[1].passes).toEqual(['news']);
    expect(g.players[1].cash).toBe(c2 + 10);
    expect(g.turn.current).toBe(1); // turn passed on
    expect(g.phase.kind).toBe('roll');
  });

  it('bankrupt to the bank frees the fields and auctions them', () => {
    let g = own(newGame({}, 3), 'p1', 1, 2);
    g.fields[1].buildings = 2;
    g.fields[2].buildings = 2;
    g.players[0].cash = 10;
    g.players[0].position = 1;
    g = roll(g, 1, 2).state; // road toll 150
    expect(g.phase).toMatchObject({ kind: 'debt', creditor: null });
    const r = act(g, { type: 'bankrupt', playerId: 'p1' });
    expect(r.events.filter((e) => e.t === 'fieldFreed').length).toBe(2);
    expect(r.state.phase).toMatchObject({ kind: 'auction', field: 1, bidders: ['p2', 'p3'] });
    expect(r.state.fields[1]).toEqual({ owner: null, buildings: 0, mortgaged: false });
    let h = act(r.state, { type: 'timeout', kind: 'auction' }).state;
    h = act(h, { type: 'timeout', kind: 'auction' }).state;
    expect(h.phase.kind).toBe('roll');
    expect(h.turn.current).toBe(1);
  });
});

describe('end of the game', () => {
  it('last standing wins', () => {
    let g = own(newGame(), 'p2', 6, 7, 9);
    g.fields[6].buildings = 5;
    g.players[0].cash = 5;
    g = roll(g, 2, 4).state;
    const r = act(g, { type: 'bankrupt', playerId: 'p1' });
    expect(r.state.phase.kind).toBe('gameOver');
    expect(r.state.winner).toBe('p2');
    expect(r.events.at(-1)).toMatchObject({ t: 'gameOver', reason: 'lastStanding', winner: 'p2' });
    expect(applyAction(r.state, { type: 'roll', playerId: 'p2' })).toEqual({ error: 'game over' });
  });

  it('rounds mode ends after N rounds, net worth decides', () => {
    let g = newGame({ endMode: 'rounds', rounds: 12 });
    g.round = 12;
    g.turn.current = 1;
    g.phase = { kind: 'endTurn' };
    g = own(g, 'p1', 39);
    const r = act(g, { type: 'endTurn', playerId: 'p2' });
    expect(r.state.endReason).toBe('rounds');
    expect(r.state.winner).toBe('p1');
    expect(standings(r.state)[0]).toMatchObject({ playerId: 'p1', rank: 1, netWorth: netWorth(r.state, 'p1') });
  });

  it('the round cap ends every game', () => {
    let g = newGame();
    g.round = B.maxRounds;
    g.turn.current = 1;
    g.phase = { kind: 'endTurn' };
    expect(act(g, { type: 'endTurn', playerId: 'p2' }).state.endReason).toBe('cap');
  });

  it('net worth counts cash, prices (mortgaged half) and buildings', () => {
    const g = own(newGame(), 'p1', 6, 7, 9);
    g.fields[6].buildings = 2;
    g.fields[7].mortgaged = true;
    expect(netWorth(g, 'p1')).toBe(g.players[0].cash + 90 + 2 * 50 + 45 + 110);
  });
});

describe('jackpot', () => {
  it('fees go to the pot and City Park pays it out', () => {
    let g = newGame({ jackpot: true });
    g = roll(g, 1, 3).state; // road toll
    expect(g.jackpot).toBe(150);
    g = act(g, { type: 'endTurn', playerId: 'p1' }).state;
    g.players[1].position = 15;
    const c = g.players[1].cash;
    const r = roll(g, 2, 3);
    expect(r.events).toContainEqual({ t: 'jackpotWon', playerId: 'p2', amount: 150 });
    expect(r.state.players[1].cash).toBe(c + 150);
    expect(r.state.jackpot).toBe(0);
    expect(moneyBalance(r.state)).toBe(moneyBalance(newGame()));
  });

  it('without the house rule fees go to the bank', () => {
    const g = roll(newGame(), 1, 3).state;
    expect(g.jackpot).toBe(0);
    expect(g.bank.received).toBe(150);
  });
});

describe('cards', () => {
  function drawWith(card: string, setup?: (g: GameState) => void) {
    const g = newGame({ jackpot: true }, 3);
    g.decks.news = [card, ...g.decks.news.filter((c) => c !== card)];
    setup?.(g);
    return roll(g, 1, 2); // field 3 = City News
  }

  it('gain / pay', () => {
    let r = drawWith('news-grant');
    expect(r.events).toContainEqual({ t: 'cardDrawn', playerId: 'p1', deck: 'news', card: 'news-grant' });
    expect(r.state.players[0].cash).toBe(1500 + 30 * 0 + 150);
    expect(r.state.decks.news.at(-1)).toBe('news-grant');
    r = drawWith('news-insurance');
    expect(r.state.jackpot).toBe(100);
  });

  it('move to a target, back, forward', () => {
    expect(drawWith('news-ceremony').state.players[0]).toMatchObject({ position: 0, cash: 1500 + B.salary });
    expect(drawWith('news-commute').state.players[0].position).toBe(5);
    expect(drawWith('news-roadworks').state.players[0].position).toBe(0);
    expect(drawWith('news-fleamarket').state.players[0].position).toBe(1);
    expect(drawWith('news-detour').state.players[0].position).toBe(5);
  });

  it('repairs, collect from each, pay each, pass, impound', () => {
    const rep = drawWith('news-inspection', (g) => {
      Object.assign(g, own(g, 'p1', 6, 7, 9));
      g.fields[6].buildings = 5;
      g.fields[7].buildings = 2;
    });
    expect(rep.events.find((e) => e.t === 'feePaid')).toMatchObject({ amount: 100 + 50, reason: 'repairs' });
    const col = drawWith('news-parade');
    expect(col.state.players.map((p) => p.cash)).toEqual([1500 + 40, 1500 + seatBonus(1500, 3, 1) - 20, 1500 + seatBonus(1500, 3, 2) - 20]);
    const pay = drawWith('news-blockparty');
    expect(pay.state.players[0].cash).toBe(1500 - 50);
    const pass = drawWith('news-amnesty');
    expect(pass.state.players[0].passes).toEqual(['news']);
    expect(pass.state.decks.news).not.toContain('news-amnesty');
    const tow = drawWith('news-towed');
    expect(tow.state.players[0]).toMatchObject({ impounded: true, position: 10 });
  });
});

describe('views and determinism', () => {
  it('views hide the RNG and deck order, everything else is public', () => {
    const g = newGame();
    const v = viewFor(g, 'p1') as unknown as Record<string, unknown>;
    expect(v.rng).toBeUndefined();
    expect(v.decks).toBeUndefined();
    expect(JSON.stringify(v)).not.toContain('news-grant');
    expect(v.deckSizes).toEqual({ news: 16, luck: 16 });
    expect(v.pending).toEqual([{ playerId: 'p1', kind: 'roll' }]);
    expect(v.you).toBe('p1');
  });

  it('same seed and actions give the same state; JSON round-trip continues identically', () => {
    const run = (g: GameState, n: number, viaJson: boolean) => {
      for (let k = 0; k < n && g.phase.kind !== 'gameOver'; k++) {
        const pid = g.players[g.turn.current].id;
        const a = g.phase.kind === 'roll' ? { type: 'roll' as const, playerId: pid } : g.phase.kind === 'buy' ? { type: 'buy' as const, playerId: pid } : null;
        const r = applyAction(g, a ?? { type: 'timeout', kind: 'turn' });
        if ('error' in r) throw new Error(r.error);
        g = viaJson ? (JSON.parse(JSON.stringify(r.state)) as GameState) : r.state;
      }
      return g;
    };
    const a = run(createGame({}, seats(4), 99), 300, false);
    const b = run(createGame({}, seats(4), 99), 300, true);
    expect(b).toEqual(a);
    const mid = run(createGame({}, seats(4), 99), 120, false);
    expect(run(clone(mid), 180, false)).toEqual(run(mid, 180, false));
    expect(createGame({}, seats(4), 1).decks).not.toEqual(createGame({}, seats(4), 2).decks);
  });

  it('never mutates its input', () => {
    const g = newGame();
    const copy = clone(g);
    applyAction(rigDice(g, 1, 5), { type: 'roll', playerId: 'p1' });
    expect(g).toEqual(copy);
  });
});
