// Pictures printed on the things round the board: the box cover, bank notes, the score pad, the
// rules booklet, played cards and the cloth under the board. All drawn in code into canvases.
import { TEXTS } from '../../engine/texts/index';
import type { Lang } from '../core/profile';
import { t } from '../i18n/index';
import type { BoardId } from '../../engine/types';
import { FOIL, FONT } from './boardPrint';
import { drawLogo } from './logoArt';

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

/** Colours and scenery of the box, for each board. */
const COVER: Record<BoardId, { box: string; sky: [string, string, string]; sun: string }> = {
  compact: { box: '#1f6a4a', sky: ['#7cc4ec', '#cdeaf4', '#fdf0c4'], sun: '#fff6cf' },
  big: { box: '#1f3f6e', sky: ['#24386e', '#c06a78', '#ffc877'], sun: '#ffe9b0' },
  seaside: { box: '#0f7286', sky: ['#4ab6e8', '#aee4ee', '#fff0c8'], sun: '#fff8d8' },
  ski: { box: '#8f2c38', sky: ['#4a7ec4', '#a9cdec', '#fbe3d2'], sun: '#fffaf0' },
  tech: { box: '#35246e', sky: ['#120d30', '#4a2a86', '#ff5fb4'], sun: '#ffd0f0' },
};

const hills = (ctx: CanvasRenderingContext2D, W: number, H: number, y: number, amp: number, seed: number, col: string) => {
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let i = 0; i <= 60; i++) ctx.lineTo((i / 60) * W, y - amp * (0.5 + 0.5 * Math.sin(i * 0.13 + seed)) - amp * 0.3 * Math.sin(i * 0.31 + seed * 2));
  ctx.lineTo(W, H);
  ctx.fill();
};

/** The scene on the lid: what the board of this game looks like. */
function coverScene(ctx: CanvasRenderingContext2D, W: number, H: number, board: BoardId): void {
  const s = W / 1024;
  const C = COVER[board];
  const sky = ctx.createLinearGradient(0, 0, 0, H * 0.78);
  C.sky.forEach((c, i) => sky.addColorStop(i / 2, c));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  // sunbeams
  const sx = W * 0.5;
  const sy = H * 0.72;
  ctx.fillStyle = 'rgba(255,255,255,0.13)';
  for (let i = 0; i < 18; i++) {
    const a = Math.PI + ((i + 0.25) / 18) * Math.PI;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.arc(sx, sy, W, a, a + Math.PI / 36);
    ctx.fill();
  }
  ctx.fillStyle = C.sun;
  ctx.beginPath();
  ctx.arc(sx, sy, 150 * s, 0, Math.PI * 2);
  ctx.fill();
  const tree = (x: number, y: number, q: number, c: string) => {
    ctx.fillStyle = '#6a4a2c';
    ctx.fillRect(x - q * 0.08, y - q * 0.4, q * 0.16, q * 0.4);
    ctx.fillStyle = c;
    for (const [dx, dy, r] of [[0, -0.85, 0.42], [-0.28, -0.6, 0.32], [0.28, -0.6, 0.32]]) {
      ctx.beginPath();
      ctx.arc(x + dx * q, y + dy * q, r * q, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  const fir = (x: number, y: number, q: number, snow: boolean) => {
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = ['#2c6a4c', '#357a58', '#3f8a64'][i];
      ctx.beginPath();
      ctx.moveTo(x - q * (0.42 - i * 0.09), y - q * i * 0.36);
      ctx.lineTo(x + q * (0.42 - i * 0.09), y - q * i * 0.36);
      ctx.lineTo(x, y - q * (i * 0.36 + 0.62));
      ctx.fill();
      if (!snow) continue;
      ctx.fillStyle = '#f4f8fc';
      ctx.beginPath();
      ctx.moveTo(x - q * 0.14, y - q * (i * 0.36 + 0.4));
      ctx.lineTo(x + q * 0.14, y - q * (i * 0.36 + 0.4));
      ctx.lineTo(x, y - q * (i * 0.36 + 0.63));
      ctx.fill();
    }
  };
  const house = (x: number, y: number, q: number, wall: string, roof: string, snow = false) => {
    ctx.fillStyle = wall;
    ctx.fillRect(x - q * 0.5, y - q * 0.7, q, q * 0.7);
    ctx.fillStyle = 'rgba(0,0,0,0.14)';
    ctx.fillRect(x + q * 0.16, y - q * 0.7, q * 0.34, q * 0.7);
    ctx.fillStyle = roof;
    ctx.beginPath();
    ctx.moveTo(x - q * 0.64, y - q * 0.66);
    ctx.lineTo(x, y - q * 1.24);
    ctx.lineTo(x + q * 0.64, y - q * 0.66);
    ctx.fill();
    if (snow) {
      ctx.strokeStyle = '#fbfdff';
      ctx.lineWidth = q * 0.13;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(x - q * 0.62, y - q * 0.7);
      ctx.lineTo(x, y - q * 1.24);
      ctx.lineTo(x + q * 0.62, y - q * 0.7);
      ctx.stroke();
    }
    ctx.fillStyle = '#ffe7a0';
    for (const dx of [-0.32, 0.12]) ctx.fillRect(x + dx * q, y - q * 0.52, q * 0.2, q * 0.22);
  };
  if (board === 'compact') {
    hills(ctx, W, H, H * 0.72, H * 0.16, 1, '#9cc878');
    hills(ctx, W, H, H * 0.8, H * 0.12, 3.4, '#7fb85c');
    for (let i = 0; i < 9; i++) tree(W * (0.04 + i * 0.118), H * (0.8 + (i % 3) * 0.02), 74 * s, i % 2 ? '#4f9a48' : '#63ac50');
    [['#f6e2c0', '#c4473d'], ['#f2c9a0', '#3f78b8'], ['#fbf2dc', '#8a5a34'], ['#e9d2e4', '#3f8f5a'], ['#f6e2c0', '#c4473d'], ['#cfe3ec', '#a83e34']].forEach(([a, b], i) => house(W * (0.12 + i * 0.152), H * 0.88, 118 * s, a, b));
  } else if (board === 'big') {
    skyline(ctx, 0, H * 0.86, W, H * 0.62, 7, true);
    skyline(ctx, 0, H * 0.88, W, H * 0.36, 12);
  } else if (board === 'seaside') {
    ctx.fillStyle = '#2f9ec0';
    ctx.fillRect(0, H * 0.7, W, H);
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    for (let i = 0; i < 26; i++) ctx.fillRect(((i * 379) % 1000) * s, H * (0.71 + (i % 8) * 0.014), (30 + ((i * 53) % 60)) * s, 3 * s);
    for (const [x, q, c] of [[0.2, 1, '#e8543f'], [0.78, 0.8, '#ffffff'], [0.36, 0.6, '#f6c94a']] as [number, number, string][]) {
      ctx.fillStyle = '#7a4a2a';
      ctx.fillRect(W * x - 34 * q * s, H * 0.755, 68 * q * s, 14 * q * s);
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.moveTo(W * x, H * 0.75 - 120 * q * s);
      ctx.lineTo(W * x + 52 * q * s, H * 0.75);
      ctx.lineTo(W * x, H * 0.75);
      ctx.fill();
      ctx.fillStyle = '#fffaf0';
      ctx.beginPath();
      ctx.moveTo(W * x - 5 * s, H * 0.75 - 105 * q * s);
      ctx.lineTo(W * x - 44 * q * s, H * 0.75);
      ctx.lineTo(W * x - 5 * s, H * 0.75);
      ctx.fill();
    }
    ctx.fillStyle = '#f6dfa8';
    ctx.beginPath();
    ctx.moveTo(0, H * 0.86);
    ctx.quadraticCurveTo(W * 0.5, H * 0.79, W, H * 0.88);
    ctx.lineTo(W, H);
    ctx.lineTo(0, H);
    ctx.fill();
    [['#f7a6a0', '#fff6e6'], ['#8fd6d0', '#f6f0e0'], ['#fbe08a', '#e8543f'], ['#a9c8f0', '#fff6e6'], ['#f7a6a0', '#1f7f95']].forEach(([a, b], i) => house(W * (0.16 + i * 0.17), H * 0.92, 104 * s, a, b));
  } else if (board === 'ski') {
    for (const [x, q, c] of [[0.2, 1.05, '#8fa8cc'], [0.82, 1.15, '#86a0c8'], [0.5, 0.9, '#a4bcdc']] as [number, number, string][]) {
      const w = W * 0.36 * q;
      const h = H * 0.62 * q;
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.moveTo(W * x - w, H * 0.86);
      ctx.lineTo(W * x, H * 0.86 - h);
      ctx.lineTo(W * x + w, H * 0.86);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(W * x, H * 0.86 - h);
      for (const [a, b] of [[0.3, 0.32], [0.16, 0.26], [0.05, 0.4], [-0.08, 0.28], [-0.2, 0.4], [-0.32, 0.34]]) ctx.lineTo(W * x + w * a, H * 0.86 - h * (1 - b));
      ctx.fill();
    }
    hills(ctx, W, H, H * 0.86, H * 0.08, 2, '#eef4fb');
    for (let i = 0; i < 12; i++) fir(W * (0.03 + i * 0.087), H * (0.86 + (i % 3) * 0.02), 92 * s, true);
    [['#9a5a34', '#7a4426'], ['#b0673a', '#7a4426'], ['#8a4a2c', '#7a4426'], ['#a8643c', '#7a4426']].forEach(([a, b], i) => house(W * (0.17 + i * 0.22), H * 0.93, 120 * s, a, b, true));
  } else {
    const R = rng(12);
    for (let layer = 0; layer < 2; layer++)
      for (let x = -20 * s; x < W; ) {
        const w = (46 + R() * 60) * s;
        const h = H * (layer ? 0.16 + R() * 0.32 : 0.3 + R() * 0.4);
        ctx.fillStyle = layer ? '#1a1338' : '#33205f';
        ctx.fillRect(x, H * 0.9 - h, w, h);
        const c = ['#36e0d0', '#ff5fc0', '#8a7cff', '#ffd05a'][Math.floor(R() * 4)];
        ctx.fillStyle = c;
        ctx.globalAlpha = layer ? 0.95 : 0.4;
        ctx.fillRect(x, H * 0.9 - h, w, 4 * s);
        for (let y = H * 0.9 - h + 16 * s; y < H * 0.88; y += 17 * s) for (let q = x + 8 * s; q < x + w - 10 * s; q += 15 * s) if (R() > 0.55) ctx.fillRect(q, y, 8 * s, 6 * s);
        ctx.globalAlpha = 1;
        x += w + 5 * s;
      }
  }
  // the road along the bottom, with the first pieces on it
  const ground = { compact: '#5a6068', big: '#3a3e4c', seaside: '#d8b678', ski: '#dfe8f2', tech: '#1c1638' }[board];
  ctx.fillStyle = ground;
  ctx.fillRect(0, H * 0.87, W, H);
  ctx.fillStyle = board === 'tech' ? '#36e0d0' : board === 'ski' ? '#b8c8dc' : 'rgba(255,255,255,0.7)';
  for (let x = 0; x < W; x += 70 * s) ctx.fillRect(x, H * 0.945, 38 * s, 6 * s);
  vehicle(ctx, W * 0.1, H * 0.925, 50 * s, '#f2c230', 'taxi');
  vehicle(ctx, W * 0.42, H * 0.93, 50 * s, '#d0453b', 'bus');
  vehicle(ctx, W * 0.74, H * 0.925, 50 * s, '#3f9a4e', 'tram');
}

/** The lid of the game box (aspect 8.6 : 5.4). */
export function drawLid(c: HTMLCanvasElement, l: Lang, board: BoardId): void {
  const ctx = c.getContext('2d')!;
  const W = c.width;
  const H = c.height;
  const s = W / 1024;
  ctx.fillStyle = COVER[board].box;
  ctx.fillRect(0, 0, W, H);
  const m = 30 * s;
  ctx.save();
  rr(ctx, m, m, W - m * 2, H - m * 2, 22 * s);
  ctx.clip();
  coverScene(ctx, W, H, board);
  ctx.restore();
  ctx.strokeStyle = FOIL;
  ctx.lineWidth = 7 * s;
  rr(ctx, m, m, W - m * 2, H - m * 2, 22 * s);
  ctx.stroke();
  drawLogo(ctx, W / 2, H * 0.29, W * 0.8, { shadow: '#14202a', tilt: -0.025 });
  const sub = t(board === 'compact' || board === 'big' ? 'boardSub' : `boardSub_${board}`, undefined, l);
  fitFont(ctx, sub, 800, 30 * s, W * 0.62);
  const sw = ctx.measureText(sub).width + 56 * s;
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  rr(ctx, W / 2 - sw / 2, H * 0.445 + 5 * s, sw, 48 * s, 24 * s);
  ctx.fill();
  ctx.fillStyle = COVER[board].box;
  rr(ctx, W / 2 - sw / 2, H * 0.445, sw, 48 * s, 24 * s);
  ctx.fill();
  ctx.strokeStyle = FOIL;
  ctx.lineWidth = 3 * s;
  ctx.stroke();
  ctx.fillStyle = CREAM;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(sub, W / 2, H * 0.445 + 26 * s);
}

/** Printed cardboard for the sides of the box. */
export function drawBoxSide(c: HTMLCanvasElement, board: BoardId): void {
  const ctx = c.getContext('2d')!;
  const W = c.width;
  const H = c.height;
  ctx.fillStyle = COVER[board].box;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = FOIL;
  ctx.fillRect(0, H * 0.1, W, H * 0.04);
  ctx.fillRect(0, H * 0.86, W, H * 0.04);
  drawLogo(ctx, W / 2, H * 0.5, W * 0.46, { shadow: '#14202a' });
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

// ---------- the cloth, runner or mat under the board ----------

/** Drawn over the whole cloth, hx by hz units in half size. */
export function drawMat(c: HTMLCanvasElement, board: BoardId, hx: number, hz: number): void {
  const ctx = c.getContext('2d')!;
  const n = c.width;
  // one unit is u pixels both ways
  ctx.setTransform(n / (hx * 2), 0, 0, c.height / (hz * 2), n / 2, c.height / 2);
  const all = (col: string) => {
    ctx.fillStyle = col;
    ctx.fillRect(-hx, -hz, hx * 2, hz * 2);
  };
  const R = rng(6);
  const frame = (e: number, w: number, col: string, r = 0) => {
    ctx.strokeStyle = col;
    ctx.lineWidth = w;
    rr(ctx, -hx + e, -hz + e, (hx - e) * 2, (hz - e) * 2, r);
    ctx.stroke();
  };
  /** Threads: fine light and dark lines both ways. */
  const weave = (a: number) => {
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = R() > 0.5 ? `rgba(255,255,255,${R() * a})` : `rgba(0,0,0,${R() * a})`;
      if (i % 2) ctx.fillRect(-hx + R() * hx * 2, -hz, 0.03, hz * 2);
      else ctx.fillRect(-hx, -hz + R() * hz * 2, hx * 2, 0.03);
    }
  };
  if (board === 'compact') {
    // gingham with a white border and a red line
    all('#fbf6ea');
    const q = 0.46;
    ctx.fillStyle = 'rgba(200,48,44,0.5)';
    for (let i = -40; i < 40; i++) {
      if (i % 2) continue;
      ctx.fillRect(i * q, -hz, q, hz * 2);
      ctx.fillRect(-hx, i * q, hx * 2, q);
    }
    weave(0.05);
    frame(0.2, 0.4, '#fdf9ee');
    frame(0.46, 0.06, '#c4342c');
    ctx.fillStyle = '#c4342c';
    for (let x = -hx + 0.2; x < hx; x += 0.36) for (const z of [-hz + 0.2, hz - 0.2]) heart(ctx, x, z, 0.1);
    for (let z = -hz + 0.56; z < hz - 0.4; z += 0.36) for (const x of [-hx + 0.2, hx - 0.2]) heart(ctx, x, z, 0.1);
  } else if (board === 'big') {
    // a card player's felt with gold stitching
    all('#1d5540');
    // fibres
    ctx.lineWidth = 0.02;
    for (let i = 0; i < 16000; i++) {
      ctx.strokeStyle = R() > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.07)';
      const x = -hx + R() * hx * 2;
      const z = -hz + R() * hz * 2;
      const a = R() * 6.28;
      ctx.beginPath();
      ctx.moveTo(x, z);
      ctx.lineTo(x + Math.cos(a) * 0.1, z + Math.sin(a) * 0.1);
      ctx.stroke();
    }
    frame(0.12, 0.24, '#123a2c', 0.9);
    ctx.setLineDash([0.16, 0.1]);
    frame(0.3, 0.035, '#e0b050', 0.75);
    ctx.setLineDash([]);
    frame(0.72, 0.045, '#d9a93c', 0.5);
    frame(0.86, 0.018, '#d9a93c', 0.4);
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        for (let i = 0; i < 3; i++) {
          ctx.strokeStyle = '#d9a93c';
          ctx.lineWidth = 0.035;
          ctx.beginPath();
          ctx.arc(sx * (hx - 1.35), sz * (hz - 1.35), 0.16 + i * 0.13, 0, Math.PI * 2);
          ctx.stroke();
        }
  } else if (board === 'seaside') {
    // striped linen
    all('#f8f1df');
    for (const [z, w, col] of [[0, 0.9, '#2f9ab0'], [1.0, 0.2, '#2f9ab0'], [1.5, 0.1, '#f2806a'], [2.3, 0.5, '#2f9ab0'], [3.0, 0.1, '#f2806a'], [3.55, 0.3, '#2f9ab0'], [4.2, 0.1, '#2f9ab0'], [4.7, 0.3, '#2f9ab0']] as [number, number, string][])
      for (const s of [-1, 1]) {
        ctx.fillStyle = col;
        ctx.fillRect(-hx, s * z - w / 2, hx * 2, w);
      }
    weave(0.09);
  } else if (board === 'ski') {
    // a Nordic pattern, knitted stitch by stitch
    const st = 0.125;
    const cols = ['#a8262f', '#f6efe2', '#2c4a6e'];
    const star = (x: number, z: number) => {
      const a = Math.abs(x);
      const b = Math.abs(z);
      return a + b <= 8 && !((a === b && a > 0 && a < 4) || (a + b > 5 && Math.min(a, b) > 2)) && !(a + b === 5 && Math.min(a, b) === 0);
    };
    const nz = Math.ceil(hz / st);
    const nx = Math.ceil(hx / st);
    for (let z = -nz; z <= nz; z++)
      for (let x = -nx; x <= nx; x++) {
        const e = nx - Math.abs(x);
        const px = (((x + 11) % 22) + 22) % 22 - 11;
        const pz = (((z + 11) % 22) + 22) % 22 - 11;
        let k = 0;
        if (star(px, pz)) k = 1;
        else if (Math.abs(px) + Math.abs(pz) > 19) k = 1;
        if (e < 14) k = e % 7 === 0 ? 1 : e % 7 === 3 && z % 2 === 0 ? 1 : e > 6 ? 2 : 0;
        const d = nz - Math.abs(z);
        if (d < 5) k = d === 2 ? (x % 2 ? 1 : 0) : 0;
        const v = R() * 0.12;
        // each stitch is a little V
        const X = x * st;
        const Z = z * st;
        ctx.strokeStyle = cols[k];
        ctx.lineWidth = st * 0.56;
        ctx.lineCap = 'round';
        if (!((x + z) % 1)) {
          ctx.fillStyle = k === 0 ? '#7c1820' : k === 1 ? '#cfc4b0' : '#1c3450';
          ctx.fillRect(X - st / 2, Z - st / 2, st * 1.02, st * 1.02);
        }
        ctx.beginPath();
        ctx.moveTo(X - st * 0.3, Z - st * 0.4);
        ctx.lineTo(X, Z + st * 0.25);
        ctx.lineTo(X + st * 0.3, Z - st * 0.4);
        ctx.stroke();
        ctx.fillStyle = `rgba(0,0,0,${v})`;
        ctx.fillRect(X - st / 2, Z - st / 2, st, st);
      }
  } else {
    // a big dark desk mat with a fine circuit
    all('#17172a');
    ctx.lineCap = 'round';
    for (let i = 0; i < 90; i++) {
      let x = Math.round((-hx + R() * hx * 2) * 3) / 3;
      let z = Math.round((-hz + R() * hz * 2) * 3) / 3;
      const c = ['#36508a', '#5a3a96', '#2c6a86'][i % 3];
      ctx.strokeStyle = ctx.fillStyle = c;
      ctx.lineWidth = 0.045;
      ctx.beginPath();
      ctx.moveTo(x, z);
      let d = Math.floor(R() * 4);
      for (let j = 0; j < 4; j++) {
        const len = 0.6 + R() * 2;
        x += [1, 0, -1, 0][d] * len;
        z += [0, 1, 0, -1][d] * len;
        ctx.lineTo(x, z);
        const b = 0.25;
        d = (d + (R() > 0.5 ? 1 : 3)) % 4;
        void b;
      }
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, z, 0.1, 0, Math.PI * 2);
      ctx.fill();
    }
    frame(0.16, 0.05, '#7a4cff', 0.4);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

function heart(ctx: CanvasRenderingContext2D, x: number, z: number, s: number): void {
  ctx.beginPath();
  ctx.moveTo(x, z + s);
  ctx.bezierCurveTo(x - s * 1.6, z, x - s * 0.8, z - s * 1.2, x, z - s * 0.3);
  ctx.bezierCurveTo(x + s * 0.8, z - s * 1.2, x + s * 1.6, z, x, z + s);
  ctx.fill();
}
