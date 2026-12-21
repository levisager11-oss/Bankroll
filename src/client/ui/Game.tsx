// The in-game HUD over the 3D board: players strip, banners, the action area, side buttons.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { boardOf, currentPlayer, fieldDef, marketNow, playerById, seasonOf, seasonUntil, snowedIn } from '../../engine/rules';
import type { GameView, PlayerState } from '../../engine/types';
import { go, openModal, profile, setProfile, stage, stageReady, ui } from '../app';
import { PLAYER_COLORS } from '../core/colors';
import { NO_STORE, useStore } from '../core/store';
import { current, setSession, type Session } from '../game/session';
import { cardText, deckName, districtName, fieldTitle, lang, money, t } from '../i18n/index';
import { Btn, Countdown, Note, PieceImg } from './common';
import { Icon } from './icons';
import { AuctionPanel, DebtPanel, GameOverPanel, IncomingTrade } from './Panels';

export function useSession(): Session | null {
  const s = useStore(current);
  useStore(s?.changed ?? NO_STORE);
  return s;
}

export function Game() {
  const s = useSession();
  const u = useStore(ui);
  useStore(lang);
  const topRef = useRef<HTMLDivElement>(null);
  const botRef = useRef<HTMLDivElement>(null);
  const [free, setFree] = useState(false);
  // the 3D table may arrive after the game started (it is built after the menus): set it up then
  const ready3d = useStore(stageReady);

  // camera free area = the screen minus the HUD
  useLayoutEffect(() => {
    const sc = stage.scene;
    if (!sc) return;
    const measure = () => {
      const top = topRef.current?.getBoundingClientRect();
      const bot = botRef.current?.getBoundingClientRect();
      const W = window.innerWidth;
      const H = window.innerHeight;
      const side = W > H * 1.25;
      const insets = { top: 0, right: 0, bottom: 0, left: 0 };
      if (side) {
        if (top) insets.left = Math.min(W * 0.35, top.right + 4);
        if (bot && bot.left > W * 0.45) insets.right = Math.min(W * 0.45, W - bot.left + 4);
        else if (bot) insets.bottom = Math.min(H * 0.5, H - bot.top);
      } else {
        if (top) insets.top = Math.min(H * 0.3, top.bottom);
        if (bot) insets.bottom = Math.min(H * 0.68, H - bot.top);
      }
      sc.rig.setInsets(insets);
      sc.invalidate();
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (topRef.current) ro.observe(topRef.current);
    if (botRef.current) ro.observe(botRef.current);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [s, ready3d]);

  useEffect(() => {
    const sc = stage.scene;
    if (!sc) return;
    sc.rig.idleSpin = false;
    const prev = sc.rig.onModeChange;
    sc.rig.onModeChange = (m) => {
      setFree(m === 'free');
      sc.invalidate();
    };
    sc.onFieldTap = (f) => {
      if (f !== null) openModal({ k: 'deed', field: f });
    };
    return () => {
      sc.rig.onModeChange = prev;
      sc.onFieldTap = () => {};
    };
  }, [ready3d]);

  const view = s?.view ?? null;
  const display = s?.display ?? null;
  const ready = !!s?.ready;
  const me = s?.seatId ?? null;

  // highlight: open deed card, else the field of the current decision
  const deedField = u.modal?.k === 'deed' ? u.modal.field : null;
  const ph = view?.phase;
  const decisionField = ready && ph && (ph.kind === 'buy' || ph.kind === 'auction') ? ph.field : null;
  useEffect(() => {
    stage.scene?.setHighlight(deedField ?? decisionField);
  }, [deedField, decisionField, ready3d]);

  // when a decision of mine shows up, look at it (and explain it the first times)
  const myTurnKey = ready && view && me ? `${view.seq}:${ph?.kind}` : '';
  useEffect(() => {
    const sc = stage.scene;
    if (s && view && ready) s.checkTips(view);
    if (!sc || !view || !me || !ready) return;
    const mine = view.pending.some((p) => p.playerId === me);
    if (!mine) return;
    if (ph?.kind === 'buy' || ph?.kind === 'auction') sc.focusField(ph.field);
    else {
      const p = playerById(view, me);
      if (p && !p.bankrupt && (ph?.kind === 'roll' || ph?.kind === 'endTurn')) sc.focusField(p.position);
    }
  }, [myTurnKey, ready3d]);

  if (!s) return null;
  if (s.fatal) {
    return (
      <div class="screen">
        <div class="panel paper panel-small">
          <p class="error" role="alert" data-testid="fatal-error">
            {t(`err_${s.fatal}` as never) || t('err_generic')}
          </p>
          <Btn
            kind="primary"
            wide
            onClick={() => {
              setSession(null);
              go('title');
            }}
          >
            {t('toTitle')}
          </Btn>
        </div>
      </div>
    );
  }
  if (!view || !display) {
    return (
      <div class="screen">
        <div class="panel paper panel-small">
          <p class="center">{s.netStatus === 'reconnecting' ? t('reconnecting') : t('loading')}</p>
        </div>
      </div>
    );
  }
  const over = ready && view.phase.kind === 'gameOver';
  return (
    <div class={`hud ${free ? 'hud-free' : ''}`}>
      <div class="hud-top" ref={topRef}>
        <PlayersStrip s={s} view={display} />
        <div class="hud-top-btns">
          <button type="button" class="round-btn" aria-label={t('menu')} title={t('menu')} onClick={() => openModal({ k: 'menu' })} data-testid="btn-menu">
            <Icon name="menu" />
          </button>
        </div>
      </div>
      <InfoLine view={display} />
      {s.netStatus === 'reconnecting' && <div class="net-warn" role="status">{t('reconnecting')}</div>}
      <BannerView s={s} />
      <CardOverlay s={s} />
      <div class="side-btns">
        {free && (
          <button type="button" class="round-btn follow-btn" onClick={() => stage.scene?.rig.follow()} aria-label={t('follow')} data-testid="btn-follow">
            <Icon name="target" />
            <span>{t('follow')}</span>
          </button>
        )}
        <button
          type="button"
          class="round-btn"
          aria-label={t('overview')}
          title={t('overview')}
          onClick={() => {
            const sc = stage.scene;
            if (!sc) return;
            if (sc.rig.mode !== 'follow') sc.rig.follow();
            const p = me ? playerById(view, me) : currentPlayer(view);
            sc.focusOverview(p?.position ?? 0);
          }}
          data-testid="btn-overview"
        >
          <Icon name="map" />
        </button>
        <button type="button" class="round-btn" aria-label={t('log')} title={t('log')} onClick={() => openModal({ k: 'log' })} data-testid="btn-log">
          <Icon name="receipt" />
        </button>
        <SoundBtn />
      </div>
      <LogPanel s={s} />
      <div class={`hud-bottom ${over ? 'hud-bottom-over' : ''}`} ref={botRef}>
        {s.tip && !over && <CoachTip s={s} />}
        {over ? <GameOverPanel s={s} view={view} /> : <ActionArea s={s} view={view} ready={ready} />}
      </div>
    </div>
  );
}

function SoundBtn() {
  const p = useStore(profile);
  return (
    <button type="button" class="round-btn" aria-label={p.sound ? t('mute') : t('unmute')} title={p.sound ? t('mute') : t('unmute')} onClick={() => setProfile((x) => ({ ...x, sound: !x.sound }))} data-testid="btn-sound">
      <Icon name={p.sound ? 'sound' : 'mute'} />
    </button>
  );
}

function PlayersStrip(props: { s: Session; view: GameView }) {
  const { s, view } = props;
  const cur = currentPlayer(view);
  const lobby = s.lobby;
  return (
    <div class="players" data-testid="players">
      {view.players.map((p) => {
        const seat = lobby?.seats.find((x) => x.id === p.id);
        const away = seat && !seat.bot && (seat.away || !seat.connected);
        const fx = s.cashFx.filter((x) => x.playerId === p.id);
        const active = p.id === cur.id && view.phase.kind !== 'gameOver';
        return (
          <div class={`pchip ${active ? 'pchip-active' : ''} ${p.bankrupt ? 'pchip-out' : ''} ${p.id === s.seatId ? 'pchip-me' : ''}`} style={{ '--pc': PLAYER_COLORS[p.color] }} data-testid={`pchip-${p.id}`}>
            <span class="pchip-token">
              <PieceImg piece={p.piece} color={p.color} size={34} />
              {active && (
                <span class="turn-mark" title={t('yourTurn')}>
                  <Icon name="pawn" size={18} />
                </span>
              )}
            </span>
            <div class="pchip-text">
              <div class="pchip-name">
                {p.name}
                {p.bot && (
                  <span class="mini" title={t('computerBadge')}>
                    <Icon name="robot" size={14} />
                  </span>
                )}
                {away && (
                  <span class="mini" title={t('awayBadge')}>
                    <Icon name="zzz" size={14} />
                  </span>
                )}
              </div>
              {p.bankrupt ? <span class="out-tag">{t('bankruptTag')}</span> : <Note amount={p.cash} small stack count />}
            </div>
            {p.id === s.seatId && <span class="you-stamp">{t('youBadge')}</span>}
            {fx.map((x) => (
              <span key={x.id} class={`cash-fx ${x.amount > 0 ? 'cash-plus' : 'cash-minus'}`}>
                {x.amount > 0 ? '+' : '−'}
                {money(Math.abs(x.amount)).replace('−', '')}
              </span>
            ))}
          </div>
        );
      })}
    </div>
  );
}

function InfoLine(props: { view: GameView }) {
  const v = props.view;
  const cap = v.config.endMode === 'rounds' ? v.config.rounds : 0;
  const b = boardOf(v);
  const mood = b.rule === 'market' ? marketNow(v) : null;
  const snowed = b.rule === 'snow' ? b.districts.filter((d) => d.fields.some((i) => snowedIn(v, i))) : [];
  return (
    <div class="info-line" data-testid="info-line">
      <span>{cap ? t('roundOf', { n: v.round, m: cap }) : t('round', { n: v.round })}</span>
      {v.config.jackpot && (
        <span>
          <Icon name="tree" size={14} /> {t('jackpotPot', { amount: money(v.jackpot) })}
        </span>
      )}
      {b.rule === 'seasons' && (
        <span class={`rule-chip rule-${seasonOf(v.round)}`} data-testid="rule-chip">
          <Icon name={seasonOf(v.round) === 'summer' ? 'sun' : 'snow'} size={14} /> {t('seasonLine', { season: t(`season_${seasonOf(v.round)}`), n: seasonUntil(v.round) })}
        </span>
      )}
      {mood && v.market && (
        <span class={`rule-chip rule-${mood}`} data-testid="rule-chip">
          <Icon name={mood === 'boom' ? 'chartUp' : 'chartDown'} size={14} /> {t('marketLine', { mood: t(`market_${mood}`), n: v.market.until })}
        </span>
      )}
      {snowed.length > 0 && (
        <span class="rule-chip rule-snow" data-testid="rule-chip">
          <Icon name="snow" size={14} /> {t('snowLine', { list: snowed.map((d) => districtName(d.id)).join(', ') })}
        </span>
      )}
    </div>
  );
}

/** A tip of the guided first games, above the action area. */
function CoachTip(props: { s: Session }) {
  const tip = props.s.tip!;
  const v = props.s.view;
  return (
    <div class="coach" role="status" key={tip.n} data-testid="coach-tip">
      <span class="coach-icon" aria-hidden="true">
        <Icon name="bulb" size={22} />
      </span>
      <p>{t(tip.key, { n: v?.config.rounds ?? 12 })}</p>
      <div class="coach-btns">
        <button type="button" class="coach-ok" onClick={() => props.s.dismissTip()} data-testid="tip-ok">
          {t('gotIt')}
        </button>
        <button
          type="button"
          class="coach-off"
          onClick={() => {
            setProfile((x) => ({ ...x, showTips: false }));
            props.s.dismissTip();
          }}
          data-testid="tip-off"
        >
          {t('tipsOff')}
        </button>
      </div>
    </div>
  );
}

function BannerView(props: { s: Session }) {
  const b = props.s.banner;
  if (!b) return null;
  return (
    <div key={b.id} class={`banner banner-${b.tone}`} role="status" data-testid="banner">
      {b.text}
    </div>
  );
}

function CardOverlay(props: { s: Session }) {
  const c = props.s.card;
  const l = useStore(lang);
  if (!c) return null;
  const txt = cardText(l, c.card);
  const who = props.s.display?.players.find((p) => p.id === c.playerId);
  return (
    <div class="card-overlay" onClick={() => props.s.showCard(null)} data-testid="card-overlay">
      <div class={`game-card game-card-${c.deck}`} key={c.id}>
        <div class="game-card-back" aria-hidden="true">
          <span class="game-card-q">?</span>
          <span class="game-card-backname">{deckName(c.deck, l)}</span>
        </div>
        <div class="game-card-front">
          <div class="game-card-deck">
            <Icon name={c.deck === 'luck' ? 'star' : 'receipt'} size={18} />
            {deckName(c.deck, l)}
          </div>
          <div class="game-card-title">{txt.title}</div>
          <div class="game-card-text">{txt.text}</div>
          {who && <div class="game-card-who">{who.name}</div>}
        </div>
      </div>
    </div>
  );
}

function LogPanel(props: { s: Session }) {
  const lines = props.s.log.slice(-5);
  return (
    <div class="log-panel" aria-hidden="true">
      {lines.length > 0 && (
        <div class="receipt">
          {lines.map((l) => (
            <div key={l.id}>{l.text}</div>
          ))}
        </div>
      )}
    </div>
  );
}

/** The current decision (or whose turn it is). */
function ActionArea(props: { s: Session; view: GameView; ready: boolean }) {
  const { s, view, ready } = props;
  const me = s.seatId;
  const mine = me ? playerById(view, me) : undefined;
  const cur = currentPlayer(view);
  const ph = view.phase;
  const timer = s.timer;
  const statusFor = (p: PlayerState) => (p.id === me ? t('yourTurn') : p.bot ? t('thinking', { name: p.name }) : t('turnOf', { name: p.name }));
  // bids arrive quickly one after another: keep the auction panel up while they animate
  if (ph.kind === 'auction' && !mine?.bankrupt && (ready || s.display?.phase.kind === 'auction')) return <AuctionPanel s={s} view={view} />;
  if (!ready) {
    return (
      <div class="action paper action-status">
        <StatusLine text={statusFor(cur)} player={cur} />
      </div>
    );
  }
  if (mine?.bankrupt) {
    return (
      <div class="action paper">
        <p class="center">{t('bankruptOut')}</p>
        <StatusLine text={statusFor(cur)} player={cur} />
      </div>
    );
  }
  if (ph.kind === 'debt' && ph.debtor === me) return <DebtPanel s={s} view={view} />;
  if (ph.kind === 'trade') {
    if (ph.offer.to === me) return <IncomingTrade s={s} view={view} />;
    const from = playerById(view, ph.offer.from);
    const to = playerById(view, ph.offer.to);
    return (
      <div class="action paper action-status">
        <StatusLine text={ph.offer.from === me ? t('waitAnswer', { name: to?.name ?? '' }) : t('ev_tradeProposed', { from: from?.name ?? '', to: to?.name ?? '' })} player={to ?? cur} />
        {timer?.kind === 'trade' && <Countdown endsAt={timer.endsAt} />}
      </div>
    );
  }
  const L = s.legal();
  const myTurn = cur.id === me && L;
  if (!myTurn || !L) {
    const debtor = ph.kind === 'debt' ? playerById(view, ph.debtor) : undefined;
    return (
      <div class="action paper action-status">
        <StatusLine text={debtor ? t('ev_debt', { name: debtor.name, amount: money(ph.kind === 'debt' ? ph.amount : 0) }) : statusFor(cur)} player={debtor ?? cur} />
        {timer?.kind === 'turn' && <Countdown endsAt={timer.endsAt} />}
      </div>
    );
  }
  const manage = (
    <div class="action-secondary">
      <Btn small onClick={() => openModal({ k: 'fields' })} testid="btn-my-fields">
        <Icon name="houses" size={20} /> {t('myFields')}
      </Btn>
      {L.trade && L.trade.left > 0 && (
        <Btn small onClick={() => openModal({ k: 'trade' })} testid="btn-trade">
          <Icon name="trade" size={20} /> {t('trade')}
        </Btn>
      )}
    </div>
  );
  const turnTimer = timer?.kind === 'turn' && timer.playerId === me ? <Countdown endsAt={timer.endsAt} /> : null;
  if (ph.kind === 'roll' && L.roll) {
    const impounded = mine?.impounded;
    return (
      <div class="action paper" data-testid="action-roll">
        <div class="action-head">
          <b>{view.turn.doubles > 0 ? t('rollAgain') : t('yourTurn')}</b>
          {turnTimer}
        </div>
        {impounded && <p class="hint">{t('impoundedInfo')}</p>}
        <div class="action-main">
          <Btn kind="primary" big wide onClick={() => s.act({ type: 'roll' })} testid="btn-roll">
            <Icon name="dice" size={28} /> {impounded ? t('rollDoubles', { n: (mine?.impoundTries ?? 0) + 1 }) : t('roll')}
          </Btn>
        </div>
        {impounded && (L.payFine !== null || L.usePass) && (
          <div class="action-row">
            {L.payFine !== null && (
              <Btn onClick={() => s.act({ type: 'payFine' })} testid="btn-pay-fine">
                <Icon name="cash" /> {t('payFine', { amount: money(L.payFine) })}
              </Btn>
            )}
            {L.usePass && (
              <Btn kind="gold" onClick={() => s.act({ type: 'usePass' })} testid="btn-use-pass">
                <Icon name="ticket" /> {t('usePass')}
              </Btn>
            )}
          </div>
        )}
        {manage}
      </div>
    );
  }
  if (ph.kind === 'buy' && L.buy) {
    const def = fieldDef(view, ph.field);
    const dist = def.district ? boardOf(view).districts.find((d) => d.id === def.district) : undefined;
    return (
      <div class="action paper" data-testid="action-buy">
        <div class="action-head">
          <button type="button" class="mini-deed" style={{ '--dc': dist?.color ?? '#7a6a58' }} onClick={() => openModal({ k: 'deed', field: ph.field })} data-testid="btn-buy-deed">
            <span class="mini-deed-band" />
            <span>{t('buyQuestion', { field: fieldTitle(def) })}</span>
            <span class="mini-deed-info">
              <Icon name="info" size={20} />
            </span>
          </button>
          {turnTimer}
        </div>
        <div class="action-row">
          <Btn kind="primary" big disabled={!L.buy.affordable} onClick={() => s.act({ type: 'buy' })} testid="btn-buy">
            <Icon name="key" size={24} /> {t('buyFor', { amount: money(L.buy.price) })}
          </Btn>
          <Btn big onClick={() => s.act({ type: 'decline' })} testid="btn-decline">
            {view.config.auctions ? (
              <>
                <Icon name="gavel" size={24} /> {t('toAuction')}
              </>
            ) : (
              t('skipBuy')
            )}
          </Btn>
        </div>
        {!L.buy.affordable && <p class="hint">{t('notEnough')} · {t('raiseHint')}</p>}
        <div class="action-secondary">
          <Btn small onClick={() => openModal({ k: 'fields' })} testid="btn-my-fields">
            <Icon name="houses" size={20} /> {t('myFields')}
          </Btn>
        </div>
      </div>
    );
  }
  if (ph.kind === 'endTurn' && L.endTurn) {
    return (
      <div class="action paper" data-testid="action-end">
        <div class="action-head">
          <b>{t('yourTurn')}</b>
          {turnTimer}
        </div>
        <div class="action-main">
          <Btn kind="primary" big wide onClick={() => s.act({ type: 'endTurn' })} testid="btn-end-turn">
            <Icon name="check" size={24} /> {t('endTurn')}
          </Btn>
        </div>
        {manage}
      </div>
    );
  }
  return (
    <div class="action paper action-status">
      <StatusLine text={statusFor(cur)} player={cur} />
    </div>
  );
}

function StatusLine(props: { text: string; player: PlayerState }) {
  const p = props.player;
  return (
    <div class="status-line" data-testid="status-line">
      <PieceImg piece={p.piece} color={p.color} size={28} />
      <span>{props.text}</span>
      {p.bot && <span class="dots" aria-hidden="true" />}
    </div>
  );
}
