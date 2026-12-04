// What the screen shows while events are being animated: the last view plus the effect of
// the events played so far. After the last event of an update the screen snaps to the
// host's view, so mistakes here can never stick.
import { boardOf } from '../../engine/rules';
import type { GameEvent, GameView } from '../../engine/types';

const P = (v: GameView, id: string) => v.players.find((p) => p.id === id);

function cash(v: GameView, id: string, delta: number): void {
  const p = P(v, id);
  if (p) p.cash += delta;
}

/** Apply the visible effect of one event to the display state (mutates `v`). */
export function applyEventToDisplay(v: GameView, e: GameEvent): void {
  switch (e.t) {
    case 'turnStarted': {
      const i = v.players.findIndex((p) => p.id === e.playerId);
      if (i >= 0) v.turn = { current: i, doubles: 0, again: false, dice: null, proposals: {} };
      v.round = e.round;
      break;
    }
    case 'roundStarted':
      v.round = e.round;
      break;
    case 'diceRolled':
      v.turn.dice = e.dice;
      break;
    case 'moved': {
      const p = P(v, e.playerId);
      if (p) p.position = e.to;
      break;
    }
    case 'salary':
      cash(v, e.playerId, e.amount);
      break;
    case 'bought':
      cash(v, e.playerId, -e.price);
      v.fields[e.field].owner = e.playerId;
      break;
    case 'auctionWon':
      cash(v, e.playerId, -e.amount);
      v.fields[e.field].owner = e.playerId;
      break;
    case 'rentPaid':
      cash(v, e.from, -e.amount);
      cash(v, e.to, e.amount);
      break;
    case 'cardCash':
      cash(v, e.playerId, e.amount);
      break;
    case 'paidPlayer':
      cash(v, e.from, -e.amount);
      cash(v, e.to, e.amount);
      break;
    case 'feePaid':
      cash(v, e.playerId, -e.amount);
      if (e.toPot) v.jackpot += e.amount;
      break;
    case 'jackpotWon':
      cash(v, e.playerId, e.amount);
      v.jackpot = 0;
      break;
    case 'built':
      cash(v, e.playerId, -e.cost);
      v.fields[e.field].buildings = e.buildings;
      break;
    case 'sold':
      cash(v, e.playerId, e.refund);
      v.fields[e.field].buildings = e.buildings;
      break;
    case 'mortgaged':
      cash(v, e.playerId, e.amount);
      v.fields[e.field].mortgaged = true;
      break;
    case 'lifted':
      cash(v, e.playerId, -e.cost);
      v.fields[e.field].mortgaged = false;
      break;
    case 'impounded': {
      const p = P(v, e.playerId);
      if (p) {
        p.position = boardOf(v).impoundIndex;
        p.impounded = true;
      }
      break;
    }
    case 'released': {
      const p = P(v, e.playerId);
      if (p) p.impounded = false;
      break;
    }
    case 'passGained': {
      const p = P(v, e.playerId);
      if (p) p.passes = [...p.passes, e.deck];
      break;
    }
    case 'tradeAccepted': {
      const o = e.offer;
      cash(v, o.from, o.take.cash - o.give.cash);
      cash(v, o.to, o.give.cash - o.take.cash);
      for (const i of o.give.fields) v.fields[i].owner = o.to;
      for (const i of o.take.fields) v.fields[i].owner = o.from;
      break;
    }
    case 'bankrupt': {
      const p = P(v, e.playerId);
      if (p) {
        p.bankrupt = true;
        p.cash = 0;
      }
      v.fields.forEach((f) => {
        if (f.owner === e.playerId) {
          f.buildings = 0;
          if (e.creditor) f.owner = e.creditor;
        }
      });
      break;
    }
    case 'fieldFreed':
      v.fields[e.field] = { owner: null, buildings: 0, mortgaged: false };
      break;
    default:
      break;
  }
}
