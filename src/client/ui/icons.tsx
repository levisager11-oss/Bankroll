// Printed icons: thick ink outline, flat fills — the same style as the pictures on the board.
// Every icon is drawn here in a 24×24 box; no emoji in the interface.
import type { JSX } from 'preact';

const K = '#1f1a17'; // ink
const Y = '#f2c230';
const R = '#d8473a';
const G = '#3d9a5f';
const GL = '#a7d49a';
const B = '#3f7fc8';
const BL = '#9cc6ee';
const C = '#f6efdc';
const W = '#fffdf6';
const T = '#c38a4e';
const S = '#f3c9a2';

const dot = (x: number, y: number, r = 1.5) => <circle cx={x} cy={y} r={r} fill={K} stroke="none" />;

const ICONS = {
  robot: (
    <>
      <path d="M12 3.5V7" />
      <circle cx="12" cy="3.5" r="1.4" fill={R} />
      <rect x="3" y="11" width="2.5" height="5" rx="1" fill={T} />
      <rect x="18.5" y="11" width="2.5" height="5" rx="1" fill={T} />
      <rect x="5" y="7" width="14" height="13" rx="3" fill={BL} />
      <rect x="7.5" y="10" width="9" height="5" rx="2" fill={W} />
      {dot(10, 12.5, 1.2)}
      {dot(14, 12.5, 1.2)}
      <path d="M9.5 17.5h5" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="9" fill={BL} />
      <path d="M7 6.5c2 1 1 3 3 3.5s1.5 2.5 0 3.5-1 3-2.5 3.5M15 4.5c-1 1.5 0 2.5 1.5 3s2.5 2 1.5 3.5-2.5 1-2.5 3 1.5 2 2.5 2.5" fill="none" />
      <path d="M7 6.5c2 1 1 3 3 3.5s1.5 2.5 0 3.5-1 3-2.5 3.5L5 15a9 9 0 0 1 2-8.5z" fill={GL} stroke="none" />
      <circle cx="12" cy="12" r="9" fill="none" />
    </>
  ),
  book: (
    <>
      <path d="M12 6.5C9.5 4.5 6 4.5 2.5 5.5v13c3.5-1 7-1 9.5 1z" fill={W} />
      <path d="M12 6.5c2.5-2 6-2 9.5-1v13c-3.5-1-7-1-9.5 1z" fill={C} />
      <path d="M5 9c1.7-.4 3.3-.3 4.6.2M5 12c1.7-.4 3.3-.3 4.6.2M14.4 9.2c1.3-.5 2.9-.6 4.6-.2M14.4 12.2c1.3-.5 2.9-.6 4.6-.2" stroke-width="1.5" />
    </>
  ),
  gear: (
    <>
      {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
        <rect x="10.3" y="1.8" width="3.4" height="5" rx="0.8" fill={Y} transform={`rotate(${a} 12 12)`} />
      ))}
      <circle cx="12" cy="12" r="6.6" fill={Y} />
      <circle cx="12" cy="12" r="2.6" fill={W} />
    </>
  ),
  key: (
    <>
      <path d="M11 10.5h10.5v3H19.5v3h-3v-3H11z" fill={Y} />
      <circle cx="7" cy="12" r="4.6" fill={Y} />
      <circle cx="6.2" cy="12" r="1.5" fill={W} />
    </>
  ),
  gavel: (
    <>
      <path d="M11.5 11.5l8.5 8.5" stroke-width="3.2" />
      <path d="M11.5 11.5l8.5 8.5" stroke={T} stroke-width="1.2" />
      <rect x="3.5" y="5.5" width="11" height="6" rx="1.6" fill={T} transform="rotate(-45 9 8.5)" />
      <path d="M6.2 9.6l4.2-4.2" stroke-width="1.4" />
      <rect x="2.5" y="18.5" width="9" height="3" rx="1" fill={T} />
    </>
  ),
  trade: (
    <>
      <path d="M2.5 6.5h11V3.5l6.5 5-6.5 5v-3h-11z" fill={Y} />
      <path d="M21.5 14.5h-11v-3L4 16.5l6.5 5v-3h11z" fill={BL} />
    </>
  ),
  houses: (
    <>
      <path d="M11 20.5V11l5-4.5 5 4.5v9.5z" fill={R} />
      <path d="M3 20.5V12l5-4.5 5 4.5v8.5z" fill={GL} />
      <rect x="6.5" y="15" width="3" height="5.5" fill={W} />
      <rect x="15" y="12.5" width="2.6" height="2.6" fill={W} />
      <path d="M2 20.5h20" />
    </>
  ),
  dice: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="4" fill={W} />
      {dot(8.2, 8.2, 1.7)}
      {dot(12, 12, 1.7)}
      {dot(15.8, 15.8, 1.7)}
    </>
  ),
  check: <path d="M4.5 12.5l5 5L19.5 6.5" stroke-width="3.2" />,
  cash: (
    <>
      <rect x="2" y="5.5" width="20" height="13" rx="1.5" fill={GL} />
      <rect x="4.5" y="8" width="15" height="8" rx="0.5" fill="none" stroke-width="1.2" stroke-dasharray="1.5 1.5" />
      <circle cx="12" cy="12" r="3.2" fill={C} />
      <path d="M12 10.3v3.4" stroke-width="1.5" />
    </>
  ),
  ticket: (
    <>
      <path d="M2.5 6.5h19v3.2a2.3 2.3 0 0 0 0 4.6v3.2h-19v-3.2a2.3 2.3 0 0 0 0-4.6z" fill={Y} />
      <path d="M15.5 7.5v9" stroke-width="1.5" stroke-dasharray="1.6 1.6" />
      <path d="M6 10.5h6M6 13.5h4" stroke-width="1.5" />
    </>
  ),
  map: (
    <>
      <path d="M2.5 6l6.5-2.5 6 2.5 6.5-2.5v14.5L15 20.5 9 18l-6.5 2.5z" fill={GL} />
      <path d="M9 3.5V18M15 6v14.5" stroke-width="1.5" />
      <path d="M11 9.5l2 2m0-2l-2 2" stroke={R} stroke-width="1.8" />
    </>
  ),
  receipt: (
    <>
      <path d="M5.5 2.5h13v19l-2.2-1.6-2.1 1.6-2.2-1.6-2.2 1.6-2.1-1.6-2.2 1.6z" fill={W} />
      <path d="M8.5 7h7M8.5 10.5h7M8.5 14h4.5" stroke-width="1.6" />
    </>
  ),
  sound: (
    <>
      <path d="M3.5 9h4l5-4.5v15l-5-4.5h-4z" fill={Y} />
      <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
    </>
  ),
  mute: (
    <>
      <path d="M3.5 9h4l5-4.5v15l-5-4.5h-4z" fill={C} />
      <path d="M16 9l5 6m0-6l-5 6" stroke={R} stroke-width="2.4" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="9" fill={W} />
      <circle cx="12" cy="12" r="5.5" fill={R} />
      <circle cx="12" cy="12" r="2" fill={W} />
    </>
  ),
  menu: <path d="M4 6.5h16M4 12h16M4 17.5h16" stroke-width="2.6" />,
  close: <path d="M6 6l12 12M18 6L6 18" stroke-width="2.8" />,
  back: <path d="M19.5 12H5.5m5.5-6l-6 6 6 6" stroke-width="2.6" />,
  play: <path d="M7 4.5l12.5 7.5L7 19.5z" fill={G} />,
  spark: <path d="M12 2.5l2.3 7.2 7.2 2.3-7.2 2.3-2.3 7.2-2.3-7.2L2.5 12l7.2-2.3z" fill={Y} />,
  copy: (
    <>
      <rect x="8.5" y="8.5" width="12" height="12" rx="1.5" fill={W} />
      <path d="M15.5 8.5v-4a1 1 0 0 0-1-1h-10a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h4" fill={C} />
    </>
  ),
  share: (
    <>
      <path d="M8 9.5H5.5v11h13v-11H16" fill={C} />
      <path d="M12 15V3m-4 4l4-4 4 4" stroke-width="2.4" />
    </>
  ),
  mail: (
    <>
      <rect x="2.5" y="5.5" width="19" height="13" rx="1.5" fill={W} />
      <path d="M3 6.5l9 7 9-7" fill={C} />
      <circle cx="17.5" cy="15.5" r="2" fill={R} stroke="none" />
    </>
  ),
  door: (
    <>
      <path d="M3 21h18" />
      <path d="M6 21V3.5h12V21" fill={T} />
      <path d="M9 21V6l7-2.5V21" fill={C} />
      {dot(13.8, 12.5, 1.1)}
    </>
  ),
  trophy: (
    <>
      <path d="M6.5 6H3.5c0 4 1.5 5.5 4.5 5.5M17.5 6h3c0 4-1.5 5.5-4.5 5.5" fill="none" />
      <path d="M6.5 3.5h11V9a5.5 5.5 0 0 1-11 0z" fill={Y} />
      <path d="M12 14.5v3.5" />
      <rect x="7.5" y="18" width="9" height="3" rx="1" fill={T} />
    </>
  ),
  flag: (
    <>
      <path d="M5 21.5V3" stroke-width="2.4" />
      <path d="M5 4h14l-3 4.5 3 4.5H5z" fill={R} />
    </>
  ),
  again: (
    <>
      <path d="M19.5 12a7.5 7.5 0 0 1-13.2 4.9M4.5 12a7.5 7.5 0 0 1 13.2-4.9" stroke-width="2.4" />
      <path d="M18.5 3v4.6h-4.6M5.5 21v-4.6h4.6" stroke-width="2.4" />
    </>
  ),
  warn: (
    <>
      <path d="M12 3l10 17.5H2z" fill={Y} />
      <path d="M12 9.5v5" stroke-width="2.4" />
      {dot(12, 17.6, 1.3)}
    </>
  ),
  hand: (
    <path
      d="M8 13V6.2a1.5 1.5 0 0 1 3 0V11V4.5a1.5 1.5 0 0 1 3 0V11V5.8a1.5 1.5 0 0 1 3 0v8c0 4.2-2.5 7.2-6 7.2-2.6 0-4-1.4-5.6-4l-2-3.3a1.5 1.5 0 0 1 2.5-1.6z"
      fill={S}
    />
  ),
  star: <path d="M12 2.8l2.8 5.8 6.3.8-4.6 4.4 1.2 6.3L12 17l-5.7 3.1 1.2-6.3-4.6-4.4 6.3-.8z" fill={Y} />,
  clock: (
    <>
      <circle cx="12" cy="13" r="8.5" fill={W} />
      <path d="M12 8.5V13l3 2" stroke-width="2.2" />
      <path d="M10 2.5h4" stroke-width="2.4" />
    </>
  ),
  tree: (
    <>
      <path d="M12 14v7.5" stroke-width="2.6" />
      <path d="M12 14v7.5" stroke={T} stroke-width="1" />
      <path d="M12 2.5c3.2 0 5.5 2.4 5.3 5.2 2 1 2.5 4.5-.4 5.8-1.2 1.8-8.8 1.8-10 0-2.9-1.3-2.4-4.8-.4-5.8C6.4 4.9 8.8 2.5 12 2.5z" fill={G} />
    </>
  ),
  shop: (
    <>
      <rect x="4" y="10" width="16" height="10.5" fill={W} />
      <path d="M3 10.5l1.5-6h15l1.5 6z" fill={R} />
      <path d="M8.5 4.5L8 10.5M12 4.5v6M15.5 4.5l.5 6" stroke-width="1.4" />
      <rect x="10" y="14" width="4" height="6.5" fill={BL} />
    </>
  ),
  tower: (
    <>
      <path d="M7 21.5V5l5-2.5 5 2.5v16.5" fill={BL} />
      <path d="M10 8h1.2M13 8h1.2M10 11.5h1.2M13 11.5h1.2M10 15h1.2M13 15h1.2" stroke-width="1.8" />
      <path d="M3.5 21.5h17" />
    </>
  ),
  tram: (
    <>
      <path d="M8 2.5l4 3 4-3" stroke-width="1.6" />
      <rect x="4.5" y="5.5" width="15" height="13" rx="3" fill={Y} />
      <rect x="7" y="8" width="10" height="4.5" rx="1" fill={W} />
      {dot(8.5, 15.5, 1.2)}
      {dot(15.5, 15.5, 1.2)}
      <path d="M7 21.5l2-3M17 21.5l-2-3" />
    </>
  ),
  bolt: <path d="M13.5 2.5L5 13.5h6l-1.5 8 9-11.5h-6z" fill={Y} />,
  zzz: <path d="M4 9h5l-5 6h5M13 4h4l-4 5h4M15 14h5l-5 6h5" stroke-width="2" />,
  plus: <path d="M12 5v14M5 12h14" stroke-width="3" />,
  minus: <path d="M5 12h14" stroke-width="3" />,
  up: <path d="M12 20V5m-6 6l6-6 6 6" stroke-width="2.8" />,
  down: <path d="M12 4v15m-6-6l6 6 6-6" stroke-width="2.8" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" fill={W} />
      <path d="M12 11v6" stroke-width="2.6" />
      {dot(12, 7.5, 1.5)}
    </>
  ),
  people: (
    <>
      <circle cx="8.5" cy="8" r="3.2" fill={Y} />
      <path d="M2.5 20c0-4 2.6-6.5 6-6.5s6 2.5 6 6.5z" fill={Y} />
      <circle cx="16.5" cy="8.5" r="2.8" fill={BL} />
      <path d="M15.5 13.6c3.3-.4 6 1.8 6 6.4h-5" fill={BL} />
    </>
  ),
  hall: (
    <>
      <path d="M2.5 9L12 3.5 21.5 9z" fill={C} />
      <path d="M5.5 9.5v8M9.5 9.5v8M14.5 9.5v8M18.5 9.5v8" stroke-width="2.2" />
      <rect x="2.5" y="17.5" width="19" height="3.5" fill={C} />
    </>
  ),
  bank: (
    <>
      <path d="M2.5 9L12 3.5 21.5 9z" fill={Y} />
      <path d="M5.5 9.5v8M9.5 9.5v8M14.5 9.5v8M18.5 9.5v8" stroke-width="2.2" />
      <rect x="2.5" y="17.5" width="19" height="3.5" fill={Y} />
    </>
  ),
  barrier: (
    <>
      <path d="M5 21.5V8M19 21.5V8" stroke-width="2.4" />
      <rect x="2" y="7" width="20" height="5.5" rx="1" fill={W} />
      <path d="M6 7.5l-3 4.5M11 7.5l-3.5 4.5M16 7.5l-3.5 4.5M21 7.5l-3.5 4.5" stroke={R} stroke-width="2.4" />
      <rect x="2" y="7" width="20" height="5.5" rx="1" fill="none" />
    </>
  ),
  siren: (
    <>
      <path d="M6 17V12a6 6 0 0 1 12 0v5z" fill={R} />
      <rect x="4" y="17" width="16" height="4" rx="1" fill={K} />
      <path d="M12 2.5v2M3.5 6l1.6 1.4M20.5 6l-1.6 1.4" stroke-width="2" />
      <path d="M9 12a3 3 0 0 1 3-3" stroke={W} stroke-width="1.8" />
    </>
  ),
  cards: (
    <>
      <rect x="3" y="5" width="11" height="15" rx="1.8" fill={BL} transform="rotate(-10 8.5 12.5)" />
      <rect x="9.5" y="4" width="11" height="15" rx="1.8" fill={GL} transform="rotate(8 15 11.5)" />
      <path d="M13.6 9.8a1.9 1.9 0 1 1 2.7 1.7c-.6.3-.8.8-.8 1.4" stroke-width="1.6" />
      {dot(15.3, 15.3, 1)}
    </>
  ),
  chartDown: (
    <>
      <path d="M3 3.5V20.5h18" />
      <path d="M6 7l4 4.5 3-2.5 6 6.5" stroke={R} stroke-width="2.6" />
      <path d="M19.5 11v5h-5" stroke={R} stroke-width="2.6" />
    </>
  ),
  chartUp: (
    <>
      <path d="M3 3.5V20.5h18" />
      <path d="M6 16l4-4.5 3 2.5 6-6.5" stroke={G} stroke-width="2.6" />
      <path d="M19.5 13V8h-5" stroke={G} stroke-width="2.6" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4.5" fill={Y} />
      <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" stroke="#c99413" />
    </>
  ),
  snow: (
    <>
      <path d="M12 2.5v19M3.8 7.2l16.4 9.6M3.8 16.8l16.4-9.6" stroke={B} />
      <path d="M9.5 3.8L12 6l2.5-2.2M9.5 20.2L12 18l2.5 2.2M3.5 10.5l3.2-.7-1-3.2M20.5 13.5l-3.2.7 1 3.2M3.5 13.5l3.2.7-1 3.2M20.5 10.5l-3.2-.7 1-3.2" stroke={B} stroke-width="1.6" />
    </>
  ),
  lock: (
    <>
      <path d="M7.5 10.5V8a4.5 4.5 0 0 1 9 0v2.5" />
      <rect x="4.5" y="10.5" width="15" height="10.5" rx="2.5" fill={Y} />
      {dot(12, 15.2, 1.6)}
      <path d="M12 16v2.3" />
    </>
  ),
  palette: (
    <>
      <path d="M12 3a9 9 0 1 0 0 18c1.6 0 2.2-1 1.7-2.2-.6-1.4.3-2.8 1.8-2.8H18a3 3 0 0 0 3-3C21 7 17 3 12 3z" fill={C} />
      <circle cx="7.5" cy="11" r="1.7" fill={R} />
      <circle cx="10" cy="7" r="1.7" fill={Y} />
      <circle cx="15" cy="7.3" r="1.7" fill={G} />
      <circle cx="17.3" cy="11.4" r="1.7" fill={B} />
    </>
  ),
  battery: (
    <>
      <rect x="2.5" y="7" width="17" height="10" rx="2.2" fill={W} />
      <path d="M19.5 10v4h1.6a.9.9 0 0 0 .9-.9v-2.2a.9.9 0 0 0-.9-.9z" fill={K} stroke-width="1.2" />
      <rect x="5" y="9.5" width="7" height="5" rx="1" fill={G} stroke-width="1.4" />
    </>
  ),
  bulb: (
    <>
      <path d="M9 17.5h6M10 21h4" />
      <path d="M8.5 14.5a6 6 0 1 1 7 0c-.8.6-1.2 1.4-1.2 2.3V17.5H9.7v-.7c0-.9-.4-1.7-1.2-2.3z" fill={Y} />
    </>
  ),
  pin: (
    <>
      <path d="M12 21.5s-6.5-6.4-6.5-11a6.5 6.5 0 0 1 13 0c0 4.6-6.5 11-6.5 11z" fill={R} />
      <circle cx="12" cy="10.5" r="2.4" fill={W} />
    </>
  ),
  arrowR: <path d="M4 12h15m-6-6l6 6-6 6" stroke-width="2.8" />,
  pawn: (
    <>
      <circle cx="12" cy="6" r="3.5" fill={Y} />
      <path d="M8.5 20.5c0-5 1.5-8.5 3.5-10.5 2 2 3.5 5.5 3.5 10.5z" fill={Y} />
      <rect x="6" y="19.5" width="12" height="2.5" rx="1" fill={T} />
    </>
  ),
} satisfies Record<string, JSX.Element>;

export type IconName = keyof typeof ICONS;

export function Icon(props: { name: IconName; size?: number; class?: string }) {
  const s = props.size ?? 22;
  return (
    <svg
      class={`ico ${props.class ?? ''}`}
      viewBox="0 0 24 24"
      width={s}
      height={s}
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke={K}
      stroke-width="2"
      stroke-linejoin="round"
      stroke-linecap="round"
    >
      {ICONS[props.name]}
    </svg>
  );
}

/** The how-to-play texts name their pictures with emoji: draw ours instead. */
const HOWTO: Record<string, IconName> = {
  '🎯': 'target',
  '🎲': 'dice',
  '🏛️': 'hall',
  '🚧': 'barrier',
  '🌳': 'tree',
  '🚨': 'siren',
  '🏘️': 'houses',
  '🏪': 'shop',
  '🚋': 'tram',
  '🃏': 'cards',
  '🔨': 'gavel',
  '🤝': 'trade',
  '🏦': 'bank',
  '📉': 'chartDown',
  '🏆': 'trophy',
  '☀️': 'sun',
  '❄️': 'snow',
  '📈': 'chartUp',
};
export const howtoIcon = (emoji: string): IconName => HOWTO[emoji] ?? HOWTO[emoji.replace('️', '')] ?? 'info';
