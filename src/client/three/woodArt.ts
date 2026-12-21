// The procedural wood of the table and the wooden parts: every pixel worked out in code. No
// three.js here, so the pictures can be made while the 3D code is still downloading.

function hash(x: number, y: number, s: number): number {
  let h = (x * 374761393 + y * 668265263 + s * 982451653) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/**
 * Value noise along one row of pixels (y fixed): the corner hashes of a cell are worked out once
 * per cell instead of once per pixel. Gives exactly the numbers of the plain formula
 * a + (b - a) u + (c - a) v + (a - b - c + d) u v with a..d = hash of the cell's corners.
 * `px` / `py` > 0 make it repeat every px by py cells (a texture that tiles without a seam).
 */
class RowNoise {
  private cell = NaN;
  private a = 0;
  private b = 0;
  private c = 0;
  private d = 0;
  private readonly v: number;
  private readonly y0: number;
  private readonly y1: number;

  constructor(
    y: number,
    private readonly s: number,
    private readonly px = 0,
    py = 0,
  ) {
    const yi = Math.floor(y);
    const yf = y - yi;
    this.v = yf * yf * (3 - 2 * yf);
    this.y0 = py ? ((yi % py) + py) % py : yi;
    this.y1 = py ? (this.y0 + 1) % py : yi + 1;
  }

  at(x: number): number {
    const xi = Math.floor(x);
    if (xi !== this.cell) {
      this.cell = xi;
      const px = this.px;
      const x0 = px ? ((xi % px) + px) % px : xi;
      const x1 = px ? (x0 + 1) % px : xi + 1;
      this.a = hash(x0, this.y0, this.s);
      this.b = hash(x1, this.y0, this.s);
      this.c = hash(x0, this.y1, this.s);
      this.d = hash(x1, this.y1, this.s);
    }
    const xf = x - xi;
    const u = xf * xf * (3 - 2 * xf);
    const { a, b, c, d, v } = this;
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
}

type RGB = [number, number, number];

/** Pixels (RGBA) of wood grain running along x. `planks` > 0 draws plank seams across y. */
export function woodPixels(w: number, h: number, light: RGB, dark: RGB, seed: number, opts: { lines: number; planks?: number } = { lines: 26 }): Uint8ClampedArray {
  const data = new Uint8ClampedArray(w * h * 4);
  const plankH = opts.planks ? h / opts.planks : 0;
  for (let y = 0; y < h; y++) {
    const plank = plankH ? Math.floor(y / plankH) : 0;
    const shift = plankH ? hash(plank, 7, seed) * 1000 : 0;
    const tone = plankH ? 0.86 + hash(plank, 3, seed) * 0.22 : 1;
    const ny = y / h;
    // fbm(nx * 3, ny * 6): three octaves of noise, and the fine grain
    const fy = ny * 6;
    const n1 = new RowNoise(fy, seed);
    const n2 = new RowNoise(fy * 2.1, seed + 1);
    const n3 = new RowNoise(fy * 4.3, seed + 2);
    const nf = new RowNoise(ny * 9, seed + 5);
    const seam = plankH ? y % plankH : 0;
    const dim = plankH > 0 && (seam < 2 || seam > plankH - 2);
    for (let x = 0; x < w; x++) {
      const nx = (x + shift) / w;
      const fx = nx * 3;
      const warp = (n1.at(fx) * 0.6 + n2.at(fx * 2.1) * 0.28 + n3.at(fx * 4.3) * 0.12) * 3.2;
      const g = Math.sin((ny * opts.lines + warp) * Math.PI * 2);
      const fine = nf.at(nx * 140);
      let t = 0.5 + 0.32 * g + 0.18 * (fine - 0.5);
      t = Math.max(0, Math.min(1, t));
      t = t * t;
      let r = light[0] + (dark[0] - light[0]) * t;
      let gg = light[1] + (dark[1] - light[1]) * t;
      let b = light[2] + (dark[2] - light[2]) * t;
      r *= tone;
      gg *= tone;
      b *= tone;
      if (dim) {
        r *= 0.55;
        gg *= 0.55;
        b *= 0.55;
      }
      const i = (y * w + x) * 4;
      data[i] = Math.min(255, r);
      data[i + 1] = Math.min(255, gg);
      data[i + 2] = Math.min(255, b);
      data[i + 3] = 255;
    }
  }
  return data;
}

/**
 * Pixels (RGBA) of the table top: straight-grained planks (with staggered end joints if `joints`).
 * Tiles in both directions. Rows `from` to `to` only, into `data` (to make it in several steps).
 */
export function tablePixels(
  size: number,
  planks: number,
  light: RGB,
  dark: RGB,
  seed: number,
  joints = true,
  data: Uint8ClampedArray = new Uint8ClampedArray(size * size * 4),
  from = 0,
  to = size,
): Uint8ClampedArray {
  const plankH = size / planks;
  for (let y = from; y < to; y++) {
    const plank = Math.floor(y / plankH);
    const dy = y - plank * plankH;
    const joint = Math.floor(hash(plank, 11, seed) * size);
    const split = size * (0.42 + hash(plank, 13, seed) * 0.16);
    const ny = y / size;
    const edge = dy < 1.5 || dy > plankH - 1.5;
    const near = dy < 3.5 || dy > plankH - 3.5;
    // Two boards per plank row, split at `joint`: each has its own tone and grain.
    const board = [0, 1].map((half) => {
      const id = plank * 2 + half;
      return {
        tone: 0.9 + hash(id, 3, seed) * 0.2,
        // long streaks along x: few cells across, many down
        streak: new RowNoise(ny * planks * 22, seed + id * 17, 5, planks * 22),
        fine: new RowNoise(ny * planks * 60, seed + 5 + id, 24, planks * 60),
        wave: new RowNoise(ny * planks * 2, seed + 9 + id, 3, planks * 2),
        ring: (dy / plankH) * (5 + hash(id, 5, seed) * 4) * Math.PI * 2,
      };
    });
    for (let x = 0; x < size; x++) {
      const xs = (x - joint + size) % size;
      const B = board[!joints || xs < split ? 0 : 1];
      const nx = x / size;
      const streak = B.streak.at(nx * 5);
      const fine = B.fine.at(nx * 24);
      const wave = B.wave.at(nx * 3);
      const rings = 0.5 + 0.5 * Math.sin(B.ring + wave * 5);
      let t = 0.5 * streak + 0.22 * fine + 0.28 * rings;
      t = Math.max(0, Math.min(1, (t - 0.2) * 1.5));
      let k = B.tone;
      if (edge || (joints && (xs < 1.5 || Math.abs(xs - split) < 1.5))) k *= 0.6;
      else if (near) k *= 0.88;
      const i = (y * size + x) * 4;
      data[i] = Math.min(255, (light[0] + (dark[0] - light[0]) * t) * k);
      data[i + 1] = Math.min(255, (light[1] + (dark[1] - light[1]) * t) * k);
      data[i + 2] = Math.min(255, (light[2] + (dark[2] - light[2]) * t) * k);
      data[i + 3] = 255;
    }
  }
  return data;
}

function pixelCanvas(w: number, h: number, data: ArrayLike<number>): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  img.data.set(data);
  ctx.putImageData(img, 0, 0);
  return c;
}

/** The procedural wood pictures (the slow part of the materials: every pixel is worked out). */
const WOODS = {
  light: () => pixelCanvas(256, 256, woodPixels(256, 256, [236, 205, 160], [196, 150, 98], 11, { lines: 9 })),
  mid: () => pixelCanvas(256, 256, woodPixels(256, 256, [205, 160, 108], [150, 102, 60], 23, { lines: 8 })),
  dark: () => pixelCanvas(256, 256, woodPixels(256, 256, [128, 84, 52], [78, 48, 28], 31, { lines: 10 })),
  grain: () => pixelCanvas(256, 256, woodPixels(256, 256, [255, 255, 255], [228, 224, 218], 41, { lines: 7 })),
  table: () => pixelCanvas(TABLE_PX, TABLE_PX, tableRows()),
};
// long boards running the length of the table, no end joints
const TABLE_PX = 1024;
const tableRows = (data?: Uint8ClampedArray, from?: number, to?: number) => tablePixels(TABLE_PX, 4, [172, 122, 78], [118, 76, 46], 53, false, data, from, to);
type WoodId = keyof typeof WOODS;
const woodMade = new Map<WoodId, HTMLCanvasElement>();
export function wood(id: WoodId): HTMLCanvasElement {
  let c = woodMade.get(id);
  if (!c) woodMade.set(id, (c = WOODS[id]()));
  return c;
}

/**
 * The wood pictures not made yet, in small steps (the table top in bands of rows), so the start
 * can answer taps in between. main.tsx runs them while the 3D code is still downloading.
 */
export function woodSteps(): (() => void)[] {
  if (used) return [];
  // (the materials may take the pictures meanwhile: a vehicle picture in the menus needs them)
  const steps = (['light', 'mid', 'dark', 'grain'] as const).filter((id) => !woodMade.has(id)).map((id) => () => void (used || wood(id)));
  if (woodMade.has('table')) return steps;
  const data = new Uint8ClampedArray(TABLE_PX * TABLE_PX * 4);
  const bands = 4;
  const rows = TABLE_PX / bands;
  for (let k = 0; k < bands; k++)
    steps.push(() => {
      if (used || woodMade.has('table')) return;
      tableRows(data, k * rows, (k + 1) * rows);
      if (k === bands - 1) woodMade.set('table', pixelCanvas(TABLE_PX, TABLE_PX, data));
    });
  return steps;
}

/** The materials have their textures: the pictures are theirs now. */
export function woodDone(): void {
  used = true;
  woodMade.clear();
}
let used = false;

