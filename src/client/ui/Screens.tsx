// Menu screens: title, play vs computers, settings, how to play.
import { useState } from 'preact/hooks';
import type { BotLevel } from '../../engine/types';
import { QUICK_ROUNDS } from '../../engine/types';
import { go, profile, setProfile } from '../app';
import { quickLevels } from '../core/profile';
import { loadSave } from '../core/save';
import { tokiEvent } from '../core/toki';
import { isUnlocked, lookKey, LOOKS, progress, type Look, type Need } from '../core/looks';
import { useEffect } from 'preact/hooks';
import { stage, stageReady } from '../app';
import type { DiceLook, TableLook } from '../../host/protocol';
import type { PieceId } from '../../engine/types';
import { PieceImg } from './common';
import { useStore } from '../core/store';
import { Session, setSession } from '../game/session';
import { howto } from '../i18n/howto';
import { lang, t } from '../i18n/index';
import { Btn, Field, Seg, Toggle } from './common';
import { play } from '../audio/sfx';
import { howtoIcon, Icon } from './icons';
import { ProfileEditor, RulesEditor, type RulesValue } from './Editors';

/** Start a quick game against the computers from the setup, in one tap. */
export function startQuick(): void {
  const su = profile.value.setup;
  const s = Session.startLocal({ quick: true, board: su.board, auctions: su.auctions, jackpot: su.jackpot, turnTimer: su.turnTimer }, quickLevels(profile.value));
  setSession(s);
  go('game');
}


export function Title() {
  const p = useStore(profile);
  useStore(lang);
  const save = loadSave();
  const unseen = LOOKS.filter((l) => l.need.k !== 'start' && isUnlocked(l, p.stats) && !p.seen.includes(lookKey(l))).length;
  let info = '';
  if (save) {
    try {
      const r = JSON.parse(save.snapshot) as { game?: { round?: number; players?: unknown[] } };
      info = t('continueInfo', { round: r.game?.round ?? 1, players: r.game?.players?.length ?? 0 });
    } catch {
      info = '';
    }
  }
  const cont = () => {
    const s = Session.continueLocal();
    if (s) {
      setSession(s);
      go('game');
    }
  };
  return (
    <div class="screen title-screen">
      <div class="title-card lid">
        <div class="lid-art">
          <Skyline />
          <h1 class="logo" aria-label="Bankroll">
            <span class="logo-sign" aria-hidden="true">
              {'BANKROLL'.split('').map((ch, i) => (
                <span class={`logo-l logo-l${i}`}>{ch}</span>
              ))}
            </span>
            <span class="logo-seal" aria-hidden="true">
              $
            </span>
          </h1>
          <p class="tagline">{t('tagline')}</p>
        </div>
        <div class="menu-col">
          {save && (
            <Btn kind="primary" big wide onClick={cont} testid="btn-continue">
              <Icon name="play" />
              <span class="btn-2l">
                {t('continue')}
                <small>{info}</small>
              </span>
            </Btn>
          )}
          <Btn kind={save ? 'secondary' : 'primary'} big wide onClick={startQuick} testid="btn-quick">
            <Icon name="play" />
            <span class="btn-2l">
              {t('quickGame')}
              <small>{t('quickInfo', { board: t(`board_${p.setup.board}`), rounds: QUICK_ROUNDS, n: p.setup.levels.length })}</small>
            </span>
          </Btn>
          <div class="menu-row">
            <Btn wide onClick={() => go('setup')} testid="btn-play-computers">
              <Icon name="robot" /> {t('customGame')}
            </Btn>
            <Btn wide onClick={() => go('online')} testid="btn-play-online">
              <Icon name="globe" /> {t('playOnline')}
            </Btn>
          </div>
          <div class="menu-row menu-row-3">
            <Btn small wide onClick={() => go('howto')} testid="btn-howto">
              <Icon name="book" size={20} /> {t('howToPlay')}
            </Btn>
            <Btn small wide onClick={() => go('collection')} testid="btn-collection" class={unseen ? 'has-new' : ''}>
              <Icon name="palette" size={20} /> {t('collection')}
              {unseen > 0 && <span class="new-dot">{unseen}</span>}
            </Btn>
            <Btn small wide onClick={() => go('settings')} testid="btn-settings">
              <Icon name="gear" size={20} /> {t('settings')}
            </Btn>
          </div>
        </div>
        <div class="lid-print">
          <span>
            <Icon name="people" size={16} /> 2–8
          </span>
          {p.stats.games > 0 ? (
            <span class="record">
              {t('lifetime')}: {t('lifetimeLine', { games: p.stats.games, wins: p.stats.wins })}
            </span>
          ) : (
            <span class="record">Nº 001</span>
          )}
        </div>
      </div>
    </div>
  );
}

/** A little printed city skyline behind the logo (the art on the box lid). */
function Skyline() {
  return (
    <svg class="skyline" viewBox="0 0 320 70" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <path
        d="M0 70V48h14V36h10v12h8V22h16v26h6V40h12v-8h4v8h10v30zM88 70V30l12-8 12 8v40zM118 70V44h10V12h18v32h8V34h14v36zM176 70V26h6V16h10v10h6v44zM204 70V40h20V30h12v40zM240 70V18l9-8 9 8v52zM262 70V36h14v-8h12v42zM292 70V44h10V34h18v36z"
        fill="#1f7a4a"
        opacity="0.16"
      />
      <path d="M0 69.5h320" stroke="#1f1a17" stroke-width="1" opacity="0.25" />
    </svg>
  );
}

export function Setup() {
  const p = useStore(profile);
  useStore(lang);
  const su = p.setup;
  const [levels, setLevels] = useState<BotLevel[]>(su.levels);
  const rules: RulesValue = su.quick
    ? { board: su.board, endMode: 'rounds', rounds: QUICK_ROUNDS, startMoney: 'high', auctions: su.auctions, jackpot: su.jackpot, turnTimer: su.turnTimer, speed: p.speed, quick: true }
    : { board: su.board, endMode: su.endMode, rounds: su.rounds, startMoney: su.startMoney, auctions: su.auctions, jackpot: su.jackpot, turnTimer: su.turnTimer, speed: p.speed, quick: false };
  const setRules = (v: Partial<RulesValue>) =>
    setProfile((x) => {
      const { speed, quick, ...rest } = v;
      // the quick game's own rounds and money are not kept as the classic choice
      const keep = (quick ?? x.setup.quick) ? { board: rest.board ?? x.setup.board, auctions: rest.auctions ?? x.setup.auctions, jackpot: rest.jackpot ?? x.setup.jackpot, turnTimer: rest.turnTimer ?? x.setup.turnTimer } : rest;
      return { ...x, speed: speed ?? x.speed, setup: { ...x.setup, ...keep, quick: quick ?? x.setup.quick } };
    });
  // show the chosen board on the table behind the menu
  const ready3d = useStore(stageReady);
  useEffect(() => {
    const sc = stage.scene;
    if (!sc || sc.boardId === su.board) return;
    sc.setBoard(su.board, lang.value, su.jackpot);
    sc.focusOverview(null, true);
  }, [su.board, ready3d]);
  const saveLevels = (l: BotLevel[]) => {
    setLevels(l);
    setProfile((x) => ({ ...x, setup: { ...x.setup, levels: l } }));
  };
  const start = () => {
    const base = { board: su.board, auctions: su.auctions, jackpot: su.jackpot, turnTimer: su.turnTimer };
    const s = Session.startLocal(su.quick ? { ...base, quick: true } : { ...base, endMode: su.endMode, rounds: su.rounds, startMoney: su.startMoney }, levels);
    setSession(s);
    go('game');
  };
  return (
    <div class="screen">
      <div class="panel paper panel-setup">
        <div class="panel-head">
          <Btn small kind="ghost" onClick={() => go('title')} testid="btn-back">
            <Icon name="back" size={18} /> {t('back')}
          </Btn>
          <h2>{t('setupTitle')}</h2>
        </div>
        <div class="panel-body">
          <ProfileEditor
            name={p.name}
            piece={p.piece}
            color={p.color}
            onName={(name) => setProfile((x) => ({ ...x, name }))}
            onPiece={(piece) => setProfile((x) => ({ ...x, piece }))}
            onColor={(color) => setProfile((x) => ({ ...x, color }))}
          />
          <Field label={`${t('computers')} (${levels.length})`}>
            <div class="bot-list">
              {levels.map((lv, i) => (
                <div class="bot-row">
                  <span class="bot-name">
                    <Icon name="robot" size={20} /> {i + 1}
                  </span>
                  <Seg value={lv} onChange={(x) => saveLevels(levels.map((y, j) => (j === i ? x : y)))} options={(['easy', 'normal', 'hard'] as const).map((x) => ({ value: x, label: t(`level_${x}`) }))} />
                  <button type="button" class="icon-btn" aria-label={t('remove')} disabled={levels.length <= 1} onClick={() => saveLevels(levels.filter((_, j) => j !== i))} data-testid={`bot-remove-${i}`}>
                    <Icon name="close" size={18} />
                  </button>
                </div>
              ))}
              {levels.length < 7 && (
                <Btn small onClick={() => saveLevels([...levels, levels[levels.length - 1] ?? 'normal'])} testid="bot-add">
                  <Icon name="plus" size={18} /> {t('addComputer')}
                </Btn>
              )}
            </div>
          </Field>
          <RulesEditor value={rules} onChange={setRules} />
        </div>
        <div class="panel-foot">
          <Btn kind="primary" big wide onClick={start} testid="btn-start">
            <Icon name="play" /> {t('startGame')}
          </Btn>
        </div>
      </div>
    </div>
  );
}

export function Settings() {
  const p = useStore(profile);
  useStore(lang);
  return (
    <div class="screen">
      <div class="panel paper">
        <div class="panel-head">
          <Btn small kind="ghost" onClick={() => go('title')} testid="btn-back">
            <Icon name="back" size={18} /> {t('back')}
          </Btn>
          <h2>{t('settings')}</h2>
        </div>
        <div class="panel-body">
          <ProfileEditor
            name={p.name}
            piece={p.piece}
            color={p.color}
            onName={(name) => setProfile((x) => ({ ...x, name }))}
            onPiece={(piece) => setProfile((x) => ({ ...x, piece }))}
            onColor={(color) => setProfile((x) => ({ ...x, color }))}
          />
          <GeneralSettings />
        </div>
      </div>
    </div>
  );
}

/** Language, sound, tips, battery saver and speed (also in the in-game menu). */
export function GeneralSettings(props: { onSpeed?: (s: 'slow' | 'normal' | 'fast') => void }) {
  const p = useStore(profile);
  return (
    <>
      <Field label={t('language')}>
        <Seg
          testid="lang-seg"
          value={p.lang ?? 'auto'}
          onChange={(l) => setProfile((x) => ({ ...x, lang: l === 'auto' ? null : l }))}
          options={[
            { value: 'auto', label: 'Auto' },
            { value: 'en', label: 'English' },
            { value: 'de', label: 'Deutsch' },
          ]}
        />
      </Field>
      <Toggle checked={p.sound} onChange={(sound) => setProfile((x) => ({ ...x, sound }))} label={
          <>
            <Icon name="sound" size={20} /> {t('sound')}
          </>
        } testid="toggle-sound" />
      <Toggle
        checked={p.showTips}
        onChange={(showTips) => setProfile((x) => ({ ...x, showTips, tips: showTips ? [] : x.tips }))}
        label={
          <>
            <Icon name="bulb" size={20} /> {t('showTips')}
          </>
        }
        testid="toggle-tips"
      />
      <Toggle
        checked={p.batterySaver}
        onChange={(batterySaver) => setProfile((x) => ({ ...x, batterySaver }))}
        label={
          <>
            <Icon name="battery" size={20} /> {t('batterySaver')}
          </>
        }
        hint={t('batterySaverHint')}
        testid="toggle-battery"
      />
      <Field label={t('speed')}>
        <Seg
          value={p.speed}
          onChange={(speed) => (props.onSpeed ? props.onSpeed(speed) : setProfile((x) => ({ ...x, speed })))}
          options={(['slow', 'normal', 'fast'] as const).map((x) => ({ value: x, label: t(`speed_${x}`) }))}
        />
      </Field>
    </>
  );
}

export function HowToContent() {
  const l = useStore(lang);
  return (
    <div class="howto">
      {howto(l).map((s, i) => (
        <section class={`howto-sec ${s.kind ? `howto-${s.kind}` : ''}`}>
          <div class="howto-icon" aria-hidden="true">
            <Icon name={howtoIcon(s.icon)} size={30} />
            <span class="howto-n">{i + 1}</span>
          </div>
          <div>
            <h3>{s.title}</h3>
            {s.lines.map((x) => (
              <p>{x}</p>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

export function HowTo() {
  useStore(lang);
  return (
    <div class="screen">
      <div class="panel paper booklet">
        <div class="panel-head">
          <Btn small kind="ghost" onClick={() => go('title')} testid="btn-back">
            <Icon name="back" size={18} /> {t('back')}
          </Btn>
          <h2>{t('howToPlay')}</h2>
        </div>
        <div class="panel-body">
          <HowToContent />
        </div>
      </div>
    </div>
  );
}

/** What a locked look needs, in words. */
export function needText(n: Need): string {
  switch (n.k) {
    case 'start':
      return '';
    case 'games':
      return n.n === 1 ? t('need_games1') : t('need_games', { n: n.n });
    case 'wins':
      return n.n === 1 ? t('need_wins1') : t('need_wins', { n: n.n });
    case 'quickWins':
      return t('need_quickWins', { n: n.n });
    case 'board':
      return t('need_board', { board: t(`board_${n.board}`) });
    case 'boardsWon':
      return t('need_boardsWon', { n: n.n });
  }
}

/** Colours of the dice looks for the little swatches (face, pips). */
const DICE_SWATCH: Record<DiceLook, [string, string]> = { ivory: ['#ecd2a5', '#2a1a10'], ruby: ['#c9382f', '#fff'], ocean: ['#3d86c4', '#fff'], gold: ['#e6c060', '#3a2408'], neon: ['#2c3048', '#7cf3c8'] };
const TABLE_SWATCH: Record<TableLook, string> = { oak: '#b88a5c', walnut: '#6e4a34', cherry: '#a85a3e', mint: '#79a98c', midnight: '#4f5b86' };

export function lookName(l: Pick<Look, 'kind' | 'id'>): string {
  return t(`${l.kind === 'piece' ? 'piece' : l.kind}_${l.id}` as never);
}

function LookPic(props: { look: Look }) {
  const p = useStore(profile);
  const l = props.look;
  if (l.kind === 'piece') return <PieceImg piece={l.id as PieceId} color={p.color} size={46} />;
  if (l.kind === 'dice') {
    const [face, pip] = DICE_SWATCH[l.id as DiceLook];
    return (
      <span class="dice-swatch" style={{ background: face, color: pip }} aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
    );
  }
  return <span class="table-swatch" style={{ '--wood': TABLE_SWATCH[l.id as TableLook] }} aria-hidden="true" />;
}

/** Pieces & looks: everything there is to earn, and what is in use. */
export function Collection() {
  const p = useStore(profile);
  useStore(lang);
  useEffect(() => {
    tokiEvent('collection-opened');
    const st = profile.value.stats;
    const fresh = LOOKS.filter((l) => isUnlocked(l, st)).map(lookKey);
    setProfile((x) => ({ ...x, seen: [...new Set([...x.seen, ...fresh])].slice(-40) }));
  }, []);
  const inUse = (l: Look) => (l.kind === 'piece' ? p.piece === l.id : l.kind === 'dice' ? p.dice === l.id : p.table === l.id);
  const use = (l: Look) => {
    if (l.kind === 'piece') setProfile((x) => ({ ...x, piece: l.id as PieceId }));
    else if (l.kind === 'dice') {
      setProfile((x) => ({ ...x, dice: l.id as DiceLook }));
      stage.scene?.setDiceLook(l.id as DiceLook);
    } else {
      setProfile((x) => ({ ...x, table: l.id as TableLook }));
      stage.scene?.setTableLook(l.id as TableLook);
    }
  };
  const section = (kind: Look['kind'], title: string) => (
    <section class="looks-sec">
      <h3>{title}</h3>
      <div class="looks-grid">
        {LOOKS.filter((l) => l.kind === kind).map((l) => {
          const open = isUnlocked(l, p.stats);
          const [have, need] = progress(l.need, p.stats);
          const on = inUse(l);
          return (
            <button
              type="button"
              class={`look ${open ? '' : 'look-locked'} ${on ? 'on' : ''}`}
              disabled={!open}
              aria-pressed={on}
              data-testid={`look-${kind}-${l.id}`}
              onClick={() => {
                play('click');
                use(l);
              }}
            >
              <span class="look-pic">
                <LookPic look={l} />
                {!open && (
                  <span class="look-lock">
                    <Icon name="lock" size={20} />
                  </span>
                )}
              </span>
              <b>{lookName(l)}</b>
              {open ? on ? <small class="look-use">{t('inUse')}</small> : null : (
                <small>
                  {needText(l.need)}
                  {need > 1 ? ` (${have}/${need})` : ''}
                </small>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
  return (
    <div class="screen">
      <div class="panel paper panel-looks">
        <div class="panel-head">
          <Btn small kind="ghost" onClick={() => go('title')} testid="btn-back">
            <Icon name="back" size={18} /> {t('back')}
          </Btn>
          <h2>{t('collection')}</h2>
        </div>
        <div class="panel-body">
          <p class="hint">{t('collectionHint')}</p>
          {section('piece', t('vehicles'))}
          {section('dice', t('diceLooks'))}
          {section('table', t('tableLooks'))}
        </div>
      </div>
    </div>
  );
}
