// Online play: create or join a room, and the lobby with seats and host controls.
import { useEffect, useState } from 'preact/hooks';
import type { BotLevel, ColorId, PieceId } from '../../engine/types';
import { go, openModal, profile, setProfile, showToast } from '../app';
import { NO_STORE, Store, useStore } from '../core/store';
import { tokiCall } from '../core/toki';
import { current, Session, setSession } from '../game/session';
import { lang, t, type TextKey } from '../i18n/index';
import { net } from '../net/index';
import { Btn, Field, PieceImg, Seg } from './common';
import { Icon } from './icons';
import { ProfileEditor, RulesEditor } from './Editors';

const clean = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);

export function errText(code: string): string {
  const key = `err_${code}` as TextKey;
  const s = t(key);
  return s === key ? t('err_generic') : s;
}

/** Create a room with the default rules and go to its lobby. Returns the code. */
export async function createRoom(): Promise<string | null> {
  try {
    const code = await net.newRoomCode();
    setSession(Session.openOnline(code, true));
    go('lobby');
    return code;
  } catch {
    showToast(t('err_network'));
    return null;
  }
}

/** Join a room by code (with the saved seat token when we were in it before). */
export async function joinRoom(raw: string): Promise<string | null> {
  const code = clean(raw);
  if (code.length < 4) return 'bad-code';
  const known = !!profile.value.tokens[code];
  if (!known) {
    try {
      if (net.roomInfo) {
        const info = await net.roomInfo(code);
        if (!info.exists) return 'not_found';
        if (info.phase === 'game') return 'game-running';
        if (info.full) return 'room-full';
      } else if (!(await net.roomExists(code))) return 'not_found';
    } catch {
      return 'network';
    }
  }
  setSession(Session.openOnline(code));
  go('lobby');
  return null;
}

/** Error of a join started outside this screen (?room=CODE). */
export const startJoinError = new Store<string | null>(null);

export function Online(props: { initialCode?: string }) {
  const p = useStore(profile);
  const early = useStore(startJoinError);
  useStore(lang);
  const [code, setCode] = useState(props.initialCode ?? '');
  const [busy, setBusy] = useState(false);
  const [err0, setErr] = useState<string | null>(null);
  const err = err0 ?? early;
  const recent = Object.keys(p.tokens).slice(-1)[0];
  const join = async (c = code) => {
    setBusy(true);
    setErr(null);
    startJoinError.set(null);
    const e = await joinRoom(c);
    setBusy(false);
    if (e) setErr(e);
  };
  return (
    <div class="screen">
      <div class="panel paper" data-cover="menu">
        <div class="panel-head">
          <Btn small kind="ghost" onClick={() => go('title')} testid="btn-back">
            <Icon name="back" size={18} /> {t('back')}
          </Btn>
          <h2>{t('onlineTitle')}</h2>
        </div>
        <div class="panel-body">
          <div class="online-box">
            <Btn
              kind="primary"
              big
              wide
              disabled={busy}
              testid="btn-create-room"
              onClick={async () => {
                setBusy(true);
                await createRoom();
                setBusy(false);
              }}
            >
              <Icon name="spark" /> {t('createRoom')}
            </Btn>
            <p class="hint">{t('createInfo')}</p>
          </div>
          <div class="online-box online-join">
            <h3>
              <Icon name="ticket" /> {t('joinRoom')}
            </h3>
            <div class="join-row">
              <input
                class="text-input code-input"
                value={code}
                maxLength={8}
                placeholder="ABCDE"
                aria-label={t('roomCode')}
                autocapitalize="characters"
                autocomplete="off"
                spellcheck={false}
                data-testid="code-input"
                onInput={(e) => setCode(clean((e.currentTarget as HTMLInputElement).value))}
                onKeyDown={(e) => e.key === 'Enter' && code.length >= 4 && join()}
              />
              <Btn kind="primary" disabled={busy || code.length < 4} onClick={() => join()} testid="btn-join">
                {t('join')}
              </Btn>
            </div>
            {err && (
              <p class="error" role="alert" data-testid="join-error">
                {errText(err)}
              </p>
            )}
            {busy && <p class="hint">{t('connecting')}</p>}
            {recent && recent !== code && (
              <Btn small onClick={() => join(recent)} testid="btn-rejoin">
                <Icon name="again" size={18} /> {t('rejoin')} {recent}
              </Btn>
            )}
          </div>
          <Field label={t('yourName')}>
            <input class="text-input" maxLength={20} value={p.name} placeholder={t('namePlaceholder')} onInput={(e) => setProfile((x) => ({ ...x, name: (e.currentTarget as HTMLInputElement).value }))} />
          </Field>
        </div>
      </div>
    </div>
  );
}

function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text).then(() => true, () => fallbackCopy(text));
  } catch {
    // fall through
  }
  return Promise.resolve(fallbackCopy(text));
}

function fallbackCopy(text: string): boolean {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

export function Lobby() {
  const s = useStore(current);
  useStore(lang);
  const p = useStore(profile);
  useStore(s?.changed ?? NO_STORE);
  const [copyMsg, setCopyMsg] = useState<string | null>(null);
  const [botLevel, setBotLevel] = useState<BotLevel>('normal');
  useEffect(() => {
    if (s?.lobby?.phase === 'game') go('game');
  }, [s?.lobby?.phase]);
  if (!s) return null;
  const leave = () => {
    s.leave();
    setSession(null);
    go('online');
  };
  if (s.fatal) {
    return (
      <div class="screen">
        <div class="panel paper panel-small" data-cover="menu">
          <h2>{t('onlineTitle')}</h2>
          <p class="error" role="alert" data-testid="fatal-error">
            {errText(s.fatal)}
          </p>
          <Btn kind="primary" wide onClick={leave} testid="btn-fatal-back">
            {t('back')}
          </Btn>
        </div>
      </div>
    );
  }
  const lb = s.lobby;
  if (!lb || !s.seatId) {
    return (
      <div class="screen">
        <div class="panel paper panel-small" data-cover="menu">
          <p class="center">{s.netStatus === 'reconnecting' ? t('reconnecting') : t('connecting')}</p>
          <Btn wide onClick={leave}>
            {t('cancel')}
          </Btn>
        </div>
      </div>
    );
  }
  const me = lb.seats.find((x) => x.id === s.seatId);
  const isHost = s.isHost;
  const takenPieces = lb.seats.filter((x) => x.id !== s.seatId).map((x) => x.piece) as PieceId[];
  const takenColors = lb.seats.filter((x) => x.id !== s.seatId).map((x) => x.color) as ColorId[];
  const code = s.code ?? '';
  const invite = t('inviteText', { code });
  const share = async () => {
    const url = (() => {
      try {
        const u = new URL(location.href);
        u.search = `?room=${code}`;
        return u.toString();
      } catch {
        return '';
      }
    })();
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Bankroll', text: invite, url: url || undefined });
        return;
      }
    } catch {
      // cancelled or blocked: copy instead
    }
    const ok = await copyText(`${invite}${url ? ` ${url}` : ''}`);
    setCopyMsg(ok ? t('copied') : t('copyFailed'));
  };
  return (
    <div class="screen">
      <div class="panel paper" data-cover="menu">
        <div class="panel-head">
          <Btn small kind="ghost" onClick={leave} testid="btn-leave-room">
            <Icon name="back" size={18} /> {t('leaveRoom')}
          </Btn>
          <h2>{t('lobby')}</h2>
        </div>
        <div class="panel-body">
          {s.netStatus === 'reconnecting' && <p class="warn">{t('reconnecting')}</p>}
          <div class="room-code-box">
            <div class="ticket">
            <div class="ticket-main">
              <div class="ticket-label">{t('invite')}</div>
              <div class="room-code" data-testid="room-code">
                {code}
              </div>
            </div>
            <div class="ticket-stub" aria-hidden="true">
              <Icon name="people" size={22} />
              <b>2–8</b>
            </div>
            </div>
            <div class="menu-row">
              <Btn
                small
                onClick={async () => {
                  const ok = await copyText(code);
                  setCopyMsg(ok ? t('copied') : t('copyFailed'));
                }}
                testid="btn-copy-code"
              >
                <Icon name="copy" size={20} /> {t('copy')}
              </Btn>
              <Btn small onClick={share} testid="btn-share">
                <Icon name="share" size={20} /> {t('share')}
              </Btn>
            </div>
            {copyMsg && (
              <p class="hint" role="status">
                {copyMsg}
              </p>
            )}
            {copyMsg === t('copyFailed') && <input class="text-input" readOnly value={invite} onFocus={(e) => (e.currentTarget as HTMLInputElement).select()} />}
          </div>
          <h3>
            {t('players')} ({lb.seats.length}/8)
          </h3>
          <ul class="seat-list" data-testid="seat-list">
            {lb.seats.map((seat) => (
              <li class={`seat ${seat.id === s.seatId ? 'seat-me' : ''}`}>
                <PieceImg piece={seat.piece} color={seat.color} size={40} />
                <span class="seat-name">
                  {seat.bot && isHost && <Icon name="robot" size={18} />}
                  {seat.name}
                  <span class="badges">
                    {seat.id === lb.hostSeat && <span class="badge">{t('hostBadge')}</span>}
                    {seat.id === s.seatId && <span class="badge badge-me">{t('youBadge')}</span>}
                    {seat.bot && !isHost && (
                      <span class="badge">
                        <Icon name="robot" size={14} /> {t(`level_${seat.bot}`)}
                      </span>
                    )}
                    {!seat.bot && !seat.connected && <span class="badge badge-away">{t('awayBadge')}</span>}
                  </span>
                </span>
                {isHost && seat.bot && (
                  <span class="seat-tools">
                    <Seg value={seat.bot} onChange={(level) => s.send({ type: 'setBotLevel', seatId: seat.id, level })} options={(['easy', 'normal', 'hard'] as const).map((x) => ({ value: x, label: t(`level_${x}`).slice(0, 1) }))} />
                    <button type="button" class="icon-btn" aria-label={t('remove')} onClick={() => s.send({ type: 'removeBot', seatId: seat.id })} data-testid={`remove-${seat.id}`}>
                      <Icon name="close" size={18} />
                    </button>
                  </span>
                )}
                {isHost && !seat.bot && seat.id !== s.seatId && (
                  <button
                    type="button"
                    class="icon-btn"
                    aria-label={t('kick')}
                    data-testid={`kick-${seat.id}`}
                    onClick={() => openModal({ k: 'confirm', text: t('kickConfirm', { name: seat.name }), danger: true, yesLabel: t('kick'), yes: () => s.send({ type: 'kick', seatId: seat.id }) })}
                  >
                    <Icon name="close" size={18} />
                  </button>
                )}
              </li>
            ))}
          </ul>
          {isHost && lb.seats.length < 8 && (
            <div class="menu-row add-bot">
              <Seg value={botLevel} onChange={setBotLevel} options={(['easy', 'normal', 'hard'] as const).map((x) => ({ value: x, label: t(`level_${x}`) }))} />
              <Btn small onClick={() => s.send({ type: 'addBot', level: botLevel })} testid="btn-add-bot">
                <Icon name="plus" size={18} /> {t('addComputer')}
              </Btn>
            </div>
          )}
          {me && (
            <details class="me-editor" open={!p.name}>
              <summary>
                <PieceImg piece={me.piece} color={me.color} size={30} /> <span>{t('editMe')}</span>
              </summary>
              <ProfileEditor
                name={me.name}
                piece={me.piece}
                color={me.color}
                takenPieces={takenPieces}
                takenColors={takenColors}
                onName={(name) => {
                  setProfile((x) => ({ ...x, name }));
                  s.send({ type: 'setSeat', name });
                }}
                onPiece={(piece) => {
                  setProfile((x) => ({ ...x, piece }));
                  s.send({ type: 'setSeat', piece });
                }}
                onColor={(color) => {
                  setProfile((x) => ({ ...x, color }));
                  s.send({ type: 'setSeat', color });
                }}
              />
            </details>
          )}
          <h3>{t('rules')}</h3>
          {!isHost && <p class="hint">{t('rulesHostOnly')}</p>}
          <RulesEditor value={lb.config} disabled={!isHost} onChange={(c) => s.send({ type: 'setConfig', config: c })} />
        </div>
        <div class="panel-foot">
          {isHost ? (
            <>
              {lb.seats.length < 2 && <p class="hint center">{t('needTwo')}</p>}
              <Btn kind="primary" big wide disabled={lb.seats.length < 2} onClick={() => s.send({ type: 'start' })} testid="btn-start-online">
                <Icon name="play" /> {t('startGame')}
              </Btn>
            </>
          ) : (
            <p class="center waiting">{t('waitHost')}</p>
          )}
        </div>
      </div>
    </div>
  );
}

/** Toki asks us to open a room ("host" button on the site). */
export function onTokiHost(): void {
  if (current.value?.kind === 'online') return;
  void createRoom().then((code) => code && tokiCall((tk) => tk.room?.(code)));
}
