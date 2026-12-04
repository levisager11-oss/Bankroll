// One game connection (local against computers, or an online room): talks to the GameHost,
// keeps the lobby, plays updates through the event queue, saves, and reports to Toki.
import { legalActions } from '../../engine/legal';
import type { Action, BotLevel, GameConfig, GameEvent, GameView, LegalInfo, TradeOffer } from '../../engine/types';
import type { ClientMessage, GameHost, HostMessage, SeatInfo, TimerKind } from '../../host/protocol';
import { LocalHost } from '../../host/localHost';
import type { NetStatus, OnlineHost } from '../../net/types';
import { profile, reducedMotion, setProfile, showToast, stage } from '../app';
import { EventQueue } from '../core/eventQueue';
import { randomToken, withToken } from '../core/profile';
import { ABSENT_AFTER, endOfGame, liveAchievements, type GameResult } from '../core/rewards';
import { clearSave, loadSave, writeSave } from '../core/save';
import { Store } from '../core/store';
import { tokiCall } from '../core/toki';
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

  static openOnline(code: string): Session {
    const host = net.openRoom(code);
    let token = profile.value.tokens[code];
    if (!token) {
      token = randomToken();
      setProfile((p) => withToken(p, code, token!));
    }
    const s = new Session('online', host, token, code);
    void Promise.resolve(host.connect()).then(() => s.join());
    return s;
  }

  private join(): void {
    const p = profile.value;
    this.host.send({ type: 'join', name: p.name.trim() || t('namePlaceholder'), token: this.token, piece: p.piece, color: p.color });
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
      case 'lobby':
        this.lobby = { phase: m.phase, seats: m.seats, hostSeat: m.hostSeat, config: m.config };
        break;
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
      for (const e of events) this.addLog(e, view);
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

  private finishGame(view: GameView): void {
    if (!this.seatId) return;
    this.counted = true;
    const before = profile.value.stats;
    const absent = (this.lobby?.seats ?? []).filter((x) => !x.bot && (x.auto ?? 0) >= ABSENT_AFTER).map((x) => x.id);
    const res = endOfGame(view, { me: this.seatId, online: this.kind === 'online', abandoned: false, absent }, before);
    this.result = res;
    setProfile((p) => ({ ...p, stats: res.stats }));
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
  }
}

export const current = new Store<Session | null>(null);

export function setSession(s: Session | null): void {
  const old = current.value;
  if (old && old !== s) old.close();
  current.set(s);
}
