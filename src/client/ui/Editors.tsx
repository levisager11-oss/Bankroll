// Shared editors: name / vehicle / color, and the house rules.
import { useState } from 'preact/hooks';
import type { ColorId, GameConfig, PieceId } from '../../engine/types';
import { COLORS, PIECES, ROUND_OPTIONS } from '../../engine/types';
import { PLAYER_COLORS } from '../core/colors';
import { t } from '../i18n/index';
import { play } from '../audio/sfx';
import { Field, PieceImg, Seg, Toggle } from './common';
import { Icon } from './icons';

export function NameInput(props: { value: string; onChange: (v: string) => void; testid?: string }) {
  return (
    <input
      class="text-input"
      type="text"
      maxLength={20}
      value={props.value}
      placeholder={t('namePlaceholder')}
      autocomplete="nickname"
      data-testid={props.testid ?? 'name-input'}
      onInput={(e) => props.onChange((e.currentTarget as HTMLInputElement).value)}
    />
  );
}

export function PiecePicker(props: { piece: PieceId; color: ColorId; taken?: PieceId[]; onChange: (p: PieceId) => void }) {
  return (
    <div class="piece-grid" role="radiogroup" aria-label={t('yourPiece')}>
      {PIECES.map((p) => {
        const taken = props.taken?.includes(p) && p !== props.piece;
        return (
          <button
            type="button"
            role="radio"
            aria-checked={p === props.piece}
            class={`piece-pick ${p === props.piece ? 'on' : ''}`}
            disabled={taken}
            data-testid={`piece-${p}`}
            onClick={() => {
              play('click');
              props.onChange(p);
            }}
          >
            <PieceImg piece={p} color={props.color} size={46} />
            <span>{t(`piece_${p}` as never)}</span>
            {taken && (
              <span class="taken-mark">
                <Icon name="close" size={14} />
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function ColorPicker(props: { color: ColorId; taken?: ColorId[]; onChange: (c: ColorId) => void }) {
  return (
    <div class="color-row" role="radiogroup" aria-label={t('yourColor')}>
      {COLORS.map((c) => {
        const taken = props.taken?.includes(c) && c !== props.color;
        return (
          <button
            type="button"
            role="radio"
            aria-checked={c === props.color}
            aria-label={t(`color_${c}` as never)}
            title={t(`color_${c}` as never)}
            class={`color-pick ${c === props.color ? 'on' : ''}`}
            style={{ background: PLAYER_COLORS[c] }}
            disabled={taken}
            data-testid={`color-${c}`}
            onClick={() => {
              play('click');
              props.onChange(c);
            }}
          >
            {c === props.color ? <Icon name="check" size={20} /> : taken ? <Icon name="close" size={16} /> : null}
          </button>
        );
      })}
    </div>
  );
}

export function ProfileEditor(props: {
  name: string;
  piece: PieceId;
  color: ColorId;
  takenPieces?: PieceId[];
  takenColors?: ColorId[];
  onName: (v: string) => void;
  onPiece: (p: PieceId) => void;
  onColor: (c: ColorId) => void;
}) {
  return (
    <>
      <Field label={t('yourName')}>
        <NameInput value={props.name} onChange={props.onName} />
      </Field>
      <Field label={t('yourColor')}>
        <ColorPicker color={props.color} taken={props.takenColors} onChange={props.onColor} />
      </Field>
      <Field label={t('yourPiece')}>
        <PiecePicker piece={props.piece} color={props.color} taken={props.takenPieces} onChange={props.onPiece} />
      </Field>
    </>
  );
}

export type RulesValue = Pick<GameConfig, 'board' | 'endMode' | 'rounds' | 'startMoney' | 'auctions' | 'jackpot' | 'turnTimer' | 'speed'>;

/** Board and ending (always shown) plus the house rules behind an expander. */
export function RulesEditor(props: { value: RulesValue; onChange: (v: Partial<RulesValue>) => void; disabled?: boolean; showTimer?: boolean }) {
  const v = props.value;
  const [open, setOpen] = useState(false);
  const d = props.disabled;
  const ending = v.endMode === 'lastStanding' ? 'last' : String(v.rounds);
  return (
    <div class="rules">
      <Field label={t('board')}>
        <Seg
          testid="board-seg"
          value={v.board}
          onChange={(b) => !d && props.onChange({ board: b })}
          options={(['big', 'compact'] as const).map((b) => ({
            value: b,
            disabled: d,
            label: (
              <span class="seg-2l">
                <b>{t(`board_${b}`)}</b>
                <small>{t(`board_${b}_info`)}</small>
              </span>
            ),
          }))}
        />
      </Field>
      <Field label={t('ending')}>
        <Seg
          testid="ending-seg"
          value={ending}
          onChange={(x) => !d && props.onChange(x === 'last' ? { endMode: 'lastStanding' } : { endMode: 'rounds', rounds: Number(x) })}
          options={[
            { value: 'last', label: t('end_lastStanding'), disabled: d },
            ...ROUND_OPTIONS.map((n) => ({ value: String(n), label: t('endRoundsShort', { n }), disabled: d })),
          ]}
        />
      </Field>
      <button type="button" class={`expander ${open ? 'open' : ''}`} aria-expanded={open} onClick={() => setOpen(!open)} data-testid="rules-expander">
        <span>{t('rules')}</span>
        <span class="expander-sum">
          {t(`money_${v.startMoney}`)}
          {v.auctions && <Icon name="gavel" size={16} />}
          {v.jackpot && <Icon name="tree" size={16} />}
          {props.showTimer !== false && v.turnTimer ? (
            <>
              <Icon name="clock" size={16} />
              {v.turnTimer}s
            </>
          ) : null}
        </span>
        <span class="expander-arrow" aria-hidden="true">
          <Icon name="down" size={16} />
        </span>
      </button>
      {open && (
        <div class="rules-body">
          <Field label={t('startMoney')}>
            <Seg value={v.startMoney} onChange={(x) => !d && props.onChange({ startMoney: x })} options={(['low', 'normal', 'high'] as const).map((x) => ({ value: x, label: t(`money_${x}`), disabled: d }))} />
          </Field>
          <Field label={t('speed')}>
            <Seg value={v.speed} onChange={(x) => !d && props.onChange({ speed: x })} options={(['slow', 'normal', 'fast'] as const).map((x) => ({ value: x, label: t(`speed_${x}`), disabled: d }))} />
          </Field>
          <Toggle checked={v.auctions} disabled={d} onChange={(x) => props.onChange({ auctions: x })} label={t('auctions')} testid="toggle-auctions" />
          <Toggle checked={v.jackpot} disabled={d} onChange={(x) => props.onChange({ jackpot: x })} label={t('jackpot')} testid="toggle-jackpot" />
          {props.showTimer !== false && (
            <Field label={t('turnTimer')}>
              <Seg value={v.turnTimer} onChange={(x) => !d && props.onChange({ turnTimer: x })} options={[0, 30, 60, 90].map((x) => ({ value: x, label: x ? t('seconds', { n: x }) : t('timerOff'), disabled: d }))} />
            </Field>
          )}
          <p class="hint">{t('rulesDefault')}</p>
        </div>
      )}
    </div>
  );
}
