// Turns engine events into animations, sounds, banners and log lines.
import { boardOf, fieldDef } from '../../engine/rules';
import type { GameEvent, GameView } from '../../engine/types';
import { play } from '../audio/sfx';
import { reducedMotion, stage } from '../app';
import type { Animator, PlayInfo } from '../core/eventQueue';
import { cardText, fieldTitle, money, t, lang } from '../i18n/index';
import type { Session } from './session';

/** Events whose result should be on the board while they play (buildings, owners). */
const PRESYNC = new Set(['built', 'sold', 'mortgaged', 'lifted', 'bought', 'auctionWon', 'tradeAccepted', 'fieldFreed', 'bankrupt', 'turnStarted']);

export class SceneAnimator implements Animator {
  constructor(private s: Session) {}

  render(display: GameView): void {
    const sc = stage.scene;
    if (!sc) return;
    sc.reducedMotion = reducedMotion();
    sc.sync(display);
    this.s.bump();
  }

  cancel(): void {
    stage.scene?.tweens.finishAll();
    this.s.card = null;
  }

  async play(e: GameEvent, d: GameView, info: PlayInfo): Promise<void> {
    const sc = stage.scene;
    this.s.addLog(e, d);
    const me = this.s.seatId;
    let f = this.s.speedFactor();
    if (info.backlog > 2) f *= 0.5;
    if (info.backlog > 6) f *= 0.3;
    if (document.hidden) f = 0;
    const ms = (x: number) => Math.round(x * f);
    const name = (id: string | null) => (id ? d.players.find((p) => p.id === id)?.name ?? '?' : t('theBank'));
    const wait = (x: number) => (sc ? sc.wait(ms(x)) : Promise.resolve());
    if (sc && PRESYNC.has(e.t)) sc.sync(d);
    switch (e.t) {
      case 'turnStarted': {
        const p = d.players.find((x) => x.id === e.playerId);
        if (sc && p) {
          if (e.playerId === me && sc.rig.mode === 'free') sc.rig.follow();
          sc.focusField(p.position);
        }
        if (e.playerId === me) play('turn');
        await wait(e.playerId === me ? 250 : 350);
        break;
      }
      case 'diceRolled': {
        const p = d.players.find((x) => x.id === e.playerId);
        play('dice');
        if (sc && p) await sc.rollDice(e.dice, p.position, ms(900));
        this.s.showBanner(e.doubles ? t('ev_rollDoubles', { name: name(e.playerId), a: e.dice[0] }) : t('ev_roll', { name: name(e.playerId), a: e.dice[0], b: e.dice[1] }), 'info', 1600);
        await wait(220);
        break;
      }
      case 'moved': {
        if (!sc) break;
        sc.focusField(e.from, e.path.length <= 7 ? e.to : null);
        const per = reducedMotion() ? 60 : 200;
        const step = () => {
          play('hop');
        };
        const timer = setInterval(step, Math.max(40, ms(per)));
        step();
        try {
          await sc.movePiece(e.playerId, e.from, e.path, ms(per), e.backwards);
        } finally {
          clearInterval(timer);
        }
        sc.sync(d);
        sc.focusField(e.to);
        break;
      }
      case 'salary':
        play('cash');
        this.s.addCashFx(e.playerId, e.amount);
        await wait(350);
        break;
      case 'landed':
        sc?.focusField(e.field);
        await wait(120);
        break;
      case 'bought':
        play('buy');
        this.s.addCashFx(e.playerId, -e.price);
        this.s.showBanner(t('ev_bought', { name: name(e.playerId), field: fieldTitle(fieldDef(d, e.field)), amount: money(e.price) }), 'good');
        await wait(500);
        break;
      case 'declined':
        await wait(150);
        break;
      case 'auctionStarted':
        play('gavel');
        sc?.focusField(e.field);
        this.s.showBanner(t('ev_auction', { field: fieldTitle(fieldDef(d, e.field)) }), 'info');
        await wait(400);
        break;
      case 'bid':
        play('bid');
        await wait(e.playerId === me ? 60 : 220);
        break;
      case 'auctionPassed':
        await wait(e.playerId === me ? 40 : 150);
        break;
      case 'auctionWon':
        play('gavel');
        this.s.addCashFx(e.playerId, -e.amount);
        this.s.showBanner(t('ev_auctionWon', { name: name(e.playerId), field: fieldTitle(fieldDef(d, e.field)), amount: money(e.amount) }), 'good');
        await wait(700);
        break;
      case 'auctionUnsold':
        this.s.showBanner(t('ev_unsold', { field: fieldTitle(fieldDef(d, e.field)) }));
        await wait(500);
        break;
      case 'rentPaid':
        play('pay');
        this.s.addCashFx(e.from, -e.amount);
        this.s.addCashFx(e.to, e.amount);
        this.s.showBanner(t('ev_rent', { from: name(e.from), to: name(e.to), amount: money(e.amount) }), e.to === me ? 'good' : e.from === me ? 'bad' : 'info');
        await wait(700);
        break;
      case 'cardDrawn': {
        play('card');
        if (sc) void sc.drawCard(e.deck, ms(650));
        this.s.showCard({ deck: e.deck, card: e.card, playerId: e.playerId });
        const c = cardText(lang.value, e.card);
        await wait(700 + Math.min(1800, c.text.length * 22));
        this.s.showCard(null);
        break;
      }
      case 'cardCash':
        play(e.amount >= 0 ? 'cash' : 'pay');
        this.s.addCashFx(e.playerId, e.amount);
        await wait(350);
        break;
      case 'paidPlayer':
        play('pay');
        this.s.addCashFx(e.from, -e.amount);
        this.s.addCashFx(e.to, e.amount);
        await wait(350);
        break;
      case 'feePaid':
        play('pay');
        this.s.addCashFx(e.playerId, -e.amount);
        await wait(400);
        break;
      case 'jackpotWon':
        play('jackpot');
        this.s.addCashFx(e.playerId, e.amount);
        this.s.showBanner(t('ev_jackpot', { name: name(e.playerId), amount: money(e.amount) }), 'good', 2600);
        if (sc) await sc.bouncePiece(e.playerId, ms(900));
        break;
      case 'built':
        play('build');
        this.s.addCashFx(e.playerId, -e.cost);
        if (sc) {
          if (e.playerId !== me) sc.focusField(e.field);
          await sc.popBuilding(e.field, ms(380));
        }
        await wait(e.playerId === me ? 80 : 350);
        break;
      case 'sold':
        play('click');
        this.s.addCashFx(e.playerId, e.refund);
        await wait(e.playerId === me ? 60 : 300);
        break;
      case 'mortgaged':
        play('cash');
        this.s.addCashFx(e.playerId, e.amount);
        await wait(e.playerId === me ? 60 : 300);
        break;
      case 'lifted':
        play('pay');
        this.s.addCashFx(e.playerId, -e.cost);
        await wait(e.playerId === me ? 60 : 300);
        break;
      case 'impounded': {
        play('tow');
        this.s.showBanner(t('ev_impounded', { name: name(e.playerId) }), e.playerId === me ? 'bad' : 'info', 2400);
        if (sc) {
          const to = boardOf(d).impoundIndex;
          sc.focusField(to);
          await sc.towPiece(e.playerId, to, ms(1000));
          sc.sync(d);
        }
        await wait(300);
        break;
      }
      case 'released':
        play('free');
        this.s.showBanner(describe(this.s, e, d));
        await wait(350);
        break;
      case 'stayImpounded':
        this.s.showBanner(t('ev_stay', { name: name(e.playerId) }));
        await wait(500);
        break;
      case 'passGained':
        play('free');
        await wait(300);
        break;
      case 'tradeProposed':
        play('click');
        this.s.showBanner(t('ev_tradeProposed', { from: name(e.offer.from), to: name(e.offer.to) }));
        await wait(300);
        break;
      case 'tradeAccepted':
        play('trade');
        this.s.showBanner(t('ev_tradeAccepted', { from: name(e.offer.from), to: name(e.offer.to) }), 'good', 2400);
        await wait(700);
        break;
      case 'tradeDeclined':
        play('decline');
        this.s.showBanner(e.timeout ? t('ev_tradeTimeout', { to: name(e.offer.to) }) : t('ev_tradeDeclined', { to: name(e.offer.to) }), 'bad');
        await wait(450);
        break;
      case 'debt':
        if (e.playerId === me) play('alert');
        await wait(300);
        break;
      case 'bankrupt':
        play('bankrupt');
        this.s.showBanner(t('ev_bankrupt', { name: name(e.playerId) }), 'bad', 2600);
        await wait(900);
        break;
      case 'autoPlayed':
        this.s.showBanner(t('ev_auto', { name: name(e.playerId) }));
        await wait(300);
        break;
      case 'gameOver': {
        const won = e.winner === me;
        play(won ? 'win' : me ? 'lose' : 'win');
        sc?.focusOverview(null);
        await wait(700);
        break;
      }
      default:
        break;
    }
  }
}

function describe(s: Session, e: GameEvent, d: GameView): string {
  const name = (id: string) => d.players.find((p) => p.id === id)?.name ?? '?';
  if (e.t !== 'released') return '';
  const k = { fine: 'ev_releasedFine', pass: 'ev_releasedPass', doubles: 'ev_releasedDoubles', forced: 'ev_releasedForced' } as const;
  void s;
  return t(k[e.how], { name: name(e.playerId) });
}
