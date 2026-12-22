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
import { boardGeo, RIM, worldRadius, type BoardGeo, type FieldGeo } from './layout';

export const FONT = '"Barlow Semi Condensed", system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
/** The typeface of the logo and the big signs. */
export const DISPLAY = '"Alfa Slab One", "Barlow Semi Condensed", Georgia, serif';
const INK = '#2d2419';
/** Gold foil: the lines printed in it shine (see foil() in scene.ts, which finds them by this colour). */
export const FOIL = '#d9a93c';

/** Wait until the typefaces of the print are there (at most `ms`); false if they came too late. */
export async function printFonts(ms = 2500): Promise<boolean> {
  try {
    const all = Promise.all([document.fonts.load('800 40px "Barlow Semi Condensed"'), document.fonts.load('700 40px "Barlow Semi Condensed"'), document.fonts.load('400 40px "Alfa Slab One"')]);
    return await Promise.race([all.then(() => true), new Promise<boolean>((ok) => setTimeout(() => ok(false), ms))]);
  } catch {
    return true;
  }
}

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
function fitText(ctx: CanvasRenderingContext2D, text: string, y: number, maxW: number, size: number, weight: number, maxLines = 3, color = INK, font = FONT): number {
  let s = size;
  let lines: string[] = [];
  for (; s > size * 0.5; s *= 0.92) {
    ctx.font = `${weight} ${s}px ${font}`;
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
    c.fillStyle = '#f6eeda';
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

function drawField(ctx: CanvasRenderingContext2D, def: FieldDef, g: FieldGeo, k: number, half: number, l: Lang, board: ReturnType<typeof getBoard>, jackpot: boolean, T: Theme): void {
  const w = g.w * k;
  const d = g.d * k;
  ctx.save();
  ctx.translate((g.x + half) * k, (g.z + half) * k);
  ctx.rotate(-(g.corner ? g.rot - Math.PI / 4 : g.rot));
  ctx.fillStyle = T.paper;
  ctx.fillRect(-w / 2, -d / 2, w, d);
  ctx.strokeStyle = T.line;
  ctx.lineWidth = Math.max(2, k * 0.012);
  ctx.strokeRect(-w / 2, -d / 2, w, d);
  // a fine second line inside, like on a banknote
  const inset = k * 0.045;
  const inner = (top: number) => {
    ctx.strokeStyle = T.fine;
    ctx.lineWidth = Math.max(1, k * 0.007);
    ctx.strokeRect(-w / 2 + inset, top + inset, w - inset * 2, d / 2 - top - inset * 2);
    ctx.strokeStyle = T.line;
    ctx.lineWidth = Math.max(2, k * 0.012);
  };
  const name = fieldName(l, def);
  const pad = w * 0.08;
  if (g.corner) {
    const bg: Record<string, [string, string]> = { start: ['#fbeec3', '#efd58c'], impound: ['#efe4d5', '#dccab2'], park: ['#e4f2da', '#bfdcae'], towaway: ['#fae2db', '#eebfb3'] };
    const [light, dark] = bg[def.kind] ?? [T.paper, T.paper];
    ctx.fillStyle = light;
    ctx.fillRect(-w / 2 + 2, -d / 2 + 2, w - 4, d - 4);
    // rays from the middle
    ctx.save();
    ctx.beginPath();
    ctx.rect(-w / 2 + 2, -d / 2 + 2, w - 4, d - 4);
    ctx.clip();
    ctx.fillStyle = dark;
    ctx.globalAlpha = 0.45;
    for (let i = 0; i < 16; i++) {
      const a = ((i + 0.25) / 16) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, w, a, a + Math.PI / 16);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    const glow = ctx.createRadialGradient(0, 0, w * 0.12, 0, 0, w * 0.62);
    glow.addColorStop(0, light);
    glow.addColorStop(0.45, `${light}cc`);
    glow.addColorStop(1, `${light}00`);
    ctx.fillStyle = glow;
    ctx.fillRect(-w / 2, -d / 2, w, d);
    ctx.restore();
    ctx.strokeStyle = FOIL;
    ctx.lineWidth = k * 0.022;
    ctx.strokeRect(-w / 2 + k * 0.05, -d / 2 + k * 0.05, w - k * 0.1, d - k * 0.1);
    ctx.rotate(Math.PI / 4);
    const s = w * 0.42;
    ctx.save();
    ctx.translate(0, -w * 0.02);
    ICONS[def.id]?.(ctx, s);
    ctx.restore();
    // a line at distance y from the center of the (diagonal) square has length √2·w − 2|y|
    const chord = (y: number) => (Math.SQRT2 * w - 2 * Math.abs(y)) * 0.86;
    fitText(ctx, name.toUpperCase(), -w * 0.36, chord(w * 0.42), k * 0.2, 400, 2, INK, DISPLAY);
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
    bandPattern(ctx, w, d, band, board.districts.indexOf(dist));
    ctx.strokeRect(-w / 2, -d / 2, w, band);
    // a gold line under the colour
    ctx.fillStyle = FOIL;
    ctx.fillRect(-w / 2, -d / 2 + band, w, k * 0.026);
    inner(-d / 2 + band + k * 0.026);
    fitText(ctx, name, -d * 0.1 + band * 0.25, w - pad * 2, k * 0.182, 800, 3);
    // small district name for color-independent reading
    fitText(ctx, (TEXTS[l].districts[def.district!] ?? '').toUpperCase(), -d / 2 + band / 2, w - pad, k * 0.098, 800, 1, 'rgba(255,255,255,0.96)');
    fitText(ctx, money(def.price!, l), d * 0.36, w - pad * 2, k * (dist.tag ? 0.15 : 0.175), 800, 1, T.price);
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
    inner(-d / 2);
    fitText(ctx, name, -d * 0.32, w - pad * 2, k * 0.15, 900, 2);
    ctx.save();
    ctx.translate(0, d * 0.06);
    ICONS[deck](ctx, w * 0.62);
    ctx.restore();
    ctx.font = `400 ${k * 0.28}px ${DISPLAY}`;
    ctx.fillStyle = deck === 'news' ? '#3d6fb6' : '#2e7a3e';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', 0, d * 0.36);
  } else {
    if (def.kind === 'special') {
      ctx.fillStyle = { wheel: '#fbe3c8', storm: '#dde9f3', exchange: '#e4dcf1' }[def.special!] ?? T.paper;
      ctx.fillRect(-w / 2 + 2, -d / 2 + 2, w - 4, d - 4);
    }
    inner(-d / 2);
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

/** A quiet pattern in the colour of a district, so its streets also belong together without the colour. */
function bandPattern(ctx: CanvasRenderingContext2D, w: number, d: number, band: number, i: number): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(-w / 2, -d / 2, w, band);
  ctx.clip();
  ctx.translate(-w / 2, -d / 2);
  ctx.strokeStyle = ctx.fillStyle = 'rgba(255,255,255,0.13)';
  ctx.lineWidth = band * 0.09;
  const n = 9;
  const q = w / n;
  if (i % 4 === 0) for (let x = -band; x < w + band; x += q * 0.7) line(ctx, x, band, x + band, 0);
  else if (i % 4 === 1) for (let x = 0; x < n; x++) for (let y = 0; y < 4; y++) dot(ctx, (x + (y % 2 ? 0.5 : 0)) * q + q / 4, (y + 0.5) * (band / 4), band * 0.05);
  else if (i % 4 === 2) for (let y = 0; y < 4; y++) for (let x = 0; x < n; x++) arc(ctx, (x + 0.5) * q, (y + 1) * (band / 3.4), q * 0.42);
  else
    for (let x = -1; x < n; x++) {
      line(ctx, x * q, 0, x * q + band, band);
      line(ctx, x * q + band, 0, x * q, band);
    }
  ctx.restore();
}
const line = (c: CanvasRenderingContext2D, a: number, b: number, x: number, y: number) => {
  c.beginPath();
  c.moveTo(a, b);
  c.lineTo(x, y);
  c.stroke();
};
const dot = (c: CanvasRenderingContext2D, x: number, y: number, q: number) => {
  c.beginPath();
  c.arc(x, y, q, 0, Math.PI * 2);
  c.fill();
};
const arc = (c: CanvasRenderingContext2D, x: number, y: number, q: number) => {
  c.beginPath();
  c.arc(x, y, q, Math.PI, Math.PI * 2);
  c.stroke();
};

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
  const T = THEME[boardId];
  const h = S / 2;
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = T.line;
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
    ctx.fillStyle = T.paper;
    ctx.fillRect(0, 0, S * k, S * k);
    const [x0, z0, x1, z1] = regionRect(L, r);
    const m = L.gutter / k + 1.2;
    for (const def of board.fields) {
      const f = geo.fields[def.index];
      if (f.x < x0 - m || f.x > x1 + m || f.z < z0 - m || f.z > z1 + m) continue;
      drawField(ctx, def, f, k, h, l, board, jackpot, T);
    }
    ctx.strokeStyle = FOIL;
    ctx.lineWidth = k * 0.035;
    ctx.strokeRect(k * 0.017, k * 0.017, S * k - k * 0.035, S * k - k * 0.035);
    ctx.restore();
  }
}

interface Theme {
  /** Paper of the fields, the lines between them, the fine lines inside, the prices. */
  paper: string;
  line: string;
  fine: string;
  price: string;
  /** The middle: two tones of its ground and the colour of the engraving on it. */
  ground: string;
  ground2: string;
  engrave: string;
}
const THEME: Record<BoardId, Theme> = {
  compact: { paper: '#f7efd9', line: '#4a3c2c', fine: '#c9b48c', price: '#2f6a48', ground: '#dfe9c9', ground2: '#bcd29a', engrave: '#6d8f4e' },
  big: { paper: '#f2ead8', line: '#3b3a44', fine: '#b9ae98', price: '#2c4a78', ground: '#33527a', ground2: '#1e3452', engrave: '#7fa0c8' },
  seaside: { paper: '#fbf2de', line: '#3f5a60', fine: '#d3bd92', price: '#0f7286', ground: '#a8e2de', ground2: '#5fbfc6', engrave: '#e9fbf6' },
  ski: { paper: '#f7f6f2', line: '#4a4652', fine: '#b8bccb', price: '#8c2c36', ground: '#8f3440', ground2: '#651f2b', engrave: '#e2a5a4' },
  tech: { paper: '#eef0f7', line: '#38345a', fine: '#aeb2d2', price: '#4c2f96', ground: '#2b2358', ground2: '#17132f', engrave: '#7d6fe0' },
};

/** The middle of the board: an engraved ground for the little world, the decks and the dice. */
export function drawCenter(canvas: HTMLCanvasElement, L: PrintLayout, l: Lang, boardId: BoardId = 'big'): void {
  const T = THEME[boardId];
  const n = canvas.width;
  const ctx = canvas.getContext('2d')!;
  // world units from the middle
  const u = n / (L.S - 2 * L.C);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const bg = ctx.createRadialGradient(n / 2, n / 2, n * 0.25, n / 2, n / 2, n * 0.72);
  bg.addColorStop(0, T.ground);
  bg.addColorStop(1, T.ground2);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, n, n);
  ctx.translate(n / 2, n / 2);
  const half = n / 2;
  // guilloche: wavy rings like on a banknote
  ctx.strokeStyle = T.engrave;
  ctx.globalAlpha = 0.34;
  ctx.lineWidth = Math.max(1, u * 0.012);
  const waves = 24;
  for (let ring = 0; ring < 22; ring++) {
    const R = half * (0.5 + ring * 0.045);
    ctx.beginPath();
    for (let i = 0; i <= 360; i++) {
      const a = (i / 360) * Math.PI * 2;
      const q = R + Math.sin(a * waves + (ring % 2 ? Math.PI : 0)) * u * 0.085 + Math.sin(a * 8) * u * 0.05;
      ctx.lineTo(Math.cos(a) * q, Math.sin(a) * q);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // frame: foil lines with a step in the corners
  const step = u * 0.3;
  const box = (e: number, w: number) => {
    const q = half - e;
    ctx.lineWidth = w;
    ctx.beginPath();
    for (const [sx, sz] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
      const pts = sx === sz ? [[q, q - step], [q - step, q - step], [q - step, q]] : [[q - step, q], [q - step, q - step], [q, q - step]];
      for (const [x, z] of pts) ctx.lineTo(sx * x, sz * z);
    }
    ctx.closePath();
    ctx.stroke();
  };
  ctx.strokeStyle = FOIL;
  box(u * 0.09, u * 0.028);
  ctx.globalAlpha = 0.8;
  box(u * 0.15, u * 0.01);
  ctx.globalAlpha = 1;
  // a star in each corner
  for (const [sx, sz] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
    ctx.fillStyle = FOIL;
    ctx.save();
    ctx.translate(sx * (half - u * 0.24), sz * (half - u * 0.24));
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const q = u * (i % 2 ? 0.035 : i % 4 ? 0.06 : 0.095);
      ctx.lineTo(Math.cos(a) * q, Math.sin(a) * q);
    }
    ctx.fill();
    ctx.restore();
  }
  // the shade of the medallion on the paper
  const R = worldRadius(L.S, L.C) + RIM;
  const shade = ctx.createRadialGradient(0, 0, R * u * 0.98, 0, 0, (R + 0.16) * u);
  shade.addColorStop(0, 'rgba(0,0,0,0.42)');
  shade.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = shade;
  ctx.fillRect(-half, -half, n, n);
  // the places of the two decks
  for (const spot of deckSpots(L.S, L.C)) {
    ctx.save();
    ctx.translate(spot.x * u, spot.z * u);
    ctx.rotate(-spot.rot);
    const w = (spot.w + 0.17) * u;
    const h = (spot.h + 0.17) * u;
    ctx.fillStyle = spot.deck === 'news' ? '#27528f' : '#1f6a35';
    roundRect(ctx, -w / 2, -h / 2, w, h, u * 0.08);
    ctx.fill();
    ctx.strokeStyle = FOIL;
    ctx.lineWidth = u * 0.025;
    ctx.stroke();
    ctx.restore();
  }
  void l;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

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
  const w = inner > 4 ? 1.08 : 0.92;
  const h = w * 1.38;
  // as far out in their corners as they fit, on the diagonal
  const o = inner - (w / 2 + 0.16 + h / 2) / Math.SQRT2;
  return [
    { deck: 'news', x: -o, z: -o, rot: Math.PI / 4, w, h },
    { deck: 'luck', x: o, z: o, rot: Math.PI / 4, w, h },
  ];
}
