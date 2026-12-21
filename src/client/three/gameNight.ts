// The game-night table around the board: a real table with an edge, standing in a dim room,
// and the things of a game night on it (the game box with the bank, the score pad, drinks,
// snacks, the rules, a phone). Everything is built in code and laid out relative to the board,
// never on it. Static parts are merged into one mesh per material; repeated things (bank
// notes, popcorn) are instanced. Nothing here moves, so it costs nothing while idle.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Lang } from '../core/profile';
import { Batch, matrixOf, type Place } from './batch';
import { materials, PaintedTexture } from './materials';
import { BILL_EDGE, BILLS, drawBills, drawBooklet, drawBoxSide, drawCardFace, drawCork, drawFloor, drawGlaze, drawLid, drawPad, drawRug, drawStraw, drawWindow, rng } from './propArt';

/** The floor, far below the table top (y = 0 is the table top; 1 unit is about 4 cm). */
export const FLOOR_Y = -19;
/** Lowest camera pitch: low enough to see the room, high enough that props never hide the board. */
export const MIN_PITCH = 0.58;

// ---------- geometry helpers ----------

/** Rounded boxes made during one build, by size: chair legs, spare shops… are the same shape many times. */
let boxes: Map<string, THREE.BufferGeometry> | null = null;

function rbox(w: number, h: number, d: number, r = 0.04, seg = 2): THREE.BufferGeometry {
  const key = `${w},${h},${d},${r},${seg}`;
  let g = boxes?.get(key);
  if (!g) {
    g = new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3));
    boxes?.set(key, g);
  }
  // the batch copies a part before placing it, so one shape can be added many times
  return g;
}

function cyl(rt: number, rb: number, h: number, seg = 24): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(rt, rb, h, seg);
}

/** Paint a whole geometry with one spot of a texture (e.g. the mug's handle in the glaze colour). */
function solidUV(g: THREE.BufferGeometry, u: number, v: number): THREE.BufferGeometry {
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u, v);
  return g;
}

function lathe(points: [number, number][], seg = 36): THREE.BufferGeometry {
  return new THREE.LatheGeometry(
    points.map(([r, y]) => new THREE.Vector2(r, y)),
    seg,
  );
}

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

// ---------- materials ----------

/** Regions of the print atlas (pixels of a 2048 x 1024 sheet): everything printed on paper or card. */
const ATLAS: Record<string, [number, number, number, number]> = {
  lid: [0, 0, 1024, 640],
  side: [0, 640, 1024, 128],
  pad: [1024, 0, 512, 704],
  booklet: [1536, 0, 512, 384],
  news: [1536, 384, 256, 372],
  luck: [1792, 384, 256, 372],
  cork: [1024, 704, 256, 256],
  straw: [1280, 704, 32, 256],
  glaze: [1312, 704, 16, 256],
};

function drawAtlas(c: HTMLCanvasElement, lang: Lang): void {
  const ctx = c.getContext('2d')!;
  const k = c.width / 2048;
  ctx.fillStyle = '#e9dcc0';
  ctx.fillRect(0, 0, c.width, c.height);
  const parts: Record<string, (x: HTMLCanvasElement) => void> = {
    lid: (x) => drawLid(x, lang),
    side: drawBoxSide,
    pad: drawPad,
    booklet: (x) => drawBooklet(x, lang),
    news: (x) => drawCardFace(x, 'news', lang, 4),
    luck: (x) => drawCardFace(x, 'luck', lang, 8),
    cork: drawCork,
    straw: drawStraw,
    glaze: drawGlaze,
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
  return [(x + e) / 2048, 1 - (y + h - e) / 1024, (x + w - e) / 2048, 1 - (y + e) / 1024];
}

interface PropMats {
  table: THREE.MeshStandardMaterial;
  /** Everything printed (box, pad, booklet, cards, cork, straw), from one atlas. */
  print: THREE.MeshStandardMaterial;
  /** Plain painted things, coloured per vertex. */
  plain: THREE.MeshStandardMaterial;
  glaze: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  bills: THREE.MeshStandardMaterial;
  band: THREE.MeshStandardMaterial;
  popcorn: THREE.MeshStandardMaterial;
  floor: THREE.MeshBasicMaterial;
  rug: THREE.MeshBasicMaterial;
  window: THREE.MeshBasicMaterial;
  painted: Record<string, PaintedTexture>;
}

function propMaterials(scale: number, aniso: number, lang: Lang): PropMats {
  const M = materials();
  const px = (n: number) => Math.max(64, Math.round(n * scale));
  const P = (w: number, h: number, draw: (c: HTMLCanvasElement) => void, o: { repeat?: boolean } = {}) => new PaintedTexture(px(w), px(h), draw, { anisotropy: aniso, ...o });
  const painted = {
    print: P(2048, 1024, (c) => drawAtlas(c, lang)),
    bills: P(1024, 1024, drawBills),
    rug: P(512, 384, drawRug),
    floor: P(512, 512, drawFloor, { repeat: true }),
    window: P(512, 320, drawWindow),
  };
  painted.floor.tex.repeat.set(16, 16);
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
    print: std({ map: painted.print.tex, roughness: 0.72 }),
    plain: std({ vertexColors: true, roughness: 0.6 }),
    glaze: std({ map: painted.print.tex, roughness: 0.25 }),
    glass: std({ color: 0xe6f4f8, transparent: true, opacity: 0.26, roughness: 0.04, metalness: 0.1, depthWrite: false, envMapIntensity: 2 }),
    bills,
    band: std({ color: 0xf2e6c4, map: M.paintGrain, roughness: 0.8 }),
    popcorn: std({ color: 0xffffff, roughness: 0.85 }),
    floor: new THREE.MeshBasicMaterial({ map: painted.floor.tex, vertexColors: true }),
    rug: new THREE.MeshBasicMaterial({ map: painted.rug.tex, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    window: new THREE.MeshBasicMaterial({ map: painted.window.tex, color: 0x8f8a9c, fog: false }),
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
    const p = this.M.painted;
    p.print.redraw((c) => drawAtlas(c, l));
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
  build(S: number): void {
    boxes = new Map();
    try {
      this.layOut(S);
    } finally {
      for (const g of boxes.values()) g.dispose();
      boxes = null;
    }
  }

  private layOut(S: number): void {
    for (const o of this.built) {
      this.group.remove(o);
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      (o as THREE.InstancedMesh).dispose?.();
    }
    this.built = [];
    this.casters = [];
    const h = S / 2;
    const M = this.M;
    const W = materials();
    const B = new Batch();
    const PL = M.plain;
    const PR = M.print;
    B.noShadow.add(M.table).add(W.woodDark).add(M.glass);
    const notes: Note[] = [];
    const bands: THREE.Matrix4[] = [];
    const rects: Rect[] = [];
    const hx = (this.hx = h + 11);
    const hz = (this.hz = h + 9);
    const R = rng(77);
    const foot = (name: string, x: number, z: number, hw: number, hd: number, yaw: number) => rects.push({ name, x, z, hw, hd, yaw });

    // --- the table: a thick top with a rounded edge, legs and an apron ---
    B.add(slab(hx, hz, 1.6, 0.6, 0.22), M.table, {});
    const legH = -FLOOR_Y - 0.8;
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) B.add(rbox(1.5, legH, 1.5, 0.2, 1), W.woodDark, { x: sx * (hx - 2.6), y: FLOOR_Y + legH / 2, z: sz * (hz - 2.6) });
    for (const sz of [-1, 1]) B.add(rbox(hx * 2 - 5.4, 2.2, 0.5, 0.1, 1), W.woodDark, { y: -1.9, z: sz * (hz - 2.6) });
    for (const sx of [-1, 1]) B.add(rbox(0.5, 2.2, hz * 2 - 5.4, 0.1, 1), W.woodDark, { x: sx * (hx - 2.6), y: -1.9 });

    // --- chairs pulled up to the table, one on each side ---
    const chair = (x: number, z: number, yaw: number) =>
      B.in({ x, z, ry: yaw }, () => {
        const seatY = FLOOR_Y + 11.4;
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.add(rbox(0.9, 11, 0.9, 0.15, 1), W.woodDark, { x: sx * 4.3, y: FLOOR_Y + 5.5, z: sz * 4.3 });
        B.add(rbox(10.5, 0.9, 10.5, 0.35, 1), W.woodDark, { y: seatY });
        for (const sx of [-1, 1]) B.add(rbox(0.9, 12, 0.9, 0.15, 1), W.woodDark, { x: sx * 4.3, y: seatY + 5.8, z: 4.8, rx: -0.07 });
        for (const dy of [4.2, 7.6]) B.add(rbox(8.4, 1.1, 0.45, 0.15, 1), W.woodDark, { y: seatY + dy, z: 4.8 + dy * 0.07, rx: -0.07 });
        B.add(rbox(10, 1.9, 0.8, 0.3, 1), W.woodDark, { y: seatY + 11.2, z: 5.6, rx: -0.07 });
      });
    chair(0, hz + 3.4, 0);
    chair(-3, -hz - 3.4, Math.PI);
    chair(-hx - 3.4, 1, -Math.PI / 2);
    chair(hx + 3.4, -1, Math.PI / 2);

    // --- the game box: the bottom is the bank, the lid lies next to it ---
    const tray = { x: h + 1.45 + 2.6, z: 0.6 };
    foot('bank', tray.x, tray.z, 2.6, 4.2, 0);
    B.in({ x: tray.x, z: tray.z }, () => {
      const H = 0.9;
      const t = 0.12;
      const side = region('side');
      for (const sz of [-1, 1]) B.add(rbox(5.2, H, t, 0.03), PR, { y: H / 2, z: sz * (4.2 - t / 2), uv: side });
      for (const sx of [-1, 1]) B.add(rbox(t, H, 8.4 - t * 2, 0.03), PR, { x: sx * (2.6 - t / 2), y: H / 2, uv: side });
      const insert = { color: 0x1f5a3e };
      B.add(new THREE.BoxGeometry(5.2 - t * 2, 0.12, 8.4 - t * 2), PL, { y: 0.06, ...insert });
      // the insert: three columns of note wells, two rows, a strip for spare buildings
      const ins = 0.82;
      const ix = 2.6 - t;
      const iz = 4.2 - t;
      const colW = (ix * 2) / 3;
      for (const x of [-colW / 2, colW / 2]) B.add(new THREE.BoxGeometry(0.06, ins - 0.12, 6.7), PL, { x, y: 0.12 + (ins - 0.12) / 2, z: -iz + 3.35, ...insert });
      for (const z of [-iz + 3.3, -iz + 6.7]) B.add(new THREE.BoxGeometry(ix * 2, ins - 0.12, 0.06), PL, { y: 0.12 + (ins - 0.12) / 2, z, ...insert });
      // stacks of notes in the wells, banded, a loose note or two on top
      let cell = 0;
      for (const row of [0, 1])
        for (const col of [0, 1, 2]) {
          const cx = -ix + colW * (col + 0.5);
          const cz = -iz + 1.65 + row * 3.4;
          const hs = 0.22 + R() * 0.3;
          const yaw = Math.PI / 2 + (R() - 0.5) * 0.04;
          notes.push({ m: B.frame({ x: cx, y: 0.12 + hs / 2, z: cz, ry: yaw, sx: 3.1, sy: hs, sz: 1.42 }), cell });
          bands.push(B.frame({ x: cx, y: 0.12 + hs / 2, z: cz + (R() - 0.5) * 0.3, ry: yaw, sx: 0.36, sy: hs + 0.025, sz: 1.46 }));
          for (let k = 0; k < 1 + Math.floor(R() * 2); k++)
            notes.push({ m: B.frame({ x: cx + (R() - 0.5) * 0.08, y: 0.13 + hs + 0.016 * k, z: cz + (R() - 0.5) * 0.12, ry: yaw + (R() - 0.5) * 0.06, sx: 3.1, sy: 0.014, sz: 1.42 }), cell });
          cell++;
        }
      // spare shops and towers, jumbled in their strip
      const stripZ = -iz + 6.7 + (iz * 2 - 6.7) / 2;
      const shop = (o: Place) =>
        B.in(o, () => {
          B.add(rbox(0.15, 0.12, 0.14, 0.015, 1), PL, { y: 0.06, color: 0xe8c89a });
          B.add(cyl(0.1, 0.1, 0.16, 3), PL, { y: 0.17, rx: -Math.PI / 2, color: 0x3f8f5a, flat: true });
          B.add(new THREE.BoxGeometry(0.05, 0.07, 0.01), PL, { y: 0.035, z: 0.071, color: 0x6a4a30 });
        });
      for (let k = 0; k < 14; k++) {
        const tip = R() > 0.75;
        shop({ x: -ix + 0.3 + (k % 7) * 0.62 + (R() - 0.5) * 0.15, y: 0.12 + (tip ? 0.075 : 0), z: stripZ + (k < 7 ? -0.32 : 0.3) + (R() - 0.5) * 0.12, ry: R() * Math.PI * 2, rz: tip ? Math.PI / 2 : 0 });
      }
      for (let k = 0; k < 3; k++)
        B.in({ x: ix - 0.4 - k * 0.45, y: 0.12 + 0.13, z: stripZ - 0.32 + k * 0.05, ry: 0.2 * k, rx: Math.PI / 2 }, () => {
          B.add(rbox(0.26, 0.46, 0.22, 0.03, 1), PL, { y: 0.23, color: 0xb8423a });
          B.add(rbox(0.2, 0.1, 0.17, 0.025, 1), PL, { y: 0.5, color: 0xe8c89a });
          for (let r = 0; r < 4; r++) B.add(new THREE.BoxGeometry(0.18, 0.05, 0.01), PL, { y: 0.1 + r * 0.095, z: 0.112, color: 0x1f3346 });
        });
    });
    // the lid, cover up, in the corner beyond the bank
    const lid = { x: h + 6.1, z: -h - 4.8, yaw: 0.3 };
    foot('lid', lid.x, lid.z, 4.3, 2.7, lid.yaw);
    B.in({ x: lid.x, z: lid.z, ry: lid.yaw }, () => {
      B.add(rbox(8.6, 0.9, 5.4, 0.07), PR, { y: 0.45, uv: region('side') });
      B.add(new THREE.PlaneGeometry(8.48, 5.28), PR, { y: 0.903, rx: -Math.PI / 2, uv: region('lid') });
    });
    // banded bricks of notes, as if the banker just counted them out
    const bricks = { x: h + 3.0, z: h + 3.2, yaw: 0.45 };
    foot('bricks', bricks.x, bricks.z, 2.0, 1.9, bricks.yaw);
    B.in({ x: bricks.x, z: bricks.z, ry: bricks.yaw }, () => {
      const list: [number, number, number, number][] = [
        [-0.2, 0, -0.75, 3],
        [0.15, 0, 0.8, 5],
        [0.0, 1, -0.6, 4],
      ];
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
      B.in({ x, z, ry: yaw }, () => {
        cells.forEach((cell, i) => {
          const a = (i - (cells.length - 1) / 2) * 0.22;
          const c = Math.cos(a);
          const s = Math.sin(a);
          notes.push({ m: B.frame({ x: 1.3 * c, y: 0.008 + i * 0.016, z: -1.3 * s, ry: a, sx: 3.1, sy: 0.014, sz: 1.42 }), cell });
        });
      });
    fan(-h - 2.4, 2.6, Math.PI / 2 + 0.25, [0, 1, 1, 3, 2, 5]);
    foot('fan-left', -h - 2.3, 1.6, 1.9, 2.2, 0);
    fan(h + 0.35, -5.6, -0.1, [2, 0]);
    foot('notes-right', h + 1.7, -5.65, 1.7, 1.0, 0);

    // --- score pad and pencil on the near side ---
    const pad = { x: -2.6, z: h + 5.6, yaw: 0.12 };
    foot('pad', pad.x, pad.z, 2.0, 2.75, pad.yaw);
    B.in({ x: pad.x, z: pad.z, ry: pad.yaw }, () => {
      B.add(rbox(4.0, 0.22, 5.4, 0.03), PL, { y: 0.11, color: 0xf6f0e0 });
      B.add(new THREE.PlaneGeometry(3.96, 5.0), PR, { y: 0.222, z: 0.18, rx: -Math.PI / 2, uv: region('pad') });
      B.add(rbox(4.06, 0.3, 0.45, 0.06), PL, { y: 0.15, z: -2.5, color: 0xb8423a });
    });
    const pencil = { x: 2.4, z: h + 5.2, yaw: 0.45 };
    foot('pencil', pencil.x, pencil.z, 3.3, 0.2, pencil.yaw);
    B.in({ x: pencil.x, z: pencil.z, ry: pencil.yaw }, () => {
      const r = 0.17;
      const y = r * Math.cos(Math.PI / 6);
      const along = { rz: Math.PI / 2 };
      B.add(cyl(r, r, 4.9, 6), PL, { x: 0.1, y, ...along, color: 0xf2c230, flat: true });
      B.add(cyl(r * 1.04, r * 1.04, 0.42, 16), PL, { x: -2.55, y, ...along, color: 0xb9b4aa });
      B.add(cyl(r * 0.98, r * 0.98, 0.42, 16), PL, { x: -2.96, y, ...along, color: 0xe8899a });
      B.add(cyl(0.045, r, 0.7, 6), PL, { x: 2.9, y, rz: -Math.PI / 2, color: 0xe8c89a, flat: true });
      B.add(cyl(0.0, 0.045, 0.16, 8), PL, { x: 3.33, y, rz: -Math.PI / 2, color: 0x2a2a2e });
    });

    // --- drinks on coasters, and a bowl of popcorn, on the left ---
    const coaster = (x: number, z: number) => B.add(cyl(1.45, 1.45, 0.12, 40), PR, { x, y: 0.06, z, uv: region('cork') });
    const mug = { x: -h - 5.2, z: 3.1 };
    foot('mug', mug.x, mug.z, 1.75, 1.75, 0);
    coaster(mug.x, mug.z);
    B.in({ x: mug.x, y: 0.12, z: mug.z, ry: 2.3 }, () => {
      B.add(
        lathe([
          [0, 0.04],
          [0.72, 0],
          [0.86, 0.1],
          [0.95, 0.45],
          [1.0, 1.2],
          [1.02, 2.0],
          [1.03, 2.35],
          [0.98, 2.42],
          [0.92, 2.35],
          [0.91, 1.6],
          [0.86, 0.5],
          [0.7, 0.32],
          [0, 0.3],
        ]),
        M.glaze,
        { uv: region('glaze') },
      );
      const handle = solidUV(new THREE.TorusGeometry(0.56, 0.15, 10, 20, Math.PI), 0.5, 0.3);
      B.add(handle, M.glaze, { x: 0.98, y: 1.3, rz: -Math.PI / 2, uv: region('glaze') });
      B.add(new THREE.CircleGeometry(0.9, 32), PL, { y: 2.0, rx: -Math.PI / 2, color: 0x4a2a18 });
      for (const [x, z, r] of [
        [0.2, 0.15, 0.3],
        [-0.25, 0.05, 1.1],
        [0.05, -0.3, 2.0],
      ])
        B.add(rbox(0.32, 0.24, 0.32, 0.08), PL, { x, y: 2.02, z, ry: r, rz: 0.1, color: 0xfbf3e6 });
    });
    const glass = { x: -h - 6.9, z: -0.1 };
    foot('glass', glass.x, glass.z, 1.45, 1.45, 0);
    coaster(glass.x, glass.z);
    B.in({ x: glass.x, y: 0.12, z: glass.z }, () => {
      B.add(cyl(0.93, 0.84, 2.05, 32), PL, { y: 0.36 + 1.02, color: 0xf39b2f });
      B.add(
        lathe([
          [0, 0.0],
          [0.8, 0],
          [0.88, 0.06],
          [0.98, 3.1],
          [0.94, 3.13],
          [0.9, 3.0],
          [0.82, 0.36],
          [0, 0.34],
        ]),
        M.glass,
      );
      for (const [x, z, r] of [
        [0.3, 0.2, 0.4],
        [-0.3, 0.25, 1.2],
        [0.0, -0.35, 2.2],
      ])
        B.add(rbox(0.55, 0.5, 0.55, 0.1), PL, { x, y: 2.42, z, ry: r, rx: 0.3, color: 0xeef8fc });
      B.add(cyl(0.07, 0.07, 4.2, 12), PR, { x: 0.35, y: 2.55, z: 0.1, rz: -0.28, uv: region('straw') });
    });
    const bowl = { x: -h - 6.3, z: -4.5 };
    foot('bowl', bowl.x, bowl.z, 2.62, 2.62, 0);
    B.in({ x: bowl.x, z: bowl.z }, () => {
      B.add(
        lathe(
          [
            [0, 0],
            [1.2, 0],
            [1.35, 0.08],
            [1.4, 0.2],
            [2.0, 0.55],
            [2.45, 1.1],
            [2.62, 1.62],
            [2.58, 1.72],
            [2.46, 1.7],
            [2.28, 1.1],
            [1.8, 0.62],
            [1.0, 0.4],
            [0, 0.36],
          ],
          40,
        ),
        W.woodMid,
      );
    });

    // --- the far side: played cards, the rules, a phone face down ---
    const cards = (x: number, z: number, face: string, n: number, seed: number) => {
      const r = rng(seed);
      for (let i = 0; i < n; i++)
        B.in({ x: x + (r() - 0.5) * 0.12, y: 0.016 + i * 0.026, z: z + (r() - 0.5) * 0.12, ry: (r() - 0.5) * 0.35 }, () => {
          B.add(rbox(1.1, 0.024, 1.6, 0.01, 1), PL, { color: 0xf6eedb });
          B.add(new THREE.PlaneGeometry(1.06, 1.56), PR, { y: 0.0125, rx: -Math.PI / 2, uv: region(face) });
        });
    };
    cards(1.7, -h - 1.35, 'news', 3, 1);
    cards(3.5, -h - 1.4, 'luck', 2, 2);
    foot('cards', 2.6, -h - 1.4, 1.75, 1.0, 0);
    const book = { x: -3.2, z: -h - 2.9, yaw: -0.12 };
    foot('booklet', book.x, book.z, 2.6, 1.9, book.yaw);
    B.in({ x: book.x, z: book.z, ry: book.yaw }, () => {
      B.add(rbox(5.2, 0.14, 3.8, 0.03), PL, { y: 0.07, color: 0xf6f0e0 });
      B.add(new THREE.PlaneGeometry(5.16, 3.76), PR, { y: 0.142, rx: -Math.PI / 2, uv: region('booklet') });
    });
    const phone = { x: -h - 3.4, z: -h - 3.4, yaw: 0.7 };
    foot('phone', phone.x, phone.z, 3.0, 1.5, phone.yaw);
    B.in({ x: phone.x, z: phone.z, ry: phone.yaw }, () => {
      B.add(rbox(6.0, 0.3, 3.0, 0.14, 3), PL, { y: 0.15, color: 0x34465a });
      B.add(rbox(1.5, 0.1, 1.5, 0.3, 2), PL, { x: 1.9, y: 0.32, z: -0.6, color: 0x2c2724 });
      for (const [dx, dz] of [
        [-0.35, -0.35],
        [0.35, 0.35],
        [-0.35, 0.35],
      ])
        B.add(cyl(0.26, 0.28, 0.12, 20), PL, { x: 1.9 + dx, y: 0.4, z: -0.6 + dz, color: 0x1f3346 });
      B.add(cyl(0.12, 0.12, 0.06, 12), PL, { x: 1.9 + 0.35, y: 0.38, z: -0.6 - 0.35, color: 0xfff4d6 });
    });

    // --- the room: rug and floor fading into the dark, a window with the city at night ---
    const falloff = (geo: THREE.PlaneGeometry, bright: number) => {
      const pos = geo.attributes.position;
      const col = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        // plane lies in x/y before it is turned flat: y becomes -z
        const x = pos.getX(i);
        const z = -pos.getY(i);
        const r = Math.hypot(x / 1.15, z);
        let b = Math.max(0, Math.min(1, 1 - (r - 14) / 46)) ** 1.6;
        const under = Math.max(0, Math.min(1, (Math.max(Math.abs(x) - hx, Math.abs(z) - hz) + 3) / 7));
        b *= 0.4 + 0.6 * under;
        b = 0.03 + b * bright;
        col[i * 3] = b;
        col[i * 3 + 1] = b * 0.9;
        col[i * 3 + 2] = b * 0.82;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      return geo;
    };
    const floor = new THREE.Mesh(falloff(new THREE.PlaneGeometry(300, 300, 40, 40), 0.5), M.floor);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = FLOOR_Y;
    const rug = new THREE.Mesh(falloff(new THREE.PlaneGeometry(hx * 2 + 26, hz * 2 + 22, 24, 18), 0.62), M.rug);
    rug.rotation.x = -Math.PI / 2;
    rug.position.y = FLOOR_Y + 0.02;
    const win = new THREE.Mesh(new THREE.PlaneGeometry(52, 32), M.window);
    win.position.set(14, FLOOR_Y + 40, -100);
    for (const o of [floor, rug, win]) o.matrixAutoUpdate = false;
    for (const o of [floor, rug, win]) o.updateMatrix();

    // --- instanced: notes, their paper bands, popcorn ---
    const noteMesh = new THREE.InstancedMesh(noteGeometry(), M.bills, notes.length);
    const cellAttr = new Float32Array(notes.length);
    notes.forEach((n, i) => {
      noteMesh.setMatrixAt(i, n.m);
      cellAttr[i] = n.cell;
    });
    noteMesh.geometry.setAttribute('aCell', new THREE.InstancedBufferAttribute(cellAttr, 1));
    const bandMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), M.band, bands.length);
    bands.forEach((m, i) => bandMesh.setMatrixAt(i, m));
    const pop = this.popcorn(bowl.x, bowl.z);
    for (const m of [noteMesh, bandMesh, pop]) {
      m.castShadow = true;
      m.receiveShadow = true;
      m.computeBoundingSphere();
    }

    const meshes = B.build();
    this.triangles = B.triangles + noteMesh.count * 12 + bandMesh.count * 12 + pop.count * (pop.geometry.attributes.position.count / 3) + 2 * 40 * 40 + 2 * 24 * 18;
    this.built = [...meshes, noteMesh, bandMesh, pop, floor, rug, win];
    this.casters = [...meshes.filter((m) => m.castShadow), noteMesh, bandMesh, pop];
    for (const o of this.built) this.group.add(o);
    this.setShadows(this.shadows);
    if (import.meta.env.DEV) this.check(rects, h);
  }

  private popcorn(x: number, z: number): THREE.InstancedMesh {
    const base = new THREE.IcosahedronGeometry(0.3, 1);
    const pos = base.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const n = Math.sin(v.x * 17.1) * Math.sin(v.y * 13.7) * Math.sin(v.z * 19.3);
      v.multiplyScalar(1 + n * 0.35 + (v.y > 0.1 ? 0.15 : 0));
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    base.computeVertexNormals();
    const N = 78;
    const mesh = new THREE.InstancedMesh(base, this.M.popcorn, N);
    const R = rng(31);
    const cols = [new THREE.Color(0xfff3d2), new THREE.Color(0xfbe7b0), new THREE.Color(0xf3d18a), new THREE.Color(0xfff8e6)];
    for (let i = 0; i < N; i++) {
      const r = 2.25 * Math.sqrt(R());
      const a = R() * Math.PI * 2;
      const y = 1.5 + 0.6 * (1 - (r / 2.4) ** 2) - R() * 0.22;
      mesh.setMatrixAt(i, matrixOf({ x: x + Math.cos(a) * r, y, z: z + Math.sin(a) * r, rx: R() * 6, ry: R() * 6, rz: R() * 6, s: 0.75 + R() * 0.45 }));
      mesh.setColorAt(i, cols[Math.floor(R() * cols.length)]);
    }
    return mesh;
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
      const onBoard = pts.some(([x, z]) => Math.abs(x) < h + 0.25 && Math.abs(z) < h + 0.25);
      const off = pts.some(([x, z]) => Math.abs(x) > this.hx - 0.3 || Math.abs(z) > this.hz - 0.3);
      if (onBoard || off) console.warn(`[table] ${r.name} ${onBoard ? 'touches the board' : 'hangs over the edge'}`);
    }
  }
}

export type { Place };
