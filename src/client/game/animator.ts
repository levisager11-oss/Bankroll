// Turns engine events into animations, sounds, banners and log lines.
import { boardOf, fieldDef, ownsDistrict } from '../../engine/rules';
import type { GameEvent, GameView } from '../../engine/types';
import { play } from '../audio/sfx';
import { profile, reducedMotion, stage, stageReady, whenStage } from '../app';
import { PLAYER_COLORS } from '../core/colors';
import type { Animator, PlayInfo } from '../core/eventQueue';
import { cardText, districtName, fieldTitle, money, t, lang } from '../i18n/index';
import type { Session } from './session';

/** Events whose result should be on the board while they play (buildings, owners). */
const PRESYNC = new Set(['built', 'sold', 'mortgaged', 'lifted', 'bought', 'auctionWon', 'tradeAccepted', 'fieldFreed', 'bankrupt', 'turnStarted', 'snowstorm', 'snowCleared']);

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
    stage.scene?.stopFx();
    this.s.card = null;
  }

  /** A game started before the 3D table was built waits for it, so no move is missed. */
  whenReady(): Promise<void> | undefined {
    return stageReady.value ? undefined : whenStage();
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
    // a short tick in the hand for what happens to the player at this device
    const feel = (who: string | null, pattern: number | number[]) => {
      if (who !== me || !f || profile.value.batterySaver) return;
      try {
        navigator.vibrate?.(pattern);
      } catch {}
    };
    const colorOf = (id: string) => PLAYER_COLORS[d.players.find((p) => p.id === id)?.color ?? 'blue'];
    /** Light over every district that these fields made complete. */
    const complete = (fields: number[]) => {
      const seen = new Set<string>();
      for (const i of fields) {
        const def = fieldDef(d, i);
        const owner = d.fields[i]?.owner;
        if (def.kind !== 'property' || !def.district || !owner || seen.has(def.district) || !ownsDistrict(d, def.district, owner)) continue;
        seen.add(def.district);
        sc?.glowFields(boardOf(d).districts.find((x) => x.id === def.district)?.fields ?? [i], colorOf(owner), Math.max(900, ms(1700)));
        feel(owner, [20, 60, 30]);
      }
    };
    if (e.t === 'bankrupt') await sc?.topple(e.playerId, ms(1100));
    if (sc && PRESYNC.has(e.t)) sc.sync(d);
    switch (e.t) {
      case 'turnStarted': {
        const p = d.players.find((x) => x.id === e.playerId);
        if (sc && p) {
          sc.rig.idleSpin = false;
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
        if (sc) sc.setDiceLook(this.s.diceOf(e.playerId));
        if (sc && p) await sc.rollDice(e.dice, p.position, ms(1000));
        feel(e.playerId, e.doubles ? [18, 50, 18] : 14);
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
        sc?.coins('bank', e.playerId, e.amount, ms(1000));
        await wait(450);
        break;
      case 'landed':
        sc?.focusField(e.field);
        await wait(120);
        break;
      case 'bought':
        play('buy');
        this.s.addCashFx(e.playerId, -e.price);
        this.s.showBanner(t('ev_bought', { name: name(e.playerId), field: fieldTitle(fieldDef(d, e.field)), amount: money(e.price) }), 'good');
        sc?.coins(e.playerId, 'bank', e.price, ms(1000));
        feel(e.playerId, 16);
        complete([e.field]);
        await wait(600);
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
        sc?.coins(e.playerId, 'bank', e.amount, ms(1000));
        complete([e.field]);
        await wait(750);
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
        sc?.coins(e.from, e.to, e.amount, ms(1150));
        feel(e.from, 28);
        feel(e.to, 14);
        if (e.from === me) this.s.offerTip('rentPay', 'tip_rentPay');
        else if (e.to === me) this.s.offerTip('rentGet', 'tip_rentGet');
        await wait(850);
        break;
      case 'cardDrawn': {
        play('card');
        if (sc) void sc.drawCard(e.deck, ms(650));
        this.s.showCard({ deck: e.deck, card: e.card, playerId: e.playerId });
        if (e.playerId === me) this.s.offerTip('card', 'tip_card');
        const c = cardText(lang.value, e.card);
        await wait(700 + Math.min(1800, c.text.length * 22));
        this.s.showCard(null);
        break;
      }
      case 'cardCash':
        play(e.amount >= 0 ? 'cash' : 'pay');
        this.s.addCashFx(e.playerId, e.amount);
        if (e.amount >= 0) sc?.coins('bank', e.playerId, e.amount, ms(1000));
        else sc?.coins(e.playerId, 'bank', e.amount, ms(1000));
        await wait(400);
        break;
      case 'paidPlayer':
        play('pay');
        this.s.addCashFx(e.from, -e.amount);
        this.s.addCashFx(e.to, e.amount);
        sc?.coins(e.from, e.to, e.amount, ms(1000));
        await wait(400);
        break;
      case 'feePaid':
        play('pay');
        this.s.addCashFx(e.playerId, -e.amount);
        sc?.coins(e.playerId, e.toPot ? 'pot' : 'bank', e.amount, ms(1000));
        await wait(500);
        break;
      case 'jackpotWon':
        play('jackpot');
        this.s.addCashFx(e.playerId, e.amount);
        this.s.showBanner(t('ev_jackpot', { name: name(e.playerId), amount: money(e.amount) }), 'good', 2600);
        sc?.burstJackpot(e.playerId, e.amount, ms(1200));
        feel(e.playerId, [30, 60, 30, 60, 60]);
        if (sc) await sc.bouncePiece(e.playerId, ms(1100));
        break;
      case 'built':
        play('build');
        this.s.addCashFx(e.playerId, -e.cost);
        if (sc) {
          if (e.playerId !== me) sc.focusField(e.field);
          await sc.dropBuilding(e.field, ms(560));
          feel(e.playerId, 20);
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
        sc?.coins(e.offer.from, e.offer.to, e.offer.give.cash, e.offer.give.cash ? ms(1000) : 0);
        sc?.coins(e.offer.to, e.offer.from, e.offer.take.cash, e.offer.take.cash ? ms(1000) : 0);
        complete([...e.offer.give.fields, ...e.offer.take.fields]);
        await wait(800);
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
        feel(e.playerId, [60, 80, 120]);
        this.s.showBanner(t('ev_bankrupt', { name: name(e.playerId) }), 'bad', 2600);
        await wait(900);
        break;
      case 'autoPlayed':
        this.s.showBanner(t('ev_auto', { name: name(e.playerId) }));
        await wait(300);
        break;
      case 'season':
        play(e.season === 'summer' ? 'jackpot' : 'free');
        this.s.showBanner(t(e.season === 'summer' ? 'ev_season_summer' : 'ev_season_winter'), 'info', 2600);
        if (e.season === 'winter') sc?.snowOn(null);
        await wait(d.round === 1 ? 200 : 900);
        break;
      case 'wheel':
        play(e.amount > 0 ? 'jackpot' : 'pay');
        if (e.amount > 0) this.s.addCashFx(e.playerId, e.amount);
        this.s.showBanner(t(e.amount > 0 ? 'ev_wheelWin' : 'ev_wheelLose', { name: name(e.playerId), amount: money(Math.abs(e.amount)) }), e.playerId === me ? (e.amount > 0 ? 'good' : 'bad') : 'info', 2400);
        if (sc && e.amount > 0) await sc.bouncePiece(e.playerId, ms(700));
        else await wait(600);
        break;
      case 'snowstorm': {
        play('alert');
        const fields = boardOf(d).districts.find((x) => x.id === e.district)?.fields ?? [];
        if (sc && fields.length) {
          sc.focusField(fields[Math.floor(fields.length / 2)]);
          sc.snowOn(fields);
        }
        this.s.showBanner(t('ev_snowstorm', { district: districtName(e.district), n: e.until }), 'info', 2800);
        await wait(1100);
        break;
      }
      case 'snowCleared':
        this.s.showBanner(e.district ? t('ev_snowCleared', { district: districtName(e.district) }) : t('ev_snowPlowed'), 'good');
        await wait(500);
        break;
      case 'market':
        if (e.mood !== 'calm') sc?.glowFields(boardOf(d).districts.filter((x) => x.tag === 'startup').flatMap((x) => x.fields), e.mood === 'boom' ? '#3ce08a' : '#ff4a4a', Math.max(900, ms(1600)), 0.8);
        play(e.mood === 'boom' ? 'jackpot' : e.mood === 'bust' ? 'bankrupt' : 'click');
        this.s.showBanner(t(`ev_market_${e.mood}`, { n: e.until }), e.mood === 'boom' ? 'good' : e.mood === 'bust' ? 'bad' : 'info', 2600);
        await wait(e.mood === 'calm' ? 400 : 1000);
        break;
      case 'gameOver': {
        const won = e.winner === me;
        play(won ? 'win' : me ? 'lose' : 'win');
        sc?.focusOverview(null);
        sc?.celebrate(e.winner, Object.values(PLAYER_COLORS));
        feel(won ? me : null, [40, 60, 40, 60, 90]);
        await wait(900);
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
