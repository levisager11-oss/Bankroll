// The printed board, redrawn when the language changes. Text needs density only in the ring of
// fields, so the print is two textures: a ring atlas (the four sides, each with one corner, as
// rows of one canvas, drawn at full density) and the centre (city map and logo, drawn coarser).
// Everything is drawn in "board pixels" (board corner at 0,0; k pixels per world unit) and
// placed by a canvas transform, so the same drawing code fills any region at any density.
import { getBoard } from '../../engine/boards';
import { fieldName, TEXTS } from '../../engine/texts/index';
import type { BoardId, FieldDef } from '../../engine/types';
import type { Lang } from '../core/profile';
import { t, money } from '../i18n/index';
import { boardGeo, type BoardGeo, type FieldGeo } from './layout';

export const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const INK = '#2d2419';
const PAPER = '#f3ead3';
const LINE = '#4a3c2c';

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(next).width <= maxW || !cur) cur = next;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

/** Draw text centered at (0, y) wrapped to maxW, shrinking until it fits maxLines. */
function fitText(ctx: CanvasRenderingContext2D, text: string, y: number, maxW: number, size: number, weight: number, maxLines = 3, color = INK): number {
  let s = size;
  let lines: string[] = [];
  for (; s > size * 0.5; s *= 0.92) {
    ctx.font = `${weight} ${s}px ${FONT}`;
    lines = wrap(ctx, text, maxW);
    if (lines.length <= maxLines && lines.every((l) => ctx.measureText(l).width <= maxW)) break;
  }
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lh = s * 1.08;
  const top = y - ((lines.length - 1) * lh) / 2;
  lines.forEach((l, i) => ctx.fillText(l, 0, top + i * lh));
  return lines.length * lh;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ---------- icons (drawn around 0,0 in a box of size s) ----------

type Icon = (ctx: CanvasRenderingContext2D, s: number) => void;

const stroke = (ctx: CanvasRenderingContext2D, s: number, color = INK) => {
  ctx.strokeStyle = color;
  ctx.lineWidth = s * 0.06;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
};

const ICONS: Record<string, Icon> = {
  'metro-line': (c, s) => {
    stroke(c, s);
    c.fillStyle = '#5b8fc9';
    roundRect(c, -s * 0.3, -s * 0.42, s * 0.6, s * 0.72, s * 0.14);
    c.fill();
    c.stroke();
    c.fillStyle = '#dbe9f7';
    roundRect(c, -s * 0.22, -s * 0.32, s * 0.44, s * 0.24, s * 0.05);
    c.fill();
    c.fillStyle = '#fff3c4';
    for (const x of [-0.16, 0.16]) {
      c.beginPath();
      c.arc(x * s, s * 0.12, s * 0.05, 0, Math.PI * 2);
      c.fill();
    }
    c.beginPath();
    c.moveTo(-s * 0.2, s * 0.3);
    c.lineTo(-s * 0.32, s * 0.46);
    c.moveTo(s * 0.2, s * 0.3);
    c.lineTo(s * 0.32, s * 0.46);
    c.stroke();
  },
  'harbor-ferry': (c, s) => {
    stroke(c, s);
    c.fillStyle = '#f7f1e3';
    c.fillRect(-s * 0.18, -s * 0.3, s * 0.3, s * 0.2);
    c.strokeRect(-s * 0.18, -s * 0.3, s * 0.3, s * 0.2);
    c.fillStyle = '#c4473d';
    c.beginPath();
    c.moveTo(-s * 0.45, -s * 0.1);
    c.lineTo(s * 0.45, -s * 0.1);
    c.lineTo(s * 0.3, s * 0.14);
    c.lineTo(-s * 0.36, s * 0.14);
    c.closePath();
    c.fill();
    c.stroke();
    c.strokeStyle = '#3f7fb5';
    for (const y of [0.28, 0.42]) {
      c.beginPath();
      for (let k = -0.45; k <= 0.45; k += 0.15) c.quadraticCurveTo((k + 0.075) * s, (y - 0.06) * s, (k + 0.15) * s, y * s);
      c.stroke();
    }
  },
  'cable-car': (c, s) => {
    stroke(c, s);
    c.beginPath();
    c.moveTo(-s * 0.5, -s * 0.38);
    c.lineTo(s * 0.5, -s * 0.18);
    c.moveTo(0, -s * 0.29);
    c.lineTo(0, -s * 0.12);
    c.stroke();
    c.fillStyle = '#e0a13a';
    roundRect(c, -s * 0.28, -s * 0.12, s * 0.56, s * 0.5, s * 0.08);
    c.fill();
    c.stroke();
    c.fillStyle = '#dbe9f7';
    c.fillRect(-s * 0.2, -s * 0.04, s * 0.16, s * 0.18);
    c.fillRect(s * 0.04, -s * 0.04, s * 0.16, s * 0.18);
  },
  'night-bus': (c, s) => {
    stroke(c, s);
    c.fillStyle = '#3d4f86';
    roundRect(c, -s * 0.32, -s * 0.36, s * 0.64, s * 0.66, s * 0.1);
    c.fill();
    c.stroke();
    c.fillStyle = '#ffe9a6';
    c.fillRect(-s * 0.24, -s * 0.26, s * 0.48, s * 0.22);
    c.beginPath();
    c.arc(-s * 0.18, s * 0.16, s * 0.05, 0, Math.PI * 2);
    c.arc(s * 0.18, s * 0.16, s * 0.05, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#f2c94c';
    c.beginPath();
    c.arc(s * 0.36, -s * 0.42, s * 0.12, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = PAPER;
    c.beginPath();
    c.arc(s * 0.41, -s * 0.46, s * 0.1, 0, Math.PI * 2);
    c.fill();
  },
  'solar-farm': (c, s) => {
    stroke(c, s);
    c.fillStyle = '#f2b632';
    c.beginPath();
    c.arc(-s * 0.22, -s * 0.24, s * 0.13, 0, Math.PI * 2);
    c.fill();
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      c.beginPath();
      c.moveTo(-s * 0.22 + Math.cos(a) * s * 0.18, -s * 0.24 + Math.sin(a) * s * 0.18);
      c.lineTo(-s * 0.22 + Math.cos(a) * s * 0.25, -s * 0.24 + Math.sin(a) * s * 0.25);
      c.strokeStyle = '#d99a1c';
      c.stroke();
    }
    stroke(c, s);
    c.fillStyle = '#35527e';
    c.beginPath();
    c.moveTo(-s * 0.3, s * 0.36);
    c.lineTo(-s * 0.1, -s * 0.02);
    c.lineTo(s * 0.46, -s * 0.02);
    c.lineTo(s * 0.3, s * 0.36);
    c.closePath();
    c.fill();
    c.stroke();
    c.strokeStyle = '#9fb8d8';
    c.lineWidth = s * 0.025;
    c.beginPath();
    c.moveTo(-s * 0.2, s * 0.17);
    c.lineTo(s * 0.38, s * 0.17);
    for (const k of [0.08, 0.24]) {
      c.moveTo(k * s - s * 0.12, s * 0.36);
      c.lineTo(k * s + s * 0.06, -s * 0.02);
    }
    c.stroke();
  },
  'data-center': (c, s) => {
    stroke(c, s);
    for (const [i, y] of [-0.38, -0.08, 0.22].entries()) {
      c.fillStyle = '#5d6b78';
      roundRect(c, -s * 0.34, y * s, s * 0.68, s * 0.24, s * 0.04);
      c.fill();
      c.stroke();
      c.fillStyle = i === 1 ? '#f2c94c' : '#7fd18b';
      c.beginPath();
      c.arc(-s * 0.2, (y + 0.12) * s, s * 0.04, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#c7d0d8';
      c.fillRect(-s * 0.06, (y + 0.09) * s, s * 0.3, s * 0.06);
    }
  },
  'road-toll': (c, s) => {
    stroke(c, s);
    c.fillStyle = '#7b6a58';
    c.fillRect(-s * 0.4, -s * 0.1, s * 0.12, s * 0.48);
    c.strokeRect(-s * 0.4, -s * 0.1, s * 0.12, s * 0.48);
    for (let k = 0; k < 5; k++) {
      c.fillStyle = k % 2 ? '#f7f1e3' : '#d0453b';
      c.fillRect(-s * 0.28 + k * s * 0.15, -s * 0.06, s * 0.15, s * 0.1);
    }
    c.strokeRect(-s * 0.28, -s * 0.06, s * 0.75, s * 0.1);
  },
  'city-fee': (c, s) => {
    stroke(c, s);
    c.fillStyle = '#fbf7ec';
    c.beginPath();
    c.moveTo(-s * 0.26, -s * 0.42);
    c.lineTo(s * 0.26, -s * 0.42);
    c.lineTo(s * 0.26, s * 0.42);
    for (let k = 0; k < 4; k++) c.lineTo(s * (0.26 - 0.065 - k * 0.13), s * (k % 2 ? 0.42 : 0.34));
    c.lineTo(-s * 0.26, s * 0.42);
    c.closePath();
    c.fill();
    c.stroke();
    c.lineWidth = s * 0.04;
    for (const y of [-0.26, -0.12, 0.02]) {
      c.beginPath();
      c.moveTo(-s * 0.16, y * s);
      c.lineTo(s * 0.16, y * s);
      c.stroke();
    }
    c.fillStyle = INK;
    c.font = `900 ${s * 0.24}px ${FONT}`;
    c.textAlign = 'center';
    c.fillText('$', 0, s * 0.22);
  },
  news: (c, s) => {
    stroke(c, s);
    c.fillStyle = '#fbf7ec';
    c.save();
    c.rotate(-0.12);
    c.fillRect(-s * 0.36, -s * 0.3, s * 0.72, s * 0.6);
    c.strokeRect(-s * 0.36, -s * 0.3, s * 0.72, s * 0.6);
    c.fillStyle = '#3d6fb6';
    c.fillRect(-s * 0.28, -s * 0.22, s * 0.56, s * 0.12);
    c.lineWidth = s * 0.035;
    for (const y of [0.0, 0.1, 0.2]) {
      c.beginPath();
      c.moveTo(-s * 0.28, y * s);
      c.lineTo(s * 0.28, y * s);
      c.stroke();
    }
    c.restore();
  },
  luck: (c, s) => {
    c.fillStyle = '#3e9a52';
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
      c.beginPath();
      c.arc(Math.cos(a) * s * 0.17, Math.sin(a) * s * 0.17 - s * 0.05, s * 0.17, 0, Math.PI * 2);
      c.fill();
    }
    stroke(c, s, '#2e7a3e');
    c.beginPath();
    c.moveTo(0, s * 0.05);
    c.quadraticCurveTo(s * 0.06, s * 0.3, s * 0.2, s * 0.42);
    c.stroke();
  },
  'city-hall': (c, s) => {
    stroke(c, s);
    c.fillStyle = '#efe3c6';
    c.beginPath();
    c.moveTo(-s * 0.46, -s * 0.16);
    c.lineTo(0, -s * 0.44);
    c.lineTo(s * 0.46, -s * 0.16);
    c.closePath();
    c.fill();
    c.stroke();
    for (let k = 0; k < 5; k++) {
      const x = -s * 0.34 + k * s * 0.17;
      c.fillRect(x - s * 0.04, -s * 0.12, s * 0.08, s * 0.42);
      c.strokeRect(x - s * 0.04, -s * 0.12, s * 0.08, s * 0.42);
    }
    c.fillRect(-s * 0.48, s * 0.3, s * 0.96, s * 0.1);
    c.strokeRect(-s * 0.48, s * 0.3, s * 0.96, s * 0.1);
  },
  'impound-lot': (c, s) => {
    stroke(c, s);
    c.fillStyle = '#d64b3f';
    roundRect(c, -s * 0.34, -s * 0.02, s * 0.68, s * 0.22, s * 0.08);
    c.fill();
    c.stroke();
    c.beginPath();
    c.moveTo(-s * 0.2, -s * 0.02);
    c.lineTo(-s * 0.1, -s * 0.18);
    c.lineTo(s * 0.14, -s * 0.18);
    c.lineTo(s * 0.22, -s * 0.02);
    c.stroke();
    c.fillStyle = INK;
    for (const x of [-0.2, 0.2]) {
      c.beginPath();
      c.arc(x * s, s * 0.22, s * 0.08, 0, Math.PI * 2);
      c.fill();
    }
    c.lineWidth = s * 0.045;
    for (let k = -4; k <= 4; k++) {
      c.beginPath();
      c.moveTo(k * s * 0.11, -s * 0.46);
      c.lineTo(k * s * 0.11, s * 0.42);
      c.globalAlpha = 0.55;
      c.stroke();
      c.globalAlpha = 1;
    }
  },
  'city-park': (c, s) => {
    c.fillStyle = '#7a5434';
    c.fillRect(-s * 0.05, 0, s * 0.1, s * 0.4);
    c.fillStyle = '#3f9a4e';
    for (const [x, y, r] of [
      [0, -0.2, 0.26],
      [-0.2, -0.02, 0.2],
      [0.2, -0.02, 0.2],
      [0, 0.04, 0.18],
    ]) {
      c.beginPath();
      c.arc(x * s, y * s, r * s, 0, Math.PI * 2);
      c.fill();
    }
    c.fillStyle = '#5bb56a';
    c.beginPath();
    c.arc(-s * 0.06, -s * 0.28, s * 0.1, 0, Math.PI * 2);
    c.fill();
  },
  'tow-away-zone': (c, s) => {
    c.fillStyle = '#d64b3f';
    c.beginPath();
    c.arc(0, 0, s * 0.44, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#fbf7ec';
    c.beginPath();
    c.arc(0, 0, s * 0.34, 0, Math.PI * 2);
    c.fill();
    stroke(c, s);
    c.fillStyle = INK;
    roundRect(c, -s * 0.24, -s * 0.02, s * 0.36, s * 0.14, s * 0.05);
    c.fill();
    c.beginPath();
    c.arc(-s * 0.14, s * 0.13, s * 0.05, 0, Math.PI * 2);
    c.arc(s * 0.04, s * 0.13, s * 0.05, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.moveTo(s * 0.12, s * 0.04);
    c.lineTo(s * 0.24, -s * 0.2);
    c.lineTo(s * 0.24, -s * 0.06);
    c.stroke();
    c.strokeStyle = '#d64b3f';
    c.lineWidth = s * 0.09;
    c.beginPath();
    c.moveTo(-s * 0.25, -s * 0.25);
    c.lineTo(s * 0.25, s * 0.25);
    c.stroke();
  },
};

// ---------- icons of the theme boards ----------

const circle = (c: CanvasRenderingContext2D, x: number, y: number, r: number) => {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
};

/** A snowflake of six spokes with little branches. */
function flake(c: CanvasRenderingContext2D, s: number, color = '#3f7fb5'): void {
  c.strokeStyle = color;
  c.lineWidth = s * 0.06;
  c.lineCap = 'round';
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    const x = Math.cos(a);
    const y = Math.sin(a);
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(x * s * 0.42, y * s * 0.42);
    for (const sgn of [-1, 1]) {
      const b = a + sgn * 0.7;
      c.moveTo(x * s * 0.26, y * s * 0.26);
      c.lineTo(x * s * 0.26 + Math.cos(b) * s * 0.12, y * s * 0.26 + Math.sin(b) * s * 0.12);
    }
    c.stroke();
  }
}

function sun(c: CanvasRenderingContext2D, s: number): void {
  c.fillStyle = '#f2b632';
  circle(c, 0, 0, s * 0.24);
  c.fill();
  c.strokeStyle = '#e09a14';
  c.lineWidth = s * 0.08;
  c.lineCap = 'round';
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    c.beginPath();
    c.moveTo(Math.cos(a) * s * 0.33, Math.sin(a) * s * 0.33);
    c.lineTo(Math.cos(a) * s * 0.45, Math.sin(a) * s * 0.45);
    c.stroke();
  }
}

function rocket(c: CanvasRenderingContext2D, s: number): void {
  c.save();
  c.rotate(Math.PI / 4);
  c.fillStyle = '#fbf7ec';
  c.beginPath();
  c.moveTo(0, -s * 0.46);
  c.quadraticCurveTo(s * 0.2, -s * 0.2, s * 0.14, s * 0.22);
  c.lineTo(-s * 0.14, s * 0.22);
  c.quadraticCurveTo(-s * 0.2, -s * 0.2, 0, -s * 0.46);
  c.fill();
  c.fillStyle = '#d64b3f';
  c.beginPath();
  c.moveTo(-s * 0.14, s * 0.06);
  c.lineTo(-s * 0.3, s * 0.32);
  c.lineTo(-s * 0.1, s * 0.22);
  c.moveTo(s * 0.14, s * 0.06);
  c.lineTo(s * 0.3, s * 0.32);
  c.lineTo(s * 0.1, s * 0.22);
  c.fill();
  c.fillStyle = '#5b8fc9';
  circle(c, 0, -s * 0.12, s * 0.07);
  c.fill();
  c.fillStyle = '#f2b632';
  c.beginPath();
  c.moveTo(-s * 0.09, s * 0.24);
  c.lineTo(0, s * 0.46);
  c.lineTo(s * 0.09, s * 0.24);
  c.fill();
  c.restore();
}

Object.assign(ICONS, {
  'island-ferry': ICONS['harbor-ferry'],
  'beach-tram': ICONS['metro-line'],
  gondola: ICONS['cable-car'],
  'mountain-train': ICONS['metro-line'],
  hyperloop: ICONS['night-bus'],
  'server-farm': ICONS['data-center'],
  'tourist-tax': ICONS['city-fee'],
  'lift-pass': ICONS['road-toll'],
  'cloud-bill': ICONS['city-fee'],
  'wave-power': (c: CanvasRenderingContext2D, s: number) => {
    stroke(c, s);
    c.fillStyle = '#e9e2d0';
    c.fillRect(-s * 0.05, -s * 0.36, s * 0.1, s * 0.46);
    c.strokeRect(-s * 0.05, -s * 0.36, s * 0.1, s * 0.46);
    for (let k = 0; k < 3; k++) {
      c.save();
      c.translate(0, -s * 0.36);
      c.rotate((k / 3) * Math.PI * 2);
      c.fillStyle = '#fbf7ec';
      c.fillRect(-s * 0.03, -s * 0.3, s * 0.06, s * 0.3);
      c.strokeRect(-s * 0.03, -s * 0.3, s * 0.06, s * 0.3);
      c.restore();
    }
    c.strokeStyle = '#3f7fb5';
    for (const y of [0.24, 0.38]) {
      c.beginPath();
      for (let x = -0.45; x <= 0.45; x += 0.15) c.quadraticCurveTo((x + 0.075) * s, (y - 0.07) * s, (x + 0.15) * s, y * s);
      c.stroke();
    }
  },
  'ice-works': (c: CanvasRenderingContext2D, s: number) => {
    stroke(c, s, '#3f7fb5');
    for (const [x, y, r] of [
      [-0.16, 0.06, 0.1],
      [0.16, -0.04, -0.15],
      [0, -0.26, 0.2],
    ]) {
      c.save();
      c.translate(x * s, y * s);
      c.rotate(r);
      c.fillStyle = '#d6ecf7';
      roundRect(c, -s * 0.16, -s * 0.16, s * 0.32, s * 0.32, s * 0.05);
      c.fill();
      c.stroke();
      c.fillStyle = '#fff';
      c.fillRect(-s * 0.1, -s * 0.1, s * 0.08, s * 0.05);
      c.restore();
    }
  },
  'lucky-wheel': (c: CanvasRenderingContext2D, s: number) => {
    const cols = ['#d64b3f', '#f2c94c', '#3f7fb5', '#3e9a52', '#f08a3c', '#7e57c2'];
    for (let k = 0; k < 6; k++) {
      c.fillStyle = cols[k];
      c.beginPath();
      c.moveTo(0, 0);
      c.arc(0, 0, s * 0.42, (k / 6) * Math.PI * 2, ((k + 1) / 6) * Math.PI * 2);
      c.closePath();
      c.fill();
    }
    stroke(c, s);
    circle(c, 0, 0, s * 0.42);
    c.stroke();
    c.fillStyle = '#fbf7ec';
    circle(c, 0, 0, s * 0.08);
    c.fill();
    c.stroke();
    c.fillStyle = INK;
    c.beginPath();
    c.moveTo(-s * 0.08, -s * 0.5);
    c.lineTo(s * 0.08, -s * 0.5);
    c.lineTo(0, -s * 0.34);
    c.closePath();
    c.fill();
  },
  'weather-station': (c: CanvasRenderingContext2D, s: number) => {
    c.fillStyle = '#c9d6e2';
    for (const [x, y, r] of [
      [-0.16, -0.16, 0.18],
      [0.08, -0.24, 0.22],
      [0.26, -0.12, 0.16],
    ]) {
      circle(c, x * s, y * s, r * s);
      c.fill();
    }
    c.fillRect(-s * 0.3, -s * 0.16, s * 0.7, s * 0.16);
    c.save();
    c.translate(-s * 0.16, s * 0.26);
    flake(c, s * 0.42);
    c.restore();
    c.save();
    c.translate(s * 0.2, s * 0.22);
    flake(c, s * 0.32);
    c.restore();
  },
  'stock-exchange': (c: CanvasRenderingContext2D, s: number) => {
    stroke(c, s);
    c.beginPath();
    c.moveTo(-s * 0.42, -s * 0.4);
    c.lineTo(-s * 0.42, s * 0.38);
    c.lineTo(s * 0.44, s * 0.38);
    c.stroke();
    c.lineWidth = s * 0.08;
    c.strokeStyle = '#2e7a3e';
    c.beginPath();
    c.moveTo(-s * 0.34, s * 0.22);
    c.lineTo(-s * 0.14, 0);
    c.lineTo(0, s * 0.1);
    c.lineTo(s * 0.32, -s * 0.3);
    c.stroke();
    c.fillStyle = '#2e7a3e';
    c.beginPath();
    c.moveTo(s * 0.4, -s * 0.4);
    c.lineTo(s * 0.18, -s * 0.34);
    c.lineTo(s * 0.36, -s * 0.16);
    c.closePath();
    c.fill();
    c.strokeStyle = '#d64b3f';
    c.lineWidth = s * 0.05;
    c.beginPath();
    c.moveTo(-s * 0.3, -s * 0.28);
    c.lineTo(-s * 0.06, -s * 0.12);
    c.lineTo(s * 0.12, s * 0.24);
    c.stroke();
  },
  chairlift: (c: CanvasRenderingContext2D, s: number) => {
    stroke(c, s);
    c.beginPath();
    c.moveTo(-s * 0.5, -s * 0.4);
    c.lineTo(s * 0.5, -s * 0.2);
    c.moveTo(0, -s * 0.3);
    c.lineTo(0, s * 0.1);
    c.stroke();
    c.fillStyle = '#d64b3f';
    roundRect(c, -s * 0.26, s * 0.02, s * 0.52, s * 0.12, s * 0.04);
    c.fill();
    c.stroke();
    roundRect(c, -s * 0.26, -s * 0.16, s * 0.1, s * 0.2, s * 0.04);
    c.fill();
    c.stroke();
    c.beginPath();
    c.moveTo(-s * 0.26, s * 0.3);
    c.lineTo(s * 0.26, s * 0.3);
    c.stroke();
  },
  'snow-cannons': (c: CanvasRenderingContext2D, s: number) => {
    stroke(c, s);
    c.fillStyle = '#7b8a99';
    c.save();
    c.translate(-s * 0.1, s * 0.12);
    c.rotate(-0.6);
    roundRect(c, -s * 0.1, -s * 0.36, s * 0.2, s * 0.4, s * 0.06);
    c.fill();
    c.stroke();
    c.restore();
    c.beginPath();
    c.moveTo(-s * 0.3, s * 0.42);
    c.lineTo(-s * 0.1, s * 0.14);
    c.lineTo(s * 0.1, s * 0.42);
    c.stroke();
    c.fillStyle = '#9cc6e4';
    for (const [x, y, r] of [
      [0.2, -0.24, 0.05],
      [0.32, -0.36, 0.04],
      [0.38, -0.16, 0.035],
      [0.12, -0.4, 0.035],
      [0.26, -0.06, 0.03],
    ]) {
      circle(c, x * s, y * s, r * s);
      c.fill();
    }
  },
  'hydro-dam': (c: CanvasRenderingContext2D, s: number) => {
    stroke(c, s);
    c.fillStyle = '#8fc0de';
    c.fillRect(-s * 0.46, -s * 0.4, s * 0.92, s * 0.3);
    c.fillStyle = '#b9b2a4';
    c.beginPath();
    c.moveTo(-s * 0.46, -s * 0.1);
    c.lineTo(s * 0.46, -s * 0.1);
    c.lineTo(s * 0.36, s * 0.36);
    c.lineTo(-s * 0.36, s * 0.36);
    c.closePath();
    c.fill();
    c.stroke();
    c.strokeStyle = '#3f7fb5';
    for (const x of [-0.14, 0.14]) {
      c.beginPath();
      c.moveTo(x * s, -s * 0.06);
      c.lineTo(x * s, s * 0.44);
      c.stroke();
    }
  },
  'drone-taxi': (c: CanvasRenderingContext2D, s: number) => {
    stroke(c, s);
    c.fillStyle = '#f2c94c';
    roundRect(c, -s * 0.2, -s * 0.08, s * 0.4, s * 0.24, s * 0.08);
    c.fill();
    c.stroke();
    c.beginPath();
    c.moveTo(-s * 0.2, -s * 0.02);
    c.lineTo(-s * 0.36, -s * 0.2);
    c.moveTo(s * 0.2, -s * 0.02);
    c.lineTo(s * 0.36, -s * 0.2);
    c.stroke();
    for (const x of [-0.36, 0.36]) {
      c.beginPath();
      c.ellipse(x * s, -s * 0.24, s * 0.14, s * 0.035, 0, 0, Math.PI * 2);
      c.stroke();
    }
    c.fillStyle = '#5b8fc9';
    c.fillRect(-s * 0.1, -s * 0.03, s * 0.2, s * 0.08);
  },
});

/** Little sign on a district's band: its season or the start-up rocket. */
function tagBadge(ctx: CanvasRenderingContext2D, tag: string, s: number): void {
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  circle(ctx, 0, 0, s * 0.5);
  ctx.fill();
  if (tag === 'summer') sun(ctx, s * 0.9);
  else if (tag === 'winter') flake(ctx, s * 0.9);
  else rocket(ctx, s * 0.85);
}

function drawField(ctx: CanvasRenderingContext2D, def: FieldDef, g: FieldGeo, k: number, half: number, l: Lang, board: ReturnType<typeof getBoard>, jackpot: boolean): void {
  const w = g.w * k;
  const d = g.d * k;
  ctx.save();
  ctx.translate((g.x + half) * k, (g.z + half) * k);
  ctx.rotate(-(g.corner ? g.rot - Math.PI / 4 : g.rot));
  ctx.fillStyle = PAPER;
  ctx.fillRect(-w / 2, -d / 2, w, d);
  ctx.strokeStyle = LINE;
  ctx.lineWidth = Math.max(2, k * 0.012);
  ctx.strokeRect(-w / 2, -d / 2, w, d);
  const name = fieldName(l, def);
  const pad = w * 0.08;
  if (g.corner) {
    const bg: Record<string, string> = { start: '#f6e7b9', impound: '#e9dccb', park: '#d9ead0', towaway: '#f4d6cf' };
    ctx.fillStyle = bg[def.kind] ?? PAPER;
    ctx.fillRect(-w / 2 + 2, -d / 2 + 2, w - 4, d - 4);
    ctx.rotate(Math.PI / 4);
    const s = w * 0.42;
    ctx.save();
    ctx.translate(0, -w * 0.02);
    ICONS[def.id]?.(ctx, s);
    ctx.restore();
    // a line at distance y from the center of the (diagonal) square has length √2·w − 2|y|
    const chord = (y: number) => (Math.SQRT2 * w - 2 * Math.abs(y)) * 0.86;
    fitText(ctx, name.toUpperCase(), -w * 0.36, chord(w * 0.42), k * 0.2, 900, 2);
    const sub: Record<string, string> = {
      start: t('salaryShort', { amount: money(board.salary, l) }, l),
      impound: t('justVisiting', undefined, l),
      park: t('restHere', undefined, l),
      towaway: t('goImpound', undefined, l),
    };
    fitText(ctx, sub[def.kind] ?? '', w * 0.33, chord(w * 0.38), k * 0.12, 800, 2, '#6b4a2a');
    if (def.kind === 'start') {
      // arrow showing the direction of play
      ctx.fillStyle = '#c4473d';
      ctx.save();
      ctx.translate(0, w * 0.47);
      ctx.scale(0.62, 0.62);
      ctx.beginPath();
      ctx.moveTo(w * 0.25, 0);
      ctx.lineTo(-w * 0.1, 0);
      ctx.lineTo(-w * 0.1, -w * 0.06);
      ctx.lineTo(-w * 0.25, w * 0.03);
      ctx.lineTo(-w * 0.1, w * 0.12);
      ctx.lineTo(-w * 0.1, w * 0.06);
      ctx.lineTo(w * 0.25, w * 0.06);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    if (def.kind === 'park' && jackpot) {
      fitText(ctx, 'JACKPOT', w * 0.47, chord(w * 0.5), k * 0.11, 900, 1, '#2e7a3e');
    }
    ctx.restore();
    return;
  }
  if (def.kind === 'property') {
    const dist = board.districts.find((x) => x.id === def.district)!;
    const band = d * 0.24;
    ctx.fillStyle = dist.color;
    ctx.fillRect(-w / 2, -d / 2, w, band);
    const grad = ctx.createLinearGradient(0, -d / 2, 0, -d / 2 + band);
    grad.addColorStop(0, 'rgba(255,255,255,0.22)');
    grad.addColorStop(1, 'rgba(0,0,0,0.08)');
    ctx.fillStyle = grad;
    ctx.fillRect(-w / 2, -d / 2, w, band);
    ctx.strokeRect(-w / 2, -d / 2, w, band);
    ctx.beginPath();
    ctx.moveTo(-w / 2, -d / 2 + band);
    ctx.lineTo(w / 2, -d / 2 + band);
    ctx.stroke();
    fitText(ctx, name, -d * 0.1 + band * 0.25, w - pad * 2, k * 0.17, 800, 3);
    // small district name for color-independent reading
    fitText(ctx, (TEXTS[l].districts[def.district!] ?? '').toUpperCase(), -d / 2 + band / 2, w - pad, k * 0.085, 800, 1, 'rgba(255,255,255,0.92)');
    fitText(ctx, money(def.price!, l), d * 0.36, w - pad * 2, k * (dist.tag ? 0.14 : 0.16), 800, 1);
    if (dist.tag) {
      ctx.save();
      ctx.translate(0, d * 0.2);
      tagBadge(ctx, dist.tag, k * 0.2);
      ctx.restore();
    }
  } else if (def.kind === 'card') {
    const deck = def.deck!;
    ctx.fillStyle = deck === 'news' ? '#dfe8f3' : '#e3efd8';
    ctx.fillRect(-w / 2 + 2, -d / 2 + 2, w - 4, d - 4);
    fitText(ctx, name, -d * 0.32, w - pad * 2, k * 0.15, 900, 2);
    ctx.save();
    ctx.translate(0, d * 0.06);
    ICONS[deck](ctx, w * 0.62);
    ctx.restore();
    ctx.font = `900 ${k * 0.3}px ${FONT}`;
    ctx.fillStyle = deck === 'news' ? '#3d6fb6' : '#2e7a3e';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', 0, d * 0.36);
  } else {
    if (def.kind === 'special') {
      ctx.fillStyle = { wheel: '#fbe3c8', storm: '#dde9f3', exchange: '#e4dcf1' }[def.special!] ?? PAPER;
      ctx.fillRect(-w / 2 + 2, -d / 2 + 2, w - 4, d - 4);
    }
    fitText(ctx, name, -d * 0.3, w - pad * 2, k * 0.15, 800, 2);
    ctx.save();
    ctx.translate(0, d * 0.04);
    ICONS[def.id]?.(ctx, w * 0.6);
    ctx.restore();
    const bottom = def.kind === 'tax' ? t('payShort', { amount: money(def.tax!, l) }, l) : def.kind === 'special' ? t(`specialShort_${def.special!}`, undefined, l) : money(def.price!, l);
    fitText(ctx, bottom, d * 0.37, w - pad, k * (def.kind === 'tax' || def.kind === 'special' ? 0.11 : 0.16), 800, 1);
  }
  ctx.restore();
}

const MAP = '#dfe6d2';

/** One region of the ring atlas: a world rectangle (one side plus one corner) laid into a row. */
export interface PrintRegion {
  /** World corner the row starts at, and the world directions of the row's x and y. */
  p0: [number, number];
  u: [number, number];
  v: [number, number];
  /** Pixel offset of the row's top edge in the atlas. */
  rowY: number;
}

export interface PrintLayout {
  S: number;
  C: number;
  /** Ring pixels per world unit, centre pixels per world unit, gutter in pixels. */
  k: number;
  kc: number;
  gutter: number;
  ringW: number;
  ringH: number;
  centerPx: number;
  regions: PrintRegion[];
}

/**
 * Where everything goes. The ring is a pinwheel of four rectangles (S - C long, C deep), each
 * rotated into a row; every row has a gutter of real neighbouring print so mipmaps don't bleed.
 */
export function printLayout(geo: BoardGeo, ringPx: number, centerPx: number, maxTex: number): PrintLayout {
  const { S, C } = geo;
  const h = S / 2;
  const gutter = 16;
  const len = S - C;
  // never wider than the GPU allows
  const k = Math.min(ringPx, (maxTex - gutter * 2) / len, (maxTex / 4 - gutter * 2) / C);
  const rowH = Math.ceil(C * k) + gutter * 2;
  const kc = Math.min(centerPx, maxTex / (S - 2 * C));
  const defs: [[number, number], [number, number]][] = [
    [[-h + C, h - C], [1, 0]], // bottom row + bottom-right corner
    [[-h + C, -h + C], [0, 1]], // left side + bottom-left corner
    [[h - C, -h + C], [-1, 0]], // top + top-left corner
    [[h - C, h - C], [0, -1]], // right side + top-right corner
  ];
  const regions = defs.map(([p0, u], i) => ({ p0, u, v: [-u[1], u[0]] as [number, number], rowY: i * rowH }));
  return { S, C, k, kc, gutter, ringW: Math.ceil(len * k) + gutter * 2, ringH: rowH * 4, centerPx: Math.round((S - 2 * C) * kc), regions };
}

/** Texture coordinate (flipY) of a world point inside a region of the ring atlas. */
export function ringUV(L: PrintLayout, r: PrintRegion, x: number, z: number): [number, number] {
  const dx = x - r.p0[0];
  const dz = z - r.p0[1];
  const cx = (r.u[0] * dx + r.u[1] * dz) * L.k + L.gutter;
  const cy = (r.v[0] * dx + r.v[1] * dz) * L.k + L.gutter + r.rowY;
  return [cx / L.ringW, 1 - cy / L.ringH];
}

/** World rectangle of a region (x0, z0, x1, z1). */
export function regionRect(L: PrintLayout, r: PrintRegion): [number, number, number, number] {
  const a = r.p0;
  const len = L.S - L.C;
  const b = [a[0] + r.u[0] * len + r.v[0] * L.C, a[1] + r.u[1] * len + r.v[1] * L.C];
  return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
}

/** The four sides with their fields, into the ring atlas. */
export function drawRing(canvas: HTMLCanvasElement, L: PrintLayout, boardId: BoardId, l: Lang, jackpot: boolean): void {
  const board = getBoard(boardId);
  const geo = boardGeo(board.size);
  const { k, S } = L;
  const h = S / 2;
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = LINE;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const rowH = L.ringH / 4;
  for (const r of L.regions) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, r.rowY, L.ringW, rowH);
    ctx.clip();
    // board pixels -> atlas: subtract the region origin, turn into the row, add the gutter
    const ox = (r.p0[0] + h) * k;
    const oz = (r.p0[1] + h) * k;
    const [ux, uz] = r.u;
    const [vx, vz] = r.v;
    ctx.setTransform(ux, vx, uz, vz, -(ux * ox + uz * oz) + L.gutter, -(vx * ox + vz * oz) + L.gutter + r.rowY);
    ctx.fillStyle = MAP;
    ctx.fillRect(0, 0, S * k, S * k);
    const [x0, z0, x1, z1] = regionRect(L, r);
    const m = L.gutter / k + 1.2;
    for (const def of board.fields) {
      const f = geo.fields[def.index];
      if (f.x < x0 - m || f.x > x1 + m || f.z < z0 - m || f.z > z1 + m) continue;
      drawField(ctx, def, f, k, h, l, board, jackpot);
    }
    ctx.strokeStyle = LINE;
    ctx.lineWidth = k * 0.03;
    ctx.strokeRect(k * 0.015, k * 0.015, S * k - k * 0.03, S * k - k * 0.03);
    ctx.restore();
  }
}

/** Colours of each board's middle: the ground, the logo banner. */
const THEME: Record<BoardId, { ground: string; banner: string }> = {
  compact: { ground: MAP, banner: '#2e6b4a' },
  big: { ground: MAP, banner: '#2e6b4a' },
  seaside: { ground: '#f1e3bb', banner: '#1f7f95' },
  ski: { ground: '#eef3f7', banner: '#a2342c' },
  tech: { ground: '#dde3ec', banner: '#4b2e83' },
};

/** The middle of the board: a map of the place, logo banner and the places for the two decks. */
export function drawCenter(canvas: HTMLCanvasElement, L: PrintLayout, l: Lang, boardId: BoardId = 'big'): void {
  const k = L.kc;
  const px = L.S * k;
  const inner = L.C * k;
  const innerW = px - inner * 2;
  const half = L.S / 2;
  const theme = THEME[boardId] ?? THEME.big;
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(1, 0, 0, 1, -inner, -inner);
  ctx.fillStyle = theme.ground;
  ctx.fillRect(0, 0, px, px);
  ctx.save();
  ctx.beginPath();
  ctx.rect(inner, inner, innerW, innerW);
  ctx.clip();
  if (boardId === 'seaside') drawBay(ctx, px, inner, innerW, k);
  else if (boardId === 'ski') drawMountains(ctx, px, inner, innerW, k);
  else if (boardId === 'tech') drawCircuits(ctx, px, inner, innerW, k);
  else drawCity(ctx, px, inner, innerW, k);
  ctx.restore();
  // logo banner across the middle (diagonal)
  ctx.save();
  ctx.translate(px / 2, px / 2);
  ctx.rotate(-Math.PI / 4);
  const bw = innerW * 0.92;
  const bh = k * 1.0;
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  roundRect(ctx, -bw / 2 + k * 0.05, -bh / 2 + k * 0.07, bw, bh, k * 0.2);
  ctx.fill();
  ctx.fillStyle = theme.banner;
  roundRect(ctx, -bw / 2, -bh / 2, bw, bh, k * 0.2);
  ctx.fill();
  ctx.strokeStyle = '#f3e3b0';
  ctx.lineWidth = k * 0.04;
  roundRect(ctx, -bw / 2 + k * 0.08, -bh / 2 + k * 0.08, bw - k * 0.16, bh - k * 0.16, k * 0.14);
  ctx.stroke();
  ctx.fillStyle = '#f7ecd0';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 ${k * 0.62}px ${FONT}`;
  const logo = t('boardLogo', undefined, l);
  ctx.save();
  const lw = ctx.measureText(logo).width;
  if (lw > bw * 0.86) ctx.scale((bw * 0.86) / lw, 1);
  ctx.fillText(logo, 0, -k * 0.04);
  ctx.restore();
  ctx.font = `800 ${k * 0.16}px ${FONT}`;
  ctx.fillStyle = '#f3e3b0';
  const sub = boardId === 'seaside' || boardId === 'ski' || boardId === 'tech' ? t(`boardSub_${boardId}`, undefined, l) : t('boardSub', undefined, l);
  ctx.fillStyle = boardId === 'ski' || boardId === 'tech' ? theme.banner : '#f3e3b0';
  ctx.fillText(sub, 0, bh / 2 + k * 0.22);
  ctx.restore();
  // deck spots
  for (const spot of deckSpots(L.S, L.C)) {
    ctx.save();
    ctx.translate((spot.x + half) * k, (spot.z + half) * k);
    ctx.rotate(-spot.rot);
    const w = spot.w * k * 1.12;
    const h = spot.h * k * 1.12;
    ctx.setLineDash([k * 0.08, k * 0.06]);
    ctx.strokeStyle = spot.deck === 'news' ? '#3d6fb6' : '#2e7a3e';
    ctx.lineWidth = k * 0.025;
    roundRect(ctx, -w / 2, -h / 2, w, h, k * 0.08);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = `800 ${k * 0.13}px ${FONT}`;
    ctx.fillStyle = spot.deck === 'news' ? '#3d6fb6' : '#2e7a3e';
    ctx.textAlign = 'center';
    ctx.fillText(TEXTS[l].decks[spot.deck].toUpperCase(), 0, h / 2 + k * 0.16);
    ctx.restore();
  }
}

type Painter = (ctx: CanvasRenderingContext2D, px: number, inner: number, innerW: number, k: number) => void;

/** The city: streets, a river and parks (the original boards). */
const drawCity: Painter = (ctx, px, inner, innerW, k) => {
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = k * 0.09;
  const step = innerW / 7;
  for (let i = 1; i < 7; i++) {
    ctx.beginPath();
    ctx.moveTo(inner + i * step, inner);
    ctx.lineTo(inner + i * step + step * 0.3, px - inner);
    ctx.moveTo(inner, inner + i * step);
    ctx.lineTo(px - inner, inner + i * step - step * 0.2);
    ctx.stroke();
  }
  // river
  ctx.strokeStyle = '#a9cbe0';
  ctx.lineWidth = k * 0.45;
  ctx.beginPath();
  ctx.moveTo(inner - k, px * 0.72);
  ctx.bezierCurveTo(px * 0.35, px * 0.58, px * 0.55, px * 0.9, px - inner + k, px * 0.66);
  ctx.stroke();
  // parks
  ctx.fillStyle = '#bcd7a8';
  for (const [x, y, r] of [
    [0.3, 0.3, 0.07],
    [0.72, 0.38, 0.05],
    [0.4, 0.82, 0.045],
  ]) {
    ctx.beginPath();
    ctx.ellipse(px * x, px * y, px * r * 1.3, px * r, 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
};

/** Sunny Bay: sand, the sea with waves, a pier, palms and beach umbrellas. */
const drawBay: Painter = (ctx, px, inner, innerW, k) => {
  // the sea fills the far corner, with a wavy shore
  ctx.fillStyle = '#8cc6df';
  ctx.beginPath();
  ctx.moveTo(px - inner, inner);
  ctx.lineTo(inner, inner);
  ctx.lineTo(inner, inner + innerW * 0.38);
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const x = inner + innerW * t;
    const y = inner + innerW * (0.38 - 0.3 * t) + Math.sin(t * Math.PI * 5) * k * 0.12;
    ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = k * 0.05;
  for (const [x, y] of [
    [0.25, 0.12],
    [0.55, 0.08],
    [0.18, 0.26],
    [0.75, 0.05],
  ]) {
    ctx.beginPath();
    for (let i = 0; i < 3; i++) ctx.arc(inner + innerW * x + i * k * 0.3, inner + innerW * y, k * 0.15, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
  }
  // pier
  ctx.fillStyle = '#b48a5a';
  ctx.save();
  ctx.translate(inner + innerW * 0.62, inner + innerW * 0.2);
  ctx.rotate(-0.8);
  ctx.fillRect(-k * 0.12, -innerW * 0.22, k * 0.24, innerW * 0.26);
  ctx.restore();
  // palms and umbrellas on the sand
  for (const [x, y] of [
    [0.12, 0.6],
    [0.82, 0.48],
    [0.6, 0.88],
  ]) {
    const cx = inner + innerW * x;
    const cy = inner + innerW * y;
    ctx.fillStyle = '#7a5434';
    ctx.fillRect(cx - k * 0.04, cy - k * 0.1, k * 0.08, k * 0.4);
    ctx.fillStyle = '#4c9a52';
    for (let a = 0; a < 5; a++) {
      ctx.beginPath();
      ctx.ellipse(cx + Math.cos(a * 1.25) * k * 0.18, cy - k * 0.12 + Math.sin(a * 1.25) * k * 0.1, k * 0.2, k * 0.07, a * 1.25, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const cols = ['#d64b3f', '#f2c94c', '#3f7fb5'];
  for (const [i, [x, y]] of [
    [0.3, 0.72],
    [0.88, 0.75],
    [0.45, 0.55],
  ].entries()) {
    const cx = inner + innerW * x;
    const cy = inner + innerW * y;
    for (let a = 0; a < 6; a++) {
      ctx.fillStyle = a % 2 ? '#fbf7ec' : cols[i];
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, k * 0.26, (a / 6) * Math.PI * 2, ((a + 1) / 6) * Math.PI * 2);
      ctx.fill();
    }
  }
};

/** Snowpeak: snowy mountains, pine trees and ski tracks. */
const drawMountains: Painter = (ctx, px, inner, innerW, k) => {
  const peak = (x: number, y: number, w: number, h: number) => {
    ctx.fillStyle = '#9fb3c8';
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y);
    ctx.lineTo(x, y - h);
    ctx.lineTo(x + w / 2, y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fbfdff';
    ctx.beginPath();
    ctx.moveTo(x - w * 0.16, y - h * 0.68);
    ctx.lineTo(x, y - h);
    ctx.lineTo(x + w * 0.16, y - h * 0.68);
    ctx.lineTo(x + w * 0.06, y - h * 0.62);
    ctx.lineTo(x - w * 0.04, y - h * 0.7);
    ctx.closePath();
    ctx.fill();
  };
  peak(inner + innerW * 0.22, inner + innerW * 0.42, innerW * 0.42, innerW * 0.34);
  peak(inner + innerW * 0.55, inner + innerW * 0.36, innerW * 0.5, innerW * 0.32);
  peak(inner + innerW * 0.85, inner + innerW * 0.46, innerW * 0.4, innerW * 0.3);
  // ski tracks
  ctx.strokeStyle = 'rgba(80,110,140,0.35)';
  ctx.lineWidth = k * 0.04;
  ctx.setLineDash([k * 0.12, k * 0.1]);
  for (const x0 of [0.3, 0.62]) {
    ctx.beginPath();
    ctx.moveTo(inner + innerW * x0, inner + innerW * 0.3);
    ctx.bezierCurveTo(inner + innerW * (x0 - 0.1), inner + innerW * 0.55, inner + innerW * (x0 + 0.12), inner + innerW * 0.7, inner + innerW * (x0 - 0.04), inner + innerW * 0.95);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  // pines
  for (const [x, y, sc] of [
    [0.1, 0.62, 1],
    [0.16, 0.7, 0.8],
    [0.78, 0.66, 1.1],
    [0.86, 0.74, 0.8],
    [0.46, 0.84, 0.9],
    [0.52, 0.9, 0.7],
    [0.92, 0.9, 1],
  ]) {
    const cx = inner + innerW * x;
    const cy = inner + innerW * y;
    ctx.fillStyle = '#2f6b47';
    for (let i = 0; i < 3; i++) {
      const w = k * 0.34 * sc * (1 - i * 0.22);
      const yy = cy - i * k * 0.16 * sc;
      ctx.beginPath();
      ctx.moveTo(cx - w / 2, yy);
      ctx.lineTo(cx, yy - k * 0.3 * sc);
      ctx.lineTo(cx + w / 2, yy);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#6b4a2a';
    ctx.fillRect(cx - k * 0.03, cy, k * 0.06, k * 0.08 * sc);
  }
};

/** Byte City: circuit lines between chips. */
const drawCircuits: Painter = (ctx, px, inner, innerW, k) => {
  ctx.strokeStyle = '#a7b8d6';
  ctx.lineWidth = k * 0.05;
  ctx.fillStyle = '#a7b8d6';
  const step = innerW / 9;
  for (let i = 1; i < 9; i++) {
    const x = inner + i * step;
    const bend = ((i * 37) % 5) / 5;
    ctx.beginPath();
    ctx.moveTo(x, inner);
    ctx.lineTo(x, inner + innerW * (0.2 + bend * 0.4));
    ctx.lineTo(x + step * 0.5, inner + innerW * (0.2 + bend * 0.4) + step * 0.5);
    ctx.lineTo(x + step * 0.5, px - inner);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + step * 0.5, inner + innerW * (0.2 + bend * 0.4) + step * 0.5, k * 0.07, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const [x, y, w] of [
    [0.25, 0.3, 0.14],
    [0.7, 0.62, 0.16],
    [0.36, 0.78, 0.1],
    [0.78, 0.22, 0.1],
  ]) {
    const cx = inner + innerW * x;
    const cy = inner + innerW * y;
    const ww = innerW * w;
    ctx.fillStyle = '#4b5563';
    roundRect(ctx, cx - ww / 2, cy - ww / 2, ww, ww, k * 0.06);
    ctx.fill();
    ctx.strokeStyle = '#4b5563';
    ctx.lineWidth = k * 0.035;
    for (let i = 0; i < 4; i++) {
      const o = -ww / 2 + (i + 0.5) * (ww / 4);
      ctx.beginPath();
      ctx.moveTo(cx + o, cy - ww / 2 - k * 0.1);
      ctx.lineTo(cx + o, cy + ww / 2 + k * 0.1);
      ctx.moveTo(cx - ww / 2 - k * 0.1, cy + o);
      ctx.lineTo(cx + ww / 2 + k * 0.1, cy + o);
      ctx.stroke();
    }
    ctx.fillStyle = '#7fd18b';
    ctx.fillRect(cx - ww * 0.3, cy - ww * 0.3, ww * 0.6, ww * 0.6);
    ctx.strokeStyle = '#a7b8d6';
    ctx.lineWidth = k * 0.05;
  }
};

export interface DeckSpot {
  deck: 'news' | 'luck';
  x: number;
  z: number;
  rot: number;
  w: number;
  h: number;
}

/** Where the two card decks lie (world units, y up). */
export function deckSpots(S: number, C: number): DeckSpot[] {
  const inner = S / 2 - C;
  const o = inner * 0.52;
  const w = Math.min(1.1, inner * 0.32);
  const h = w * 1.45;
  return [
    { deck: 'news', x: -o, z: -o, rot: -Math.PI / 4, w, h },
    { deck: 'luck', x: o, z: o, rot: -Math.PI / 4, w, h },
  ];
}
