// Shared editors: name / vehicle / color, and the house rules.
import { useState } from 'preact/hooks';
import type { BoardId, ColorId, GameConfig, PieceId } from '../../engine/types';
import { BOARD_IDS, COLORS, PIECES, QUICK_ROUNDS, ROUND_OPTIONS } from '../../engine/types';
import { PLAYER_COLORS } from '../core/colors';
import { isUnlocked, lookOf } from '../core/looks';
import { profile } from '../app';
import { useStore } from '../core/store';
import { t } from '../i18n/index';
import { play } from '../audio/sfx';
import { Field, PieceImg, Seg, Toggle } from './common';
import { Icon } from './icons';
import { BOARD_PIC } from './boards';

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
  const st = useStore(profile).stats;
  // pieces still locked are shown in "Pieces & looks", not here
  const list = PIECES.filter((p) => p === props.piece || isUnlocked(lookOf('piece', p)!, st));
  return (
    <div class="piece-grid" role="radiogroup" aria-label={t('yourPiece')}>
      {list.map((p) => {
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
            <PieceImg piece={p} color={props.color} size={56} plain />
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
      <div class="you">
        <PieceImg piece={props.piece} color={props.color} size={104} class="you-pic" />
        <div>
          <Field label={t('yourName')}>
            <NameInput value={props.name} onChange={props.onName} />
          </Field>
        </div>
      </div>
      <Field label={t('yourColor')}>
        <ColorPicker color={props.color} taken={props.takenColors} onChange={props.onColor} />
      </Field>
      <Field label={t('yourPiece')}>
        <PiecePicker piece={props.piece} color={props.color} taken={props.takenPieces} onChange={props.onPiece} />
      </Field>
    </>
  );
}

export type RulesValue = Pick<GameConfig, 'board' | 'endMode' | 'rounds' | 'startMoney' | 'auctions' | 'jackpot' | 'turnTimer' | 'speed' | 'quick'>;

/** Board order on screen: the quick small town first, then the theme boards, the big city last. */
export const BOARD_ORDER: BoardId[] = ['compact', 'seaside', 'ski', 'tech', 'big'];

/** The five boards as pictures of their tables; `small` for the row on the title screen. */
export function BoardPicker(props: { value: BoardId; onChange: (b: BoardId) => void; disabled?: boolean; small?: boolean }) {
  return (
    <div class={`board-grid ${props.small ? 'board-row' : ''}`} role="radiogroup" aria-label={t('board')} data-testid="board-seg">
      {BOARD_ORDER.filter((b) => BOARD_IDS.includes(b)).map((b) => (
        <button
          type="button"
          role="radio"
          aria-checked={b === props.value}
          class={`board-pick ${b === props.value ? 'on' : ''}`}
          disabled={props.disabled}
          data-testid={`board-${b}`}
          onClick={() => {
            play('click');
            props.onChange(b);
          }}
        >
          <img src={BOARD_PIC[b]} alt="" width={240} height={160} draggable={false} decoding="async" />
          <span class="board-name">
            <b>{t(`board_${b}`)}</b>
            <small>{t(`board_${b}_info`)}</small>
          </span>
        </button>
      ))}
    </div>
  );
}

/**
 * Board, quick or classic, the ending (always shown) plus the house rules behind an expander;
 * `part` shows only the first or the second half (the setup puts them in two columns).
 */
export function RulesEditor(props: { value: RulesValue; onChange: (v: Partial<RulesValue>) => void; disabled?: boolean; showTimer?: boolean; part?: 'game' | 'house' }) {
  const v = props.value;
  const [open, setOpen] = useState(false);
  const d = props.disabled;
  const ending = v.endMode === 'lastStanding' ? 'last' : String(v.rounds);
  const quick = !!v.quick;
  return (
    <div class="rules">
      {props.part !== 'house' && (
        <>
          <Field label={t('board')}>
            <BoardPicker value={v.board} disabled={d} onChange={(board) => !d && props.onChange({ board })} />
          </Field>
          <Field label={t('gameMode')}>
            <Seg
              testid="mode-seg"
              value={quick ? 'quick' : 'classic'}
              onChange={(x) =>
                !d && props.onChange(x === 'quick' ? { quick: true, endMode: 'rounds', rounds: QUICK_ROUNDS, startMoney: 'high' } : { quick: false, endMode: 'lastStanding', rounds: 20, startMoney: 'normal' })
              }
              options={(['quick', 'classic'] as const).map((m) => ({
                value: m,
                disabled: d,
                label: (
                  <span class="seg-2l">
                    <b>{t(`mode_${m}`)}</b>
                    <small>{t(`mode_${m}_info`, { n: QUICK_ROUNDS })}</small>
                  </span>
                ),
              }))}
            />
          </Field>
          {!quick && (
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
          )}
        </>
      )}
      {props.part !== 'game' && (
        <>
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
              {!quick && (
                <Field label={t('startMoney')}>
                  <Seg value={v.startMoney} onChange={(x) => !d && props.onChange({ startMoney: x })} options={(['low', 'normal', 'high'] as const).map((x) => ({ value: x, label: t(`money_${x}`), disabled: d }))} />
                </Field>
              )}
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
        </>
      )}
    </div>
  );
}
