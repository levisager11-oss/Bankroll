// The room the table stands in. Every board has its own: a sunny kitchen, a city loft at night, a
// terrace by the sea, a mountain hut with a fire, a neon-lit workshop. A room is built once out of
// simple shapes, photographed from above the table in all directions, and blurred like the
// background of a photo. The picture is then shown on the walls of a box that moves with the
// camera as the real room would, and is what the metal figures mirror. So a whole room costs one
// texture look-up per pixel, on every device.
import * as THREE from 'three';
import type { BoardId } from '../../engine/types';
import { dice, Kit, type V3 } from './kit';
import { of, stuffMaterial, stuff, world, type Stuff } from './stuff';

const PI = Math.PI;
/** Half the width and depth of a room, its floor and its ceiling (the table top is y = 0). */
const HW = 75;
const HD = 60;
export const FLOOR = -19;
const CEIL = 46;
/** Where the picture is taken from. */
const EYE = new THREE.Vector3(0, 7, 0);

/** Light and mood of a room, for everything on the table. */
export interface RoomLook {
  /** The main light: where it stands, its colour and strength, and what throws a pattern into it. */
  key: { pos: V3; color: number; power: number; gobo: 'window' | 'palm' | 'none'; soft: number };
  sky: number;
  ground: number;
  ambient: number;
  /** A second light without shadows, from the other side. */
  fill: { pos: V3; color: number; power: number };
  /** The light the room itself throws on what faces up or down (measured from its picture): lean shading adds it to the sky. */
  lift: { up: V3; down: V3 };
  /** Strength of the mirrored room. */
  mirror: number;
  exposure: number;
  /** 0 = day, 1 = night: lit windows, lamps, neon. */
  night: number;
  /** Colour the far end of the table fades to. */
  haze: number;
  /** Colours for the picture as a whole: how warm the shadows and the lights are. */
  shade: V3;
  light: V3;
}

export const ROOM_LOOKS: Record<BoardId, RoomLook> = {
  compact: { key: { pos: [-15, 17, -7], color: 0xffeacb, power: 3.7, gobo: 'window', soft: 0.35 }, sky: 0xfff0dc, ground: 0x8a6a4a, ambient: 0.85, fill: { pos: [10, 8, 10], color: 0xcfe0ff, power: 0.35 }, lift: { up: [0.377, 0.326, 0.264], down: [0.485, 0.391, 0.27] }, mirror: 0.55, exposure: 0.98, night: 0.12, haze: 0xb79a78, shade: [0.99, 1.0, 1.03], light: [1.03, 1.0, 0.95] },
  big: { key: { pos: [-3, 19, 4], color: 0xffd9a6, power: 3.5, gobo: 'none', soft: 0.5 }, sky: 0xc9d4ff, ground: 0x3a2618, ambient: 0.4, fill: { pos: [9, 7, -13], color: 0x86a8ff, power: 0.55 }, lift: { up: [0.064, 0.035, 0.023], down: [0.209, 0.168, 0.12] }, mirror: 0.5, exposure: 1.05, night: 0.85, haze: 0x14141f, shade: [0.95, 0.98, 1.1], light: [1.05, 1.0, 0.92] },
  seaside: { key: { pos: [11, 19, 6], color: 0xfff2d8, power: 4.0, gobo: 'palm', soft: 0.3 }, sky: 0xd4efff, ground: 0xd8b98c, ambient: 0.95, fill: { pos: [-10, 8, -10], color: 0x9fdcff, power: 0.4 }, lift: { up: [0.453, 0.639, 0.919], down: [0.493, 0.401, 0.282] }, mirror: 0.55, exposure: 0.95, night: 0.05, haze: 0xbfdde4, shade: [0.97, 1.0, 1.04], light: [1.02, 1.0, 0.96] },
  ski: { key: { pos: [4, 18, 5], color: 0xffcf94, power: 3.3, gobo: 'none', soft: 0.5 }, sky: 0xd8dcff, ground: 0x5a3218, ambient: 0.42, fill: { pos: [-12, 5, -8], color: 0xff8a40, power: 0.55 }, lift: { up: [0.116, 0.038, 0.029], down: [0.484, 0.387, 0.269] }, mirror: 0.55, exposure: 1.06, night: 0.7, haze: 0x2a1a12, shade: [0.98, 0.98, 1.04], light: [1.05, 1.0, 0.92] },
  tech: { key: { pos: [-4, 18, 3], color: 0xdfeaff, power: 2.7, gobo: 'none', soft: 0.6 }, sky: 0x9fb4ff, ground: 0x2a1840, ambient: 0.45, fill: { pos: [12, 6, -9], color: 0xff4fc0, power: 0.7 }, lift: { up: [0.115, 0.135, 0.19], down: [0.207, 0.168, 0.121] }, mirror: 0.6, exposure: 1.08, night: 1, haze: 0x0d0c1a, shade: [0.95, 0.98, 1.12], light: [1.0, 1.01, 1.03] },
};

// ---------- furniture ----------

type RGB = [number, number, number];
const hex = (c: number): RGB => {
  const k = new THREE.Color(c);
  return [k.r, k.g, k.b];
};
const mix3 = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const step = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Frame of a wall: x along it, y up from the floor, z out into the room. 0 far, 1 right, 2 near, 3 left. */
function onWall(k: Kit, side: number, fn: () => void): void {
  const pos: V3[] = [[0, FLOOR, -HD], [HW, FLOOR, 0], [0, FLOOR, HD], [-HW, FLOOR, 0]];
  k.in(pos[side], [0, [0, -PI / 2, PI, PI / 2][side], 0], fn);
}

function shell(k: Kit, wallS: Stuff, floorS: Stuff, ceilS: Stuff, o: { open?: number[]; skirting?: Stuff; panel?: Stuff } = {}): void {
  k.box([HW * 2, 1, HD * 2], [0, FLOOR - 0.5, 0], floorS, { edge: 0, grain: 0.12 });
  k.box([HW * 2, 1, HD * 2], [0, CEIL + 0.5, 0], ceilS, { edge: 0, grain: 0.12 });
  for (let s = 0; s < 4; s++) {
    if (o.open?.includes(s)) continue;
    const L = (s % 2 ? HD : HW) * 2;
    onWall(k, s, () => {
      k.box([L, CEIL - FLOOR, 1], [0, (CEIL - FLOOR) / 2, -0.5], wallS, { edge: 0, grain: 0.1 });
      if (o.panel) k.box([L, 24, 0.6], [0, 12, 0.2], o.panel, { edge: 0, grain: 0.15 });
      if (o.panel) k.box([L, 1, 1.4], [0, 24.4, 0.4], o.skirting ?? o.panel);
      if (o.skirting) k.box([L, 3, 1], [0, 1.5, 0.4], o.skirting);
    });
  }
}

/** A picture that shines by itself: the view out of a window, a screen, a poster in the light. */
function view(k: Kit, w: number, h: number, pos: V3, fn: (u: number, v: number) => RGB, glow: number, res = 28): void {
  const g = new THREE.PlaneGeometry(w, h, res, Math.max(4, Math.round((res * h) / w)));
  k.add(g, pos, of('plain', 0x000000, { g: Math.min(1, glow / 7) }), {
    paint: (p, _n, c) => {
      const local = lastView!;
      const q = p.clone().applyMatrix4(local);
      const [r, gr, b] = fn(q.x / w + 0.5, q.y / h + 0.5);
      c.setRGB(r, gr, b);
    },
  });
}
let lastView: THREE.Matrix4 | null = null;
/** Like view(), but remembers where it hangs so the picture can be painted in its own measurements. */
function picture(k: Kit, side: number, w: number, h: number, pos: V3, fn: (u: number, v: number) => RGB, glow: number, res = 28): void {
  const base: V3[] = [[0, FLOOR, -HD], [HW, FLOOR, 0], [0, FLOOR, HD], [-HW, FLOOR, 0]];
  const m = new THREE.Matrix4().compose(new THREE.Vector3(...base[side]), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, [0, -PI / 2, PI, PI / 2][side], 0)), new THREE.Vector3(1, 1, 1));
  m.multiply(new THREE.Matrix4().makeTranslation(...pos));
  lastView = m.invert();
  onWall(k, side, () => view(k, w, h, pos, fn, glow, res));
  lastView = null;
}

/** A window with its view, frame and bars, sill, and curtains if a cloth is given. */
function windowAt(k: Kit, side: number, x: number, y: number, w: number, h: number, fn: (u: number, v: number) => RGB, glow: number, frame: Stuff, o: { bars?: [number, number]; cloth?: Stuff } = {}): void {
  picture(k, side, w, h, [x, y + h / 2, 0.4], fn, glow, 36);
  onWall(k, side, () => {
    const t = 1.6;
    for (const s of [-1, 1]) {
      k.box([t, h + t * 2, 2], [x + (s * (w + t)) / 2, y + h / 2, 0.8], frame);
      k.box([w + t * 2, t, 2], [x, y + h / 2 + (s * (h + t)) / 2, 0.8], frame);
    }
    const [bx, by] = o.bars ?? [2, 2];
    for (let i = 1; i < bx; i++) k.box([0.9, h, 1.2], [x - w / 2 + (w / bx) * i, y + h / 2, 0.9], frame);
    for (let i = 1; i < by; i++) k.box([w, 0.9, 1.2], [x, y + (h / by) * i, 0.9], frame);
    k.box([w + 6, 1.2, 4.5], [x, y - 1.8, 2], frame);
    if (o.cloth)
      for (const s of [-1, 1])
        for (let i = 0; i < 6; i++) k.cyl(1.4, 1.7, h + 9, [x + s * (w / 2 + 1 + i * 2), y - 5, 2.4 + (i % 2) * 0.9], o.cloth, { seg: 8, grain: 0.3 });
  });
}

function shelf(k: Kit, x: number, y: number, w: number, s: Stuff, things: 'books' | 'jars' | 'gear', seed: number, depth = 7): void {
  k.box([w, 1, depth], [x, y, depth / 2], s);
  const R = dice(seed);
  let u = x - w / 2 + 1.5;
  while (u < x + w / 2 - 3) {
    const c = new THREE.Color().setHSL(R(), 0.35 + R() * 0.35, 0.3 + R() * 0.35).getHex();
    if (things === 'books' && R() < 0.85) {
      const t = 1 + R() * 1.4;
      const h = 6 + R() * 4;
      k.box([t, h, 5], [u + t / 2, y + 0.5 + h / 2, depth / 2], of('cloth', c, { r: 0.8 }), { grain: 0.3 });
      u += t + 0.1;
    } else if (things === 'gear') {
      const t = 4 + R() * 4;
      const h = 3 + R() * 5;
      k.box([t, h, 5], [u + t / 2, y + 0.5 + h / 2, depth / 2], of('plain', [0x20242c, 0x39404c, 0xd8dee6, 0x2b2338][Math.floor(R() * 4)], { r: 0.4 }));
      k.ball(0.35, [u + 1, y + 1.5, depth / 2 + 2.7], of('neon', [0x4dffb0, 0xff4fa0, 0x49c8ff][Math.floor(R() * 3)], { g: 1 }), { seg: 6 });
      u += t + 1.5;
    } else {
      const r = 1.3 + R() * 1.2;
      k.cyl(r, r, 3.5 + R() * 3, [u + r, y + 0.5, depth / 2], of('enamel', c), { seg: 12 });
      u += r * 2 + 1;
    }
  }
}

function plant(k: Kit, pos: V3, size: number, pot: Stuff | null, seed: number, kind: 'bush' | 'palm' | 'cactus' = 'bush'): void {
  const R = dice(seed);
  k.in(pos, [0, 0, 0], () => {
    if (pot) k.lathe([[0, 0], [size * 0.2, 0], [size * 0.27, size * 0.36], [size * 0.29, size * 0.4], [size * 0.25, size * 0.4], [0, size * 0.36]], [0, 0, 0], pot, { seg: 18 });
    const G = [0x3f7a3a, 0x5a9a45, 0x2f6636];
    if (kind === 'cactus') {
      const g = of('leaf', 0x4c8a4c);
      k.capsule(size * 0.12, size * 0.7, [0, size * 0.75, 0], g, { seg: 10 });
      k.capsule(size * 0.07, size * 0.22, [size * 0.22, size * 0.85, 0], g, { seg: 8 });
      return;
    }
    const n = kind === 'palm' ? 11 : 26;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * PI * 2 * 1.62 * (kind === 'palm' ? 1 : 3);
      const lean = kind === 'palm' ? 0.9 + R() * 0.5 : 0.25 + R() * 0.85;
      const L = size * (0.6 + R() * 0.5);
      const pts: V3[] = [];
      for (let j = 0; j <= 5; j++) {
        const t = j / 5;
        const out = Math.sin(lean * t * 1.25) * L * t;
        pts.push([Math.cos(a) * out, size * 0.38 + Math.cos(lean * t * 1.4) * L * t, Math.sin(a) * out]);
      }
      const rows = pts.map((p, j) => {
        const w = size * 0.07 * Math.sin(PI * Math.min(1, 0.12 + (j / 5) * 0.88)) * (kind === 'palm' ? 1.7 : 1.2);
        return [[p[0] - Math.sin(a) * w, p[1], p[2] + Math.cos(a) * w], p, [p[0] + Math.sin(a) * w, p[1], p[2] - Math.cos(a) * w]] as V3[];
      });
      const s = of('leaf', G[i % 3]);
      k.loft(rows, s, { grain: 0.4 });
      k.loft(rows, s, { grain: 0.4, flip: true });
    }
  });
}

function sofa(k: Kit, pos: V3, yaw: number, w: number, s: Stuff, pillows: number[]): void {
  k.in(pos, [0, yaw, 0], () => {
    k.box([w, 9, 22], [0, 7, 0], s, { edge: 2, grain: 0.2 });
    k.box([w, 16, 6], [0, 17, -9], s, { edge: 2.4, grain: 0.2 });
    for (const e of [-1, 1]) k.box([6, 15, 22], [e * (w / 2 + 1), 9, 0], s, { edge: 2.4, grain: 0.2 });
    pillows.forEach((c, i) => k.box([9, 9, 3.5], [-w / 2 + 9 + i * ((w - 14) / Math.max(1, pillows.length - 1)), 16.5, -3], of('cloth', c), { rot: [-0.3, 0, (i % 2 ? 1 : -1) * 0.2], edge: 1.6, grain: 0.3 }));
  });
}

/** Bulbs along a sagging cable. */
function lightChain(k: Kit, a: V3, b: V3, n: number, sag: number, colors: number[], r = 0.55, glow = 1): void {
  const at = (t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
  k.tube([0, 0.25, 0.5, 0.75, 1].map(at), 0.1, of('plain', 0x2a2420), { seg: 4, res: 16 });
  for (let i = 0; i < n; i++) k.ball(r, at((i + 0.5) / n), of('neon', colors[i % colors.length], { g: glow }), { seg: 8 });
}

function pendant(k: Kit, pos: V3, shade: Stuff, r = 6): void {
  const [x, y, z] = pos;
  k.rod([x, CEIL, z], [x, y + r * 0.7, z], 0.15, of('plain', 0x2a2420), { seg: 5 });
  k.lathe([[r * 0.16, r * 0.7], [r * 0.3, r * 0.62], [r, 0], [r * 0.96, 0], [r * 0.26, r * 0.56]], pos, shade, { seg: 26 });
  k.ball(r * 0.24, [x, y + r * 0.18, z], of('neon', 0xffd9a0, { g: 1 }), { seg: 12 });
}

function frame(k: Kit, side: number, x: number, y: number, w: number, h: number, fn: (u: number, v: number) => RGB, s: Stuff, glow = 0.35): void {
  onWall(k, side, () => k.box([w + 2.4, h + 2.4, 1], [x, y, 0.4], s));
  picture(k, side, w, h, [x, y, 1.1], fn, glow, 14);
}

/** The rug the table stands on. */
function underTable(k: Kit, rug: number, r = 34): void {
  k.box([r * 2.2, 0.5, r * 1.8], [0, FLOOR + 0.25, 0], of('knit', rug), { edge: 0.2, loc: (p) => [p.x / 1.6, p.z / 1.6, 0] });
  k.box([r * 2.05, 0.52, r * 1.65], [0, FLOOR + 0.3, 0], of('knit', new THREE.Color(rug).multiplyScalar(0.72).getHex()), { edge: 0.2, loc: (p) => [p.x / 1.6, p.z / 1.6, 0] });
}

type Make = (k: Kit, scene: THREE.Scene) => void;
const lampAt = (s: THREE.Scene, pos: V3, color: number, power: number, reach = 90) => {
  const l = new THREE.PointLight(color, power, reach, 1.1);
  l.position.set(...pos);
  s.add(l);
};
const daylight = (s: THREE.Scene, sky: number, ground: number, power: number) => s.add(new THREE.HemisphereLight(sky, ground, power));
const sunbeam = (s: THREE.Scene, pos: V3, color: number, power: number) => {
  const l = new THREE.DirectionalLight(color, power);
  l.position.set(...pos);
  l.castShadow = true;
  l.shadow.mapSize.set(1024, 1024);
  Object.assign(l.shadow.camera, { left: -95, right: 95, top: 95, bottom: -95, near: 1, far: 320 });
  l.shadow.bias = -0.002;
  s.add(l);
};

/** Green hills under a blue sky, seen from the kitchen. */
const garden = (seed: number) => (u: number, v: number): RGB => {
  const hill = 0.34 + 0.09 * Math.sin(u * 5 + seed) + 0.05 * Math.sin(u * 13 + seed * 2);
  const tree = 0.2 + 0.12 * Math.abs(Math.sin(u * 9 + seed * 3));
  if (v < tree) return mix3(hex(0x3f7f35), hex(0x86b84a), v / tree);
  if (v < hill) return mix3(hex(0x86b85a), hex(0xbfd98a), (v - tree) / Math.max(0.01, hill - tree));
  const cloud = Math.max(0, Math.sin(u * 7 + seed) * Math.sin(v * 9 + seed)) ** 2;
  return mix3(mix3(hex(0xdaf0ff), hex(0x7cc0f4), step(hill, 1, v)), [1, 1, 1], cloud * 0.8);
};

const kitchen: Make = (k, s) => {
  const white = of('plain', 0xfbf7ec, { r: 0.5 });
  const green = of('planks', 0x8fae8c, { r: 0.5 });
  const oak = of('wood', 0xc9955c);
  shell(k, of('plain', 0xf3e3bd, { r: 0.9 }), of('planks', 0xb98350), of('planks', 0xf2ebda), { skirting: white, panel: of('planks', 0xf6f0e0) });
  underTable(k, 0xc8553f);
  // beams
  for (const x of [-50, -17, 17, 50]) k.box([4, 4, HD * 2], [x, CEIL - 2, 0], oak, { grain: 0.15 });
  // far wall: the worktop under two sunny windows, shelves between them
  windowAt(k, 0, -34, 27, 34, 27, garden(1), 4.2, white, { bars: [3, 2], cloth: of('cloth', 0xf6dc9a) });
  windowAt(k, 0, 24, 27, 34, 27, garden(4), 4.2, white, { bars: [3, 2], cloth: of('cloth', 0xf6dc9a) });
  onWall(k, 0, () => {
    k.box([130, 21, 16], [-5, 10.5, 8], green, { grain: 0.3 });
    k.box([132, 1.6, 17.5], [-5, 21.8, 8.5], oak, { grain: 0.2 });
    for (let i = 0; i < 10; i++) {
      k.box([11, 15, 0.6], [-63 + i * 13, 10, 16.3], of('planks', 0x9fbd9b, { r: 0.5 }), { grain: 0.3 });
      k.box([0.7, 3, 0.8], [-59.5 + i * 13, 14, 16.9], of('metal', 0xd9a441));
    }
    shelf(k, 53, 36, 26, oak, 'jars', 5);
    shelf(k, 53, 48, 26, oak, 'jars', 9);
    // sink, kettle, bread, a bowl of lemons, herbs
    k.box([16, 1, 11], [-34, 22.4, 8], of('metal', 0xdfe3e6));
    k.tube([[-34, 22, 3], [-34, 32, 3], [-34, 33, 7], [-34, 29, 9]], 0.7, of('metal', 0xe8eaec));
    k.lathe([[0, 0], [4, 0], [4.6, 3], [3.4, 7], [1, 8], [0, 9]], [2, 22.6, 9], of('enamel', 0xd9443c), { seg: 22 });
    k.lathe([[0, 0], [3, 0], [6, 3.4], [5.7, 3.4], [2.8, 0.7], [0, 0.6]], [22, 22.6, 9], of('enamel', 0x3f7fc0), { seg: 22 });
    for (let i = 0; i < 6; i++) k.ball(1.7, [22 + Math.cos(i) * 2.6, 26, 9 + Math.sin(i) * 2.6], of('plain', 0xf6cf3a, { r: 0.5 }), { scale: [1.2, 1, 1], seg: 10 });
    k.capsule(3, 9, [39, 25.6, 8], of('plain', 0xb9783a), { rot: [0, 0.3, PI / 2], seg: 12 });
    // copper pans on a rail
    k.rod([-14, 50, 3], [4, 50, 3], 0.4, of('metal', 0xb9793f));
    for (let i = 0; i < 4; i++) k.cyl(3.4 - i * 0.5, 3.2 - i * 0.5, 1.6, [-12 + i * 5, 43, 3], of('metal', 0xd98a55), { rot: [PI / 2, 0, 0], seg: 20 });
  });
  for (const [x, z] of [[-58, -44], [58, -46]] as [number, number][]) plant(k, [x, FLOOR + 22.6, z - 6], 9, of('plain', 0xc9704a), x + 90);
  // right: a tall dresser with plates, the door to the garden
  onWall(k, 1, () => {
    k.box([46, 24, 12], [-18, 12, 6], oak, { grain: 0.2 });
    k.box([46, 34, 1.5], [-18, 41, 1], of('planks', 0xd9a86c), { grain: 0.2 });
    for (const y of [31, 41, 51]) {
      k.box([46, 1, 7], [-18, y, 4], oak);
      for (let i = 0; i < 6; i++) k.cyl(3.4, 3.4, 0.7, [-37 + i * 7.6, y + 4, 2.6], of('enamel', [0xf7f3e8, 0x5b8fc4, 0xf7f3e8, 0xe7b84a][(i + y) % 4]), { rot: [PI / 2 - 0.15, 0, 0], seg: 20 });
    }
  });
  windowAt(k, 1, 32, 4, 26, 50, garden(7), 4.4, white, { bars: [2, 4] });
  // left: the big window the sun comes through, a bench with pillows, a fridge
  windowAt(k, 3, -6, 22, 62, 32, garden(2), 6, white, { bars: [4, 2], cloth: of('cloth', 0xffffff) });
  onWall(k, 3, () => {
    k.box([64, 12, 14], [-6, 6, 7], white, { edge: 1 });
    k.box([62, 3, 13], [-6, 13, 7], of('cloth', 0x7fa8c9), { edge: 1.2, grain: 0.3 });
    [0xe8a33a, 0xf7f3e8, 0xc8553f, 0x8fae8c].forEach((c, i) => k.box([9, 9, 3], [-30 + i * 15, 18, 4], of('cloth', c), { rot: [-0.25, 0, 0.1 * (i - 1)], edge: 1.4, grain: 0.3 }));
    k.box([20, 48, 18], [47, 24, 9], of('enamel', 0xbfe0d6, { r: 0.3 }), { edge: 2.6 });
    k.box([1, 14, 1.4], [39, 30, 18.6], of('metal', 0xe8eaec));
  });
  // near: the stove, a clock, pictures by the children, a hanging lamp row
  onWall(k, 2, () => {
    k.box([26, 22, 16], [18, 11, 8], of('enamel', 0x2f3b42), { edge: 1.4 });
    k.box([18, 10, 0.8], [18, 11, 16.4], of('neon', 0xffa040, { g: 0.4 }));
    k.box([26, 16, 12], [18, 56, 6], of('metal', 0xd98a55, { r: 0.35 }), { edge: 1 });
    k.box([70, 21, 15], [-36, 10.5, 7.5], green, { grain: 0.3 });
    k.box([72, 1.6, 16.5], [-36, 21.8, 8], oak, { grain: 0.2 });
    k.cyl(6, 6, 1.4, [48, 46, 0.6], white, { rot: [PI / 2, 0, 0], seg: 30 });
    k.ring(6, 0.7, [48, 46, 2], of('plain', 0x2f3b42), { rot: [PI / 2, 0, 0], seg: 30 });
    k.box([0.6, 4, 0.4], [48, 47.6, 2.2], of('plain', 0x222222));
    k.box([3, 0.6, 0.4], [49.2, 46, 2.2], of('plain', 0x222222));
    shelf(k, -36, 40, 60, oak, 'jars', 21);
  });
  frame(k, 2, -52, 52, 13, 10, (u, v) => (Math.hypot(u - 0.5, v - 0.55) < 0.25 ? hex(0xf2c230) : hex(0x9fd0ee)), white, 0.7);
  frame(k, 2, -30, 52, 10, 10, (_u, v) => (v < 0.4 ? hex(0x7fb24a) : hex(0xf7dcc0)), white, 0.7);
  pendant(k, [-20, 30, 0], of('enamel', 0x5f9f8f));
  pendant(k, [20, 30, 0], of('enamel', 0x5f9f8f));
  daylight(s, 0xfff2dc, 0xb08a5c, 1.5);
  sunbeam(s, [-120, 95, -30], 0xffe2b0, 2.6);
  lampAt(s, [0, 30, 0], 0xffe4b8, 30, 120);
};

/** The skyline at night. */
const skyline = (seed: number) => {
  const R = dice(seed);
  const towers = Array.from({ length: 26 }, (_, i) => ({ x: (i + R()) / 26, w: 0.02 + R() * 0.03, h: 0.18 + R() ** 1.6 * 0.6, tone: R() }));
  return (u: number, v: number): RGB => {
    let sky = mix3(hex(0x3a2c5c), hex(0x0a1230), step(0.05, 0.8, v));
    sky = mix3(sky, hex(0xc4603c), step(0.4, 0.0, v) * 0.55);
    for (const t of towers) if (Math.abs(u - t.x) < t.w && v < t.h) return mix3(hex(0x0b0f1c), hex(0x1c2440), t.tone * 0.7);
    return sky;
  };
};
/** Small lamps in the towers outside. */
function cityLights(k: Kit, side: number, x: number, y: number, w: number, h: number, seed: number): void {
  const R = dice(seed);
  onWall(k, side, () => {
    for (let i = 0; i < 150; i++) {
      const v = R() ** 1.7;
      const c = R() < 0.72 ? 0xffc070 : R() < 0.5 ? 0x9fd0ff : R() < 0.5 ? 0xff5a48 : 0xffffff;
      k.box([0.5 + R() * 0.5, 0.5 + R() * 0.6, 0.2], [x + (R() - 0.5) * w * 0.96, y + v * h * 0.72 + 1, 0.6], of('neon', c, { g: 0.6 + R() * 0.4 }), { edge: 0 });
    }
  });
}

const loft: Make = (k, s) => {
  const steel = of('metal', 0x2b2c30, { r: 0.5, m: 0.6 });
  const walnut = of('wood', 0x6a4028);
  const brick = of('brick', 0x9a4e38);
  shell(k, of('plain', 0x4b4a52, { r: 0.9 }), of('planks', 0x7a4f30), of('plain', 0x26262b, { r: 0.9 }), { skirting: of('plain', 0x1c1c20) });
  underTable(k, 0x2f4a63);
  // brick walls: near and left
  for (const side of [2, 3]) onWall(k, side, () => k.box([side === 2 ? 150 : 120, 65, 0.6], [0, 32.5, 0.2], brick, { edge: 0, loc: (p) => [p.x / 4.4 + 60, p.y / 1.9 + 60, 0] }));
  for (const z of [-40, 0, 40]) k.box([HW * 2, 3, 2.4], [0, CEIL - 3, z], steel);
  for (const x of [-60, 60]) k.cyl(1.6, 1.6, HD * 2, [x, CEIL - 7, -HD], of('metal', 0x8a8f94, { r: 0.4 }), { rot: [PI / 2, 0, 0], seg: 14 });
  // far wall: windows from wall to wall over the city
  windowAt(k, 0, 0, 6, 142, 54, skyline(3), 1.5, steel, { bars: [7, 3] });
  cityLights(k, 0, 0, 6, 142, 54, 11);
  windowAt(k, 1, -16, 8, 74, 50, skyline(8), 1.4, steel, { bars: [4, 3] });
  cityLights(k, 1, -16, 8, 74, 50, 23);
  k.in([0, 0, -HD + 14], [0, 0, 0], () => {
    // a long low sideboard with a record player, lamps and plants in front of the glass
    k.box([64, 12, 12], [-26, FLOOR + 8, 0], walnut, { grain: 0.25 });
    k.box([15, 2.4, 11], [-42, FLOOR + 15.2, 0], of('wood', 0x8a5a38));
    k.cyl(5, 5, 0.5, [-43, FLOOR + 16.4, 0], of('plain', 0x141416, { r: 0.25 }), { seg: 26 });
    k.lathe([[0, 0], [3, 0], [3.4, 3], [1.4, 8], [0.8, 13]], [-14, FLOOR + 14, 0], of('enamel', 0x2f7f86), { seg: 20 });
    k.lathe([[7, 0], [4.6, 9], [4.4, 9], [6.8, 0]], [-14, FLOOR + 24, 0], of('neon', 0xffc47a, { g: 0.55 }), { seg: 24 });
  });
  plant(k, [30, FLOOR, -HD + 15], 26, of('plain', 0xd8d4cc), 4);
  plant(k, [58, FLOOR, -HD + 15], 32, of('plain', 0x2c2c30), 14, 'palm');
  // right: a sofa under the smaller window, a floor lamp
  sofa(k, [HW - 18, FLOOR, 30], -PI / 2, 46, of('cloth', 0xb5653a), [0xf0d9a8, 0x2f4a63, 0xe8a33a]);
  k.rod([HW - 12, FLOOR, 0], [HW - 12, FLOOR + 44, 0], 0.5, of('metal', 0xd9a441));
  k.tube([[HW - 12, FLOOR + 44, 0], [HW - 14, FLOOR + 52, 0], [HW - 24, FLOOR + 53, 0], [HW - 30, FLOOR + 47, 0]], 0.5, of('metal', 0xd9a441));
  k.lathe([[1, 4], [6, 0], [5.8, 0], [0.8, 3.6]], [HW - 30, FLOOR + 42, 0], of('metal', 0xd9a441), { seg: 24 });
  k.ball(2, [HW - 30, FLOOR + 43, 0], of('neon', 0xffd08a, { g: 1 }));
  // left: books from the floor up, a neon sign, a bar cart
  onWall(k, 3, () => {
    for (let y = 8; y < 60; y += 11) shelf(k, -22, y, 60, walnut, 'books', 40 + y, 8);
    for (const x of [-52, -32, -12, 8]) k.box([1.2, 60, 8], [x, 30, 4], walnut);
    // an "open" ring of neon
    k.ring(9, 0.6, [36, 42, 2], of('neon', 0xff5a7a, { g: 1 }), { rot: [PI / 2, 0, 0], seg: 40 });
    k.tube([[30, 40, 2], [34, 46, 2], [38, 38, 2], [42, 45, 2]], 0.6, of('neon', 0x5ad0ff, { g: 1 }));
    k.box([28, 1.2, 12], [36, 20, 9], walnut);
    k.box([28, 1.2, 12], [36, 8, 9], walnut);
    for (const x of [-1, 1]) k.rod([36 + x * 13.4, 0, 9], [36 + x * 13.4, 24, 9], 0.5, of('metal', 0xd9a441));
    [0x2f7f56, 0xb5653a, 0xd9c27a, 0x7a2f3a].forEach((c, i) => k.lathe([[0, 0], [1.8, 0], [1.8, 6], [0.7, 8.4], [0.7, 11]], [27 + i * 5.4, 20.6, 9], of('glass', c, { g: 0.03 }), { seg: 14 }));
  });
  // near: big pictures on the brick, a guitar, more warm lamps
  frame(k, 2, -34, 38, 34, 24, (u, v) => (v < 0.35 + 0.2 * Math.sin(u * 4) ? hex(0xd9543a) : u > 0.6 && v > 0.6 ? hex(0xf2c230) : hex(0xf1e4cc)), of('plain', 0x15151a), 0.5);
  frame(k, 2, 4, 42, 16, 22, (u, v) => (Math.abs(u - 0.5) < 0.2 + 0.2 * Math.sin(v * 8) ? hex(0x2f7f86) : hex(0xf1e4cc)), of('plain', 0x15151a), 0.5);
  onWall(k, 2, () => {
    k.box([54, 18, 14], [30, 9, 7], of('plain', 0x232428, { r: 0.4 }), { edge: 1 });
    k.box([56, 1.4, 15], [30, 18.8, 7.5], of('stone', 0xd8d4cc));
    for (let i = 0; i < 3; i++) k.lathe([[0.4, 3], [2.6, 0], [2.4, 0]], [14 + i * 16, 40, 10], of('metal', 0xc98a4a), { seg: 18 });
    for (let i = 0; i < 3; i++) k.ball(1.4, [14 + i * 16, 40.6, 10], of('neon', 0xffc880, { g: 1 }));
  });
  sofa(k, [-44, FLOOR, HD - 16], PI, 38, of('cloth', 0x3f5b56), [0xe8a33a, 0xd8d4cc]);
  lightChain(k, [-HW + 2, CEIL - 8, HD - 4], [HW - 2, CEIL - 8, HD - 4], 26, 7, [0xffcf8a], 0.7);
  lightChain(k, [-HW + 2, CEIL - 6, -HD + 5], [HW - 2, CEIL - 6, -HD + 5], 24, 6, [0xffcf8a], 0.7);
  daylight(s, 0x9aa6e0, 0x5a3c28, 1.0);
  lampAt(s, [0, 28, 6], 0xffc88a, 110, 130);
  lampAt(s, [HW - 30, 20, 0], 0xffb870, 34, 60);
  lampAt(s, [-14, 8, -HD + 14], 0xffb870, 22, 50);
  lampAt(s, [30, 18, HD - 12], 0xffb870, 26, 60);
  lampAt(s, [-HW + 10, 22, -34], 0xff7a90, 18, 50);
};

const terrace: Make = (k, s) => {
  const white = of('planks', 0xf6f1e4);
  const deck = of('planks', 0xd9b88a);
  // the house stands behind us (near side) and to the left; the rest is open to the sea
  k.box([HW * 2 + 40, 1, HD * 2 + 20], [0, FLOOR - 0.5, 10], deck, { edge: 0, grain: 0.1 });
  for (const side of [2]) onWall(k, side, () => {
    k.box([150, 65, 1], [0, 32.5, -0.5], of('planks', 0xf3efe2), { edge: 0, grain: 0.12 });
    for (const x of [-46, 0, 46]) {
      k.box([26, 44, 1.6], [x, 26, 0.6], of('plain', 0x57b0b8), { edge: 0.6 });
      k.box([21, 39, 1.8], [x, 26, 0.8], of('neon', 0xffe0ae, { g: 0.2 }), { edge: 0.4 });
      k.box([1.2, 40, 2.2], [x, 26, 0.9], of('plain', 0x57b0b8));
      k.box([22, 1.2, 2.2], [x, 26, 0.9], of('plain', 0x57b0b8));
    }
    for (const x of [-24, 23]) k.capsule(4, 40, [x, 24, 3], of('enamel', x < 0 ? 0xf08a5a : 0xf6d25a), { rot: [-0.05, 0, 0.05], scale: [1, 1, 0.22], seg: 20 });
  });
  // sky all round
  const sky = new THREE.SphereGeometry(400, 40, 24);
  k.add(sky.scale(-1, 1, 1), [0, 0, 0], of('plain', 0, { g: 0.2 }), {
    paint: (p, _n, c) => {
      const a = Math.atan2(p.z, p.x);
      const e = Math.asin(Math.max(-1, Math.min(1, p.y / 400)));
      let r = mix3(hex(0xbfe8f8), hex(0x2f8fe0), step(0.0, 0.7, e));
      const cl = Math.max(0, Math.sin(a * 5 + Math.sin(e * 14)) * Math.sin(e * 16 + a * 2)) * step(0.05, 0.16, e) * step(0.75, 0.4, e);
      r = mix3(r, [1, 1, 1], cl * 0.85);
      // the sun's glow
      const sun = Math.max(0, Math.cos(a - 0.5) * Math.cos(e - 0.9)) ** 40;
      r = mix3(r, [1, 0.96, 0.85], sun);
      c.setRGB(...r);
    },
  });
  // sea, a strip of beach, islands
  k.box([900, 1, 460], [0, FLOOR - 9, -290], of('plain', 0x21a6b8, { r: 0.25, g: 0.05 }), {
    edge: 0,
    paint: (p, _n, c) => c.setRGB(...mix3(hex(0x5fd8d0), hex(0x1c7fb4), step(-70, -330, p.z))),
  });
  k.add(new THREE.PlaneGeometry(900, 260, 40, 24).rotateX(-PI / 2), [0, FLOOR - 7, -170], of('plain', 0x4fd0cc, { r: 0.2, g: 0.06 }), { paint: (p, _n, c) => c.setRGB(...mix3(hex(0x8ff0e0), hex(0x1f8fc0), step(-85, -270, p.z))) });
  k.box([900, 6, 70], [0, FLOOR - 8.2, -84], of('sand', 0xf6e0ae), { edge: 2 });
  for (const [x, z, r] of [[-190, -330, 60], [120, -360, 90], [230, -300, 44]] as V3[]) k.ball(r, [x, FLOOR - 16, z], of('leaf', 0x4fa05a, { g: 0.03 }), { scale: [1.6, 0.42, 1], seg: 18 });
  for (const [x, z, c] of [[-70, -200, 0xffffff], [60, -230, 0xff8a5a], [10, -290, 0xffffff]] as V3[]) {
    k.shape([[0, 0], [11, 2], [0, 26]], 0.4, [x, FLOOR - 5, z], of('plain', c, { g: 0.1 }));
    k.shape([[-1, 3], [-8, 3], [-1, 22]], 0.4, [x, FLOOR - 5, z], of('plain', 0xffffff, { g: 0.1 }));
    k.box([18, 2.5, 5], [x + 1, FLOOR - 6, z], of('plain', 0xffffff), { edge: 1 });
  }
  // side beach with palms
  for (const x of [-1, 1]) k.box([260, 6, 200], [x * (HW + 142), FLOOR - 7.5, 10], of('sand', 0xf3dba6), { edge: 2 });
  const palmTree = (x: number, z: number, h: number, seed: number) => {
    const R = dice(seed);
    const lean = (R() - 0.5) * 16;
    const pts: V3[] = [0, 0.33, 0.66, 1].map((t) => [x + lean * t * t, FLOOR - 5 + h * t, z + lean * 0.4 * t * t]);
    k.tube(pts, 1.7, of('planks', 0xa9825a), { seg: 9, grain: 0.4 });
    plant(k, [pts[3][0], pts[3][1] - 13, pts[3][2]], 34, null, seed, 'palm');
  };
  palmTree(-HW - 26, -34, 62, 5);
  palmTree(-HW - 60, 16, 74, 6);
  palmTree(HW + 24, -44, 70, 7);
  palmTree(HW + 52, 8, 60, 8);
  palmTree(HW + 30, 42, 66, 9);
  palmTree(-HW - 34, 52, 58, 12);
  // the terrace: posts, a roof of slats with bougainvillea, a white rail
  for (const x of [-HW + 3, -HW / 3, HW / 3, HW - 3]) k.box([3, 66, 3], [x, FLOOR + 33, -HD + 4], white);
  for (const z of [-HD / 4, HD / 2]) for (const x of [-HW + 3, HW - 3]) k.box([3, 66, 3], [x, FLOOR + 33, z], white);
  for (let i = 0; i < 22; i++) k.box([2, 3, HD * 2], [-HW + 4 + i * 7, CEIL + 1, 0], white);
  for (const z of [-HD + 4, 0, HD - 4]) k.box([HW * 2, 3, 3], [0, CEIL - 2, z], white);
  for (const [a, b] of [[[-HW + 3, -HD + 4], [HW - 3, -HD + 4]], [[-HW + 3, -HD + 4], [-HW + 3, HD - 6]], [[HW - 3, -HD + 4], [HW - 3, HD - 6]]] as [[number, number], [number, number]][]) {
    k.rod([a[0], FLOOR + 21, a[1]], [b[0], FLOOR + 21, b[1]], 1, white);
    const n = 24;
    for (let i = 1; i < n; i++) k.rod([a[0] + ((b[0] - a[0]) * i) / n, FLOOR, a[1] + ((b[1] - a[1]) * i) / n], [a[0] + ((b[0] - a[0]) * i) / n, FLOOR + 21, a[1] + ((b[1] - a[1]) * i) / n], 0.45, white, { seg: 5 });
  }
  const R = dice(3);
  for (let i = 0; i < 70; i++) k.ico(2.2 + R() * 2.4, [-HW + 6 + R() * 40 * (i % 2 ? 1 : 3.4), CEIL - 1 - R() * 7, -HD + 4 + R() * 9], of('leaf', R() < 0.6 ? 0xe0489a : 0x4f9a4a), { detail: 1, grain: 0.3 });
  // loungers, a hammock, a surfboard, lanterns
  sofa(k, [-HW + 24, FLOOR, -8], PI / 2, 44, of('cloth', 0xf4efe2), [0x3fb0c0, 0xf0845a, 0xf6d25a]);
  sofa(k, [HW - 24, FLOOR, 14], -PI / 2, 36, of('cloth', 0xf4efe2), [0xf0845a, 0x3fb0c0]);
  plant(k, [-HW + 14, FLOOR, 40], 26, of('plain', 0xd9805a), 31);
  plant(k, [HW - 14, FLOOR, -34], 30, of('plain', 0x4f9fb0), 32, 'palm');
  for (let i = 0; i < 9; i++) k.rod([20 + i * 3, CEIL - 3, -HD + 10], [23 + i * 2.4, FLOOR + 26 + Math.abs(i - 4) * 1.2, -HD + 24], 0.12, white, { seg: 4 });
  lightChain(k, [-HW + 4, CEIL - 5, -HD + 6], [HW - 4, CEIL - 5, -HD + 6], 18, 8, [0xfff0c8, 0xffb070, 0x9fe8e0], 1, 0.6);
  underTable(k, 0x4fb0b8);
  daylight(s, 0xd8f0ff, 0xf0d8a8, 2.1);
  sunbeam(s, [120, 150, 70], 0xfff0d0, 3.1);
};

/** Snowy peaks at dusk. */
const peaks = (seed: number) => (u: number, v: number): RGB => {
  const m = 0.42 + 0.2 * Math.abs(Math.sin(u * 3.1 + seed)) + 0.09 * Math.abs(Math.sin(u * 8.3 + seed * 2)) + 0.03 * Math.abs(Math.sin(u * 21));
  const tr = 0.16 + 0.07 * Math.abs(Math.sin(u * 37 + seed));
  if (v < tr) return mix3(hex(0x1c2c3c), hex(0x35506a), v / tr);
  if (v < m) return mix3(hex(0x7f9cc8), hex(0xf2c8c0), step(m - 0.26, m, v));
  return mix3(hex(0xf0a08a), hex(0x35427e), step(m, 0.95, v));
};

const hut: Make = (k, s) => {
  const log = of('planks', 0x9a6338);
  const dark = of('wood', 0x55321c);
  const rock = of('stone', 0x8f8980);
  shell(k, log, of('planks', 0x6e4526), of('planks', 0x7a4c2a), { skirting: dark });
  underTable(k, 0xa03a30);
  for (const x of [-54, -18, 18, 54]) k.cyl(2.6, 2.6, HD * 2, [x, CEIL - 3, -HD], dark, { rot: [PI / 2, 0, 0], seg: 12, grain: 0.2 });
  // left: the fireplace
  onWall(k, 3, () => {
    k.box([52, 44, 16], [0, 22, 8], rock, { edge: 1.6, grain: 0.35 });
    k.box([32, 24, 13], [0, 44, 6], rock, { edge: 1.6, grain: 0.35 });
    const R = dice(9);
    for (let i = 0; i < 60; i++) {
      const x = -25 + R() * 50;
      const y = 3 + R() * 40;
      if (Math.abs(x) < 15 && y < 26) continue;
      k.box([5 + R() * 5, 3 + R() * 3, 3], [x, y, 15.4 + R()], of('stone', new THREE.Color(0x8f8980).multiplyScalar(0.7 + R() * 0.6).getHex()), { edge: 0.9, rot: [0, 0, (R() - 0.5) * 0.2], grain: 0.4 });
    }
    k.box([28, 23, 2], [0, 13, 15.6], of('plain', 0x160d08), { edge: 0 });
    k.box([60, 3, 20], [0, 31, 9], dark, { grain: 0.2 });
    for (let i = 0; i < 4; i++) k.cyl(1.8, 1.8, 20, [-10, 3.4 + (i > 1 ? 3 : 0), 17 + (i % 2) * 3.4], of('wood', 0x3a2414), { rot: [0, 0, -PI / 2], seg: 9 });
    for (let i = 0; i < 9; i++) {
      const h = 9 + R() * 9;
      k.add(new THREE.ConeGeometry(2.6, h, 7, 4).translate(0, h / 2, 0), [-9 + i * 2.3, 5, 17.6 + (i % 3)], of('fire', 0xffffff, { g: 0.9 }), { loc: (p) => [p.x, p.y / h, i * 0.17] });
    }
    // on the mantelpiece: candles, a clock, a lantern
    for (const [x, h] of [[-24, 6], [-20, 4], [22, 5]]) {
      k.cyl(1.2, 1.2, h, [x, 32.6, 9], of('plain', 0xf6ecd4), { seg: 12 });
      k.ball(0.8, [x, 33.8 + h, 9], of('neon', 0xffc060, { g: 1 }), { scale: [0.7, 1.5, 0.7], seg: 8 });
    }
    k.cyl(5, 5, 3, [0, 38, 8], of('metal', 0xc9963f), { rot: [PI / 2, 0, 0], seg: 24 });
    k.cyl(4.2, 4.2, 0.6, [0, 38, 11], of('plain', 0xf6ecd4), { rot: [PI / 2, 0, 0], seg: 24 });
    // crossed skis over it
    for (const a of [-0.5, 0.5]) k.box([2.2, 34, 0.8], [0, 54, 12.6 + a], of('wood', a < 0 ? 0xc8483a : 0xd99a3a), { rot: [0, 0, a], edge: 0.4 });
    k.box([20, 14, 14], [40, 7, 9], of('wood', 0x7a4c2a));
    for (let i = 0; i < 11; i++) k.cyl(2.3, 2.3, 13, [33.5 + (i % 4) * 4.4, 16.4 + Math.floor(i / 4) * 4, 2.5], of('wood', 0xa8743f), { rot: [PI / 2, 0, 0], seg: 9 });
  });
  // far: windows onto the peaks at dusk, snow on the sills
  for (const x of [-44, 0, 44]) {
    windowAt(k, 0, x, 20, 30, 30, peaks(x * 0.1 + 2), 1.7, dark, { bars: [2, 2], cloth: of('cloth', 0xb03a30) });
    onWall(k, 0, () => k.box([31, 2.4, 2.4], [x, 21, 1.4], of('snow', 0xffffff, { g: 0.12 }), { edge: 1 }));
  }
  onWall(k, 0, () => {
    k.box([130, 10, 14], [0, 5, 7], log, { grain: 0.2 });
    k.box([128, 3, 13], [0, 11.5, 7], of('knit', 0xb8463a), { edge: 1.2, loc: (p) => [p.x / 1.4, p.z / 1.4, 0] });
    [0xf1e4cc, 0x3f6a58, 0xf1e4cc, 0xd99a3a, 0xf1e4cc, 0x3f6a58].forEach((c, i) => k.box([9, 9, 3.4], [-52 + i * 21, 17, 4], of('cloth', c), { rot: [-0.3, 0, (i % 2 ? 0.14 : -0.1)], edge: 1.5, grain: 0.3 }));
  });
  // right: skis, coats, a shelf, the door with a small snowy window
  onWall(k, 1, () => {
    k.box([28, 50, 1.6], [30, 25, 0.6], of('planks', 0x6a3f22), { grain: 0.25 });
    k.box([14, 14, 1.8], [30, 36, 0.8], of('plain', 0x8fb0e0, { g: 0.24 }));
    [0xd8443a, 0x2f7fb0, 0xf0c23a, 0x3f9a6a].forEach((c, i) => {
      k.box([1.9, 40, 0.7], [-46 + i * 6, 22, 2.4], of('enamel', c), { rot: [-0.05, 0, 0.03], edge: 0.35 });
      k.box([1.9, 40, 0.7], [-43.6 + i * 6, 22, 2.4], of('enamel', c), { rot: [-0.05, 0, 0.03], edge: 0.35 });
    });
    shelf(k, -14, 44, 34, dark, 'jars', 71);
    for (let i = 0; i < 4; i++) k.capsule(3.4, 11, [-10 + i * 7.5, 26, 3], of('cloth', [0x35507a, 0x9a3a32, 0xd9a24a, 0x3f5b46][i]), { seg: 10, scale: [1, 1, 0.6], grain: 0.4 });
    k.box([32, 2, 1.6], [1, 36, 0.8], dark);
  });
  // near: a sofa with a sheepskin, bookshelves, a lamp, a tree with lights
  sofa(k, [-10, FLOOR, HD - 17], PI, 54, of('cloth', 0x5b6f5a), [0xf1e4cc, 0xb8463a, 0xd99a3a]);
  onWall(k, 2, () => {
    for (let y = 30; y < 60; y += 11) shelf(k, 10, y, 62, dark, 'books', 90 + y, 7);
  });
  k.in([52, FLOOR, HD - 20], [0, 0, 0], () => {
    for (let i = 0; i < 6; i++) k.cone(17 - i * 2.5, 15, [0, 5 + i * 7.4, 0], of('leaf', 0x2f5f3f), { seg: 14, grain: 0.3 });
    const R = dice(12);
    for (let i = 0; i < 60; i++) {
      const t = R();
      const a = R() * PI * 2;
      const r = (1 - t) * 15 + 1.4;
      k.ball(0.7, [Math.cos(a) * r, 9 + t * 42, Math.sin(a) * r], of('neon', [0xffcf7a, 0xffcf7a, 0xff6a50, 0x7ac0ff][i % 4], { g: 0.9 }), { seg: 6 });
    }
  });
  // a wheel of lamps, light chains along the beams
  k.ring(15, 0.9, [0, 34, 0], dark, { seg: 36 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * PI * 2;
    k.cyl(0.9, 0.9, 3, [Math.cos(a) * 15, 34.6, Math.sin(a) * 15], of('plain', 0xf6ecd4), { seg: 8 });
    k.ball(1, [Math.cos(a) * 15, 39, Math.sin(a) * 15], of('neon', 0xffc060, { g: 1 }), { seg: 8, scale: [0.8, 1.4, 0.8] });
  }
  lightChain(k, [-HW + 2, CEIL - 6, -HD + 3], [HW - 2, CEIL - 6, -HD + 3], 30, 5, [0xffcf7a], 0.7);
  lightChain(k, [HW - 3, CEIL - 8, -HD + 3], [HW - 3, CEIL - 8, HD - 3], 24, 6, [0xffcf7a], 0.7);
  daylight(s, 0xa8b8f0, 0x7a4a28, 0.95);
  lampAt(s, [-HW + 26, FLOOR + 14, 0], 0xff7a2c, 90, 110);
  lampAt(s, [0, 30, 0], 0xffb870, 60, 110);
  lampAt(s, [48, 10, HD - 24], 0xffb060, 22, 60);
  lampAt(s, [0, 12, -HD + 16], 0x9fb8ff, 16, 60);
};

const lab: Make = (k, s) => {
  const dark = of('plain', 0x1b1d28, { r: 0.55 });
  const grey = of('plain', 0x343848, { r: 0.5 });
  const metal = of('metal', 0x767c8c, { r: 0.4 });
  const neon = (c: number, g = 1) => of('neon', c, { g });
  shell(k, of('plain', 0x2a2c3c, { r: 0.8 }), of('plain', 0x3b3f4d, { r: 0.35 }), of('plain', 0x15161f), { skirting: of('plain', 0x0e0f16) });
  // panels on the walls with light between them
  for (let sd = 0; sd < 4; sd++) {
    const L = sd % 2 ? 120 : 150;
    onWall(k, sd, () => {
      for (let i = 0; i < L / 15; i++) k.box([14, 62, 0.8], [-L / 2 + 7.5 + i * 15, 32, 0.2], i % 3 ? grey : dark, { edge: 0.4 });
      k.box([L, 0.9, 0.9], [0, 60, 1], neon(sd % 2 ? 0xff3fae : 0x38c8ff, 0.9), { edge: 0 });
      k.box([L, 0.7, 0.7], [0, 3.6, 1], neon(sd % 2 ? 0x7a4dff : 0x38c8ff, 0.6), { edge: 0 });
    });
  }
  const code = (c: number, seed: number) => (u: number, v: number): RGB => {
    const row = Math.floor(v * 14);
    const r = Math.abs(Math.sin(row * 12.9 + seed * 7.1)) * 0.8 + 0.08;
    return u < r && Math.abs((v * 14) % 1 - 0.5) < 0.32 ? hex(c) : hex(0x0a1420);
  };
  // far: a wall of screens over a workbench
  onWall(k, 0, () => {
    k.box([132, 2, 20], [0, 21, 12], of('wood', 0x4a3a34), { grain: 0.2 });
    for (const x of [-60, -20, 20, 60]) k.box([3, 20, 17], [x, 10, 12], metal);
    shelf(k, -46, 22, 34, grey, 'gear', 5, 9);
    shelf(k, 46, 22, 34, grey, 'gear', 8, 9);
  });
  [[-44, 42, 30, 18, 0x4dffb0], [-9, 45, 34, 22, 0x49c8ff], [27, 42, 30, 18, 0xff6ac0], [55, 45, 18, 26, 0xffc24d]].forEach(([x, y, w, h, c], i) => {
    onWall(k, 0, () => k.box([w + 2, h + 2, 1.6], [x, y, 2], of('plain', 0x0c0d12)));
    picture(k, 0, w, h, [x, y, 3], code(c, i + 1), 3, 30);
  });
  // right: server racks with their lights
  onWall(k, 1, () => {
    const R = dice(44);
    for (let i = 0; i < 6; i++) {
      const x = -46 + i * 15;
      k.box([14, 54, 14], [x, 27, 7], of('plain', 0x11131a, { r: 0.35 }), { edge: 0.8 });
      for (let j = 0; j < 14; j++) {
        k.box([12, 2.8, 0.6], [x, 5 + j * 3.6, 14.2], of('plain', 0x262a36, { r: 0.35 }), { edge: 0.2 });
        for (let n = 0; n < 5; n++) if (R() < 0.6) k.box([0.7, 0.7, 0.4], [x - 5 + n * 1.5, 5 + j * 3.6, 14.6], neon([0x4dffb0, 0x4dffb0, 0x49c8ff, 0xffb03a][Math.floor(R() * 4)]), { edge: 0 });
      }
    }
    k.box([1.6, 58, 1.6], [48, 30, 3], neon(0xff3fae), { edge: 0 });
  });
  // left: big windows over a neon city
  windowAt(k, 3, 0, 14, 92, 42, (u, v) => {
    const c = skyline(17)(u, v);
    return [c[0] * 1.1 + 0.03, c[1] * 0.8, c[2] * 1.6 + 0.04];
  }, 1.5, dark, { bars: [5, 1] });
  cityLights(k, 3, 0, 14, 92, 42, 61);
  onWall(k, 3, () => {
    [[-34, 30, 0xff3fae], [-6, 38, 0x38c8ff], [26, 28, 0x9a5cff], [38, 40, 0xffb03a]].forEach(([x, y, c], i) => k.box([i % 2 ? 2 : 7, i % 2 ? 9 : 2, 0.4], [x, y, 0.8], neon(c), { edge: 0 }));
    k.box([92, 10, 14], [0, 5, 8], dark);
    k.box([90, 2.6, 13], [0, 11, 8], of('cloth', 0x3d3f63), { edge: 1, grain: 0.3 });
  });
  // near: an arcade machine, a robot arm, a round neon sign, posters
  onWall(k, 2, () => {
    k.ring(11, 0.8, [0, 42, 2], neon(0x38f0d0), { rot: [PI / 2, 0, 0], seg: 48 });
    k.tube([[-5, 36, 2], [-5, 48, 2], [2, 48, 2], [4, 45, 2], [2, 42, 2], [-5, 42, 2], [3, 42, 2], [5.4, 39, 2], [3, 36, 2], [-5, 36, 2]], 0.7, neon(0xff3fae), { res: 60 });
    k.box([17, 46, 18], [-42, 23, 9], of('enamel', 0x5a35b8), { edge: 1.4 });
    k.box([14, 12, 1], [-42, 34, 18.6], neon(0x5ad0ff, 0.55), { rot: [-0.18, 0, 0] });
    k.box([15, 6, 1], [-42, 43.5, 18.6], neon(0xffc24d, 0.8));
    k.box([15, 2, 8], [-42, 25, 20], dark, { rot: [0.3, 0, 0] });
    k.box([48, 2, 20], [38, 21, 11], of('wood', 0x4a3a34), { grain: 0.2 });
    shelf(k, 38, 22, 44, grey, 'gear', 15, 9);
    shelf(k, 38, 44, 44, grey, 'gear', 19, 7);
    // 3D printer
    k.box([13, 14, 12], [26, 30, 12], of('glass', 0x28324a, { g: 0.02 }), { edge: 0.4 });
    k.box([8, 1, 8], [26, 27, 12], neon(0xffa040, 0.6));
  });
  k.in([-HW + 26, FLOOR, HD - 22], [0, 2.4, 0], () => {
    const o = of('enamel', 0xff8a2a);
    k.cyl(6, 7, 6, [0, 0, 0], metal, { seg: 24 });
    k.rod([0, 6, 0], [3, 25, 0], 2.6, o, { seg: 14 });
    k.ball(3.4, [3, 25, 0], metal);
    k.rod([3, 25, 0], [20, 33, 0], 2, o, { seg: 14 });
    k.ball(2.6, [20, 33, 0], metal);
    k.rod([20, 33, 0], [25, 24, 0], 1.3, metal);
  });
  sofa(k, [HW - 40, FLOOR, HD - 16], PI, 34, of('cloth', 0x4a3f78), [0x38c8ff, 0xff3fae]);
  plant(k, [HW - 12, FLOOR, HD - 14], 24, of('plain', 0xe6e8f0), 3);
  for (const x of [-30, 0, 30]) {
    k.box([2.4, 1.4, 70], [x, CEIL - 3, 0], dark);
    k.box([1.4, 0.6, 68], [x, CEIL - 4, 0], neon(0xdfe9ff, 0.5), { edge: 0 });
  }
  underTable(k, 0x2a2348);
  daylight(s, 0x8fa2ff, 0x4a2a70, 1.3);
  lampAt(s, [0, 32, 0], 0xcfdcff, 80, 130);
  lampAt(s, [HW - 20, 14, 26], 0xff3fae, 50, 80);
  lampAt(s, [-HW + 24, 16, 30], 0x7a4dff, 40, 70);
  lampAt(s, [0, 16, -HD + 16], 0x38c8ff, 40, 70);
};

const MAKE: Record<BoardId, Make> = { compact: kitchen, big: loft, seaside: terrace, ski: hut, tech: lab };

// ---------- the picture of the room ----------

const SIZE = 512;

export class RoomView {
  /** The box with the picture of the room on its walls. */
  readonly mesh: THREE.Mesh;
  /** What shiny things mirror. */
  env: THREE.Texture | null = null;
  private mat: THREE.ShaderMaterial;
  private sharp: THREE.WebGLCubeRenderTarget;
  private soft: THREE.WebGLCubeRenderTarget;
  private envTarget: THREE.WebGLRenderTarget | null = null;
  private board: BoardId | null = null;

  constructor(private renderer: THREE.WebGLRenderer) {
    const hdr = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
    const opt = { type: hdr ? THREE.HalfFloatType : THREE.UnsignedByteType, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.sharp = new THREE.WebGLCubeRenderTarget(SIZE, { ...opt, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.soft = new THREE.WebGLCubeRenderTarget(SIZE, { ...opt, depthBuffer: false });
    this.mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: { uRoom: { value: this.soft.texture }, uEye: { value: EYE }, uDim: { value: 1 }, uTime: world.uTime, uFlicker: { value: 0 } },
      vertexShader: 'varying vec3 vP; void main() { vP = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }',
      fragmentShader: `
        varying vec3 vP; uniform samplerCube uRoom; uniform vec3 uEye; uniform float uDim, uTime, uFlicker;
        void main() {
          vec3 d = vP - uEye;
          vec3 c = textureCube(uRoom, vec3(-d.x, d.yz)).rgb;
          // the fire in the hut
          float f = smoothstep(0.55, 0.95, dot(normalize(d), normalize(vec3(-1.0, -0.16, 0.0))));
          c *= 1.0 + uFlicker * f * (0.16 * sin(uTime * 7.3) + 0.1 * sin(uTime * 13.1 + 1.3) + 0.08 * sin(uTime * 23.0));
          gl_FragColor = vec4(c * uDim, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(new THREE.BoxGeometry(HW * 2, CEIL - FLOOR, HD * 2).translate(0, (CEIL + FLOOR) / 2, 0), this.mat);
    this.mesh.frustumCulled = false;
    // drawn after everything solid, so nothing is painted that ends up behind the table
    this.mesh.renderOrder = 5;
    this.mesh.name = 'room';
  }

  /** Build, photograph and blur the room of this board. */
  set(board: BoardId, force = false): void {
    if (this.board === board && !force) return;
    this.board = board;
    const r = this.renderer;
    const look = ROOM_LOOKS[board];
    const keep = { tone: r.toneMapping, auto: r.shadowMap.autoUpdate, on: r.shadowMap.enabled, night: world.uNight.value, target: r.getRenderTarget() };
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x05060a);
    const k = new Kit();
    MAKE[board](k, scene);
    stuff(); // makes sure the noise is there
    const mat = stuffMaterial({ side: THREE.FrontSide });
    const geo = k.build();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    // the table seen from below in the metal: only for the mirror picture
    const table = new THREE.Mesh(new THREE.CircleGeometry(19, 40).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: board === 'big' || board === 'tech' ? 0x4a3828 : 0x9a7a58 }));
    const top = new THREE.Mesh(new THREE.PlaneGeometry(10, 10).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: board === 'big' || board === 'tech' ? 0x9a8f7c : 0xcfc4ac }));
    table.position.y = -0.4;
    top.position.y = -0.35;
    table.visible = top.visible = false;
    scene.add(table, top);

    r.toneMapping = THREE.NoToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.autoUpdate = true;
    world.uNight.value = Math.max(0.35, look.night);
    const cam = new THREE.CubeCamera(1, 900, this.sharp);
    cam.position.copy(EYE);
    cam.update(r, scene);

    // the same with the table in it, small, for the reflections
    const small = new THREE.WebGLCubeRenderTarget(256, { type: this.sharp.texture.type });
    table.visible = top.visible = true;
    const cam2 = new THREE.CubeCamera(0.2, 900, small);
    cam2.position.set(0, 1.6, 0);
    r.shadowMap.autoUpdate = false;
    cam2.update(r, scene);
    const pm = new THREE.PMREMGenerator(r);
    this.envTarget?.dispose();
    this.envTarget = pm.fromCubemap(small.texture);
    this.env = this.envTarget.texture;
    pm.dispose();
    small.dispose();

    // out of focus: every point of light becomes a disc
    const blur = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: { uSrc: { value: this.sharp.texture } },
      vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        varying vec3 vD; uniform samplerCube uSrc;
        void main() {
          vec3 d = normalize(vD), a = normalize(abs(d.y) < 0.9 ? cross(d, vec3(0.0, 1.0, 0.0)) : cross(d, vec3(1.0, 0.0, 0.0))), b = cross(d, a);
          vec3 s = vec3(0.0); float w = 0.0;
          for (int i = 0; i < 150; i++) {
            float f = (float(i) + 0.5) / 150.0, r = sqrt(f) * 0.026, t = float(i) * 2.39996;
            vec3 q = d + (a * cos(t) + b * sin(t)) * r;
            float k = 0.75 + 0.5 * f; // a slightly brighter rim, like a real lens
            s += min(textureLod(uSrc, vec3(-q.x, q.yz), 1.3).rgb, vec3(14.0)) * k; w += k;
          }
          gl_FragColor = vec4(s / w, 1.0);
        }`,
    });
    const bs = new THREE.Scene();
    const ball = new THREE.Mesh(new THREE.BoxGeometry(20, 20, 20), blur);
    bs.add(ball);
    new THREE.CubeCamera(0.1, 50, this.soft).update(r, bs);

    r.setRenderTarget(keep.target);
    r.toneMapping = keep.tone;
    r.shadowMap.enabled = keep.on;
    r.shadowMap.autoUpdate = keep.auto;
    world.uNight.value = look.night;
    this.mat.uniforms.uFlicker.value = board === 'ski' ? 1 : 0;
    geo.dispose();
    mat.dispose();
    blur.dispose();
    ball.geometry.dispose();
    for (const m of [table, top]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
    scene.traverse((o) => (o as THREE.DirectionalLight).shadow?.dispose?.());
  }

  /** After a lost WebGL context the pictures have to be taken again. */
  retake(): void {
    if (this.board) this.set(this.board, true);
  }
}

// ---------- patterns in the light ----------

/** What the light shines through: window panes or palm leaves (null: nothing). */
export function goboTexture(kind: RoomLook['key']['gobo']): THREE.Texture | null {
  if (kind === 'none') return null;
  const n = 256;
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const x = c.getContext('2d')!;
  x.fillStyle = '#fff';
  x.fillRect(0, 0, n, n);
  if (kind === 'window') {
    // bars of a window, very soft, only as dark as a bright room lets them be
    x.filter = 'blur(5px)';
    x.fillStyle = 'rgba(120,112,120,0.62)';
    for (const p of [0.18, 0.5, 0.82]) x.fillRect(n * p - 5, -20, 10, n + 40);
    for (const p of [0.3, 0.72]) x.fillRect(-20, n * p - 5, n + 40, 10);
  } else {
    x.filter = 'blur(3px)';
    x.strokeStyle = 'rgba(92,112,120,0.6)';
    x.lineCap = 'round';
    const R = dice(8);
    for (const [ox, oy, a0] of [[-10, 30, 0.5], [n + 10, 70, 2.7], [40, n + 14, -1.0], [n - 30, n + 10, -2.1]]) {
      for (let f = 0; f < 3; f++) {
        const a = a0 + (f - 1) * 0.5;
        const L = 120 + R() * 40;
        for (let i = 4; i < 22; i++) {
          const t = i / 22;
          const px = ox + Math.cos(a + t * 0.4) * L * t;
          const py = oy + Math.sin(a + t * 0.4) * L * t;
          for (const s of [-1, 1]) {
            const b = a + t * 0.4 + s * (0.75 - t * 0.3);
            const l = 34 * Math.sin(Math.PI * (0.15 + t * 0.8));
            x.lineWidth = 4.2 * (1 - t * 0.5);
            x.beginPath();
            x.moveTo(px, py);
            x.lineTo(px + Math.cos(b) * l, py + Math.sin(b) * l);
            x.stroke();
          }
        }
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  return t;
}
