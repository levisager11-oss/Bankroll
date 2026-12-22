// Shops and towers. Each board has its own town: tiled houses in the small town, stepped city
// blocks, pastel beach houses, snowed-in chalets, glowing modules. What the owner put up carries
// their colour (awning, flag, light), so a street reads from across the table.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BoardId } from '../../engine/types';
import { Kit, setGrain, wall, type V3 } from './kit';
import { of, stuff, type Stuff } from './stuff';

const PI = Math.PI;
const ACROSS: V3 = [PI / 2, 0, 0];
const TRIM = of('plain', 0xf4ecdc, { r: 0.6 });
const DOOR = of('wood', 0x5a3420);
const GOLD = of('metal', 0xe9b84c, { r: 0.22 });
const STEEL = of('metal', 0xcfd3d6, { r: 0.3 });
const SNOW = of('snow', 0xf2f7fd);
const SHOWCASE = of('neon', 0xffcf8a, { g: 0.22 });
const GLASS = of('glass', 0x1a2a38, { r: 0.05, m: 0.3 });

/** A house front with windows of about `u` by `v`. */
const front = (k: Kit, size: V3, pos: V3, color: number, u: number, v: number, seed: number, o: Partial<Stuff> = {}) =>
  k.box(size, pos, of('windows', color, { r: 0.75, ...o }), { loc: wall(u, v, seed, -size[1] / 2), edge: 0.006 });

/** A roof with two slopes; the ridge runs along x, or along z with `turn`. */
export function gable(k: Kit, w: number, d: number, h: number, pos: V3, s: Stuff, o: { turn?: boolean; over?: number; thick?: number; wallS?: Stuff; rows?: number; snow?: number } = {}): void {
  const over = o.over ?? 0.018;
  const W = (o.turn ? d : w) + over * 2;
  const D = (o.turn ? w : d) / 2;
  const len = Math.hypot(D, h);
  const a = Math.atan2(h, D);
  const t = o.thick ?? 0.012;
  const ext = over * 1.1;
  const rows = o.rows ?? 5;
  k.in(pos, [0, o.turn ? PI / 2 : 0, 0], () => {
    if (o.wallS) k.shape([[-D, 0], [D, 0], [0, h]], W - over * 2, [0, 0, 0], o.wallS, { rot: [0, PI / 2, 0] });
    for (const side of [-1, 1]) {
      k.in([0, h, 0], [side * a, side > 0 ? 0 : 0, 0], () => {
        k.box([W, t, len + ext], [0, t / 2, side * (len + ext) / 2], s, { edge: 0.002, loc: (p) => [p.x / 0.03, ((side * p.z) / (len + ext) + 0.5) * rows, 0] });
        if (o.snow) k.box([W * 0.97, o.snow, len * 0.93], [0, t + o.snow * 0.42, side * len * 0.475], SNOW, { edge: o.snow * 0.45 });
      });
    }
    k.rod([-W / 2, h + t * 0.9, 0], [W / 2, h + t * 0.9, 0], t * 0.6, o.snow ? SNOW : s, { seg: 6 });
  });
}

/** A striped awning over a shop window, sloping towards the street (+z). */
function awning(k: Kit, w: number, y: number, z: number, c: Stuff, depth = 0.055): void {
  const n = Math.max(3, Math.round(w / 0.03)) | 1;
  const s = w / n;
  for (let i = 0; i < n; i++) k.box([s * 1.02, 0.006, depth], [-w / 2 + s * (i + 0.5), y, z + depth * 0.42], i % 2 ? TRIM : c, { rot: [0.5, 0, 0], edge: 0 });
}

function flag(k: Kit, pos: V3, h: number, c: Stuff, size = 0.07): void {
  const [x, y, z] = pos;
  k.rod([x, y, z], [x, y + h, z], 0.004, STEEL, { seg: 6 });
  k.ball(0.007, [x, y + h, z], GOLD, { seg: 6 });
  const rows: V3[][] = [];
  for (let i = 0; i <= 5; i++) {
    const t = i / 5;
    const dz = Math.sin(t * 4.5) * 0.008 * t;
    rows.push([[x + t * size, y + h - 0.006, z + dz], [x + t * size, y + h - 0.006 - size * 0.6, z + dz * 1.3]]);
  }
  k.loft(rows, c);
  k.loft(rows, c, { flip: true });
}

type Build = (k: Kit, v: number, c: Stuff) => void;

const villageShop: Build = (k, v, c) => {
  const walls = [0xf3dfb8, 0xe9c9a0, 0xe7e2d2, 0xd9b48c][v];
  const h = [0.15, 0.17, 0.14, 0.18][v];
  const turn = v % 2 === 1;
  const roof = of('tiles', [0xb5462f, 0x9c3a2a, 0xc25a38, 0x8a4634][v]);
  front(k, [0.185, h, 0.17], [0, h / 2, 0], walls, 0.06, 0.075, v * 0.2 + 0.1);
  k.box([0.195, 0.02, 0.18], [0, 0.01, 0], of('stone', 0xa79c8c));
  gable(k, 0.185, 0.17, 0.095, [0, h, 0], roof, { turn, wallS: of('plain', walls, { r: 0.85 }) });
  if (turn) {
    // timber in the gable
    for (const s of [-1, 1]) k.rod([s * 0.085, h + 0.004, 0.0865], [0, h + 0.09, 0.0865], 0.005, DOOR, { seg: 4 });
    k.box([0.18, 0.008, 0.008], [0, h + 0.002, 0.086], DOOR, { edge: 0 });
    k.cyl(0.013, 0.013, 0.006, [0, h + 0.035, 0.083], GLASS, { rot: ACROSS, seg: 10 });
  } else k.box([0.03, 0.09, 0.03], [0.05, h + 0.07, -0.03], of('brick', 0x9a5038), { loc: wall(0.012, 0.007), edge: 0.002 });
  // the shop window and the door
  k.box([0.105, 0.05, 0.008], [-0.03, 0.047, 0.086], SHOWCASE, { edge: 0.002 });
  k.box([0.004, 0.05, 0.01], [-0.03, 0.047, 0.087], TRIM, { edge: 0 });
  k.box([0.036, 0.066, 0.009], [0.06, 0.036, 0.086], DOOR, { edge: 0.002 });
  awning(k, 0.17, 0.092, 0.085, c);
};

const cityShop: Build = (k, v, c) => {
  const walls = [0x9c4f3a, 0xc4a27c, 0x6f7780, 0xb06a48][v];
  const h = [0.22, 0.27, 0.24, 0.3][v];
  front(k, [0.19, h, 0.17], [0, h / 2, 0], walls, 0.046, 0.052, v * 0.2 + 0.15);
  // ground floor in stone with a lit window, a cornice, a parapet
  k.box([0.2, 0.062, 0.178], [0, 0.031, 0], of('stone', 0xd8cdb8), { edge: 0.004 });
  k.box([0.12, 0.044, 0.006], [-0.022, 0.034, 0.089], SHOWCASE, { edge: 0.002 });
  k.box([0.034, 0.05, 0.007], [0.064, 0.027, 0.089], GLASS, { edge: 0.002 });
  k.box([0.21, 0.014, 0.19], [0, h, 0], of('stone', 0xe4dac6), { edge: 0.004 });
  k.box([0.19, 0.02, 0.17], [0, h + 0.014, 0], of('stone', 0x8f877c), { edge: 0.004 });
  if (v % 2) {
    // a water tank on legs
    for (const x of [-1, 1]) for (const z of [-1, 1]) k.rod([x * 0.02 - 0.03, h + 0.02, z * 0.02 - 0.02], [x * 0.016 - 0.03, h + 0.055, z * 0.016 - 0.02], 0.0035, STEEL, { seg: 5 });
    k.cyl(0.03, 0.03, 0.045, [-0.03, h + 0.052, -0.02], of('planks', 0x8a5c38), { seg: 14 });
    k.cone(0.034, 0.022, [-0.03, h + 0.097, -0.02], of('metal', 0x55504c, { r: 0.5 }), { seg: 14 });
  } else {
    k.box([0.05, 0.026, 0.04], [0.04, h + 0.036, -0.02], STEEL);
    k.cyl(0.013, 0.013, 0.02, [-0.05, h + 0.022, 0.0], STEEL, { seg: 10 });
  }
  awning(k, 0.18, 0.078, 0.089, c, 0.05);
};

const seasideShop: Build = (k, v, c) => {
  const walls = [0xf6b8a8, 0xa8dcd8, 0xf7e3a0, 0xb9cdf0][v];
  const h = [0.12, 0.16, 0.13, 0.17][v];
  const white = of('plain', 0xfcf8f0, { r: 0.55 });
  for (const x of [-1, 1]) for (const z of [-1, 1]) k.rod([x * 0.075, 0, z * 0.065], [x * 0.075, 0.03, z * 0.065], 0.008, white, { seg: 6 });
  k.box([0.2, 0.012, 0.22], [0, 0.03, 0.015], of('planks', 0xd9b98c), { edge: 0.003 });
  front(k, [0.175, h, 0.145], [0, 0.036 + h / 2, -0.012], walls, 0.058, 0.07, v * 0.2 + 0.12);
  const top = 0.036 + h;
  if (v % 2) {
    // a roof terrace with a parasol in the owner's colour
    k.box([0.19, 0.012, 0.16], [0, top + 0.004, -0.012], white, { edge: 0.004 });
    for (let i = 0; i < 7; i++) for (const z of [-0.085, 0.06]) k.rod([-0.087 + i * 0.029, top, z], [-0.087 + i * 0.029, top + 0.035, z], 0.0024, white, { seg: 4 });
    for (const z of [-0.085, 0.06]) k.rod([-0.09, top + 0.036, z], [0.09, top + 0.036, z], 0.0035, white, { seg: 5 });
    k.rod([0.02, top, -0.01], [0.02, top + 0.085, -0.01], 0.003, white, { seg: 5 });
    for (let i = 0; i < 8; i++) k.add(new THREE.ConeGeometry(0.058, 0.03, 2, 1, true, (i / 8) * PI * 2, PI / 4), [0.02, top + 0.09, -0.01], i % 2 ? white : c);
  } else gable(k, 0.175, 0.145, 0.075, [0, top, -0.012], of('tiles', v ? 0x4f93b8 : 0xe07a5a), { over: 0.022, wallS: of('plain', walls, { r: 0.8 }) });
  // veranda posts and a striped awning
  for (const x of [-0.085, 0.085]) k.rod([x, 0.036, 0.118], [x, 0.108, 0.118], 0.0045, white, { seg: 6 });
  k.box([0.034, 0.066, 0.006], [0.045, 0.07, 0.062], of('plain', 0x3f8fb0), { edge: 0.002 });
  k.box([0.075, 0.042, 0.006], [-0.03, 0.074, 0.062], SHOWCASE, { edge: 0.002 });
  awning(k, 0.18, 0.112, 0.062, c, 0.066);
  // a surfboard leaning on the wall
  k.capsule(0.013, 0.09, [-0.098, 0.09, 0.03], v % 2 ? c : of('plain', 0xffd34d), { rot: [0.16, 0, 0], scale: [0.35, 1, 1], seg: 10 });
};

const skiShop: Build = (k, v, c) => {
  const wood = [0x9c6236, 0x7e4a28, 0xb47842, 0x8a5530][v];
  const h = [0.14, 0.17, 0.13, 0.18][v];
  k.box([0.19, 0.05, 0.175], [0, 0.025, 0], of('stone', 0x8f8a84), { edge: 0.006 });
  k.box([0.18, h - 0.04, 0.165], [0, 0.04 + (h - 0.04) / 2, 0], of('planks', wood), { edge: 0.003 });
  // little lit windows with shutters
  for (const x of [-0.05, 0.05]) {
    k.box([0.034, 0.036, 0.006], [x, h * 0.72, 0.084], of('neon', 0xffbe66, { g: 0.36 }), { edge: 0.002 });
    for (const s of [-1, 1]) k.box([0.012, 0.038, 0.007], [x + s * 0.024, h * 0.72, 0.084], c, { edge: 0.002 });
  }
  for (const z of [-0.03, 0.035]) for (const s of [-1, 1]) k.box([0.006, 0.034, 0.03], [s * 0.091, h * 0.7, z], of('neon', 0xffbe66, { g: 0.32 }), { edge: 0.002 });
  // a balcony, the door, a wide snowed-in roof facing the street
  k.box([0.19, 0.006, 0.035], [0, h * 0.52, 0.1], of('wood', 0x6a3f22), { edge: 0.002 });
  for (let i = 0; i < 9; i++) k.box([0.008, 0.024, 0.004], [-0.088 + i * 0.022, h * 0.52 + 0.014, 0.115], of('wood', 0x6a3f22), { edge: 0 });
  k.box([0.192, 0.006, 0.007], [0, h * 0.52 + 0.028, 0.115], c, { edge: 0.002 });
  k.box([0.034, 0.05, 0.006], [0, 0.03, 0.088], DOOR, { edge: 0.002 });
  gable(k, 0.18, 0.165, 0.085, [0, h, 0], of('planks', 0x5a3820), { turn: true, over: 0.032, wallS: of('planks', wood), snow: 0.022 });
  k.box([0.03, 0.07, 0.03], [0.055, h + 0.055, -0.035], of('stone', 0x77716a));
  k.box([0.036, 0.012, 0.036], [0.055, h + 0.094, -0.035], SNOW, { edge: 0.005 });
};

const techShop: Build = (k, v, c) => {
  const h = [0.13, 0.19, 0.16, 0.22][v];
  const shell = of('plain', [0xdfe6ee, 0x39424f, 0xc6d0db, 0x2c3440][v], { r: 0.32, m: 0.2 });
  const glow = { ...c, k: 'neon' as const, g: 0.42 };
  k.box([0.19, h, 0.165], [0, h / 2, -0.004], shell, { edge: 0.016 });
  if (v % 2) {
    // a rack: rows of blinking lights
    k.box([0.15, h - 0.05, 0.006], [0, h / 2 + 0.006, 0.079], of('screen', v === 1 ? 0x58ffb4 : 0x62d0ff), { loc: (p) => [p.x / 0.0085 + 9, p.y / 0.014 + 60, v * 0.37], edge: 0 });
    k.cyl(0.004, 0.004, 0.06, [0.06, h, -0.04], STEEL, { seg: 6 });
    k.ball(0.009, [0.06, h + 0.064, -0.04], glow, { seg: 8 });
  } else {
    // a glass corner with a dish on the roof
    k.box([0.115, h * 0.6, 0.012], [-0.022, h * 0.42, 0.074], of('windows', 0x5a7890, { r: 0.2 }), { loc: wall(0.029, 0.027, v * 0.3 + 0.2), edge: 0.002 });
    k.box([0.036, 0.062, 0.01], [0.064, 0.034, 0.076], GLASS, { edge: 0.003 });
    for (const back of [0, 1]) k.lathe(back ? [[0.04, 0.02], [0.028, 0.004], [0, -0.004]] : [[0, 0], [0.028, 0.008], [0.04, 0.02]], [-0.03, h + 0.034, -0.02], STEEL, { rot: [0.75, 0.5, 0], seg: 18 });
    k.rod([-0.03, h, -0.02], [-0.03, h + 0.034, -0.02], 0.005, STEEL, { seg: 6 });
  }
  // light in the owner's colour round the roof and over the door
  for (const [size, pos] of [
    [[0.196, 0.007, 0.004], [0, h - 0.014, 0.079]],
    [[0.196, 0.007, 0.004], [0, h - 0.014, -0.087]],
    [[0.004, 0.007, 0.168], [0.0955, h - 0.014, -0.004]],
    [[0.004, 0.007, 0.168], [-0.0955, h - 0.014, -0.004]],
  ] as [V3, V3][])
    k.box(size, pos, glow, { edge: 0 });
  k.box([0.19, 0.008, 0.05], [0, 0.098 > h * 0.8 ? h * 0.75 : 0.078, 0.1], shell, { edge: 0.003 });
  k.box([0.19, 0.005, 0.004], [0, 0.098 > h * 0.8 ? h * 0.75 : 0.078, 0.126], glow, { edge: 0 });
};

// ---------- towers ----------

const villageTower: Build = (k, _v, c) => {
  // the grand hotel: two wings and a clock tower with a copper roof
  const plaster = 0xf4e3bf;
  front(k, [0.44, 0.3, 0.2], [0, 0.15, -0.01], plaster, 0.049, 0.075, 0.4);
  k.box([0.46, 0.03, 0.22], [0, 0.015, -0.01], of('stone', 0xa79c8c));
  k.box([0.46, 0.012, 0.22], [0, 0.3, -0.01], TRIM);
  // steep roofs over the wings with dormers
  for (const s of [-1, 1]) {
    k.in([s * 0.145, 0.306, -0.01], [0, 0, 0], () => {
      gable(k, 0.16, 0.2, 0.11, [0, 0, 0], of('tiles', 0xa8442e), { over: 0.01, wallS: of('plain', plaster) });
      k.box([0.045, 0.05, 0.05], [0, 0.04, 0.062], of('plain', plaster));
      k.box([0.026, 0.03, 0.006], [0, 0.04, 0.087], SHOWCASE);
      gable(k, 0.055, 0.05, 0.026, [0, 0.063, 0.062], of('tiles', 0xa8442e), { turn: true, over: 0.005, thick: 0.007 });
    });
  }
  front(k, [0.15, 0.56, 0.16], [0, 0.28, 0.025], 0xf7ecd2, 0.05, 0.075, 0.7);
  k.box([0.17, 0.016, 0.18], [0, 0.56, 0.025], TRIM);
  k.box([0.13, 0.1, 0.14], [0, 0.615, 0.025], of('plain', 0xf7ecd2));
  for (const r of [0, PI / 2, PI, -PI / 2])
    k.in([0, 0.617, 0.025], [0, r, 0], () => {
      k.cyl(0.044, 0.044, 0.008, [0, 0, 0.066], GOLD, { rot: ACROSS, seg: 24 });
      k.cyl(0.037, 0.037, 0.006, [0, 0, 0.071], of('neon', 0xfff4d8, { g: 0.16 }), { rot: ACROSS, seg: 24 });
      k.box([0.005, 0.026, 0.003], [0, 0.011, 0.078], of('plain', 0x231a14), { edge: 0 });
      k.box([0.02, 0.005, 0.003], [0.008, 0, 0.078], of('plain', 0x231a14), { edge: 0 });
    });
  k.box([0.15, 0.014, 0.16], [0, 0.67, 0.025], TRIM);
  k.lathe([[0.108, 0], [0.09, 0.03], [0.05, 0.07], [0.034, 0.12], [0.012, 0.2], [0.004, 0.24]], [0, 0.676, 0.025], of('metal', 0x5fae94, { r: 0.45, m: 0.6 }), { seg: 4, rot: [0, PI / 4, 0] });
  flag(k, [0, 0.9, 0.025], 0.1, c, 0.09);
  awning(k, 0.3, 0.09, 0.1, c, 0.06);
  k.box([0.05, 0.075, 0.008], [0, 0.04, 0.106], DOOR);
};

const cityTower: Build = (k, _v, c) => {
  // a skyscraper of the 1930s: setbacks, bright ribs, a crown of light
  const wallC = 0xcab089;
  const steps: [number, number, number, number][] = [
    [0.42, 0.25, 0, 0.16],
    [0.34, 0.22, 0.16, 0.36],
    [0.26, 0.19, 0.52, 0.24],
    [0.18, 0.15, 0.76, 0.14],
  ];
  for (const [w, d, y, h] of steps) {
    front(k, [w, h, d], [0, y + h / 2, 0], wallC, 0.034, 0.046, y + 0.3);
    k.box([w + 0.014, 0.012, d + 0.014], [0, y + h, 0], of('stone', 0xe9dcc2), { edge: 0.003 });
    const n = Math.round(w / 0.068);
    for (let i = 0; i <= n; i++) for (const s of [-1, 1]) k.box([0.008, h, 0.008], [-w / 2 + (w / n) * i, y + h / 2, (s * d) / 2 + s * 0.003], of('stone', 0xe9dcc2), { edge: 0.002 });
  }
  k.box([0.43, 0.055, 0.26], [0, 0.028, 0], of('stone', 0x5b4a3e), { edge: 0.004 });
  k.box([0.1, 0.07, 0.01], [0, 0.036, 0.13], GOLD);
  for (const x of [-0.14, 0.14]) k.box([0.12, 0.036, 0.006], [x, 0.03, 0.131], SHOWCASE);
  k.box([0.17, 0.01, 0.06], [0, 0.076, 0.15], c, { edge: 0.003 });
  // the crown
  k.box([0.12, 0.05, 0.1], [0, 0.925, 0], GOLD);
  for (let i = 0; i < 3; i++) k.box([0.1 - i * 0.026, 0.03, 0.085 - i * 0.022], [0, 0.962 + i * 0.028, 0], i % 2 ? GOLD : of('stone', 0xe9dcc2));
  k.box([0.186, 0.012, 0.156], [0, 0.893, 0], { ...c, k: 'neon', g: 0.5 }, { edge: 0 });
  k.cone(0.012, 0.18, [0, 1.03, 0], STEEL, { seg: 8 });
  // the owner's banners down the front
  for (const s of [-1, 1]) k.box([0.036, 0.22, 0.005], [s * 0.115, 0.4, 0.119], c, { edge: 0.001 });
};

const seasideTower: Build = (k, _v, c) => {
  // a white hotel shaped like a sail, balcony over balcony
  const white = of('plain', 0xfbf8f2, { r: 0.45 });
  const N = 9;
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1);
    const y = 0.075 + i * 0.085;
    const w = 0.4 * (1 - 0.55 * t ** 1.7);
    const x = -0.02 - 0.5 * (0.4 - w) * 0.9;
    const pts: [number, number][] = [];
    for (let j = 0; j <= 12; j++) {
      const a = PI * (j / 12);
      pts.push([x - (w / 2) * Math.cos(a), 0.055 + 0.085 * Math.sin(a)]);
    }
    pts.push([x + w / 2, -0.08], [x - w / 2, -0.08]);
    // floor, glass, rail
    k.shape(pts, 0.012, [0, y, 0], white, { rot: [PI / 2, 0, 0] });
    const inner = pts.map(([a, b]) => [x + (a - x) * 0.93, b * 0.82] as [number, number]);
    k.shape(inner, 0.073, [0, y + 0.0425, 0], of('windows', 0x9fd0e2, { r: 0.25 }), { rot: [PI / 2, 0, 0], loc: (p) => [Math.atan2(p.y + 0.3, p.x - x) * 11, (p.z + 0.0365) / 0.073 + i, 0.3 + i * 0.1] });
    const rail = pts.slice(0, 13).map(([a, b]) => [a, y - 0.004 + 0.032, b] as V3);
    k.tube(rail, 0.0032, i % 3 === 2 ? c : white, { seg: 5, res: 20 });
  }
  k.shape([[-0.235, 0], [0.2, 0], [0.2, 0.1], [0.06, 0.55], [-0.19, 0.93], [-0.235, 0.93]], 0.02, [-0.0, 0, -0.085], white, { bevel: 0.004, smooth: false });
  k.box([0.45, 0.07, 0.25], [0, 0.035, 0], of('windows', 0xf3e6cc), { loc: wall(0.045, 0.068, 0.9, -0.035) });
  k.box([0.47, 0.012, 0.27], [0, 0.074, 0], white);
  awning(k, 0.36, 0.064, 0.125, c, 0.06);
  flag(k, [-0.2, 0.92, -0.085], 0.12, c, 0.1);
};

const skiTower: Build = (k, _v, c) => {
  // the grand lodge: stone below, timber above, deep snow on steep roofs, a round turret
  k.box([0.44, 0.13, 0.23], [0, 0.065, 0], of('stone', 0x8f8a84), { edge: 0.008 });
  for (let i = 0; i < 6; i++) if (i !== 2 && i !== 3) k.box([0.036, 0.06, 0.006], [-0.17 + i * 0.068, 0.07, 0.116], of('neon', 0xffbe66, { g: 0.32 }));
  k.box([0.09, 0.09, 0.008], [0, 0.048, 0.117], DOOR);
  k.box([0.14, 0.012, 0.06], [0, 0.105, 0.14], c);
  k.box([0.42, 0.3, 0.215], [0, 0.28, 0], of('planks', 0x8f5a32), { edge: 0.004 });
  for (let f = 0; f < 3; f++) {
    const y = 0.18 + f * 0.095;
    for (let i = 0; i < 6; i++) k.box([0.034, 0.044, 0.006], [-0.17 + i * 0.068, y, 0.109], of('neon', 0xffbe66, { g: 0.2 + ((i * 7 + f * 3) % 4) * 0.08 }));
    for (const s of [-1, 1]) for (const z of [-0.05, 0.05]) k.box([0.006, 0.044, 0.036], [s * 0.212, y, z], of('neon', 0xffbe66, { g: 0.28 }));
    k.box([0.43, 0.007, 0.03], [0, y - 0.034, 0.122], of('wood', 0x5f381e));
    k.box([0.43, 0.007, 0.005], [0, y - 0.004, 0.136], f === 1 ? c : of('wood', 0x5f381e), { edge: 0 });
    for (let i = 0; i < 16; i++) k.box([0.005, 0.028, 0.004], [-0.21 + i * 0.028, y - 0.018, 0.136], of('wood', 0x5f381e), { edge: 0 });
  }
  gable(k, 0.42, 0.215, 0.21, [0, 0.43, 0], of('planks', 0x4e301b), { over: 0.03, wallS: of('planks', 0x8f5a32), snow: 0.03 });
  k.in([0, 0.43, 0.05], [0, 0, 0], () => {
    k.box([0.15, 0.09, 0.15], [0, 0.045, 0], of('planks', 0x9c6438));
    k.box([0.06, 0.06, 0.006], [0, 0.05, 0.076], of('neon', 0xffbe66, { g: 0.4 }));
    gable(k, 0.15, 0.15, 0.12, [0, 0.09, 0], of('planks', 0x4e301b), { turn: true, over: 0.024, wallS: of('planks', 0x9c6438), snow: 0.024 });
  });
  k.in([-0.205, 0, 0.06], [0, 0, 0], () => {
    k.cyl(0.056, 0.064, 0.52, [0, 0, 0], of('stone', 0x9a948c), { seg: 18 });
    for (const y of [0.2, 0.33, 0.45]) for (const a of [-0.4, 0.5]) k.box([0.022, 0.04, 0.006], [Math.sin(a) * 0.058, y, Math.cos(a) * 0.058], of('neon', 0xffbe66, { g: 0.36 }), { rot: [0, a, 0] });
    k.cone(0.09, 0.2, [0, 0.515, 0], SNOW, { seg: 18 });
    k.cyl(0.084, 0.092, 0.012, [0, 0.508, 0], of('planks', 0x4e301b), { seg: 18 });
    flag(k, [0, 0.69, 0], 0.11, c, 0.085);
  });
  k.box([0.05, 0.14, 0.05], [0.14, 0.62, -0.04], of('stone', 0x77716a));
  k.box([0.058, 0.02, 0.058], [0.14, 0.698, -0.04], SNOW, { edge: 0.008 });
};

const techTower: Build = (k, _v, c) => {
  // glass floors that turn as they rise, a ribbon of light in the owner's colour
  const glow = { ...c, k: 'neon' as const, g: 0.5 };
  const N = 13;
  k.box([0.44, 0.03, 0.27], [0, 0.015, 0], of('plain', 0x2a323d, { r: 0.3, m: 0.3 }), { edge: 0.008 });
  k.box([0.444, 0.005, 0.274], [0, 0.024, 0], glow, { edge: 0 });
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1);
    const s = 1 - 0.36 * t;
    const y = 0.03 + i * 0.064;
    k.in([0, y, 0], [0, t * 1.35, 0], () => {
      k.box([0.3 * s, 0.05, 0.2 * s], [0, 0.03, 0], of('windows', 0x4c7f9c, { r: 0.12, m: 0.3 }), { loc: wall(0.024, 0.052, i * 0.21 + 0.4, -0.026), edge: 0.01 });
      k.box([0.312 * s, 0.009, 0.212 * s], [0, 0.0595, 0], of('plain', 0xe6edf4, { r: 0.25, m: 0.3 }), { edge: 0.004 });
      if (i % 3 === 1) k.box([0.318 * s, 0.0045, 0.218 * s], [0, 0.0595, 0], glow, { edge: 0 });
    });
  }
  const top = 0.03 + N * 0.064;
  k.cyl(0.055, 0.07, 0.02, [0, top, 0], of('plain', 0xe6edf4, { r: 0.25, m: 0.3 }), { seg: 24 });
  k.ring(0.075, 0.006, [0, top + 0.05, 0], glow, { seg: 32 });
  for (const a of [0, 2.09, 4.19]) k.rod([Math.cos(a) * 0.05, top + 0.01, Math.sin(a) * 0.05], [Math.cos(a) * 0.074, top + 0.05, Math.sin(a) * 0.074], 0.004, STEEL, { seg: 5 });
  k.rod([0, top, 0], [0, top + 0.18, 0], 0.006, STEEL, { r2: 0.002 });
  k.ball(0.011, [0, top + 0.185, 0], glow, { seg: 10 });
  // cables of light down one side
  for (const s of [-1, 1]) k.tube(Array.from({ length: 10 }, (_, i) => {
    const t = i / 9;
    const a = t * 1.35 + (s > 0 ? 0 : PI);
    const r = 0.158 * (1 - 0.36 * t);
    return [Math.cos(a) * r, 0.03 + t * (top - 0.04), -Math.sin(a) * r] as V3;
  }), 0.005, of('pulse', 0x62e6ff), { seg: 5, res: 30 });
};

const SETS: Record<BoardId, { shop: Build; tower: Build }> = {
  compact: { shop: villageShop, tower: villageTower },
  big: { shop: cityShop, tower: cityTower },
  seaside: { shop: seasideShop, tower: seasideTower },
  ski: { shop: skiShop, tower: skiTower },
  tech: { shop: techShop, tower: techTower },
};

const cache = new Map<string, THREE.BufferGeometry>();
function one(board: BoardId, kind: 'shop' | 'tower', v: number, color: string): THREE.BufferGeometry {
  const key = `${board}|${kind}|${v}|${color}`;
  let g = cache.get(key);
  if (!g) {
    const k = new Kit();
    setGrain(5);
    k.in([0, 0, 0], [0, 0, 0], () => SETS[board][kind](k, v, of('enamel', new THREE.Color(color).getHex(), { m: 0.05, r: 0.4 })), kind === 'tower' ? 0.88 : 1);
    setGrain(1);
    g = k.build();
    cache.set(key, g);
  }
  return g;
}
/** One building by itself (for the box with the spare ones). Shared: do not change or free it. */
export const spareBuilding = (board: BoardId, kind: 'shop' | 'tower', v: number, color: string): THREE.BufferGeometry => one(board, kind, v, color);

/** Another board is on the table: its buildings are not needed any more. */
export function dropBuildings(): void {
  for (const g of cache.values()) g.dispose();
  cache.clear();
}

const mesh = (g: THREE.BufferGeometry): THREE.Mesh => {
  const m = new THREE.Mesh(g, stuff());
  m.castShadow = m.receiveShadow = true;
  return m;
};

/** Distance between two shops of a street. */
const STEP = 0.225;

/**
 * What stands on a field: one to four shops or a tower. `userData.last` is what was built last (to
 * let it drop onto the board); the rest is one mesh.
 */
export function makeBuildings(board: BoardId, field: number, n: number, color: string): THREE.Group {
  const g = new THREE.Group();
  if (n >= 5) {
    const m = mesh(one(board, 'tower', 0, color));
    g.add(m);
    g.userData.last = m;
    return g;
  }
  const at = (i: number) => (i - (n - 1) / 2) * STEP;
  const kind = (i: number) => (i + field * 3) % 4;
  if (n > 1) {
    const parts = Array.from({ length: n - 1 }, (_, i) => one(board, 'shop', kind(i), color).clone().translate(at(i), 0, 0));
    const m = mesh(mergeGeometries(parts, false)!);
    for (const p of parts) p.dispose();
    m.userData.own = true;
    g.add(m);
  }
  const last = mesh(one(board, 'shop', kind(n - 1), color));
  last.position.x = at(n - 1);
  g.add(last);
  g.userData.last = last;
  return g;
}

export function disposeBuildings(g: THREE.Object3D): void {
  for (const c of g.children) if (c.userData.own) (c as THREE.Mesh).geometry.dispose();
}
