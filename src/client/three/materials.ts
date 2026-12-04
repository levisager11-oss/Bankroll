// Procedural textures (wood grain, table planks) and shared materials. Everything is drawn
// in the browser: no image files, no requests.
import * as THREE from 'three';

function hash(x: number, y: number, s: number): number {
  let h = (x * 374761393 + y * 668265263 + s * 982451653) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function noise(x: number, y: number, s: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi, s);
  const b = hash(xi + 1, yi, s);
  const c = hash(xi, yi + 1, s);
  const d = hash(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x: number, y: number, s: number): number {
  return noise(x, y, s) * 0.6 + noise(x * 2.1, y * 2.1, s + 1) * 0.28 + noise(x * 4.3, y * 4.3, s + 2) * 0.12;
}

type RGB = [number, number, number];

/** Wood grain running along x. `planks` > 0 draws plank seams across y. */
function woodCanvas(w: number, h: number, light: RGB, dark: RGB, seed: number, opts: { lines: number; planks?: number } = { lines: 26 }): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const plankH = opts.planks ? h / opts.planks : 0;
  for (let y = 0; y < h; y++) {
    const plank = plankH ? Math.floor(y / plankH) : 0;
    const shift = plankH ? hash(plank, 7, seed) * 1000 : 0;
    const tone = plankH ? 0.86 + hash(plank, 3, seed) * 0.22 : 1;
    for (let x = 0; x < w; x++) {
      const nx = (x + shift) / w;
      const ny = y / h;
      const warp = fbm(nx * 3, ny * 6, seed) * 3.2;
      const g = Math.sin((ny * opts.lines + warp) * Math.PI * 2);
      const fine = noise(nx * 140, ny * 9, seed + 5);
      let t = 0.5 + 0.32 * g + 0.18 * (fine - 0.5);
      t = Math.max(0, Math.min(1, t));
      t = t * t;
      let r = light[0] + (dark[0] - light[0]) * t;
      let gg = light[1] + (dark[1] - light[1]) * t;
      let b = light[2] + (dark[2] - light[2]) * t;
      r *= tone;
      gg *= tone;
      b *= tone;
      if (plankH) {
        const dy = y % plankH;
        if (dy < 2 || dy > plankH - 2) {
          r *= 0.55;
          gg *= 0.55;
          b *= 0.55;
        }
      }
      const i = (y * w + x) * 4;
      img.data[i] = Math.min(255, r);
      img.data[i + 1] = Math.min(255, gg);
      img.data[i + 2] = Math.min(255, b);
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** Value noise that repeats every `px` by `py` cells, so the texture tiles without a seam. */
function pnoise(x: number, y: number, s: number, px: number, py: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const x0 = ((xi % px) + px) % px;
  const y0 = ((yi % py) + py) % py;
  const x1 = (x0 + 1) % px;
  const y1 = (y0 + 1) % py;
  const a = hash(x0, y0, s);
  const b = hash(x1, y0, s);
  const c = hash(x0, y1, s);
  const d = hash(x1, y1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** The table top: straight-grained planks with staggered end joints. Tiles in both directions. */
function tableCanvas(size: number, planks: number, light: RGB, dark: RGB, seed: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const plankH = size / planks;
  for (let y = 0; y < size; y++) {
    const plank = Math.floor(y / plankH);
    const dy = y - plank * plankH;
    const joint = Math.floor(hash(plank, 11, seed) * size);
    for (let x = 0; x < size; x++) {
      // Two boards per plank row, split at `joint`: each has its own tone and grain.
      const xs = (x - joint + size) % size;
      const half = xs < size * (0.42 + hash(plank, 13, seed) * 0.16) ? 0 : 1;
      const id = plank * 2 + half;
      const tone = 0.9 + hash(id, 3, seed) * 0.2;
      const nx = x / size;
      const ny = y / size;
      // Long streaks along x: few cells across, many down.
      const streak = pnoise(nx * 5, ny * planks * 22, seed + id * 17, 5, planks * 22);
      const fine = pnoise(nx * 24, ny * planks * 60, seed + 5 + id, 24, planks * 60);
      const wave = pnoise(nx * 3, ny * planks * 2, seed + 9 + id, 3, planks * 2);
      const rings = 0.5 + 0.5 * Math.sin((dy / plankH) * (5 + hash(id, 5, seed) * 4) * Math.PI * 2 + wave * 5);
      let t = 0.5 * streak + 0.22 * fine + 0.28 * rings;
      t = Math.max(0, Math.min(1, (t - 0.2) * 1.5));
      let k = tone;
      if (dy < 1.5 || dy > plankH - 1.5 || xs < 1.5 || Math.abs(xs - size * (0.42 + hash(plank, 13, seed) * 0.16)) < 1.5) k *= 0.6;
      else if (dy < 3.5 || dy > plankH - 3.5) k *= 0.88;
      const i = (y * size + x) * 4;
      img.data[i] = Math.min(255, (light[0] + (dark[0] - light[0]) * t) * k);
      img.data[i + 1] = Math.min(255, (light[1] + (dark[1] - light[1]) * t) * k);
      img.data[i + 2] = Math.min(255, (light[2] + (dark[2] - light[2]) * t) * k);
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

const textures: THREE.Texture[] = [];

/** All textures made here (re-uploaded after a lost WebGL context). */
export function allTextures(): THREE.Texture[] {
  return textures;
}

export function canvasTexture(c: HTMLCanvasElement, repeat = 1, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  textures.push(t);
  return t;
}

let cache: Materials | null = null;

export interface Materials {
  woodLight: THREE.MeshStandardMaterial;
  woodMid: THREE.MeshStandardMaterial;
  woodDark: THREE.MeshStandardMaterial;
  table: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  tire: THREE.MeshStandardMaterial;
  cream: THREE.MeshStandardMaterial;
  sign: THREE.MeshStandardMaterial;
  metal: THREE.MeshStandardMaterial;
  lamp: THREE.MeshStandardMaterial;
  roof: THREE.MeshStandardMaterial;
  towerPaint: THREE.MeshStandardMaterial;
  boardEdge: THREE.MeshStandardMaterial;
  pip: THREE.MeshStandardMaterial;
  paintGrain: THREE.Texture;
  paint(color: string): THREE.MeshStandardMaterial;
}

export function materials(): Materials {
  if (cache) return cache;
  const light = canvasTexture(woodCanvas(256, 256, [236, 205, 160], [196, 150, 98], 11, { lines: 9 }));
  const mid = canvasTexture(woodCanvas(256, 256, [205, 160, 108], [150, 102, 60], 23, { lines: 8 }));
  const dark = canvasTexture(woodCanvas(256, 256, [128, 84, 52], [78, 48, 28], 31, { lines: 10 }));
  const grain = canvasTexture(woodCanvas(256, 256, [255, 255, 255], [228, 224, 218], 41, { lines: 7 }));
  const tableTex = canvasTexture(tableCanvas(1024, 6, [172, 122, 78], [118, 76, 46], 53), 5);
  const paints = new Map<string, THREE.MeshStandardMaterial>();
  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);
  cache = {
    woodLight: std({ map: light, roughness: 0.62 }),
    woodMid: std({ map: mid, roughness: 0.6 }),
    woodDark: std({ map: dark, roughness: 0.6 }),
    table: std({ map: tableTex, roughness: 0.58, color: 0xd8c2a8 }),
    glass: std({ color: 0x1f3346, roughness: 0.22, metalness: 0.15 }),
    tire: std({ color: 0x2c2724, roughness: 0.85 }),
    cream: std({ color: 0xf4ead6, map: grain, roughness: 0.5 }),
    sign: std({ color: 0xf6c94a, map: grain, roughness: 0.45, emissive: 0x2a1c00, emissiveIntensity: 0.2 }),
    metal: std({ color: 0xc8c3ba, roughness: 0.35, metalness: 0.55 }),
    lamp: std({ color: 0xfff4d6, roughness: 0.3, emissive: 0xffe9b0, emissiveIntensity: 0.35 }),
    roof: std({ color: 0x3f8f5a, map: grain, roughness: 0.5 }),
    towerPaint: std({ color: 0xb8423a, map: grain, roughness: 0.48 }),
    boardEdge: std({ color: 0x2f4c3c, roughness: 0.8 }),
    pip: std({ color: 0x2a1a10, roughness: 0.7 }),
    paintGrain: grain,
    paint(color: string) {
      let m = paints.get(color);
      if (!m) {
        m = std({ color: new THREE.Color(color), map: grain, roughness: 0.42, metalness: 0.02 });
        paints.set(color, m);
      }
      return m;
    },
  };
  return cache;
}
