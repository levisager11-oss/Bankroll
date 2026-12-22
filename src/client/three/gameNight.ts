// The table the board lies on: a real table with an edge and chairs, a cloth or mat under the board,
// and the things of a game night round it (the bank, the lid of the game, the score pad, notes,
// played cards, the rules) together with what belongs to the room of this board (props.ts).
// Everything is built in code and laid out relative to the board, never on it. Still parts are
// merged into a few meshes and repeated things (bank notes) are instanced. Nothing here moves.
import * as THREE from 'three';
import type { BoardId } from '../../engine/types';
import type { Lang } from '../core/profile';
import { Batch } from './batch';
import { spareBuilding } from './buildings';
import { dice, Kit, type V3 } from './kit';
import { materials, PaintedTexture } from './materials';
import { BILL_EDGE, drawBills, drawBooklet, drawBoxSide, drawCardFace, drawLid, drawMat, drawPad } from './propArt';
import { PROPS } from './props';
import { of, stuff, stuffMaterial, type Stuff } from './stuff';

/** The floor, far below the table top (y = 0 is the table top; 1 unit is about 4 cm). */
export const FLOOR_Y = -19;
/** Lowest camera pitch: low enough to see the room, high enough that props never hide the board. */
export const MIN_PITCH = 0.3;
/** Things stand on the cloth, not in it. */
const ON = 0.024;

// ---------- geometry helpers ----------

/** A rounded-rectangle slab (table top): top face at y = 0, world-unit UVs. */
function slab(hx: number, hz: number, r: number, depth: number, bevel: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-hx + r, -hz);
  s.lineTo(hx - r, -hz);
  s.quadraticCurveTo(hx, -hz, hx, -hz + r);
  s.lineTo(hx, hz - r);
  s.quadraticCurveTo(hx, hz, hx - r, hz);
  s.lineTo(-hx + r, hz);
  s.quadraticCurveTo(-hx, hz, -hx, hz - r);
  s.lineTo(-hx, -hz + r);
  s.quadraticCurveTo(-hx, -hz, -hx + r, -hz);
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 8 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, -(depth + bevel), 0);
  return g;
}

/** A flat picture lying face up. */
const sheet = (w: number, d: number) => new THREE.PlaneGeometry(w, d);

// ---------- the look of each room's table ----------

interface TableStyle {
  /** Half the size of the cloth for a board of half size h (on a table of hx by hz), and how round its corners are. */
  mat: (h: number, hx: number, hz: number) => [number, number, number];
  rough: number;
  /** Tassels at the two ends of a runner. */
  fringe?: number;
  /** A band of light round the edge. */
  glow?: number;
  leg: Stuff;
  chair: Stuff;
  seat: Stuff;
  /** The box with the bank: its wood and its felt. */
  box: Stuff;
  felt: number;
}
const wood = (c: number, r = 0.5) => of('wood', c, { r });
const STYLE: Record<BoardId, TableStyle> = {
  compact: { mat: (h) => [h + 2.7, h + 2.5, 0.25], rough: 0.92, leg: wood(0xe8dcc4, 0.6), chair: wood(0xe8dcc4, 0.6), seat: of('cloth', 0x5a8ac0), box: wood(0xb87f4a), felt: 0x2c6b8a },
  big: { mat: (h) => [h + 2.2, h + 2.2, 0.9], rough: 0.95, leg: of('metal', 0x3a3a40, { r: 0.4 }), chair: wood(0x5a3a26), seat: of('cloth', 0x8a4a2a, { r: 0.6 }), box: wood(0x6a3f26), felt: 0x1f5a3e },
  seaside: { mat: (h, hx) => [hx - 1.1, h - 0.5, 0.05], rough: 0.95, fringe: 0xf4ecd8, leg: wood(0xf0ece0, 0.6), chair: wood(0xf0ece0, 0.6), seat: of('cloth', 0x2f9ab0), box: wood(0xd8b080), felt: 0x1f7f95 },
  ski: { mat: (h, hx) => [hx - 1.1, h - 0.4, 0.05], rough: 1, fringe: 0xb82f36, leg: wood(0x7a4a2a, 0.6), chair: wood(0x7a4a2a, 0.6), seat: of('knit', 0xb84038), box: wood(0x8a5430), felt: 0x8f3440 },
  tech: { mat: (h) => [h + 3.4, h + 2.6, 0.5], rough: 0.6, glow: 0x9a4cff, leg: of('metal', 0x2a2c38, { r: 0.4 }), chair: of('plain', 0x23253a, { r: 0.5 }), seat: of('cloth', 0xc23a90), box: of('plain', 0x2b2d3e, { r: 0.4 }), felt: 0x4b2e83 },
};

// ---------- materials ----------

/** Regions of the print atlas (pixels of a 2048 x 768 sheet): everything printed on paper or card. */
const AW = 2048;
const AH = 768;
const ATLAS: Record<string, [number, number, number, number]> = {
  lid: [0, 0, 1024, 640],
  side: [0, 640, 1024, 128],
  pad: [1024, 0, 512, 704],
  booklet: [1536, 0, 512, 384],
  news: [1536, 384, 256, 372],
  luck: [1792, 384, 256, 372],
};

function drawAtlas(c: HTMLCanvasElement, lang: Lang, board: BoardId): void {
  const ctx = c.getContext('2d')!;
  const k = c.width / AW;
  ctx.fillStyle = '#e9dcc0';
  ctx.fillRect(0, 0, c.width, c.height);
  const parts: Record<string, (x: HTMLCanvasElement) => void> = {
    lid: (x) => drawLid(x, lang, board),
    side: (x) => drawBoxSide(x, board),
    pad: drawPad,
    booklet: (x) => drawBooklet(x, lang),
    news: (x) => drawCardFace(x, 'news', lang, 4),
    luck: (x) => drawCardFace(x, 'luck', lang, 8),
  };
  for (const [name, [x, y, w, h]] of Object.entries(ATLAS)) {
    const sub = document.createElement('canvas');
    sub.width = Math.max(8, Math.round(w * k));
    sub.height = Math.max(8, Math.round(h * k));
    parts[name](sub);
    ctx.drawImage(sub, Math.round(x * k), Math.round(y * k));
    sub.width = sub.height = 1;
  }
}

/** Texture rectangle [u0, v0, u1, v1] of an atlas region (flipY), a little inside its edges. */
function region(name: string): [number, number, number, number] {
  const [x, y, w, h] = ATLAS[name];
  const e = 1.5;
  return [(x + e) / AW, 1 - (y + h - e) / AH, (x + w - e) / AW, 1 - (y + e) / AH];
}

interface PropMats {
  table: THREE.MeshStandardMaterial;
  /** Everything printed (box, pad, booklet, cards), from one atlas. */
  print: THREE.MeshStandardMaterial;
  mat: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  bills: THREE.MeshStandardMaterial;
  band: THREE.MeshStandardMaterial;
  painted: Record<'print' | 'bills' | 'mat', PaintedTexture>;
}

function propMaterials(scale: number, aniso: number, lang: Lang): PropMats {
  const M = materials();
  const px = (n: number) => Math.max(64, Math.round(n * scale));
  const P = (w: number, h: number, draw: (c: HTMLCanvasElement) => void) => new PaintedTexture(px(w), px(h), draw, { anisotropy: aniso });
  const painted = {
    print: P(AW, AH, (c) => drawAtlas(c, lang, 'big')),
    bills: P(1024, 1024, drawBills),
    mat: P(1024, 1024, () => {}),
  };
  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);
  const bills = std({ map: painted.bills.tex, roughness: 0.82 });
  // each note instance picks its cell of the atlas
  bills.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aCell;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n  vMapUv = (vMapUv + vec2(mod(aCell, 2.0), floor(aCell / 2.0 + 0.01))) * vec2(0.5, 1.0 / 3.0);');
  };
  bills.customProgramCacheKey = () => 'bank-notes';
  M.table.map!.repeat.set(1 / 20, 1 / 8);
  return {
    table: M.table,
    print: std({ map: painted.print.tex, roughness: 0.62 }),
    mat: std({ map: painted.mat.tex, roughness: 0.92 }),
    glass: stuffMaterial({ transparent: true, opacity: 0.2, depthWrite: false }),
    bills,
    band: std({ color: 0xf2e6c4, map: M.paintGrain, roughness: 0.8 }),
    painted,
  };
}

// ---------- the bank notes (instanced) ----------

/** A unit box whose top shows a note and whose sides show stacked paper edges. */
function noteGeometry(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1, 1, 1);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const e = BILL_EDGE;
  for (let f = 0; f < 6; f++)
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      const u = uv.getX(k);
      const v = uv.getY(k);
      if (f === 2 || f === 3) uv.setXY(k, 0.01 + u * 0.98, e + 0.01 + v * (1 - e - 0.02));
      else uv.setXY(k, f < 2 ? u * 0.25 : u, 0.01 + v * (e - 0.02));
    }
  return g;
}

interface Note {
  m: THREE.Matrix4;
  cell: number;
}

// ---------- the props ----------

type Rect = { x: number; z: number; hw: number; hd: number; yaw: number; name: string };

export class GameNight {
  readonly group = new THREE.Group();
  private M: PropMats;
  private built: THREE.Object3D[] = [];
  private casters: THREE.Object3D[] = [];
  private board: BoardId = 'big';
  hx = 20;
  hz = 16;
  triangles = 0;
  private shadows = true;

  constructor(scale: number, aniso: number, private lang: Lang) {
    this.M = propMaterials(scale, aniso, lang);
    this.group.name = 'game-night';
  }

  setLang(l: Lang): void {
    if (l === this.lang) return;
    this.lang = l;
    this.M.painted.print.redraw((c) => drawAtlas(c, l, this.board));
  }

  /** Props stop casting shadows (a step down when frames are slow). */
  setShadows(on: boolean): void {
    this.shadows = on;
    for (const o of this.casters) o.castShadow = on;
  }

  /** GPU bytes of the props' textures. */
  get textureBytes(): number {
    return Object.values(this.M.painted).reduce((a, p) => a + p.bytes, 0);
  }

  /** Lay everything out around a board of edge length S. */
  build(S: number, board: BoardId): void {
    for (const o of this.built) {
      this.group.remove(o);
      (o as THREE.Mesh).geometry?.dispose();
      (o as THREE.InstancedMesh).dispose?.();
    }
    this.built = [];
    this.casters = [];
    this.board = board;
    const T = STYLE[board];
    const h = S / 2;
    const M = this.M;
    const B = new Batch();
    const K = new Kit();
    const G = new Kit();
    const PR = M.print;
    B.noShadow.add(M.table);
    const notes: Note[] = [];
    const bands: THREE.Matrix4[] = [];
    const rects: Rect[] = [];
    const hx = (this.hx = h + 11.4);
    const hz = (this.hz = h + 9);
    const R = dice(77);
    const foot = (name: string, x: number, z: number, hw: number, hd: number, yaw: number) => rects.push({ name, x, z, hw, hd, yaw });
    /** Place printed and built parts together. */
    const at = (pos: V3, yaw: number, fn: () => void) => B.in({ x: pos[0], y: pos[1], z: pos[2], ry: yaw }, () => void K.in(pos, [0, yaw, 0], fn));

    // --- the table: a thick top with a rounded edge, legs and an apron ---
    B.add(slab(hx, hz, 1.6, 0.6, 0.22), M.table, {});
    const legH = -FLOOR_Y - 0.8;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) K.box([1.5, legH, 1.5], [sx * (hx - 2.6), FLOOR_Y + legH / 2, sz * (hz - 2.6)], T.leg, { edge: 0.12, grain: 0.4 });
    for (const sz of [-1, 1]) K.box([hx * 2 - 5.4, 2.2, 0.5], [0, -1.9, sz * (hz - 2.6)], T.leg, { edge: 0.06, grain: 0.4 });
    for (const sx of [-1, 1]) K.box([0.5, 2.2, hz * 2 - 5.4], [sx * (hx - 2.6), -1.9, 0], T.leg, { edge: 0.06, grain: 0.4 });

    // --- chairs pulled up to the table, one on each side ---
    const chair = (x: number, z: number, yaw: number) =>
      K.in([x, 0, z], [0, yaw, 0], () => {
        const seatY = FLOOR_Y + 11.4;
        const W = T.chair;
        const o = { edge: 0.1, grain: 0.4 };
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) K.cyl(0.5, 0.34, 11, [sx * 4.2, FLOOR_Y, sz * 4.2], W, { seg: 12, grain: 0.4 });
          K.rod([sx * 4.3, seatY, 4.6], [sx * 4.5, seatY + 12.4, 6.0], 0.45, W, { seg: 12, r2: 0.36, grain: 0.4 });
        }
        K.box([10.2, 0.8, 10], [0, seatY, 0], W, { edge: 0.25, grain: 0.4 });
        K.box([9.2, 1.0, 8.8], [0, seatY + 0.75, -0.2], T.seat, { edge: 0.42, loc: T.seat.k === 'knit' ? (p) => [p.x * 1.6, p.z * 1.6, 0] : undefined, grain: 0.3 });
        for (const dy of [3.6, 6.4, 9.2]) K.box([8.6, 1.2, 0.45], [0, seatY + dy, 4.75 + dy * 0.11], W, { rot: [0.11, 0, 0], ...o });
        K.box([10.4, 1.9, 0.8], [0, seatY + 12.2, 6.0], W, { rot: [0.11, 0, 0], edge: 0.25, grain: 0.4 });
      });
    chair(1, hz + 3.6, 0);
    chair(-3, -hz - 3.6, Math.PI);
    chair(-hx - 3.6, 1, -Math.PI / 2);
    chair(hx + 3.6, -1, Math.PI / 2);

    // --- the cloth, runner or mat the board lies on ---
    const [mx, mz, round] = T.mat(h, hx, hz);
    M.painted.mat.redraw((c) => drawMat(c, board, mx, mz));
    M.mat.roughness = T.rough;
    const cloth = slab(mx, mz, round, 0.012, 0.005).translate(0, 0.02, 0);
    const uv = cloth.attributes.uv as THREE.BufferAttribute;
    const cp = cloth.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (cp.getX(i) / mx + 1) / 2, (1 - cp.getZ(i) / mz) / 2);
    B.noShadow.add(M.mat);
    B.add(cloth, M.mat, {});
    if (T.fringe !== undefined) {
      const F = of('knit', T.fringe);
      const n = Math.round(mz / 0.17);
      for (const sx of [-1, 1])
        for (let i = 0; i < n; i++) {
          const z = -mz + ((i + 0.5) / n) * mz * 2;
          const w = (R() - 0.5) * 0.16;
          K.rod([sx * mx, 0.03, z], [sx * (mx + 0.62), 0.03, z + w], 0.045, F, { seg: 5, r2: 0.06 });
        }
    }
    if (T.glow !== undefined) {
      const pts: V3[] = [];
      for (const [cx, cz, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]])
        for (let i = 0; i <= 5; i++) {
          const a = (a0 + i / 5) * (Math.PI / 2);
          pts.push([cx * (mx - round) + Math.cos(a) * (round + 0.02), 0.03, cz * (mz - round) + Math.sin(a) * (round + 0.02)]);
        }
      K.tube(pts, 0.035, of('neon', T.glow, { g: 0.4 }), { seg: 6, closed: true, res: 160, paint: (p, _n, c) => c.setHSL((0.5 + 0.2 * Math.sin(p.x * 0.28 + p.z * 0.2) + 0.28) % 1, 0.95, 0.55) });
    }

    // --- the bank: a wooden box with felt wells for the notes and the spare buildings ---
    const tray = { x: h + 1.75 + 2.6, z: 0.6 };
    foot('bank', tray.x, tray.z, 2.6, 4.2, 0);
    at([tray.x, ON, tray.z], 0, () => {
      const H = 0.95;
      const t = 0.18;
      const F = of('cloth', T.felt);
      const f = { edge: 0.035 };
      for (const sz of [-1, 1]) K.box([5.2, H, t], [0, H / 2, sz * (4.2 - t / 2)], T.box, f);
      for (const sx of [-1, 1]) K.box([t, H, 8.4 - t * 2], [sx * (2.6 - t / 2), H / 2, 0], T.box, f);
      const brass = of('metal', 0xe0ae4a, { r: 0.26 });
      for (const sx of [-1, 1])
        for (const sz of [-1, 1]) {
          K.box([0.5, 0.06, 0.5], [sx * 2.37, H, sz * 3.97], brass, { edge: 0.02 });
          K.box([0.5, 0.5, 0.03], [sx * 2.37, H - 0.24, sz * 4.21], brass, { edge: 0.01 });
          K.box([0.03, 0.5, 0.5], [sx * 2.61, H - 0.24, sz * 3.97], brass, { edge: 0.01 });
        }
      K.box([5.2 - t * 2, 0.12, 8.4 - t * 2], [0, 0.06, 0], F, { edge: 0 });
      const ins = 0.84;
      const ix = 2.6 - t;
      const iz = 4.2 - t;
      const colW = (ix * 2) / 3;
      for (const x of [-colW / 2, colW / 2]) K.box([0.08, ins - 0.12, 6.7], [x, 0.12 + (ins - 0.12) / 2, -iz + 3.35], F, { edge: 0.03 });
      for (const z of [-iz + 3.3, -iz + 6.7]) K.box([ix * 2, ins - 0.12, 0.08], [0, 0.12 + (ins - 0.12) / 2, z], F, { edge: 0.03 });
      // stacks of notes in the wells, banded, a loose note or two on top
      let cell = 0;
      for (const row of [0, 1])
        for (const col of [0, 1, 2]) {
          const cx = -ix + colW * (col + 0.5);
          const cz = -iz + 1.65 + row * 3.4;
          const hs = 0.26 + R() * 0.32;
          const yaw = Math.PI / 2 + (R() - 0.5) * 0.04;
          notes.push({ m: B.frame({ x: cx, y: 0.12 + hs / 2, z: cz, ry: yaw, sx: 3.0, sy: hs, sz: 1.4 }), cell });
          bands.push(B.frame({ x: cx, y: 0.12 + hs / 2, z: cz + (R() - 0.5) * 0.3, ry: yaw, sx: 0.36, sy: hs + 0.025, sz: 1.44 }));
          for (let k = 0; k < 1 + Math.floor(R() * 2); k++) notes.push({ m: B.frame({ x: cx + (R() - 0.5) * 0.08, y: 0.13 + hs + 0.016 * k, z: cz + (R() - 0.5) * 0.12, ry: yaw + (R() - 0.5) * 0.06, sx: 3.0, sy: 0.014, sz: 1.4 }), cell });
          cell++;
        }
      // spare buildings of this board in their strip
      const z0 = -iz + 6.7 + (iz * 2 - 6.7) / 2;
      const cols = ['#d9443c', '#2f6fd8', '#efc12f', '#3c9a48', '#f4efe4', '#8a4fc8'];
      for (let i = 0; i < 11; i++) {
        const tip = i % 4 === 2;
        K.put(spareBuilding(board, 'shop', i % 4, cols[(i * 5) % 6]), [-ix + 0.34 + (i % 6) * 0.44, 0.12 + (tip ? 0.09 : 0), z0 + (i < 6 ? -0.32 : 0.28) + (R() - 0.5) * 0.08], [0, R() * 6.28, tip ? Math.PI / 2 : 0], 1.35);
      }
      for (let i = 0; i < 3; i++) K.put(spareBuilding(board, 'tower', 0, cols[i]), [ix - 0.36 - i * 0.52, 0.12, z0 + (i % 2 ? 0.22 : -0.16)], [0, 0.4 * i, 0], 1.15);
    });

    // --- the lid of the game, cover up, in the corner beyond the bank ---
    const lid = { x: h + 6.0, z: -h - 4.8, yaw: 0.3 };
    foot('lid', lid.x, lid.z, 4.3, 2.7, lid.yaw);
    at([lid.x, ON, lid.z], lid.yaw, () => {
      K.box([8.6, 0.9, 5.4], [0, 0.45, 0], of('paper', 0x1f5a3e), { edge: 0.05 });
      B.add(sheet(8.52, 5.32), PR, { y: 0.903, rx: -Math.PI / 2, uv: region('lid') });
      for (const sz of [-1, 1]) B.add(sheet(8.5, 0.82), PR, { y: 0.45, z: sz * 2.703, ry: sz < 0 ? Math.PI : 0, uv: region('side') });
      for (const sx of [-1, 1]) B.add(sheet(5.3, 0.82), PR, { y: 0.45, x: sx * 4.303, ry: (sx * Math.PI) / 2, uv: region('side') });
    });

    // --- banded bricks of notes, as if the banker just counted them out ---
    const bricks = { x: h + 3.2, z: h + 3.4, yaw: 0.45 };
    foot('bricks', bricks.x, bricks.z, 2.0, 1.9, bricks.yaw);
    B.in({ x: bricks.x, y: ON, z: bricks.z, ry: bricks.yaw }, () => {
      const list: [number, number, number, number][] = [[-0.2, 0, -0.75, 3], [0.15, 0, 0.8, 5], [0.0, 1, -0.6, 4]];
      for (const [x, layer, z, cell] of list) {
        const hs = 0.3;
        const y = layer * 0.31 + hs / 2;
        const yaw = (R() - 0.5) * 0.25;
        notes.push({ m: B.frame({ x, y, z, ry: yaw, sx: 3.1, sy: hs, sz: 1.42 }), cell });
        bands.push(B.frame({ x, y, z, ry: yaw, sx: 0.36, sy: hs + 0.025, sz: 1.46 }));
      }
    });

    // --- loose notes: a player's cash fanned out by the board ---
    const fan = (x: number, z: number, yaw: number, cells: number[]) =>
      B.in({ x, y: ON, z, ry: yaw }, () => {
        cells.forEach((cell, i) => {
          const a = (i - (cells.length - 1) / 2) * 0.22;
          const c = Math.cos(a);
          const s = Math.sin(a);
          notes.push({ m: B.frame({ x: 1.3 * c, y: 0.008 + i * 0.016, z: -1.3 * s, ry: a, sx: 3.1, sy: 0.014, sz: 1.42 }), cell });
        });
      });
    fan(-h - 2.7, 2.6, Math.PI / 2 + 0.25, [0, 1, 1, 3, 2, 5]);
    foot('fan-left', -h - 2.6, 1.6, 1.9, 2.2, 0);
    fan(h + 0.65, -5.6, -0.1, [2, 0]);
    foot('notes-right', h + 2.0, -5.65, 1.7, 1.0, 0);

    // --- the score pad and a pencil on the near side ---
    const pad = { x: -2.6, z: h + 5.6, yaw: 0.12 };
    foot('pad', pad.x, pad.z, 2.0, 2.75, pad.yaw);
    at([pad.x, ON, pad.z], pad.yaw, () => {
      K.box([4.0, 0.22, 5.4], [0, 0.11, 0], of('paper', 0xf6f0e0), { edge: 0.01 });
      B.add(sheet(3.96, 5.0), PR, { y: 0.223, z: 0.18, rx: -Math.PI / 2, uv: region('pad') });
      K.box([4.08, 0.3, 0.45], [0, 0.15, -2.5], of('cloth', 0xb8423a), { edge: 0.05 });
      for (let i = 0; i < 17; i++) K.ring(0.13, 0.025, [-1.8 + i * 0.225, 0.24, -2.72], of('metal', 0xd9dde2, { r: 0.2 }), { rot: [0, 0, Math.PI / 2], seg: 12, tube: 5 });
    });
    const pencil = { x: 2.4, z: h + 5.2, yaw: 0.45 };
    foot('pencil', pencil.x, pencil.z, 3.3, 0.2, pencil.yaw);
    K.in([pencil.x, ON, pencil.z], [0, pencil.yaw, 0], () => {
      const r = 0.17;
      const y = 0.15;
      const hex = new THREE.CylinderGeometry(r, r, 4.9, 6).toNonIndexed();
      hex.computeVertexNormals();
      K.add(hex, [0.1, y, 0], of('enamel', 0xf2c230, { r: 0.3, m: 0 }), { rot: [0, 0, Math.PI / 2] });
      K.rod([-2.76, y, 0], [-2.34, y, 0], r * 1.04, of('metal', 0xd8c08a, { r: 0.3 }), { seg: 16 });
      K.rod([-3.16, y, 0], [-2.76, y, 0], r * 0.98, of('plain', 0xe8899a, { r: 0.8 }), { seg: 16 });
      K.rod([2.55, y, 0], [3.25, y, 0], r, wood(0xe8c89a), { seg: 10, r2: 0.045 });
      K.rod([3.25, y, 0], [3.42, y, 0], 0.045, of('plain', 0x2a2a2e, { r: 0.4 }), { seg: 8, r2: 0.005 });
    });

    // --- the far side: played cards, the rules ---
    const cards = (x: number, z: number, face: string, n: number, seed: number) => {
      const r = dice(seed);
      for (let i = 0; i < n; i++)
        at([x + (r() - 0.5) * 0.12, ON + 0.012 + i * 0.026, z + (r() - 0.5) * 0.12], (r() - 0.5) * 0.35, () => {
          K.box([1.1, 0.024, 1.6], [0, 0, 0], of('paper', 0xf6eedb), { edge: 0 });
          B.add(sheet(1.06, 1.56), PR, { y: 0.0135, rx: -Math.PI / 2, uv: region(face) });
        });
    };
    cards(1.7, -h - 1.6, 'news', 3, 1);
    cards(3.5, -h - 1.65, 'luck', 2, 2);
    foot('cards', 2.6, -h - 1.65, 1.75, 1.0, 0);
    const book = { x: -3.2, z: -h - 3.1, yaw: -0.12 };
    foot('booklet', book.x, book.z, 2.6, 1.9, book.yaw);
    at([book.x, ON, book.z], book.yaw, () => {
      K.box([5.2, 0.14, 3.8], [0, 0.07, 0], of('paper', 0xf6f0e0), { edge: 0.01 });
      B.add(sheet(5.16, 3.76), PR, { y: 0.143, rx: -Math.PI / 2, uv: region('booklet') });
    });

    // --- what belongs to the room ---
    const P = PROPS[board];
    const prop = (name: keyof typeof P, x: number, z: number, hw: number, hd: number, yaw: number) => {
      foot(name, x, z, hw, hd, yaw);
      K.in([x, ON, z], [0, yaw, 0], () => void G.in([x, ON, z], [0, yaw, 0], () => P[name](K, G)));
    };
    prop('cup', -h - 5.6, 3.3, 1.75, 1.75, 0);
    prop('glass', -h - 7.0, -0.1, 1.45, 1.45, 0.5);
    prop('plate', -h - 6.4, -4.4, 2.62, 2.62, 0.4);
    prop('corner', -h - 3.7, -h - 3.6, 3.0, 1.6, 0.7);
    prop('front', -h - 6.0, h + 4.6, 2.9, 2.2, 0.6);
    prop('tall', -h - 8.4, -h - 6.0, 1.7, 1.7, 0.3);
    prop('right', h + 6.9, h + 5.35, 3.3, 1.9, -0.5);

    // --- instanced: the notes and their paper bands ---
    const noteMesh = new THREE.InstancedMesh(noteGeometry(), M.bills, notes.length);
    const cellAttr = new Float32Array(notes.length);
    notes.forEach((n, i) => {
      noteMesh.setMatrixAt(i, n.m);
      cellAttr[i] = n.cell;
    });
    noteMesh.geometry.setAttribute('aCell', new THREE.InstancedBufferAttribute(cellAttr, 1));
    const bandMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), M.band, bands.length);
    bands.forEach((m, i) => bandMesh.setMatrixAt(i, m));
    for (const m of [noteMesh, bandMesh]) m.computeBoundingSphere();

    this.triangles = B.triangles + K.triangles + G.triangles + (noteMesh.count + bandMesh.count) * 12;
    const things = new THREE.Mesh(K.build(), stuff());
    const glass = new THREE.Mesh(G.build(), M.glass);
    glass.renderOrder = 3;
    for (const m of [things, noteMesh, bandMesh]) m.castShadow = m.receiveShadow = true;
    const meshes = B.build();
    this.built = [...meshes, things, noteMesh, bandMesh, ...(glass.geometry.attributes.position ? [glass] : [])];
    this.casters = [...meshes.filter((m) => m.castShadow), things, noteMesh, bandMesh];
    for (const o of this.built) this.group.add(o);
    M.painted.print.redraw((c) => drawAtlas(c, this.lang, board));
    this.setShadows(this.shadows);
    if (import.meta.env.DEV) this.check(rects, h);
  }

  /** Development check: no prop may lie on the board or hang over the table's edge. */
  private check(rects: Rect[], h: number): void {
    for (const r of rects) {
      const c = Math.cos(r.yaw);
      const s = Math.sin(r.yaw);
      const pts = [
        [-r.hw, -r.hd],
        [r.hw, -r.hd],
        [r.hw, r.hd],
        [-r.hw, r.hd],
      ].map(([u, v]) => [r.x + u * c + v * s, r.z - u * s + v * c]);
      const onBoard = pts.some(([x, z]) => Math.abs(x) < h + 0.3 && Math.abs(z) < h + 0.3);
      const off = pts.some(([x, z]) => Math.abs(x) > this.hx - 0.3 || Math.abs(z) > this.hz - 0.3);
      if (onBoard || off) console.warn(`[table] ${r.name} ${onBoard ? 'touches the board' : 'hangs over the edge'}`);
    }
  }
}
