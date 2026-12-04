// Small shared UI pieces: buttons, segmented choices, sheets, bank notes, vehicle pictures.
import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { ColorId, PieceId } from '../../engine/types';
import { PLAYER_COLORS } from '../core/colors';
import { useStore } from '../core/store';
import { money, t } from '../i18n/index';
import { play } from '../audio/sfx';
import { thumb, thumbsVersion } from '../three/thumbs';

export function Btn(props: {
  children: ComponentChildren;
  onClick?: () => void;
  kind?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'gold';
  disabled?: boolean;
  big?: boolean;
  small?: boolean;
  wide?: boolean;
  title?: string;
  testid?: string;
  class?: string;
}) {
  const cls = ['btn', `btn-${props.kind ?? 'secondary'}`, props.big && 'btn-big', props.small && 'btn-small', props.wide && 'btn-wide', props.class].filter(Boolean).join(' ');
  return (
    <button
      type="button"
      class={cls}
      disabled={props.disabled}
      title={props.title}
      data-testid={props.testid}
      onClick={() => {
        if (props.disabled) return;
        play('click');
        props.onClick?.();
      }}
    >
      {props.children}
    </button>
  );
}

export function Seg<T extends string | number>(props: { value: T; options: { value: T; label: ComponentChildren; disabled?: boolean }[]; onChange: (v: T) => void; label?: string; testid?: string }) {
  return (
    <div class="seg" role="radiogroup" aria-label={props.label} data-testid={props.testid}>
      {props.options.map((o) => (
        <button
          type="button"
          role="radio"
          aria-checked={o.value === props.value}
          class={o.value === props.value ? 'seg-on' : ''}
          disabled={o.disabled}
          onClick={() => {
            play('click');
            props.onChange(o.value);
          }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle(props: { checked: boolean; onChange: (v: boolean) => void; label: ComponentChildren; disabled?: boolean; testid?: string }) {
  return (
    <label class={`toggle ${props.disabled ? 'toggle-off' : ''}`} data-testid={props.testid}>
      <span class="toggle-label">{props.label}</span>
      <input type="checkbox" checked={props.checked} disabled={props.disabled} onChange={(e) => props.onChange((e.currentTarget as HTMLInputElement).checked)} />
      <span class="toggle-track" aria-hidden="true">
        <span class="toggle-knob" />
      </span>
    </label>
  );
}

/** A dialog: bottom sheet on phones, centered card on wide screens. */
export function Sheet(props: { title?: ComponentChildren; onClose?: () => void; children: ComponentChildren; class?: string; testid?: string; wide?: boolean }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && props.onClose?.();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [props.onClose]);
  return (
    <div class="sheet-wrap" onClick={(e) => e.target === e.currentTarget && props.onClose?.()}>
      <div class={`sheet paper ${props.wide ? 'sheet-wide' : ''} ${props.class ?? ''}`} role="dialog" aria-modal="true" data-testid={props.testid}>
        {(props.title || props.onClose) && (
          <div class="sheet-head">
            <h2>{props.title}</h2>
            {props.onClose && (
              <button type="button" class="icon-btn" aria-label={t('close')} onClick={props.onClose} data-testid="sheet-close">
                ✕
              </button>
            )}
          </div>
        )}
        <div class="sheet-body">{props.children}</div>
      </div>
    </div>
  );
}

/** Cash printed on a little bank note. */
export function Note(props: { amount: number; small?: boolean; class?: string }) {
  return (
    <span class={`note ${props.small ? 'note-small' : ''} ${props.class ?? ''}`}>
      <span class="note-seal" aria-hidden="true">
        $
      </span>
      <span class="note-num">{money(props.amount).replace('$', '')}</span>
    </span>
  );
}

/** Picture of a vehicle in its color (rendered from the 3D model). */
export function PieceImg(props: { piece: PieceId; color: ColorId; size?: number; class?: string }) {
  useStore(thumbsVersion);
  const src = thumb(props.piece, props.color);
  const s = props.size ?? 40;
  return (
    <span class={`piece-img ${props.class ?? ''}`} style={{ width: `${s}px`, height: `${s}px`, background: PLAYER_COLORS[props.color] }}>
      {src ? <img src={src} alt={t(`piece_${props.piece}` as never)} width={s} height={s} draggable={false} /> : <span class="piece-fallback">{t(`piece_${props.piece}` as never).slice(0, 1)}</span>}
    </span>
  );
}

/** Seconds left until `endsAt` (device clock), updated 4× per second. */
export function useCountdown(endsAt: number | null): number | null {
  const [, setN] = useState(0);
  useEffect(() => {
    if (!endsAt) return;
    const h = setInterval(() => setN((x) => x + 1), 250);
    return () => clearInterval(h);
  }, [endsAt]);
  if (!endsAt) return null;
  return Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
}

export function Countdown(props: { endsAt: number | null; total?: number }) {
  const s = useCountdown(props.endsAt);
  if (s === null) return null;
  return (
    <span class={`countdown ${s <= 5 ? 'countdown-low' : ''}`} role="timer" aria-live="off">
      ⏱ {t('timeLeft', { s })}
    </span>
  );
}

export function Field(props: { label: ComponentChildren; children: ComponentChildren; hint?: ComponentChildren }) {
  return (
    <div class="field-row">
      <div class="field-label">{props.label}</div>
      <div class="field-control">{props.children}</div>
      {props.hint && <div class="field-hint">{props.hint}</div>}
    </div>
  );
}
