// One game connection (local against computers, or an online room): talks to the GameHost,
// keeps the lobby, plays updates through the event queue, saves, and reports to Toki.
import { legalActions } from '../../engine/legal';
import { boardOf, currentPlayer, ownedFields, ownsDistrict, playerById } from '../../engine/rules';
import type { Action, BotLevel, GameConfig, GameEvent, GameView, LegalInfo, TradeOffer } from '../../engine/types';
import { QUICK_ROUNDS } from '../../engine/types';
import type { ClientMessage, DiceLook, GameHost, HostMessage, SeatInfo, TableLook, TimerKind } from '../../host/protocol';
import { LocalHost } from '../../host/localHost';
import type { NetStatus, OnlineHost } from '../../net/types';
import { profile, reducedMotion, setProfile, showToast, stage } from '../app';
import { EventQueue } from '../core/eventQueue';
import { randomToken, withToken } from '../core/profile';
import { ABSENT_AFTER, endOfGame, liveAchievements, type GameResult } from '../core/rewards';
import { clearSave, loadSave, writeSave } from '../core/save';
import { Store } from '../core/store';
import { usableDice, usablePiece, usableTable } from '../core/looks';
import { tokiCall, tokiEvent } from '../core/toki';
import { describeEvent, t, type TextKey } from '../i18n/index';
import { net } from '../net/index';
import { SceneAnimator } from './animator';

export interface LobbyState {
  phase: 'lobby' | 'game';
  seats: SeatInfo[];
  hostSeat: string | null;
  config: GameConfig;
}

export interface TimerState {
  kind: TimerKind;
  playerId: string | null;
  /** On this device's clock. */
  endsAt: number;
}

export interface LogLine {
  id: number;
  text: string;
}

export interface CardShow {
  id: number;
  deck: 'news' | 'luck';
  card: string;
  playerId: string;
}

export interface Banner {
  id: number;
  text: string;
  tone: 'info' | 'good' | 'bad';
}

export interface CashFx {
  id: number;
  playerId: string;
  amount: number;
}

/** A tip of the guided first games (shown once each, see checkTips). */
export interface Tip {
  id: string;
  key: TextKey;
  n: number;
}

/** The rules a new player meets, in words: tip id -> text. */
const RULE_TIP: Record<string, TextKey> = { seasons: 'tip_seasons', snow: 'tip_snow', market: 'tip_market' };

let nextId = 1;

export class Session {
  /** Re-render signal for the UI. */
  readonly changed = new Store(0);
  readonly queue: EventQueue;
  seatId: string | null = null;
  lobby: LobbyState | null = null;
  timer: TimerState | null = null;
  netStatus: NetStatus = 'connecting';
  /** Terminal problem (room not found, kicked…): an err_ text key suffix. */
  fatal: string | null = null;
  log: LogLine[] = [];
  card: CardShow | null = null;
  banner: Banner | null = null;
  cashFx: CashFx[] = [];
  result: GameResult | null = null;
  /** A trade we proposed and are waiting for. */
  sentOffer: TradeOffer | null = null;
  tip: Tip | null = null;
  /** We opened this room (set the rules from our setup once the lobby is there). */
  created = false;
  private unsub: (() => void)[] = [];
  private counted = false;
  private lastGameKey = '';
  private pendingBots: BotLevel[] = [];
  private bannerTimer: ReturnType<typeof setTimeout> | null = null;

  private constructor(
    readonly kind: 'local' | 'online',
    readonly host: GameHost,
    readonly token: string,
    readonly code: string | null,
  ) {
    this.queue = new EventQueue(new SceneAnimator(this));
    this.unsub.push(this.queue.onChange(() => this.bump()));
    this.unsub.push(host.subscribe((m) => this.onMessage(m)));
    const oh = host as OnlineHost;
    if (kind === 'online' && oh.onStatus) {
      this.unsub.push(
        oh.onStatus((s) => {
          this.netStatus = s;
          const end = oh.endReason;
          if (s === 'closed' && end && end !== 'closed' && !this.fatal) this.fatal = end;
          this.bump();
        }),
      );
    } else this.netStatus = 'open';
    const onVis = () => {
      if (document.hidden) this.queue.flush();
    };
    document.addEventListener('visibilitychange', onVis);
    this.unsub.push(() => document.removeEventListener('visibilitychange', onVis));
  }

  // ---------- creation ----------

  static startLocal(config: Partial<GameConfig>, levels: BotLevel[]): Session {
    const seed = (Math.random() * 2 ** 32) >>> 0;
    const host = new LocalHost({ seed, config: { ...config, speed: profile.value.speed } });
    const token = randomToken();
    const s = new Session('local', host, token, null);
    s.pendingBots = [...levels];
    host.connect();
    s.join();
    return s;
  }

  static continueLocal(): Session | null {
    const save = loadSave();
    if (!save) return null;
    let host: LocalHost;
    try {
      host = LocalHost.restore(save.snapshot);
    } catch {
      clearSave();
      return null;
    }
    host.state.config.speed = profile.value.speed;
    const s = new Session('local', host, save.token, null);
    host.connect();
    s.join();
    return s;
  }

  static openOnline(code: string, created = false): Session {
    const host = net.openRoom(code);
    let token = profile.value.tokens[code];
    if (!token) {
      token = randomToken();
      setProfile((p) => withToken(p, code, token!));
    }
    const s = new Session('online', host, token, code);
    s.created = created;
    tokiEvent(created ? 'room-opened' : 'room-joined');
    void Promise.resolve(host.connect()).then(() => s.join());
    return s;
  }

  private join(): void {
    const p = profile.value;
    const st = p.stats;
    this.host.send({
      type: 'join',
      name: p.name.trim() || t('namePlaceholder'),
      token: this.token,
      piece: usablePiece(p.piece, st),
      color: p.color,
      dice: usableDice(p.dice, st),
      table: usableTable(p.table, st),
    });
  }

  /** The dice look of a seat (computers and older rooms: the plain dice). */
  diceOf(playerId: string): DiceLook {
    if (playerId === this.seatId) return usableDice(profile.value.dice, profile.value.stats);
    return this.lobby?.seats.find((x) => x.id === playerId)?.dice ?? 'ivory';
  }

  /** The table this room plays on: the host's (our own in local games). */
  tableLook(): TableLook {
    if (this.kind === 'local') return usableTable(profile.value.table, profile.value.stats);
    const host = this.lobby?.seats.find((x) => x.id === this.lobby?.hostSeat);
    return host?.table ?? 'oak';
  }

  // ---------- tips of the guided first games ----------

  /** Show a tip once (per player, ever), replacing the one on screen. */
  offerTip(id: string, key: TextKey): void {
    const p = profile.value;
    if (!p.showTips || p.tips.includes(id) || this.tip?.id === id) return;
    this.tip = { id, key, n: nextId++ };
    setProfile((x) => ({ ...x, tips: [...x.tips.filter((y) => y !== id), id].slice(-40) }));
    this.bump();
  }

  dismissTip(): void {
    this.tip = null;
    this.bump();
  }

  /** Tips for the decision on screen (called when the board has caught up). */
  checkTips(view: GameView): void {
    const me = this.seatId;
    const p = me ? playerById(view, me) : undefined;
    if (!me || !p || p.bankrupt || view.phase.kind === 'gameOver') return;
    const ph = view.phase;
    const isCur = currentPlayer(view).id === me;
    const full = boardOf(view).districts.some((d) => ownsDistrict(view, d.id, me));
    if (ph.kind === 'roll' && isCur) {
      if (p.impounded) this.offerTip('impound', 'tip_impound');
      else if (view.round <= 2) this.offerTip('start', view.config.quick ? 'tip_start_quick' : view.config.endMode === 'rounds' ? 'tip_start_rounds' : 'tip_start_classic');
      else if (view.round >= 4 && !full && ownedFields(view, me).length >= 2) this.offerTip('trade', 'tip_trade');
    } else if (ph.kind === 'buy' && isCur) this.offerTip('buy', 'tip_buy');
    else if (ph.kind === 'auction' && ph.bidders.includes(me)) this.offerTip('auction', 'tip_auction');
    else if (ph.kind === 'debt' && ph.debtor === me) this.offerTip('debt', 'tip_debt');
    else if (ph.kind === 'endTurn' && isCur) {
      const rule = boardOf(view).rule;
      if (full) this.offerTip('district', 'tip_district');
      else if (rule) this.offerTip(rule, RULE_TIP[rule]);
    }
  }

  // ---------- incoming ----------

  private onMessage(m: HostMessage): void {
    switch (m.type) {
      case 'welcome':
        this.seatId = m.seatId;
        if (this.kind === 'online' && this.code) tokiCall((tk) => tk.room?.(this.code));
        if (this.pendingBots.length) {
          for (const level of this.pendingBots) this.send({ type: 'addBot', level });
          this.pendingBots = [];
          this.send({ type: 'start' });
        }
        break;
      case 'lobby': {
        const first = !this.lobby;
        this.lobby = { phase: m.phase, seats: m.seats, hostSeat: m.hostSeat, config: m.config };
        if (first && this.created && m.phase === 'lobby' && m.hostSeat === this.seatId) this.send({ type: 'setConfig', config: setupConfig() });
        stage.scene?.setTableLook(this.tableLook());
        break;
      }
      case 'update':
        this.onUpdate(m.view, m.events);
        break;
      case 'timer':
        this.timer = m.kind && m.endsAt !== null ? { kind: m.kind, playerId: m.playerId, endsAt: Date.now() + (m.endsAt - m.now) } : null;
        break;
      case 'error':
        if (['room-full', 'game-running', 'bad-token', 'kicked', 'replaced', 'room-closed', 'bad-code'].includes(m.code)) {
          this.fatal = m.code;
          if (this.kind === 'online') tokiCall((tk) => tk.room?.(null));
        } else if (m.code !== 'illegal' && m.code !== 'rate-limit') {
          const key = `err_${m.code}` as TextKey;
          showToast(t(key) !== key ? t(key) : t('err_generic'));
        }
        break;
      case 'kicked':
        this.fatal = 'kicked';
        tokiCall((tk) => tk.room?.(null));
        break;
    }
    this.bump();
  }

  private onUpdate(view: GameView, events: GameEvent[]): void {
    const me = this.seatId;
    const started = events.find((e) => e.t === 'gameStarted');
    if (started) {
      // a new game (or a rematch) in this session
      this.counted = false;
      this.result = null;
      this.log = [];
      this.lastGameKey = `${view.turns}:${view.seq}`;
      this.queue.clear();
      this.queue.snap(view);
      this.sentOffer = null;
      this.tip = null;
      for (const e of events) this.addLog(e, view);
      stage.scene?.setTableLook(this.tableLook());
      tokiEvent('game-started');
      tokiEvent(view.config.quick ? 'quick-started' : 'custom-started');
      const b = view.config.board;
      if (b === 'seaside' || b === 'ski' || b === 'tech') tokiEvent(`board-${b}`);
    } else {
      this.queue.push({ view, events });
    }
    if (this.kind === 'local' && this.host instanceof LocalHost) {
      if (view.phase.kind === 'gameOver') clearSave();
      else writeSave(this.token, this.host.snapshot());
    }
    if (me) {
      const ach = liveAchievements(events, view, me);
      this.sendAchievements(ach);
      this.statsMoments(events, ach, me);
      // The end also counts when it happened while this player was reconnecting (a resync has
      // no events), as long as this session saw the game running.
      const over = view.phase.kind === 'gameOver';
      if (over && !this.counted && (this.sawRunning || events.some((e) => e.t === 'gameOver'))) this.finishGame(view);
      this.sawRunning = !over;
    }
    // my offer was answered
    if (this.sentOffer && events.some((e) => e.t === 'tradeAccepted' || e.t === 'tradeDeclined')) this.sentOffer = null;
    void this.lastGameKey;
  }

  private sawRunning = false;

  /** Toki stats moments for how far a player gets in a game. */
  private statsMoments(events: GameEvent[], ach: string[], me: string): void {
    for (const e of events) {
      if (e.t === 'diceRolled' && e.playerId === me) tokiEvent('first-roll');
      else if ((e.t === 'bought' || e.t === 'auctionWon') && e.playerId === me) tokiEvent('first-buy');
      else if (e.t === 'rentPaid' && e.to === me) tokiEvent('first-rent');
      else if (e.t === 'built' && e.playerId === me) tokiEvent('first-build');
      else if (e.t === 'tradeAccepted' && (e.offer.from === me || e.offer.to === me)) tokiEvent('first-trade');
      else if (e.t === 'roundStarted' && e.round === 6) tokiEvent('round-6');
      else if (e.t === 'gameOver') {
        tokiEvent('game-finished');
        if (e.winner === me) tokiEvent('game-won');
      }
    }
    if (ach.includes('district')) tokiEvent('district-owned');
  }

  private finishGame(view: GameView): void {
    if (!this.seatId) return;
    this.counted = true;
    const before = profile.value.stats;
    const absent = (this.lobby?.seats ?? []).filter((x) => !x.bot && (x.auto ?? 0) >= ABSENT_AFTER).map((x) => x.id);
    const res = endOfGame(view, { me: this.seatId, online: this.kind === 'online', abandoned: false, absent }, before);
    this.result = res;
    this.tip = null;
    setProfile((p) => ({ ...p, stats: res.stats }));
    if (res.unlocked.length) tokiEvent('look-unlocked');
    for (const s of res.scores) tokiCall((tk) => (s.board ? tk.score?.(s.points, s.board) : tk.score?.(s.points)));
    this.sendAchievements(res.achievements);
  }

  private sendAchievements(ids: string[]): void {
    const sent = profile.value.sent;
    const fresh = ids.filter((id) => !sent.includes(id));
    if (!fresh.length) return;
    for (const id of fresh) tokiCall((tk) => tk.achievement?.(id));
    setProfile((p) => ({ ...p, sent: [...p.sent, ...fresh] }));
  }

  // ---------- for the animator ----------

  addLog(e: GameEvent, display: GameView): void {
    const text = describeEvent(e, display, this.seatId);
    if (!text) return;
    this.log.push({ id: nextId++, text });
    if (this.log.length > 60) this.log.splice(0, this.log.length - 60);
  }

  showCard(c: Omit<CardShow, 'id'> | null): void {
    this.card = c ? { ...c, id: nextId++ } : null;
    this.bump();
  }

  showBanner(text: string, tone: Banner['tone'] = 'info', ms = 2200): void {
    this.banner = { id: nextId++, text, tone };
    if (this.bannerTimer) clearTimeout(this.bannerTimer);
    this.bannerTimer = setTimeout(() => {
      this.banner = null;
      this.bump();
    }, ms);
    this.bump();
  }

  addCashFx(playerId: string, amount: number): void {
    if (!amount) return;
    const fx = { id: nextId++, playerId, amount };
    this.cashFx = [...this.cashFx.slice(-6), fx];
    setTimeout(() => {
      this.cashFx = this.cashFx.filter((x) => x !== fx);
      this.bump();
    }, 1600);
    this.bump();
  }

  /** Animation speed factor from the settings (1 = normal). */
  speedFactor(): number {
    const s = profile.value.speed;
    let f = s === 'slow' ? 1.45 : s === 'fast' ? 0.5 : 1;
    if (reducedMotion()) f *= 0.6;
    return f;
  }

  // ---------- outgoing ----------

  send(msg: ClientMessage): void {
    this.host.send(msg);
  }

  act(a: Omit<Action, 'playerId'> & { type: Exclude<Action['type'], 'timeout'> }): void {
    if (!this.seatId) return;
    this.send({ type: 'action', action: { ...a, playerId: this.seatId } as Action });
  }

  propose(offer: TradeOffer): void {
    this.sentOffer = offer;
    this.act({ type: 'proposeTrade', offer } as never);
    this.bump();
  }

  setSpeed(speed: GameConfig['speed']): void {
    setProfile((p) => ({ ...p, speed }));
    if (this.host instanceof LocalHost) this.host.state.config.speed = speed;
  }

  // ---------- reading ----------

  /** The newest host view (what decisions are based on). */
  get view(): GameView | null {
    return this.queue.latest;
  }

  /** What the screen shows (may lag behind while animating). */
  get display(): GameView | null {
    return this.queue.display;
  }

  /** Decisions can be shown (nothing left to animate). */
  get ready(): boolean {
    return !this.queue.busy && !!this.queue.latest;
  }

  legal(): LegalInfo | null {
    const v = this.view;
    if (!v || !this.seatId) return null;
    return legalActions(v, this.seatId);
  }

  get isHost(): boolean {
    return !!this.lobby && this.lobby.hostSeat === this.seatId;
  }

  bump(): void {
    this.changed.set(this.changed.value + 1);
  }

  // ---------- end ----------

  /** Leave the room/game. Local games stay saved (unless over). */
  leave(): void {
    if (this.kind === 'online') {
      this.send({ type: 'leave' });
      tokiCall((tk) => tk.room?.(null));
    }
    this.close();
  }

  close(): void {
    for (const u of this.unsub) u();
    this.unsub = [];
    this.queue.clear();
    try {
      this.host.close();
    } catch {
      // ignore
    }
    stage.scene?.setHighlight(null);
    stage.scene?.setTableLook(usableTable(profile.value.table, profile.value.stats));
  }
}

/** The rules from the "play vs computers" setup, for a room we open. */
export function setupConfig(): Partial<GameConfig> {
  const su = profile.value.setup;
  const base = { board: su.board, auctions: su.auctions, jackpot: su.jackpot, turnTimer: su.turnTimer };
  // older room servers ignore `quick`: the ending and the money still make it a quick game there
  return su.quick ? { ...base, quick: true, endMode: 'rounds', rounds: QUICK_ROUNDS, startMoney: 'high' } : { ...base, quick: false, endMode: su.endMode, rounds: su.rounds, startMoney: su.startMoney };
}

export const current = new Store<Session | null>(null);

export function setSession(s: Session | null): void {
  const old = current.value;
  if (old && old !== s) old.close();
  current.set(s);
}
