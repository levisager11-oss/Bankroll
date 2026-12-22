// Small shared UI pieces: buttons (cardboard tokens), segmented choices, sheets, paper bills,
// vehicle tokens.
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { reducedMotion } from '../app';
import { Icon } from './icons';
import type { ColorId, PieceId } from '../../engine/types';
import { PLAYER_COLORS } from '../core/colors';
import { useStore } from '../core/store';
import { money, t } from '../i18n/index';
import { play } from '../audio/sfx';
import { thumb, thumbsVersion } from '../core/thumbs';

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

export function Toggle(props: { checked: boolean; onChange: (v: boolean) => void; label: ComponentChildren; hint?: ComponentChildren; disabled?: boolean; testid?: string }) {
  return (
    <label class={`toggle ${props.disabled ? 'toggle-off' : ''}`} data-testid={props.testid}>
      <span class="toggle-label">
        {props.label}
        {props.hint && <small class="toggle-hint">{props.hint}</small>}
      </span>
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
              <button type="button" class="icon-btn sheet-x" aria-label={t('close')} onClick={props.onClose} data-testid="sheet-close">
                <Icon name="close" size={20} />
              </button>
            )}
          </div>
        )}
        <div class="sheet-body">{props.children}</div>
      </div>
    </div>
  );
}

/** Counts a number up or down to `target` (quick, like bills being counted out). */
export function useCountUp(target: number): number {
  const [shown, setShown] = useState(target);
  const cur = useRef(target);
  useEffect(() => {
    const from = cur.current;
    if (from === target) return;
    if (reducedMotion()) {
      cur.current = target;
      setShown(target);
      return;
    }
    const t0 = performance.now();
    const dur = Math.min(900, 320 + Math.abs(target - from) * 0.6);
    let raf = 0;
    const tick = (now: number) => {
      const k = Math.min(1, (now - t0) / dur);
      const v = Math.round(from + (target - from) * (1 - Math.pow(1 - k, 3)));
      cur.current = v;
      setShown(v);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return shown;
}

/** Bill colour by amount: the richer, the bigger the note on top of the pile. */
export function billTier(n: number): string {
  if (n >= 1000) return 'gold';
  if (n >= 500) return 'green';
  if (n >= 200) return 'blue';
  if (n >= 50) return 'pink';
  return 'white';
}

/** Cash as a paper bill (a banded stack with `stack`), counting when it changes with `count`. */
export function Note(props: { amount: number; small?: boolean; stack?: boolean; count?: boolean; class?: string }) {
  const shown = useCountUp(props.amount);
  const n = props.count ? shown : props.amount;
  const rolling = props.count && shown !== props.amount;
  return (
    <span class={`bill bill-${billTier(n)} ${props.small ? 'bill-small' : ''} ${props.stack ? 'bill-stack' : ''} ${rolling ? 'bill-rolling' : ''} ${props.class ?? ''}`}>
      <span class="bill-seal" aria-hidden="true">
        $
      </span>
      <span class="bill-num">{money(n).replace('$', '').trim()}</span>
    </span>
  );
}

/** Picture of a vehicle in its color (rendered from the 3D model). */
export function PieceImg(props: { piece: PieceId; color: ColorId; size?: number; class?: string; plain?: boolean }) {
  useStore(thumbsVersion);
  const src = thumb(props.piece, props.color);
  const s = props.size ?? 40;
  return (
    <span class={`piece-img ${props.plain ? 'piece-img-plain' : ''} ${props.class ?? ''}`} style={{ width: `${s}px`, height: `${s}px`, background: `radial-gradient(circle at 50% 30%, color-mix(in srgb, ${PLAYER_COLORS[props.color]}, #fff 30%), ${PLAYER_COLORS[props.color]} 70%)` }}>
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
      <Icon name="clock" size={16} /> {t('timeLeft', { s })}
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
