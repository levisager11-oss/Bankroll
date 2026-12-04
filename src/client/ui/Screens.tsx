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
      <div class="title-card paper">
        <h1 class="logo">
          <span class="logo-b">B</span>ANKROLL
        </h1>
        <p class="tagline">{t('tagline')}</p>
        <div class="menu-col">
          {save && (
            <Btn kind="primary" big wide onClick={cont} testid="btn-continue">
              <span class="btn-2l">
                {t('continue')}
                <small>{info}</small>
              </span>
            </Btn>
          )}
          <Btn kind={save ? 'secondary' : 'primary'} big wide onClick={() => go('setup')} testid="btn-play-computers">
            🤖 {t('playComputers')}
          </Btn>
          <Btn big wide onClick={() => go('online')} testid="btn-play-online">
            🌐 {t('playOnline')}
          </Btn>
          <div class="menu-row">
            <Btn wide onClick={() => go('howto')} testid="btn-howto">
              📖 {t('howToPlay')}
            </Btn>
            <Btn wide onClick={() => go('settings')} testid="btn-settings">
              ⚙️ {t('settings')}
            </Btn>
          </div>
        </div>
        {p.stats.games > 0 && (
          <p class="record">
            {t('lifetime')}: {t('lifetimeLine', { games: p.stats.games, wins: p.stats.wins })}
          </p>
        )}
      </div>
    </div>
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
      <div class="panel paper">
        <div class="panel-head">
          <Btn small kind="ghost" onClick={() => go('title')} testid="btn-back">
            ← {t('back')}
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
                  <span class="bot-name">Computer {i + 1}</span>
                  <Seg value={lv} onChange={(x) => saveLevels(levels.map((y, j) => (j === i ? x : y)))} options={(['easy', 'normal', 'hard'] as const).map((x) => ({ value: x, label: t(`level_${x}`) }))} />
                  <button type="button" class="icon-btn" aria-label={t('remove')} disabled={levels.length <= 1} onClick={() => saveLevels(levels.filter((_, j) => j !== i))} data-testid={`bot-remove-${i}`}>
                    ✕
                  </button>
                </div>
              ))}
              {levels.length < 7 && (
                <Btn small onClick={() => saveLevels([...levels, levels[levels.length - 1] ?? 'normal'])} testid="bot-add">
                  + {t('addComputer')}
                </Btn>
              )}
            </div>
          </Field>
          <RulesEditor value={rules} onChange={setRules} />
        </div>
        <div class="panel-foot">
          <Btn kind="primary" big wide onClick={start} testid="btn-start">
            ▶ {t('startGame')}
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
            ← {t('back')}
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
      <Toggle checked={p.sound} onChange={(sound) => setProfile((x) => ({ ...x, sound }))} label={`🔊 ${t('sound')}`} testid="toggle-sound" />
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
      {howto(l).map((s) => (
        <section class={`howto-sec ${s.kind ? `howto-${s.kind}` : ''}`}>
          <div class="howto-icon" aria-hidden="true">
            {s.icon}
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
      <div class="panel paper">
        <div class="panel-head">
          <Btn small kind="ghost" onClick={() => go('title')} testid="btn-back">
            ← {t('back')}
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
