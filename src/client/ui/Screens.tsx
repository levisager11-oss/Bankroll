// Menu screens: title, play vs computers, settings, how to play.
import { useState } from 'preact/hooks';
import type { BotLevel } from '../../engine/types';
import { go, profile, setProfile } from '../app';
import { loadSave } from '../core/save';
import { useStore } from '../core/store';
import { Session, setSession } from '../game/session';
import { howto } from '../i18n/howto';
import { lang, t } from '../i18n/index';
import { Btn, Field, Seg, Toggle } from './common';
import { howtoIcon, Icon } from './icons';
import { ProfileEditor, RulesEditor, type RulesValue } from './Editors';

export function Title() {
  const p = useStore(profile);
  useStore(lang);
  const save = loadSave();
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
          <Btn kind={save ? 'secondary' : 'primary'} big wide onClick={() => go('setup')} testid="btn-play-computers">
            <Icon name="robot" /> {t('playComputers')}
          </Btn>
          <Btn big wide onClick={() => go('online')} testid="btn-play-online">
            <Icon name="globe" /> {t('playOnline')}
          </Btn>
          <div class="menu-row">
            <Btn wide onClick={() => go('howto')} testid="btn-howto">
              <Icon name="book" /> {t('howToPlay')}
            </Btn>
            <Btn wide onClick={() => go('settings')} testid="btn-settings">
              <Icon name="gear" /> {t('settings')}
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
  const rules: RulesValue = { board: su.board, endMode: su.endMode, rounds: su.rounds, startMoney: su.startMoney, auctions: su.auctions, jackpot: su.jackpot, turnTimer: su.turnTimer, speed: p.speed };
  const setRules = (v: Partial<RulesValue>) =>
    setProfile((x) => {
      const { speed, ...rest } = v;
      return { ...x, speed: speed ?? x.speed, setup: { ...x.setup, ...rest } };
    });
  const saveLevels = (l: BotLevel[]) => {
    setLevels(l);
    setProfile((x) => ({ ...x, setup: { ...x.setup, levels: l } }));
  };
  const start = () => {
    const s = Session.startLocal({ board: su.board, endMode: su.endMode, rounds: su.rounds, startMoney: su.startMoney, auctions: su.auctions, jackpot: su.jackpot, turnTimer: su.turnTimer }, levels);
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

/** Language, sound and speed (also in the in-game menu). */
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
