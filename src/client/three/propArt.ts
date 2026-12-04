// Pictures printed on the game-night props: the box cover, bank notes, the score pad, the rules
// booklet, played cards, cork, the rug and the window. All drawn in code into canvases.
import { TEXTS } from '../../engine/texts/index';
import type { Lang } from '../core/profile';
import { t } from '../i18n/index';
import { FONT } from './boardPrint';

const HAND = '"Segoe Print", "Bradley Hand", "Comic Sans MS", "Chalkboard SE", "Marker Felt", cursive';
const GREEN = '#2e6b4a';
const CREAM = '#f7ecd0';
const INK = '#2d2419';

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Small deterministic random numbers, so every drawing looks the same each time. */
export function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9) >>> 0;
    s ^= s >>> 13;
    return (s >>> 0) / 4294967296;
  };
}

function fitFont(ctx: CanvasRenderingContext2D, text: string, weight: number, size: number, maxW: number, family = FONT): number {
  let s = size;
  ctx.font = `${weight} ${s}px ${family}`;
  while (ctx.measureText(text).width > maxW && s > 6) {
    s *= 0.94;
    ctx.font = `${weight} ${s}px ${family}`;
  }
  return s;
}

/** A row of toy-like buildings with lit windows (used on the box and the booklet). */
function skyline(ctx: CanvasRenderingContext2D, x0: number, base: number, w: number, hMax: number, seed: number, night = false): void {
  const R = rng(seed);
  const cols = ['#d0453b', '#e0a13a', '#3d6fb6', '#3f9a4e', '#8a5bb0', '#e46f9a', '#2f8f8a', '#c4473d'];
  let x = x0;
  while (x < x0 + w) {
    const bw = hMax * (0.22 + R() * 0.22);
    const bh = hMax * (0.35 + R() * 0.65);
    const c = cols[Math.floor(R() * cols.length)];
    ctx.fillStyle = night ? '#1b1f2e' : c;
    ctx.fillRect(x, base - bh, bw, bh);
    if (!night) {
      ctx.fillStyle = 'rgba(0,0,0,0.14)';
      ctx.fillRect(x + bw * 0.78, base - bh, bw * 0.22, bh);
    }
    // windows
    const ww = bw * 0.16;
    for (let yy = base - bh + ww * 1.2; yy < base - ww * 1.5; yy += ww * 1.9)
      for (let xx = x + ww * 0.8; xx < x + bw - ww * 1.4; xx += ww * 1.8) {
        const lit = R();
        if (night && lit < 0.45) continue;
        ctx.fillStyle = night ? (lit > 0.8 ? '#ffe8a8' : '#f2c46a') : lit > 0.75 ? '#fff4c8' : 'rgba(255,255,255,0.55)';
        ctx.fillRect(xx, yy, ww, ww * 1.2);
      }
    // roof details
    if (R() > 0.6) {
      ctx.fillStyle = night ? '#1b1f2e' : '#5a4636';
      ctx.fillRect(x + bw * 0.4, base - bh - hMax * 0.08, bw * 0.08, hMax * 0.08);
    }
    x += bw + hMax * (0.02 + R() * 0.05);
  }
}

function vehicle(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, body: string, kind: 'taxi' | 'bus' | 'tram'): void {
  const len = kind === 'taxi' ? 1.3 : 2.1;
  const hgt = kind === 'bus' ? 0.95 : kind === 'tram' ? 0.75 : 0.5;
  ctx.fillStyle = body;
  rr(ctx, x, y - hgt * s, len * s, hgt * s, s * 0.14);
  ctx.fill();
  if (kind === 'taxi') {
    rr(ctx, x + len * s * 0.22, y - hgt * s - s * 0.34, len * s * 0.52, s * 0.4, s * 0.12);
    ctx.fill();
    ctx.fillStyle = '#2b3550';
    ctx.fillRect(x + len * s * 0.28, y - hgt * s - s * 0.26, len * s * 0.18, s * 0.22);
    ctx.fillRect(x + len * s * 0.5, y - hgt * s - s * 0.26, len * s * 0.18, s * 0.22);
    ctx.fillStyle = INK;
    for (let i = 0; i < 6; i++) if (i % 2) ctx.fillRect(x + len * s * (0.1 + i * 0.12), y - hgt * s * 0.55, len * s * 0.12, s * 0.1);
  } else {
    ctx.fillStyle = '#2b3550';
    const rows = kind === 'bus' ? [0.25, 0.6] : [0.3];
    for (const r of rows) for (let i = 0; i < 5; i++) ctx.fillRect(x + len * s * (0.08 + i * 0.18), y - hgt * s * (1 - r) - s * 0.08, len * s * 0.13, s * 0.2);
    if (kind === 'tram') {
      ctx.strokeStyle = INK;
      ctx.lineWidth = s * 0.06;
      ctx.beginPath();
      ctx.moveTo(x + len * s * 0.4, y - hgt * s);
      ctx.lineTo(x + len * s * 0.55, y - hgt * s - s * 0.35);
      ctx.lineTo(x + len * s * 0.7, y - hgt * s);
      ctx.stroke();
    }
  }
  ctx.fillStyle = INK;
  for (const fx of kind === 'taxi' ? [0.25, 0.75] : [0.2, 0.8]) {
    ctx.beginPath();
    ctx.arc(x + len * s * fx, y, s * 0.17, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#e8d3a8';
  for (const fx of kind === 'taxi' ? [0.25, 0.75] : [0.2, 0.8]) {
    ctx.beginPath();
    ctx.arc(x + len * s * fx, y, s * 0.07, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** The logo as printed on the box: a cream plate, the green "B" tile and the name. */
function logo(ctx: CanvasRenderingContext2D, cx: number, cy: number, w: number, l: Lang): void {
  const name = t('boardLogo', undefined, l);
  const h = w * 0.27;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.035);
  ctx.fillStyle = 'rgba(30,20,10,0.35)';
  rr(ctx, -w / 2 + h * 0.06, -h / 2 + h * 0.12, w, h, h * 0.24);
  ctx.fill();
  ctx.fillStyle = '#fbf5e4';
  rr(ctx, -w / 2, -h / 2, w, h, h * 0.24);
  ctx.fill();
  const tile = h * 0.74;
  ctx.fillStyle = '#17452a';
  rr(ctx, -w / 2 + h * 0.13, -tile / 2 + h * 0.05, tile, tile, tile * 0.2);
  ctx.fill();
  ctx.fillStyle = GREEN;
  rr(ctx, -w / 2 + h * 0.13, -tile / 2 - h * 0.02, tile, tile, tile * 0.2);
  ctx.fill();
  ctx.fillStyle = CREAM;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 ${tile * 0.78}px ${FONT}`;
  ctx.fillText(name[0] ?? 'B', -w / 2 + h * 0.13 + tile / 2, h * 0.02);
  const rest = name.slice(1);
  const left = -w / 2 + h * 0.13 + tile + h * 0.1;
  const maxW = w / 2 - left - h * 0.14;
  ctx.fillStyle = '#17452a';
  const fs = fitFont(ctx, rest, 900, tile * 0.82, maxW);
  ctx.font = `900 ${fs}px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText(rest, left, h * 0.04);
  ctx.restore();
}

/** The lid of the game box (aspect 8.6 : 5.4). */
export function drawLid(c: HTMLCanvasElement, l: Lang): void {
  const ctx = c.getContext('2d')!;
  const W = c.width;
  const H = c.height;
  const s = W / 1024;
  ctx.fillStyle = GREEN;
  ctx.fillRect(0, 0, W, H);
  // picture inside a cream frame
  const m = 34 * s;
  ctx.save();
  rr(ctx, m, m, W - m * 2, H - m * 2, 26 * s);
  ctx.clip();
  const sky = ctx.createLinearGradient(0, m, 0, H * 0.75);
  sky.addColorStop(0, '#9fd0e6');
  sky.addColorStop(0.55, '#f6deaa');
  sky.addColorStop(1, '#f2b46a');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  // sun and a few clouds
  ctx.fillStyle = '#fff1c2';
  ctx.beginPath();
  ctx.arc(W * 0.8, H * 0.5, 70 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  for (const [x, y, r] of [
    [0.16, 0.2, 34],
    [0.22, 0.18, 44],
    [0.29, 0.21, 30],
    [0.66, 0.14, 28],
    [0.71, 0.12, 38],
  ]) {
    ctx.beginPath();
    ctx.arc(W * x, H * y, r * s, 0, Math.PI * 2);
    ctx.fill();
  }
  skyline(ctx, m, H * 0.8, W, H * 0.42, 7);
  // street with vehicles
  ctx.fillStyle = '#4b4f58';
  ctx.fillRect(0, H * 0.8, W, H);
  ctx.fillStyle = '#f3e3b0';
  for (let x = m; x < W; x += 70 * s) ctx.fillRect(x, H * 0.875, 38 * s, 7 * s);
  vehicle(ctx, W * 0.12, H * 0.86, 46 * s, '#f2c230', 'taxi');
  vehicle(ctx, W * 0.42, H * 0.865, 46 * s, '#d0453b', 'bus');
  vehicle(ctx, W * 0.7, H * 0.86, 46 * s, '#3f9a4e', 'tram');
  ctx.restore();
  ctx.strokeStyle = CREAM;
  ctx.lineWidth = 8 * s;
  rr(ctx, m, m, W - m * 2, H - m * 2, 26 * s);
  ctx.stroke();
  // logo and line under it
  logo(ctx, W / 2, H * 0.36, W * 0.62, l);
  const sub = t('boardSub', undefined, l);
  ctx.font = `800 ${26 * s}px ${FONT}`;
  const sw = Math.min(W * 0.6, ctx.measureText(sub).width + 50 * s);
  ctx.fillStyle = '#c4473d';
  rr(ctx, W / 2 - sw / 2, H * 0.52, sw, 44 * s, 10 * s);
  ctx.fill();
  ctx.fillStyle = CREAM;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  fitFont(ctx, sub, 800, 26 * s, sw - 30 * s);
  ctx.fillText(sub, W / 2, H * 0.52 + 23 * s);
  // a coin badge
  ctx.save();
  ctx.translate(W * 0.86, H * 0.2);
  ctx.rotate(0.2);
  ctx.fillStyle = '#b8860b';
  ctx.beginPath();
  ctx.arc(4 * s, 6 * s, 58 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f2c94c';
  ctx.beginPath();
  ctx.arc(0, 0, 58 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#b8860b';
  ctx.lineWidth = 5 * s;
  ctx.beginPath();
  ctx.arc(0, 0, 46 * s, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#7a5a12';
  ctx.font = `900 ${64 * s}px ${FONT}`;
  ctx.fillText('$', 0, 4 * s);
  ctx.restore();
}

/** Printed cardboard for the sides of the box. */
export function drawBoxSide(c: HTMLCanvasElement): void {
  const ctx = c.getContext('2d')!;
  const W = c.width;
  const H = c.height;
  ctx.fillStyle = GREEN;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#f2c94c';
  ctx.fillRect(0, H * 0.12, W, H * 0.06);
  ctx.fillRect(0, H * 0.82, W, H * 0.06);
  ctx.fillStyle = CREAM;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 ${H * 0.42}px ${FONT}`;
  ctx.fillText('BANKROLL', W / 2, H * 0.52);
}

export const BILLS = [
  { v: 10, bg: '#efe6c6', ink: '#6b5a2a' },
  { v: 20, bg: '#d3e7c2', ink: '#3d6b34' },
  { v: 50, bg: '#c9daf0', ink: '#2f5687' },
  { v: 100, bg: '#f2cfc0', ink: '#8a3f2c' },
  { v: 200, bg: '#e2d0ea', ink: '#5f3f78' },
  { v: 500, bg: '#f3da98', ink: '#7a5a12' },
];
/** Bank-note atlas: 2 columns x 3 rows; each cell is a face with a strip of paper edges below. */
export const BILL_EDGE = 0.12;

export function drawBills(c: HTMLCanvasElement): void {
  const ctx = c.getContext('2d')!;
  const W = c.width;
  const cw = W / 2;
  const ch = c.height / 3;
  BILLS.forEach((b, i) => {
    const col = i % 2;
    const row = 2 - Math.floor(i / 2);
    const x0 = col * cw;
    const y0 = row * ch;
    const fh = ch * (1 - BILL_EDGE);
    // paper edges: thin layers
    ctx.fillStyle = b.bg;
    ctx.fillRect(x0, y0 + fh, cw, ch - fh);
    const R = rng(i + 3);
    for (let y = y0 + fh; y < y0 + ch; y += 2) {
      ctx.fillStyle = `rgba(80,60,40,${0.08 + R() * 0.16})`;
      ctx.fillRect(x0, y, cw, 1);
    }
    // the face: drawn in note proportions (3.1 : 1.45) then squeezed into the cell
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, y0, cw, fh);
    ctx.clip();
    ctx.translate(x0, y0);
    const lw = fh * (3.1 / 1.45);
    ctx.scale(cw / lw, 1);
    const k = fh / 300;
    ctx.fillStyle = b.bg;
    ctx.fillRect(0, 0, lw, fh);
    // fine guilloche waves
    ctx.strokeStyle = b.ink;
    ctx.globalAlpha = 0.16;
    ctx.lineWidth = 1.4 * k;
    for (let j = 0; j < 14; j++) {
      ctx.beginPath();
      for (let x = 0; x <= lw; x += 8 * k) {
        const y = fh * 0.5 + Math.sin(x / (34 * k) + j * 0.45) * fh * 0.33 * (0.4 + j / 24);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.lineWidth = 7 * k;
    ctx.strokeRect(14 * k, 14 * k, lw - 28 * k, fh - 28 * k);
    ctx.lineWidth = 2 * k;
    ctx.strokeRect(26 * k, 26 * k, lw - 52 * k, fh - 52 * k);
    // portrait oval with the city
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(lw * 0.3, fh * 0.52, fh * 0.3, fh * 0.32, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#fbf6e8';
    ctx.fill();
    ctx.clip();
    ctx.fillStyle = b.ink;
    ctx.globalAlpha = 0.85;
    let x = lw * 0.3 - fh * 0.3;
    const R2 = rng(40 + i);
    while (x < lw * 0.3 + fh * 0.3) {
      const bw = fh * (0.06 + R2() * 0.07);
      const bh = fh * (0.12 + R2() * 0.3);
      ctx.fillRect(x, fh * 0.75 - bh, bw, bh);
      x += bw + fh * 0.012;
    }
    ctx.fillRect(lw * 0.3 - fh * 0.4, fh * 0.75, fh * 0.8, fh * 0.3);
    ctx.restore();
    ctx.lineWidth = 4 * k;
    ctx.beginPath();
    ctx.ellipse(lw * 0.3, fh * 0.52, fh * 0.3, fh * 0.32, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = b.ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${150 * k}px ${FONT}`;
    ctx.fillText(String(b.v), lw * 0.72, fh * 0.56);
    ctx.font = `900 ${32 * k}px ${FONT}`;
    ctx.fillText('BANKROLL', lw * 0.64, fh * 0.2);
    ctx.font = `900 ${44 * k}px ${FONT}`;
    for (const [cx, cy] of [
      [60, 62],
      [lw / k - 60, 62],
      [60, 300 - 58],
      [lw / k - 60, 300 - 58],
    ])
      ctx.fillText(String(b.v), cx * k, cy * k);
    ctx.restore();
  });
}

/** The top sheet of the score pad, with a few rounds already written down. */
export function drawPad(c: HTMLCanvasElement): void {
  const ctx = c.getContext('2d')!;
  const W = c.width;
  const H = c.height;
  const s = W / 512;
  ctx.fillStyle = '#fbf8ee';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(80,130,190,0.45)';
  ctx.lineWidth = 2 * s;
  for (let y = 120 * s; y < H - 20 * s; y += 38 * s) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(200,70,60,0.6)';
  ctx.beginPath();
  ctx.moveTo(70 * s, 0);
  ctx.lineTo(70 * s, H);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(80,130,190,0.3)';
  for (const x of [180, 290, 400]) {
    ctx.beginPath();
    ctx.moveTo(x * s, 90 * s);
    ctx.lineTo(x * s, H);
    ctx.stroke();
  }
  // printed header
  ctx.fillStyle = GREEN;
  ctx.font = `900 ${30 * s}px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('BANKROLL', 22 * s, 40 * s);
  ctx.font = `800 ${18 * s}px ${FONT}`;
  ctx.fillStyle = '#9a8a6a';
  ctx.fillText('★ ★ ★', 210 * s, 40 * s);
  // handwriting in pencil
  ctx.fillStyle = '#3c3a40';
  ctx.textAlign = 'center';
  const names = ['Mia', 'Leo', 'Ava', 'Sam'];
  ctx.font = `700 ${30 * s}px ${HAND}`;
  names.forEach((n, i) => ctx.fillText(n, (125 + i * 110) * s, 100 * s));
  const rows = [
    [1500, 1500, 1500, 1500],
    [1380, 1620, 1290, 1540],
    [1210, 1840, 1350, 1260],
    [990, 2120, 1460, 1180],
    [1150, 2300, 980, 1420],
  ];
  ctx.font = `600 ${26 * s}px ${HAND}`;
  rows.forEach((r, j) => {
    ctx.fillText(String(j + 1), 36 * s, (140 + j * 38) * s);
    r.forEach((v, i) => ctx.fillText(String(v), (125 + i * 110) * s + ((j * 7 + i * 3) % 5) * s, (140 + j * 38) * s));
  });
  // a crossed-out number and a doodle
  ctx.strokeStyle = '#3c3a40';
  ctx.lineWidth = 3 * s;
  ctx.beginPath();
  ctx.moveTo(310 * s, 330 * s);
  ctx.lineTo(380 * s, 322 * s);
  ctx.stroke();
  ctx.fillText('1640', 345 * s, 366 * s);
  ctx.beginPath();
  ctx.moveTo(110 * s, 560 * s);
  ctx.lineTo(150 * s, 525 * s);
  ctx.lineTo(190 * s, 560 * s);
  ctx.lineTo(190 * s, 610 * s);
  ctx.lineTo(110 * s, 610 * s);
  ctx.closePath();
  ctx.stroke();
  ctx.strokeRect(140 * s, 580 * s, 20 * s, 30 * s);
  ctx.font = `600 ${30 * s}px ${HAND}`;
  ctx.fillText('Leo ♛ ?', 330 * s, 575 * s);
  ctx.beginPath();
  ctx.ellipse(330 * s, 573 * s, 100 * s, 34 * s, -0.05, 0, Math.PI * 2);
  ctx.stroke();
}

/** Rules booklet cover. */
export function drawBooklet(c: HTMLCanvasElement, l: Lang): void {
  const ctx = c.getContext('2d')!;
  const W = c.width;
  const H = c.height;
  const s = W / 512;
  ctx.fillStyle = '#fbf5e4';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = GREEN;
  ctx.fillRect(0, 0, W, H * 0.34);
  ctx.fillStyle = '#f2c94c';
  ctx.fillRect(0, H * 0.34, W, 8 * s);
  ctx.fillStyle = CREAM;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 ${54 * s}px ${FONT}`;
  ctx.fillText(t('boardLogo', undefined, l), W / 2, H * 0.15);
  const title = t('howToPlay', undefined, l).toUpperCase();
  fitFont(ctx, title, 800, 26 * s, W * 0.8);
  ctx.fillText(title, W / 2, H * 0.27);
  // a little picture: two dice and a tower
  ctx.save();
  ctx.translate(W * 0.5, H * 0.66);
  for (const [x, r, n] of [
    [-90, -0.2, 5],
    [10, 0.15, 3],
  ]) {
    ctx.save();
    ctx.translate(x * s, 0);
    ctx.rotate(r);
    ctx.fillStyle = '#f2dcb4';
    rr(ctx, -40 * s, -40 * s, 80 * s, 80 * s, 14 * s);
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4 * s;
    ctx.stroke();
    ctx.fillStyle = INK;
    const pips: Record<number, [number, number][]> = { 3: [[-1, -1], [0, 0], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]] };
    for (const [px, py] of pips[n]) {
      ctx.beginPath();
      ctx.arc(px * 20 * s, py * 20 * s, 7 * s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.fillStyle = '#b8423a';
  ctx.fillRect(80 * s, -70 * s, 50 * s, 110 * s);
  ctx.fillStyle = '#e8d3a8';
  ctx.fillRect(88 * s, -90 * s, 34 * s, 22 * s);
  ctx.fillStyle = '#2b3550';
  for (let r = 0; r < 4; r++) for (let q = 0; q < 2; q++) ctx.fillRect((88 + q * 20) * s, (-58 + r * 24) * s, 12 * s, 14 * s);
  ctx.restore();
  ctx.strokeStyle = 'rgba(45,36,25,0.25)';
  ctx.lineWidth = 3 * s;
  ctx.strokeRect(10 * s, 10 * s, W - 20 * s, H - 20 * s);
}

/** The face of a card that was already played (lying face up next to the board). */
export function drawCardFace(c: HTMLCanvasElement, deck: 'news' | 'luck', l: Lang, seed: number): void {
  const ctx = c.getContext('2d')!;
  const W = c.width;
  const H = c.height;
  const s = W / 256;
  const col = deck === 'news' ? '#3d6fb6' : '#2e8a4a';
  ctx.fillStyle = '#f6eedb';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = col;
  ctx.fillRect(0, 0, W, 64 * s);
  ctx.fillStyle = '#f6eedb';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const title = TEXTS[l].decks[deck].toUpperCase();
  fitFont(ctx, title, 900, 30 * s, W * 0.84);
  ctx.fillText(title, W / 2, 34 * s);
  ctx.fillStyle = col;
  ctx.globalAlpha = 0.9;
  if (deck === 'luck') {
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
      ctx.beginPath();
      ctx.arc(W / 2 + Math.cos(a) * 24 * s, 140 * s + Math.sin(a) * 24 * s, 24 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.fillRect(60 * s, 104 * s, 136 * s, 22 * s);
    ctx.fillStyle = '#c9d7ea';
    ctx.fillRect(60 * s, 136 * s, 60 * s, 50 * s);
  }
  ctx.globalAlpha = 1;
  const R = rng(seed);
  ctx.fillStyle = 'rgba(45,36,25,0.5)';
  for (let i = 0; i < 5; i++) ctx.fillRect(34 * s, (214 + i * 26) * s, (130 + R() * 60) * s, 9 * s);
  ctx.fillStyle = col;
  ctx.font = `900 ${34 * s}px ${FONT}`;
  ctx.fillText(R() > 0.5 ? '+$100' : '$50', W / 2, 344 * s);
}

/** Cork for the coasters. */
export function drawCork(c: HTMLCanvasElement): void {
  const ctx = c.getContext('2d')!;
  const W = c.width;
  ctx.fillStyle = '#b98a58';
  ctx.fillRect(0, 0, W, W);
  const R = rng(9);
  for (let i = 0; i < W * 9; i++) {
    const v = R();
    ctx.fillStyle = v > 0.5 ? `rgba(90,55,25,${0.25 + R() * 0.4})` : `rgba(235,200,150,${0.2 + R() * 0.35})`;
    const r = 0.6 + R() * 2.4 * (W / 256);
    ctx.fillRect(R() * W, R() * W, r, r * (0.6 + R()));
  }
}

/** Red-and-white stripes for the straw. */
export function drawStraw(c: HTMLCanvasElement): void {
  const ctx = c.getContext('2d')!;
  const W = c.width;
  ctx.fillStyle = '#fbf5ec';
  ctx.fillRect(0, 0, W, W);
  ctx.fillStyle = '#d64b3f';
  for (let i = -2; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(i * W * 0.5, W);
    ctx.lineTo(i * W * 0.5 + W * 0.25, W);
    ctx.lineTo(i * W * 0.5 + W * 0.75, 0);
    ctx.lineTo(i * W * 0.5 + W * 0.5, 0);
    ctx.closePath();
    ctx.fill();
  }
}

/** Glaze of the mug along its profile (v = 0 at the foot, outside, then the rim, then inside). */
export function drawGlaze(c: HTMLCanvasElement): void {
  const ctx = c.getContext('2d')!;
  const H = c.height;
  const g = ctx.createLinearGradient(0, H, 0, 0);
  // 13 profile points: 0-1 the unglazed foot, 2-6 outside, 7 the rim, 8-12 inside
  g.addColorStop(0, '#c9a27a');
  g.addColorStop(0.075, '#c9a27a');
  g.addColorStop(0.1, '#2c6f78');
  g.addColorStop(0.45, '#3a8790');
  g.addColorStop(0.53, '#3a8790');
  g.addColorStop(0.57, '#f3ead8');
  g.addColorStop(1, '#efe4cf');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, c.width, H);
}

/** The rug under the table (seen from far, so simple shapes). */
export function drawRug(c: HTMLCanvasElement): void {
  const ctx = c.getContext('2d')!;
  const W = c.width;
  const H = c.height;
  const s = W / 1024;
  ctx.fillStyle = '#6e2a22';
  ctx.fillRect(0, 0, W, H);
  const band = (inset: number, w: number, col: string) => {
    ctx.strokeStyle = col;
    ctx.lineWidth = w * s;
    ctx.strokeRect(inset * s, inset * s, W - inset * 2 * s, H - inset * 2 * s);
  };
  band(30, 26, '#c99a52');
  band(70, 40, '#21434a');
  band(100, 10, '#e5cf9e');
  // diamond lattice in the field
  ctx.save();
  ctx.beginPath();
  ctx.rect(120 * s, 120 * s, W - 240 * s, H - 240 * s);
  ctx.clip();
  const step = 120 * s;
  for (let y = 0; y < H + step; y += step)
    for (let x = 0; x < W + step; x += step) {
      const odd = (Math.round(x / step) + Math.round(y / step)) % 2;
      ctx.fillStyle = odd ? '#8a3a2c' : '#5d241d';
      ctx.beginPath();
      ctx.moveTo(x, y - step / 2);
      ctx.lineTo(x + step / 2, y);
      ctx.lineTo(x, y + step / 2);
      ctx.lineTo(x - step / 2, y);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = odd ? '#d8b26a' : '#2c5a5f';
      ctx.beginPath();
      ctx.arc(x, y, 12 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  ctx.restore();
  // fringe-worn texture
  const R = rng(5);
  for (let i = 0; i < 4000; i++) {
    ctx.fillStyle = `rgba(0,0,0,${R() * 0.12})`;
    ctx.fillRect(R() * W, R() * H, 2 * s, 2 * s);
  }
}

/** Dark floor boards. */
export function drawFloor(c: HTMLCanvasElement): void {
  const ctx = c.getContext('2d')!;
  const W = c.width;
  const n = 4;
  const R = rng(17);
  for (let i = 0; i < n; i++) {
    const y = (i * W) / n;
    ctx.fillStyle = `hsl(24, 32%, ${17 + R() * 6}%)`;
    ctx.fillRect(0, y, W, W / n);
    for (let j = 0; j < 40; j++) {
      ctx.fillStyle = `rgba(0,0,0,${0.05 + R() * 0.12})`;
      ctx.fillRect(0, y + R() * (W / n), W, 1 + R() * 2);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(0, y, W, 3);
    ctx.fillRect(R() * W, y, 3, W / n);
  }
}

/** The window at night: a city skyline with lit windows behind curtains. */
export function drawWindow(c: HTMLCanvasElement): void {
  const ctx = c.getContext('2d')!;
  const W = c.width;
  const H = c.height;
  const s = W / 1024;
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#0b1430');
  sky.addColorStop(0.7, '#24305a');
  sky.addColorStop(1, '#4a3a5a');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  const R = rng(3);
  ctx.fillStyle = '#e8e6ff';
  for (let i = 0; i < 70; i++) ctx.fillRect(R() * W, R() * H * 0.5, 1.6 * s, 1.6 * s);
  ctx.fillStyle = '#f6efd0';
  ctx.beginPath();
  ctx.arc(W * 0.72, H * 0.2, 34 * s, 0, Math.PI * 2);
  ctx.fill();
  skyline(ctx, 0, H, W, H * 0.62, 21, true);
  // frame and cross bars
  ctx.fillStyle = '#1a120c';
  const f = 28 * s;
  ctx.fillRect(0, 0, W, f);
  ctx.fillRect(0, H - f, W, f);
  ctx.fillRect(0, 0, f, H);
  ctx.fillRect(W - f, 0, f, H);
  ctx.fillRect(W / 2 - f / 2, 0, f, H);
  ctx.fillRect(0, H * 0.42, W, f * 0.7);
  // curtains at the sides
  for (const side of [0, 1]) {
    const g = ctx.createLinearGradient(side ? W : 0, 0, side ? W - 170 * s : 170 * s, 0);
    g.addColorStop(0, '#3a1712');
    g.addColorStop(1, 'rgba(58,23,18,0)');
    ctx.fillStyle = g;
    ctx.fillRect(side ? W - 200 * s : 0, 0, 200 * s, H);
  }
}
