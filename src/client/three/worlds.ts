// The little world in the middle of the board: a round medallion with a landscape that lives. A
// village with a steam train, a city with traffic and a blimp, a bay with a pier and a big wheel, a
// mountain with a cable car, a circuit board with drones. Everything that never moves is one mesh;
// what moves turns round a point or slides along a line, so a frame costs almost nothing. It only
// moves when the scene lets it (BoardScene: not in the battery saver, not when nobody is there).
import * as THREE from 'three';
import type { BoardId } from '../../engine/types';
import { gable } from './buildings';
import { dice, Kit, setGrain, wall, type V3 } from './kit';
import { of, stuff, world as uniforms, type Stuff } from './stuff';

const PI = Math.PI;
const TAU = PI * 2;
const ACROSS: V3 = [PI / 2, 0, 0];

/** Radius of the landscape, and of the whole medallion with its lettering, for a board. */
export const worldRadius = (S: number, C: number): number => S / 2 - C - 1.22;
export const RIM = 0.27;
/** Height of the ground of the little world over the board. */
const G = 0.07;

/** What the board's own rule is doing right now. */
export interface WorldState {
  season: 'summer' | 'winter' | null;
  storm: boolean;
  mood: 'boom' | 'bust' | null;
}

interface Mover {
  o: THREE.Object3D;
  move: (o: THREE.Object3D, t: number) => void;
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const blend = (c: THREE.Color, a: number, b: number, t: number) => c.setHex(a).lerp(_b.setHex(b), Math.max(0, Math.min(1, t)));
const _b = new THREE.Color();

const GOLD = of('metal', 0xe9b84c, { r: 0.22 });
const STEEL = of('metal', 0xcfd3d6, { r: 0.3 });
const WHITE = of('plain', 0xf8f3e8, { r: 0.6 });
const DARK = of('plain', 0x26282c, { r: 0.5 });
const BARK = of('wood', 0x6a4a30);
const LAMP = of('neon', 0xffd58a, { g: 0.6 });

type Ground = (x: number, z: number) => number;

// ---------- small things every world needs ----------

function roundTree(k: Kit, x: number, y: number, z: number, s: number, c: number): void {
  k.cyl(s * 0.1, s * 0.14, s * 0.6, [x, y, z], BARK, { seg: 5 });
  k.ico(s * 0.42, [x, y + s * 0.8, z], of('leaf', c), { detail: 1, scale: [1, 1.08, 1] });
  k.ico(s * 0.28, [x + s * 0.22, y + s * 0.62, z + s * 0.1], of('leaf', c), { detail: 1 });
}
function fir(k: Kit, x: number, y: number, z: number, s: number, c = 0x2f6a48): void {
  k.cyl(s * 0.07, s * 0.09, s * 0.3, [x, y, z], BARK, { seg: 5 });
  for (let i = 0; i < 3; i++) k.cone(s * (0.34 - i * 0.085), s * 0.48, [x, y + s * (0.2 + i * 0.27), z], of('leaf', c), { seg: 7, rot: [0, i, 0] });
}
function palm(k: Kit, x: number, y: number, z: number, s: number, seed: number): void {
  const R = dice(seed);
  const lx = (R() - 0.5) * s * 0.5;
  const lz = (R() - 0.5) * s * 0.4;
  k.tube([[x, y, z], [x + lx * 0.3, y + s * 0.4, z + lz * 0.3], [x + lx * 0.7, y + s * 0.75, z + lz * 0.7], [x + lx, y + s, z + lz]], s * 0.045, of('planks', 0xb08a5c), { seg: 5, res: 5 });
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + R();
    const L = s * 0.5;
    const rows: V3[][] = [];
    for (let j = 0; j <= 3; j++) {
      const t = j / 3;
      const w = s * 0.085 * Math.sin(PI * (0.2 + t * 0.78));
      const px = x + lx + Math.cos(a) * L * t;
      const pz = z + lz + Math.sin(a) * L * t;
      const py = y + s + s * (0.16 * t - 0.42 * t * t);
      rows.push([[px - Math.sin(a) * w, py - w * 0.4, pz + Math.cos(a) * w], [px, py, pz], [px + Math.sin(a) * w, py - w * 0.4, pz - Math.cos(a) * w]]);
    }
    const g = of('leaf', i % 2 ? 0x4f9a45 : 0x3f8440);
    k.loft(rows, g);
    k.loft(rows, g, { flip: true });
  }
}
/** A strip lying on the ground along points: a path, a road, a river. */
function strip(k: Kit, pts: [number, number][], w: number, y: Ground, lift: number, s: Stuff, res = 40, closed = false): void {
  const c = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), closed);
  const rows: V3[][] = [];
  for (let i = 0; i <= res; i++) {
    const p = c.getPointAt(i / res);
    const t = c.getTangentAt(i / res);
    const row: V3[] = [];
    for (const u of [-1, -0.33, 0.33, 1]) {
      const x = p.x - (t.z * u * w) / 2;
      const z = p.z + (t.x * u * w) / 2;
      row.push([x, y(x, z) + lift, z]);
    }
    rows.push(row);
  }
  k.loft(rows, s, { loc: (p) => [p.x, p.z, 0] });
}
/** A small house: walls with windows and a roof. */
function house(k: Kit, x: number, y: number, z: number, yaw: number, s: number, wallC: number, roof: Stuff, o: { h?: number; w?: number; turn?: boolean; seed?: number } = {}): void {
  const w = (o.w ?? 0.2) * s;
  const d = 0.16 * s;
  const h = (o.h ?? 0.13) * s;
  k.in([x, y, z], [0, yaw, 0], () => {
    k.box([w, h, d], [0, h / 2, 0], of('windows', wallC, { r: 0.8 }), { loc: wall(0.062 * s, 0.066 * s, o.seed ?? 0.2, -h / 2), edge: 0 });
    gable(k, w, d, 0.09 * s, [0, h, 0], roof, { turn: o.turn, over: 0.018 * s, thick: 0.012 * s, wallS: of('plain', wallC, { r: 0.85 }), rows: 4 });
  });
}
/** Little people: a coloured body and a head. */
function folk(k: Kit, x: number, y: number, z: number, c: number, s = 0.055): void {
  k.capsule(s * 0.2, s * 0.45, [x, y + s * 0.42, z], of('cloth', c), { seg: 6 });
  k.ball(s * 0.17, [x, y + s * 0.95, z], of('plain', 0xe8b98c, { r: 0.7 }), { seg: 6 });
}
const FOLK = [0xd9443c, 0x2f6fd8, 0xefc12f, 0x3c9a48, 0xf07f2a, 0xffffff, 0x8a4fc8, 0x1ba596];

/** A car facing +x. */
function car(k: Kit, x: number, y: number, z: number, yaw: number, c: number, s = 0.1): void {
  k.in([x, y, z], [0, yaw, 0], () => {
    k.box([s, s * 0.24, s * 0.44], [0, s * 0.2, 0], of('enamel', c), { edge: s * 0.07 });
    k.box([s * 0.5, s * 0.2, s * 0.38], [-s * 0.04, s * 0.4, 0], of('glass', 0x15202c), { edge: s * 0.06 });
    for (const e of [-1, 1]) {
      k.box([s * 0.03, s * 0.08, s * 0.1], [s * 0.5, s * 0.22, e * s * 0.14], of('neon', 0xfff0c8, { g: 0.7 }), { edge: 0 });
      k.box([s * 0.03, s * 0.07, s * 0.09], [-s * 0.5, s * 0.22, e * s * 0.14], of('neon', 0xff3020, { g: 0.5 }), { edge: 0 });
    }
  });
}
/** Rails on a circle, with sleepers. */
function rails(k: Kit, r: number, y: number, gauge: number, n: number): void {
  for (let i = 0; i < n; i++) k.box([gauge * 1.9, 0.012, gauge * 0.42], [Math.cos((i / n) * TAU) * r, y, Math.sin((i / n) * TAU) * r], BARK, { rot: [0, (-i / n) * TAU, 0], edge: 0 });
  for (const s of [-1, 1]) k.ring(r + (s * gauge) / 2, 0.006, [0, y + 0.012, 0], STEEL, { seg: 90, tube: 4 });
}

/** Light that adds itself to the picture: beams, holograms. */
function glowMaterial(fragment: string, uniformsExtra: Record<string, { value: unknown }> = {}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: uniforms.uTime, uNight: uniforms.uNight, ...uniformsExtra },
    vertexShader: 'varying vec2 vUv; varying vec3 vP; void main() { vUv = uv; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vUv; varying vec3 vP; uniform float uTime, uNight; ${fragment}
      #include <tonemapping_pars_fragment>`.replace('#include <tonemapping_pars_fragment>', ''),
  });
}

// ---------- the five worlds ----------

interface Made {
  still: Kit;
  movers: Mover[];
  /** Extra objects (light beams, falling snow). */
  extra: THREE.Object3D[];
  /** Snow may settle on it. */
  snowy: boolean;
  state?: (s: WorldState) => void;
}
type Build = (R: number, low: boolean) => Made;

const mesh = (k: Kit, snowy = false): THREE.Mesh => {
  const m = new THREE.Mesh(k.build(), stuff(snowy));
  m.castShadow = m.receiveShadow = true;
  return m;
};
/** A part that turns round the middle. */
const turning = (k: Kit, speed: number, snowy = false): Mover => ({ o: mesh(k, snowy), move: (o, t) => (o.rotation.y = -t * speed) });

const village: Build = (R) => {
  const k = new Kit();
  const D = dice(4);
  const loop = R * 0.86;
  const river = (x: number, z: number) => Math.abs(z - 0.42 * Math.sin(x * 1.5 + 0.6) - 0.62 * (R / 1.78));
  const y: Ground = (x, z) => {
    const r = Math.hypot(x, z);
    const hill = 0.34 * Math.exp(-(((x + 0.72) / 0.42) ** 2) - ((z + 0.62) / 0.42) ** 2) + 0.12 * Math.exp(-(((x - 0.9) / 0.4) ** 2) - ((z + 0.75) / 0.34) ** 2);
    const flat = smooth(0.02, 0.2, Math.abs(r - loop));
    const bed = smooth(0.1, 0.16, river(x, z));
    return G + 0.035 + hill * flat * smooth(R, R * 0.93, r) + 0.02 * Math.sin(x * 4) * Math.cos(z * 3.4) * flat - (1 - bed) * 0.045;
  };
  k.land(R, 64, y, of('grass', 0x7fae4e), {
    paint: (p, _n, c) => {
      const w = river(p.x, p.z);
      blend(c, 0xd9c48c, 0x7fae4e, smooth(0.12, 0.19, w));
    },
  });
  // the river: a strip of water with a bridge
  const bendAt = (x: number) => 0.42 * Math.sin(x * 1.5 + 0.6) + 0.62 * (R / 1.78);
  const bank = (dir: number) => {
    let x = 0;
    while (Math.hypot(x, bendAt(x)) < R - 0.06) x += dir * 0.01;
    return x;
  };
  const [xa, xb] = [bank(-1), bank(1)];
  const inside: [number, number][] = [];
  for (let i = 0; i <= 14; i++) {
    const x = xa + (i / 14) * (xb - xa);
    inside.push([x, bendAt(x)]);
  }
  const w0: V3[][] = [];
  const cv = new THREE.CatmullRomCurve3(inside.map(([x, z]) => new THREE.Vector3(x, 0, z)));
  for (let i = 0; i <= 40; i++) {
    const p = cv.getPointAt(i / 40);
    w0.push([-1, -0.5, 0, 0.5, 1].map((u) => [p.x, G + 0.014, p.z + u * 0.15] as V3));
  }
  k.loft(w0, of('water', 0x3f93b8), { loc: (p, _n, _u) => [0.5 * (1 - Math.min(1, Math.abs(river(p.x, p.z)) / 0.15)) + 0.02, 0, 0] });
  // the railway round it all
  rails(k, loop, G + 0.045, 0.075, 84);
  k.ring(loop, 0.062, [0, G + 0.028, 0], of('stone', 0xa89c88), { seg: 80, tube: 5, scale: [1, 0.35, 1] });
  // church, square, fountain
  k.cyl(0.36, 0.36, 0.014, [0.05, G + 0.032, -0.08], of('stone', 0xd8c9ac), { seg: 26, grain: 5 });
  k.in([0.02, G + 0.04, -0.36], [0, 0, 0], () => {
    k.box([0.2, 0.17, 0.34], [0, 0.085, -0.06], of('windows', 0xf4ecd8), { loc: wall(0.075, 0.12, 0.4, -0.085), edge: 0 });
    gable(k, 0.2, 0.34, 0.13, [0, 0.17, -0.06], of('tiles', 0x7a4a3a), { turn: true, over: 0.015, wallS: of('plain', 0xf4ecd8) });
    k.box([0.13, 0.42, 0.13], [0, 0.21, 0.14], of('plain', 0xf4ecd8, { r: 0.8 }));
    k.box([0.15, 0.012, 0.15], [0, 0.42, 0.14], WHITE);
    k.cyl(0.036, 0.036, 0.008, [0, 0.35, 0.206], of('neon', 0xfff2d0, { g: 0.15 }), { rot: ACROSS, seg: 14 });
    k.cone(0.105, 0.34, [0, 0.426, 0.14], of('metal', 0x5a8f86, { r: 0.5, m: 0.5 }), { seg: 8 });
    k.ball(0.014, [0, 0.775, 0.14], GOLD, { seg: 8 });
  });
  k.lathe([[0.09, 0], [0.095, 0.03], [0.08, 0.034], [0.078, 0.018], [0.016, 0.018], [0.014, 0.07], [0.04, 0.076], [0, 0.082]], [0.06, G + 0.044, -0.02], of('stone', 0xe4dac6), { seg: 16 });
  k.cyl(0.078, 0.078, 0.004, [0.06, G + 0.064, -0.02], of('water', 0x4fa8c8), { seg: 16, loc: () => [0.4, 0, 0] });
  const roofs = [0xb5462f, 0xc25a38, 0x9c3a2a, 0xa8583a];
  const walls = [0xf3dfb8, 0xe9c9a0, 0xf0ead8, 0xe8d0a8, 0xd9e0d0];
  const homes: [number, number, number, number][] = [
    [0.42, -0.4, -0.3, 1.1], [0.52, -0.1, -1.4, 1], [0.44, 0.2, -2.2, 1.05], [-0.36, -0.22, 1.2, 1], [-0.4, 0.1, 1.7, 1.1], [-0.18, 0.3, 2.9, 0.95],
    [0.82, -0.34, -0.8, 0.95], [0.86, 0.02, -1.6, 1], [0.76, 0.32, -2.4, 0.9], [-0.76, 0.24, 1.5, 0.95], [-0.72, -0.08, 0.9, 0.9], [0.36, -0.86, 0.2, 1], [0.02, -0.98, 0, 0.95], [0.4, 1.08, 2.9, 1], [-0.1, 1.12, 3.3, 0.9], [-0.55, 0.95, 2.6, 0.9],
  ];
  homes.forEach(([x, z, a, s], i) => house(k, x, y(x, z), z, a, s, walls[i % 5], of('tiles', roofs[i % 4]), { h: 0.12 + (i % 3) * 0.025, turn: i % 4 === 1, seed: i * 0.13 }));
  // the bridge, paths, market stalls
  const by = 0.42 * Math.sin(0.12 * 1.5 + 0.6) + 0.62;
  k.in([0.12, G + 0.03, by], [0, 0, 0], () => {
    for (let i = 0; i < 9; i++) {
      const t = i / 8 - 0.5;
      k.box([0.12, 0.022, 0.052], [0, 0.05 * Math.cos(t * PI) + 0.004, t * 0.42], of('stone', 0xc4b59a), { rot: [Math.sin(t * PI) * 0.36, 0, 0], edge: 0.003 });
      for (const s of [-1, 1]) k.box([0.012, 0.04, 0.05], [s * 0.056, 0.05 * Math.cos(t * PI) + 0.03, t * 0.42], of('stone', 0xb0a288), { rot: [Math.sin(t * PI) * 0.36, 0, 0], edge: 0.002 });
    }
  });
  strip(k, [[0.06, 0.2], [0.1, by - 0.2]], 0.07, y, 0.006, of('stone', 0xd8c9ac), 10);
  strip(k, [[0.13, by + 0.19], [0.2, 1.2], [0.5, 1.32]], 0.06, y, 0.006, of('sand', 0xd9c08c), 14);
  strip(k, [[-0.28, -0.1], [-0.5, -0.3], [-0.68, -0.5]], 0.055, y, 0.008, of('sand', 0xd9c08c), 14);
  [[-0.14, 0.05, 0xd9443c], [-0.12, -0.14, 0x2f6fd8], [0.25, 0.08, 0xefc12f]].forEach(([x, z, c]) => {
    k.box([0.08, 0.03, 0.05], [x, G + 0.055, z], BARK, { edge: 0 });
    for (let i = 0; i < 4; i++) k.box([0.024, 0.005, 0.075], [x - 0.036 + i * 0.024, G + 0.115, z + 0.01], i % 2 ? WHITE : of('cloth', c), { rot: [0.25, 0, 0], edge: 0 });
    for (const s of [-1, 1]) k.rod([x + s * 0.045, G + 0.04, z + 0.03], [x + s * 0.045, G + 0.11, z + 0.03], 0.003, WHITE, { seg: 4 });
  });
  for (let i = 0; i < 12; i++) folk(k, 0.05 + (D() - 0.5) * 0.5, G + 0.045, -0.02 + (D() - 0.5) * 0.36, FOLK[i % 8]);
  // the windmill on its hill
  const mx = -0.72;
  const mz = -0.62;
  const my = y(mx, mz);
  k.lathe([[0.1, 0], [0.085, 0.14], [0.07, 0.26], [0.066, 0.27]], [mx, my - 0.02, mz], of('stone', 0xf1e8d6), { seg: 14 });
  k.cone(0.082, 0.1, [mx, my + 0.25, mz], of('tiles', 0x8a4634), { seg: 14 });
  k.box([0.034, 0.055, 0.01], [mx, my + 0.03, mz + 0.098], BARK, { edge: 0 });
  const sails = new Kit();
  sails.cyl(0.014, 0.014, 0.03, [0, 0, -0.015], BARK, { rot: ACROSS, seg: 8 });
  for (let i = 0; i < 4; i++)
    sails.in([0, 0, 0], [0, 0, (i * PI) / 2], () => {
      sails.box([0.008, 0.25, 0.006], [0, 0.125, 0], BARK, { edge: 0 });
      sails.box([0.05, 0.19, 0.003], [0.026, 0.15, 0], of('cloth', 0xfaf4e4), { edge: 0, rot: [0, 0.2, 0] });
    });
  // fields, orchards, woods, sheep
  for (let i = 0; i < 7; i++) k.box([0.5, 0.022, 0.03], [0.95, y(0.95, -0.9 + i * 0.048) + 0.004, -0.9 + i * 0.048], of('leaf', i % 2 ? 0xe0c050 : 0xb8b040), { edge: 0.008, grain: 3 });
  for (let i = 0; i < 90; i++) {
    const a = D() * TAU;
    const r = R * Math.sqrt(D()) * 0.985;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (Math.abs(r - loop) < 0.1 || river(x, z) < 0.2 || (Math.abs(x - 0.95) < 0.3 && Math.abs(z + 0.75) < 0.22) || Math.hypot(x - 0.05, z + 0.1) < 0.44 || Math.hypot(x - mx, z - mz) < 0.17) continue;
    if (homes.some(([hx, hz]) => Math.hypot(hx - x, hz - z) < 0.17)) continue;
    if (D() < 0.3) fir(k, x, y(x, z), z, 0.17 + D() * 0.08);
    else roundTree(k, x, y(x, z), z, 0.13 + D() * 0.07, [0x4f8a3c, 0x6aa046, 0x86a83c, 0xd08a3a][Math.floor(D() * 3.25)]);
  }
  for (let i = 0; i < 9; i++) {
    const x = -0.4 + D() * 0.3;
    const z = -0.92 + D() * 0.34;
    k.ball(0.02, [x, y(x, z) + 0.026, z], of('cloth', 0xfbf6ea), { seg: 7, scale: [1.3, 0.9, 0.9] });
    k.ball(0.009, [x + 0.026, y(x, z) + 0.034, z], DARK, { seg: 5 });
  }

  // --- moving: the steam train, the sails, a balloon, smoke ---
  const train = new Kit();
  const onLoop = (a: number, fn: () => void) => train.in([Math.cos(a) * loop, G + 0.063, Math.sin(a) * loop], [0, -a - PI / 2, 0], fn);
  const red = of('enamel', 0xc8362c);
  // it drives with the turn: its front looks along the circle
  onLoop(0, () => {
    train.in([0, 0, 0], [0, PI, 0], () => {
      train.box([0.2, 0.02, 0.07], [0, 0.03, 0], DARK);
      train.cyl(0.032, 0.032, 0.12, [0.09, 0.068, 0], of('enamel', 0x1f5a3e), { rot: [0, 0, PI / 2], seg: 14 });
      train.cyl(0.034, 0.034, 0.012, [0.094, 0.068, 0], GOLD, { rot: [0, 0, PI / 2], seg: 14 });
      train.box([0.07, 0.085, 0.076], [-0.065, 0.082, 0], red, { edge: 0.006 });
      train.box([0.085, 0.01, 0.088], [-0.065, 0.128, 0], DARK);
      train.cyl(0.013, 0.009, 0.045, [0.066, 0.095, 0], DARK, { seg: 10 });
      train.ball(0.013, [0.02, 0.1, 0], GOLD, { seg: 8 });
      for (const x of [-0.07, -0.01, 0.05]) for (const z of [-0.036, 0.036]) train.cyl(0.019, 0.019, 0.008, [x, 0.019, z - 0.004], red, { rot: ACROSS, seg: 10 });
      train.ball(0.009, [0.104, 0.076, 0], LAMP, { seg: 6 });
    });
  });
  [0xe8a33a, 0x2f6fd8, 0x3c9a48].forEach((c, i) =>
    onLoop(-(0.17 + i * 0.135) * (1.53 / loop), () => {
      train.box([0.17, 0.066, 0.072], [0, 0.063, 0], of('enamel', c), { edge: 0.006 });
      train.box([0.15, 0.028, 0.074], [0, 0.074, 0], of('neon', 0xffdf9a, { g: 0.2 }), { edge: 0 });
      train.box([0.178, 0.01, 0.08], [0, 0.1, 0], WHITE);
      for (const x of [-0.05, 0.05]) for (const z of [-0.034, 0.034]) train.cyl(0.013, 0.013, 0.008, [x, 0.014, z - 0.004], DARK, { rot: ACROSS, seg: 8 });
    }),
  );
  const balloon = new Kit();
  for (let i = 0; i < 10; i++) balloon.add(new THREE.SphereGeometry(0.15, 3, 10, (i / 10) * TAU, TAU / 10, 0, PI * 0.8), [0, 0, 0], of('cloth', i % 2 ? 0xfff2d8 : 0xd9443c, { r: 0.6 }), { scale: [1, 1.12, 1] });
  balloon.box([0.05, 0.036, 0.05], [0, -0.22, 0], BARK);
  for (const x of [-1, 1]) for (const z of [-1, 1]) balloon.rod([x * 0.022, -0.2, z * 0.022], [x * 0.055, -0.125, z * 0.055], 0.0016, DARK, { seg: 4 });
  const movers: Mover[] = [
    turning(train, -0.2),
    { o: mesh(sails), move: (o, t) => (o.position.set(mx, my + 0.27, mz + 0.1), (o.rotation.z = t * 0.7)) },
    { o: mesh(balloon), move: (o, t) => (o.position.set(0.55 + Math.sin(t * 0.05) * 0.5, 1.05 + Math.sin(t * 0.4) * 0.03, -0.45 + Math.cos(t * 0.05) * 0.35), (o.rotation.y = t * 0.1)) },
  ];
  // puffs of steam, one after the other
  for (let i = 0; i < 4; i++) {
    const p = new Kit();
    p.ico(0.035, [0, 0, 0], of('snow', 0xffffff), { detail: 1 });
    movers.push({
      o: mesh(p),
      move: (o, t) => {
        const age = (t * 0.6 + i / 4) % 1;
        const a = (t - age / 0.6) * -0.2 * -1;
        const th = -a * -1;
        o.position.set(Math.cos(th - 0.05) * loop, G + 0.2 + age * 0.26, Math.sin(th - 0.05) * loop);
        o.scale.setScalar(Math.max(0.01, (0.3 + age * 1.3) * smooth(1, 0.75, age)));
      },
    });
  }
  return { still: k, movers, extra: [], snowy: false };
};

const city: Build = (R) => {
  const k = new Kit();
  const D = dice(21);
  const road = of('asphalt', 0x45474d);
  const base = G + 0.03;
  const ring = R * 0.885;
  const y: Ground = () => base;
  k.land(R, 24, () => base - 0.012, of('stone', 0xb8b0a2));
  k.ring(ring, 0.15, [0, base - 0.012, 0], road, { seg: 90, tube: 4, scale: [1, 0.08, 1] });
  // the river with two bridges cuts off one side
  const riverZ = (x: number) => 1.55 + 0.22 * Math.sin(x * 1.2);
  const rows: V3[][] = [];
  for (let i = 0; i <= 44; i++) {
    const x = -R + (i / 44) * 2 * R;
    const lim = Math.sqrt(Math.max(0, R * R - x * x));
    const c = riverZ(x);
    rows.push([-0.25, -0.12, 0, 0.12, 0.25].map((u) => [x, base + 0.004, Math.min(lim * 0.999, c + u)] as V3));
  }
  k.loft(rows, of('water', 0x2f6f98), { loc: (p) => [0.5 * (1 - Math.min(1, Math.abs(p.z - riverZ(p.x)) / 0.25)) + 0.01, 0, 0] });
  // streets on a grid, blocks between them
  const st = 0.56;
  const sw = 0.13;
  const n = Math.ceil(R / st);
  for (let i = -n; i <= n; i++) {
    const p = (i + 0.5) * st;
    const L = Math.sqrt(Math.max(0, (ring - 0.1) ** 2 - p * p));
    if (L < 0.3) continue;
    k.box([sw, 0.006, L * 2], [p, base + 0.006, 0], road, { edge: 0 });
    const dry = Math.abs(p - riverZ(0)) > 0.42;
    if (dry) k.box([L * 2, 0.006, sw], [0, base + 0.007, p], road, { edge: 0 });
    for (let d = -L + 0.06; d < L; d += 0.11) {
      if (Math.abs(d - riverZ(p)) > 0.3) k.box([0.008, 0.004, 0.05], [p, base + 0.011, d], WHITE, { edge: 0 });
      if (dry) k.box([0.05, 0.004, 0.008], [d, base + 0.012, p], WHITE, { edge: 0 });
    }
    // bridges over the river
    if (i === -2 || i === 1) {
      const z = riverZ(p);
      k.box([sw + 0.05, 0.022, 0.62], [p, base + 0.02, z], of('stone', 0x8f8a84));
      for (const s of [-1, 1]) {
        for (const e of [-1, 1]) k.box([0.022, 0.26, 0.022], [p + s * 0.088, base + 0.13, z + e * 0.15], of('metal', 0xb5432f, { r: 0.45, m: 0.4 }));
        k.tube([[p + s * 0.088, base + 0.04, z - 0.31], [p + s * 0.088, base + 0.25, z - 0.15], [p + s * 0.088, base + 0.09, z], [p + s * 0.088, base + 0.25, z + 0.15], [p + s * 0.088, base + 0.04, z + 0.31]], 0.006, of('metal', 0xb5432f, { r: 0.45, m: 0.4 }), { seg: 4 });
      }
    }
  }
  const tones = [0xb8a68c, 0x9c5b45, 0x7d8894, 0xd2c4a8, 0x5f6b78, 0xa88a6a, 0x8f4e3c, 0xc9bfae];
  const glassy = [0x5a86a6, 0x4a708c, 0x7a9ab0, 0x3f6078];
  const parks: [number, number][] = [[1, 0], [-3, -1]];
  for (let i = -n; i <= n; i++)
    for (let j = -n; j <= n; j++) {
      const cx = i * st;
      const cz = j * st;
      const r = Math.hypot(cx, cz);
      if (r > ring - 0.34 || Math.abs(cz - riverZ(cx)) < 0.44) continue;
      if (parks.some(([a, b]) => a === i && b === j)) {
        k.box([st - sw, 0.02, st - sw], [cx, base + 0.012, cz], of('grass', 0x6fa04a), { edge: 0.004 });
        k.cyl(0.09, 0.09, 0.004, [cx + 0.03, base + 0.022, cz], of('water', 0x4f9fc0), { seg: 14, scale: [1.2, 1, 0.8], loc: () => [0.4, 0, 0] });
        for (let t = 0; t < 12; t++) {
          const a = (t / 12) * TAU;
          roundTree(k, cx + Math.cos(a) * 0.17, base + 0.02, cz + Math.sin(a) * 0.17, 0.1 + D() * 0.04, t % 3 ? 0x5a9040 : 0xc88a38);
        }
        continue;
      }
      k.box([st - sw + 0.02, 0.012, st - sw + 0.02], [cx, base + 0.008, cz], of('stone', 0xcfc6b6), { edge: 0.003 });
      // the taller the nearer the middle
      const tall = 0.24 + 1.45 * Math.exp(-((r / 1.05) ** 2)) + 0.3 * Math.exp(-((r / 2) ** 2));
      const core = r < 0.4;
      const parts = core ? 1 : D() < 0.42 ? 1 : D() < 0.6 ? 2 : 4;
      const B = st - sw - 0.02;
      for (let q = 0; q < parts; q++) {
        const px = cx + (parts === 4 ? ((q % 2) - 0.5) * B * 0.5 : parts === 2 ? (q - 0.5) * B * 0.5 : 0);
        const pz = cz + (parts === 4 ? (Math.floor(q / 2) - 0.5) * B * 0.5 : 0);
        const w = (parts === 1 ? B * (0.72 + D() * 0.2) : B * 0.46);
        const d = (parts === 4 ? B * 0.46 : B * (0.74 + D() * 0.2));
        const h = Math.max(0.14, tall * (0.55 + D() * 0.75));
        const modern = D() < 0.4;
        const c = modern ? glassy[Math.floor(D() * 4)] : tones[Math.floor(D() * 8)];
        const seed = D();
        const s = of('windows', c, { r: modern ? 0.2 : 0.75, m: modern ? 0.3 : 0 });
        const u = modern ? 0.03 : 0.04;
        const v = modern ? 0.045 : 0.056;
        k.box([w, h, d], [px, base + h / 2 + 0.01, pz], s, { loc: wall(u, v, seed, -h / 2), edge: 0 });
        const top = base + h + 0.01;
        k.box([w + 0.012, 0.012, d + 0.012], [px, top, pz], modern ? STEEL : of('stone', 0xd8cdb8), { edge: 0 });
        if (h > 0.55 && D() < 0.75) {
          const h2 = h * (0.2 + D() * 0.3);
          k.box([w * 0.68, h2, d * 0.68], [px, top + h2 / 2, pz], s, { loc: wall(u, v, seed + 0.3, -h2 / 2), edge: 0 });
          k.box([w * 0.7, 0.01, d * 0.7], [px, top + h2, pz], modern ? STEEL : GOLD, { edge: 0 });
          if (D() < 0.6) {
            k.cone(0.012, 0.16 + D() * 0.12, [px, top + h2, pz], STEEL, { seg: 6 });
            k.ball(0.009, [px, top + h2 + 0.2, pz], of('neon', 0xff3a2a, { g: 0.9 }), { seg: 6 });
          }
        } else if (D() < 0.5) k.box([w * 0.3, 0.03, d * 0.3], [px + w * 0.16, top + 0.018, pz], STEEL, { edge: 0 });
        else if (D() < 0.5) {
          k.cyl(0.026, 0.026, 0.04, [px - w * 0.15, top + 0.022, pz + d * 0.1], of('planks', 0x8a5c38), { seg: 9 });
          k.cone(0.03, 0.02, [px - w * 0.15, top + 0.062, pz + d * 0.1], DARK, { seg: 9 });
        }
        if (!modern && D() < 0.3) k.box([0.006, h * 0.4, 0.05], [px + w / 2 + 0.006, base + h * 0.55, pz], of('neon', [0xff4f7a, 0x4fd0ff, 0xffc24a][Math.floor(D() * 3)], { g: 0.7 }), { edge: 0 });
      }
    }
  // the bank of the river across: small houses, trees, a stadium
  for (let i = 0; i < 60; i++) {
    const a = D() * TAU;
    const r = R * (0.955 + D() * 0.03);
    roundTree(k, Math.cos(a) * r, base, Math.sin(a) * r, 0.09 + D() * 0.05, [0x5a9040, 0x6fa04a, 0xc88a38][Math.floor(D() * 2.4)]);
  }
  k.in([0, base, 2.32], [0, 0, 0], () => {
    k.lathe([[0.2, 0.02], [0.25, 0.1], [0.33, 0.13], [0.34, 0.11], [0.32, 0]], [0, 0, 0], of('windows', 0xe8e2d4), { seg: 30, scale: [1.25, 1, 0.8], loc: (p) => [Math.atan2(p.z, p.x) * 8, p.y / 0.05 + 40, 0.3] });
    k.cyl(0.2, 0.2, 0.012, [0, 0.008, 0], of('grass', 0x58a040), { seg: 30, scale: [1.25, 1, 0.8] });
    for (const s of [-1, 1]) for (const e of [-1, 1]) {
      k.rod([s * 0.4, 0, e * 0.24], [s * 0.4, 0.26, e * 0.24], 0.006, STEEL, { seg: 5 });
      k.box([0.04, 0.03, 0.05], [s * 0.4, 0.27, e * 0.24], of('neon', 0xffffff, { g: 0.7 }), { rot: [0, s * 0.6, 0], edge: 0 });
    }
  });
  // the elevated railway
  const el = R * 0.755;
  for (let i = 0; i < 44; i++) {
    const a = (i / 44) * TAU;
    const x = Math.cos(a) * el;
    const z = Math.sin(a) * el;
    if (Math.abs(z - riverZ(x)) < 0.2) continue;
    k.rod([x, base, z], [x, base + 0.15, z], 0.01, of('metal', 0x5a6068, { r: 0.5 }), { seg: 5 });
  }
  k.ring(el, 0.032, [0, base + 0.158, 0], of('metal', 0x5a6068, { r: 0.5 }), { seg: 90, tube: 4, scale: [1, 0.5, 1] });

  const lane = (r: number, count: number, back: boolean, seed: number) => {
    const c = new Kit();
    const E = dice(seed);
    for (let i = 0; i < count; i++) {
      const a = ((i + E() * 0.6) / count) * TAU;
      car(c, Math.cos(a) * r, base + 0.004, Math.sin(a) * r, -a + (back ? PI / 2 : -PI / 2), [0xf2c230, 0xf2c230, 0xd9443c, 0x2f6fd8, 0xe8e8e8, 0x3a3f48, 0x3c9a48][Math.floor(E() * 7)], 0.1);
    }
    return c;
  };
  const metro = new Kit();
  for (let i = 0; i < 4; i++) {
    const a = -i * (0.27 / el);
    metro.in([Math.cos(a) * el, base + 0.178, Math.sin(a) * el], [0, -a - PI / 2, 0], () => {
      metro.box([0.25, 0.07, 0.07], [0, 0.04, 0], of('metal', 0xd8dce0, { r: 0.3, m: 0.7 }), { edge: 0.012 });
      metro.box([0.23, 0.026, 0.072], [0, 0.05, 0], of('neon', 0xffe6b0, { g: 0.32 }), { edge: 0 });
      metro.box([0.252, 0.01, 0.073], [0, 0.022, 0], of('enamel', 0xd9443c), { edge: 0 });
    });
  }
  const blimp = new Kit();
  blimp.ball(0.13, [0, 0, 0], of('metal', 0xdfe3e8, { r: 0.4, m: 0.4 }), { scale: [2.3, 1, 1], seg: 20 });
  blimp.box([0.4, 0.07, 0.262], [0, 0.0, 0], of('neon', 0xffc24a, { g: 0.6 }), { edge: 0.02 });
  blimp.box([0.12, 0.034, 0.05], [0.02, -0.135, 0], DARK);
  for (let i = 0; i < 4; i++) blimp.in([-0.25, 0, 0], [(i * PI) / 2, 0, 0], () => blimp.box([0.1, 0.09, 0.008], [0, 0.07, 0], of('enamel', 0xd9443c)));
  const beamMat = glowMaterial('void main() { float a = (1.0 - vUv.y) * 0.0 + pow(1.0 - abs(vUv.x * 2.0 - 1.0), 0.0) * pow(1.0 - vUv.y, 1.0); gl_FragColor = vec4(vec3(0.75, 0.85, 1.0) * 0.085 * uNight * (vUv.y < 0.0 ? 0.0 : (1.0 - vUv.y)), 1.0) + a * 0.0; }');
  const beam = new THREE.Group();
  for (const s of [-1, 1]) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.02, 2.2, 20, 1, true).translate(0, 1.1, 0), beamMat);
    b.position.set(s * 0.55, 0.9, s * 0.2);
    b.renderOrder = 5;
    beam.add(b);
  }
  void y;
  return {
    still: k,
    snowy: false,
    extra: [],
    movers: [
      turning(lane(ring - 0.055, 13, false, 3), 0.075),
      turning(lane(ring + 0.055, 12, true, 8), -0.085),
      turning(metro, 0.17),
      {
        o: mesh(blimp),
        move: (o, t) => {
          const a = t * 0.06;
          o.position.set(Math.cos(a) * 1.75, 1.72 + Math.sin(t * 0.3) * 0.04, Math.sin(a) * 1.75);
          o.rotation.y = -a - PI / 2;
        },
      },
      {
        o: beam,
        move: (o, t) => {
          o.children.forEach((b, i) => b.rotation.set(0.35 * Math.sin(t * 0.33 + i * 2.4), 0, 0.35 * Math.cos(t * 0.27 + i * 1.7)));
        },
      },
    ],
  };
};

const bay: Build = (R) => {
  const k = new Kit();
  const D = dice(33);
  // the shore: land towards the viewer, the sea beyond it
  const shore = (x: number) => -0.18 + 0.32 * Math.sin(x * 1.25 + 0.5) + 0.1 * Math.sin(x * 3.1);
  const y: Ground = (x, z) => {
    const d = z - shore(x);
    const hill = 0.5 * Math.exp(-(((x + 1.35) / 0.52) ** 2) - ((z - 1.25) / 0.45) ** 2);
    const rock = 0.2 * Math.exp(-(((x - 1.62) / 0.24) ** 2) - ((z + 1.0) / 0.22) ** 2);
    const land = -0.05 + 0.085 * smooth(-0.35, 0.28, d) + 0.035 * smooth(0.5, 0.7, d) + hill * smooth(R, R * 0.86, Math.hypot(x, z));
    return G + 0.03 + Math.max(land, rock > 0.02 ? rock - 0.02 : -1);
  };
  k.land(R, 40, y, of('sand', 0xf4dca2), {
    paint: (p, n, c) => {
      const d = p.z - shore(p.x);
      blend(c, 0xdcbf86, 0xf6e2b0, smooth(-0.1, 0.12, d));
      if (d > 0.42) c.lerp(_b.setHex(0x7fb050), smooth(0.46, 0.62, d));
      if (p.z < -0.6 && p.x > 1.2) c.setHex(0x8f8a80);
      if (n.y < 0.82 && d > 0.3) c.lerp(_b.setHex(0x9a8a6c), 0.6);
    },
  });
  // the sea
  k.land(R * 0.998, 34, () => G + 0.032, of('water', 0x1fa3b6), {
    hole: (x, z) => z - shore(x) > 0.1,
    loc: (p) => [Math.max(0, Math.min(1, (shore(p.x) - p.z + 0.03) / 1.1)), p.x, p.z],
    paint: (p, _n, c) => blend(c, 0x3fd0c4, 0x146a9c, smooth(0.1, 1.5, shore(p.x) - p.z)),
  });
  // promenade, road, hotels in pastel, houses on the hill
  const back = (x: number, d: number): [number, number] => [x, shore(x) + d];
  strip(k, [-2.05, -1.5, -0.9, -0.3, 0.3, 0.9, 1.5, 2.1].map((x) => back(x, 0.55)), 0.13, y, 0.012, of('planks', 0xd9b98c), 50);
  const pastel = [0xf6b8a8, 0xa8dcd8, 0xf7e3a0, 0xb9cdf0, 0xf3c6dc, 0xc9e6b4];
  for (let i = 0; i < 9; i++) {
    const x = -1.05 + i * 0.36;
    const z = shore(x) + 0.86;
    if (Math.hypot(x, z) > R - 0.2) continue;
    const h = 0.2 + D() * 0.24;
    k.in([x, y(x, z), z], [0, PI + 0.2 * Math.sin(i), 0], () => {
      k.box([0.25, h, 0.2], [0, h / 2, 0], of('windows', pastel[i % 6]), { loc: wall(0.05, 0.062, i * 0.17, -h / 2), edge: 0 });
      k.box([0.27, 0.014, 0.22], [0, h, 0], WHITE, { edge: 0.003 });
      if (i % 2) gable(k, 0.25, 0.2, 0.08, [0, h, 0], of('tiles', i % 4 === 1 ? 0xe07a5a : 0x4f93b8), { over: 0.014, wallS: of('plain', pastel[i % 6]) });
      else k.box([0.1, 0.05, 0.08], [0.04, h + 0.03, 0], WHITE);
      for (let f = 1; f < Math.floor(h / 0.062); f++) k.box([0.21, 0.005, 0.03], [0, f * 0.062, 0.112], WHITE, { edge: 0 });
      for (let a = 0; a < 5; a++) k.box([0.044, 0.005, 0.05], [-0.09 + a * 0.045, 0.062, 0.122], a % 2 ? WHITE : of('cloth', pastel[(i + 2) % 6]), { rot: [0.4, 0, 0], edge: 0 });
    });
  }
  [[-1.3, 1.2, 0.5], [-1.52, 0.92, 1.1], [-1.05, 1.36, 0.1], [-0.72, 1.62, 0.2], [-0.35, 1.72, -0.2], [0.15, 1.75, 0.1], [0.65, 1.72, 0.3], [1.1, 1.5, -0.4]].forEach(([x, z, a], i) =>
    house(k, x, y(x, z), z, a + PI, 1.05, pastel[i % 6], of('tiles', i % 2 ? 0xe07a5a : 0xd0694a), { seed: i * 0.2, h: 0.14 }));
  // the beach: umbrellas, towels, people, a volleyball net, a lifeguard's tower
  const placed: [number, number][] = [];
  for (let i = 0; i < 46 && placed.length < 17; i++) {
    const x = -1.9 + D() * 3.7;
    const z = shore(x) + 0.16 + D() * 0.26;
    if (Math.hypot(x, z) > R - 0.15 || placed.some(([a, b]) => Math.hypot(a - x, b - z) < 0.17) || Math.abs(x - 0.35) < 0.12) continue;
    placed.push([x, z]);
    const gy = y(x, z);
    const c = FOLK[placed.length % 8];
    k.rod([x, gy, z], [x + 0.012, gy + 0.115, z], 0.003, WHITE, { seg: 4 });
    for (let s = 0; s < 8; s++) k.add(new THREE.ConeGeometry(0.068, 0.034, 2, 1, true, (s / 8) * TAU, TAU / 8), [x + 0.012, gy + 0.122, z], s % 2 ? WHITE : of('cloth', c));
    k.box([0.034, 0.004, 0.08], [x + 0.06, gy + 0.004, z + 0.02], of('cloth', FOLK[(placed.length + 3) % 8]), { rot: [0, D() * 2, 0], edge: 0 });
    folk(k, x - 0.05, gy, z + 0.03, FOLK[(placed.length + 5) % 8]);
  }
  // palms, trees
  for (let i = 0; i < 15; i++) {
    const x = -1.95 + i * 0.28;
    const z = shore(x) + 0.47 + (i % 2) * 0.17;
    if (Math.hypot(x, z) < R - 0.08) palm(k, x, y(x, z), z, 0.24 + D() * 0.08, 50 + i);
  }
  for (let i = 0; i < 70; i++) {
    const a = D() * PI;
    const r = R * (0.62 + D() * 0.36);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (z - shore(x) < 1.08) continue;
    roundTree(k, x, y(x, z), z, 0.1 + D() * 0.06, [0x4f8a3c, 0x6aa046, 0x5a9a4a][i % 3]);
  }
  // the pier with its big wheel
  const px = 0.35;
  const z0 = shore(px) + 0.42;
  const z1 = -1.42;
  const py = G + 0.115;
  k.box([0.2, 0.014, z0 - z1], [px, py, (z0 + z1) / 2], of('planks', 0xc89c68), { edge: 0 });
  k.box([0.56, 0.014, 0.46], [px, py, z1 - 0.1], of('planks', 0xc89c68), { edge: 0 });
  for (let i = 0; i < 9; i++) for (const s of [-1, 1]) k.rod([px + s * 0.085, G + 0.02, z0 - 0.3 - i * 0.16], [px + s * 0.085, py, z0 - 0.3 - i * 0.16], 0.008, BARK, { seg: 5 });
  for (const s of [-1, 1]) for (const e of [-1, 1]) k.rod([px + s * 0.25, G, z1 - 0.1 + e * 0.2], [px + s * 0.25, py, z1 - 0.1 + e * 0.2], 0.01, BARK, { seg: 5 });
  for (const s of [-1, 1]) {
    k.rod([px + s * 0.095, py + 0.05, z0 - 0.2], [px + s * 0.095, py + 0.05, z1 + 0.13], 0.004, WHITE, { seg: 4 });
    for (let i = 0; i < 8; i++) k.ball(0.011, [px + s * 0.095, py + 0.066, z0 - 0.25 - i * 0.18], LAMP, { seg: 6 });
  }
  k.in([px, py, -0.55], [0, 0, 0], () => {
    k.box([0.14, 0.1, 0.16], [0, 0.056, 0], of('windows', 0xf7e3a0), { loc: wall(0.045, 0.1, 0.3, -0.05), edge: 0 });
    k.cone(0.13, 0.09, [0, 0.105, 0], of('cloth', 0xd9443c), { seg: 4, rot: [0, PI / 4, 0] });
  });
  const wy = py + 0.47;
  for (const e of [-1, 1]) for (const s of [-1, 1]) k.rod([px + s * 0.17, py, z1 - 0.1 + e * 0.055], [px, wy, z1 - 0.1 + e * 0.055], 0.009, WHITE, { seg: 6 });
  // the lighthouse on its rock
  const lx = 1.62;
  const lz = -1.0;
  const ly = y(lx, lz) - 0.02;
  for (let i = 0; i < 5; i++) k.cyl(0.075 - (i + 1) * 0.007, 0.075 - i * 0.007, 0.1, [lx, ly + i * 0.1, lz], i % 2 ? of('enamel', 0xd9443c, { r: 0.45, m: 0 }) : WHITE, { seg: 16 });
  k.cyl(0.058, 0.058, 0.012, [lx, ly + 0.5, lz], DARK, { seg: 16 });
  k.cyl(0.032, 0.032, 0.055, [lx, ly + 0.512, lz], of('neon', 0xffe6a0, { g: 0.9 }), { seg: 12 });
  k.cone(0.046, 0.045, [lx, ly + 0.567, lz], of('enamel', 0xd9443c, { m: 0 }), { seg: 12 });
  for (let i = 0; i < 8; i++) k.ico(0.06 + D() * 0.05, [lx + (D() - 0.5) * 0.5, G + 0.02, lz + (D() - 0.5) * 0.42], of('stone', 0x8f8a80), { detail: 0 });

  // --- moving ---
  const wheel = new Kit();
  for (const e of [-0.035, 0.035]) wheel.ring(0.36, 0.008, [0, 0, e], WHITE, { rot: ACROSS, seg: 40, tube: 5 });
  wheel.cyl(0.02, 0.02, 0.1, [0, 0, -0.05], GOLD, { rot: ACROSS, seg: 10 });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    const c = [Math.cos(a) * 0.36, Math.sin(a) * 0.36] as const;
    for (const e of [-0.035, 0.035]) wheel.rod([0, 0, e], [c[0], c[1], e], 0.0035, WHITE, { seg: 4 });
    wheel.ball(0.032, [c[0] * 1.02, c[1] * 1.02, 0], of('enamel', FOLK[i % 8]), { seg: 10 });
    wheel.ball(0.007, [Math.cos(a + 0.26) * 0.36, Math.sin(a + 0.26) * 0.36, 0.045], LAMP, { seg: 5 });
  }
  const boat = (c: number, sails: boolean) => {
    const b = new Kit();
    b.shape([[-0.1, 0], [0.07, 0], [0.13, 0.045], [-0.11, 0.045]], 0.066, [0, 0, 0], sails ? WHITE : of('enamel', c), { bevel: 0.012 });
    if (sails) {
      b.rod([0, 0.04, 0], [0, 0.3, 0], 0.004, BARK, { seg: 5 });
      b.shape([[0.01, 0.06], [0.1, 0.06], [0.01, 0.27]], 0.004, [0, 0, 0], of('cloth', c));
      b.shape([[-0.01, 0.055], [-0.1, 0.055], [-0.01, 0.29]], 0.004, [0, 0, 0], of('cloth', 0xfffaf0));
    } else {
      b.box([0.09, 0.05, 0.05], [-0.02, 0.07, 0], WHITE);
      b.box([0.06, 0.02, 0.052], [-0.01, 0.075, 0], of('glass', 0x1c2c3c));
      b.cyl(0.012, 0.012, 0.04, [-0.05, 0.095, 0], of('enamel', 0xd9443c), { seg: 8 });
    }
    return mesh(b, true);
  };
  const sail = (o: THREE.Object3D, t: number, cx: number, cz: number, rx: number, rz: number, sp: number, ph: number) => {
    const a = t * sp + ph;
    o.position.set(cx + Math.cos(a) * rx, G + 0.03 + Math.sin(t * 1.3 + ph) * 0.006, cz + Math.sin(a) * rz);
    o.rotation.set(Math.sin(t * 1.1 + ph) * 0.06, Math.atan2(-Math.cos(a) * rz * Math.sign(sp), -Math.sin(a) * rx * Math.sign(sp)), Math.sin(t * 0.9 + ph) * 0.04);
  };
  const beamMat = glowMaterial('void main() { float f = 1.0 - vUv.y; gl_FragColor = vec4(vec3(1.0, 0.9, 0.6) * 0.5 * f * f * (0.25 + 0.75 * uNight), 1.0); }');
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.015, 1.1, 16, 1, true).translate(0, 0.55, 0).rotateZ(-PI / 2), beamMat);
  beam.renderOrder = 5;
  const gulls = new Kit();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + (i % 2) * 0.3;
    const r = 0.55 + (i % 3) * 0.16;
    gulls.in([Math.cos(a) * r, (i % 3) * 0.07, Math.sin(a) * r], [0, -a - PI / 2, 0], () => {
      gulls.capsule(0.007, 0.03, [0, 0, 0], WHITE, { rot: [0, 0, PI / 2], seg: 5 });
      for (const s of [-1, 1]) gulls.box([0.014, 0.002, 0.05], [0, 0.007, s * 0.026], WHITE, { rot: [s * -0.4, 0, 0], edge: 0 });
    });
  }
  const b1 = boat(0xf0845a, true);
  const b2 = boat(0x3f8fd0, true);
  const b3 = boat(0x2f6fd8, false);
  return {
    still: k,
    snowy: true,
    extra: [],
    movers: [
      { o: mesh(wheel, true), move: (o, t) => (o.position.set(px, wy, z1 - 0.1), (o.rotation.z = t * 0.22)) },
      { o: b1, move: (o, t) => sail(o, t, -0.85, -1.15, 0.55, 0.34, 0.09, 0) },
      { o: b2, move: (o, t) => sail(o, t, -0.7, -1.2, 0.95, 0.52, -0.06, 2) },
      { o: b3, move: (o, t) => sail(o, t, 1.02, -1.25, 0.26, 0.4, 0.1, 1) },
      { o: beam, move: (o, t) => (o.position.set(lx, ly + 0.54, lz), (o.rotation.y = t * 0.7)) },
      { o: mesh(gulls), move: (o, t) => (o.position.set(-0.3, 0.95, -0.6), (o.rotation.y = -t * 0.3)) },
    ],
  };
};

const mountain: Build = (R, low) => {
  const k = new Kit();
  const D = dice(12);
  const peak: V3 = [-0.35, 0, -0.95];
  // ridges run down from each summit like the ribs of a tent, with gullies between them
  const top = (x: number, z: number, cx: number, cz: number, rad: number, h: number, ribs: number, ph: number) => {
    const dx = x - cx;
    const dz = z - cz;
    const d = Math.hypot(dx, dz) / rad;
    if (d >= 1) return 0;
    const a = Math.atan2(dz, dx);
    const rib = Math.abs(Math.sin((a * ribs) / 2 + ph + Math.sin(d * 5 + ph) * 0.35)) * 0.62 + Math.abs(Math.sin(a * ribs * 0.9 + ph * 2 + d * 3)) * 0.22;
    return h * Math.max(0, 1 - d - (1 - rib) * 0.42 * Math.sin(PI * Math.min(1, d * 1.15)) * (1 - d * 0.4)) ** 1.12;
  };
  const y: Ground = (x, z) => {
    const r = Math.hypot(x, z);
    // the piste down the front of the big mountain is smooth
    const piste = Math.exp(-(((x - (peak[0] + 0.32 * Math.sin((z - peak[2]) * 2.4))) / 0.17) ** 2)) * smooth(peak[2] + 0.1, peak[2] + 0.3, z);
    const d1 = Math.hypot(x - peak[0], z - peak[2]) / 1.3;
    const even = 1.78 * Math.max(0, 1 - d1) ** 1.5;
    const m1 = top(x, z, peak[0], peak[2], 1.3, 1.95, 7, 0.6);
    const m = Math.max(m1 + (even - m1) * piste, top(x, z, 0.98, -0.95, 0.95, 1.15, 6, 1.9), top(x, z, -1.5, -0.45, 0.72, 0.78, 5, 0.2), top(x, z, 0.35, -1.62, 0.7, 0.95, 5, 2.4));
    return G + 0.035 + (m + 0.03 * Math.sin(x * 3) * Math.cos(z * 2.6) + 0.03) * smooth(R * 1.0, R * 0.86, r);
  };
  k.land(R, low ? 60 : 96, y, of('rock', 0x77726e), {
    loc: (p) => [p.x * 0.7, p.y * 0.7, p.z * 0.7],
    paint: (p, n, c) => {
      blend(c, 0x5d5a5c, 0xeef4fc, smooth(0.5, 0.64, n.y + 0.05 * Math.sin(p.x * 23) * Math.sin(p.z * 19)));
    },
  });
  // the frozen pond, the village, the valley station
  const pond: [number, number] = [0.75, 0.95];
  k.cyl(0.4, 0.4, 0.008, [pond[0], G + 0.066, pond[1]], of('glass', 0x9fc8e0, { r: 0.12 }), { seg: 30, scale: [1.2, 1, 0.8] });
  k.ring(0.4, 0.022, [pond[0], G + 0.066, pond[1]], of('snow', 0xffffff), { seg: 30, tube: 5, scale: [1.2, 0.8, 0.8] });
  const wood = [0x9c6236, 0x7e4a28, 0xb47842, 0x8a5530];
  const spots: [number, number, number][] = [[-0.2, 0.75, 0.2], [0.12, 0.6, -0.3], [-0.55, 0.85, 0.5], [-0.3, 1.1, 0.1], [0.1, 1.05, -0.2], [-0.8, 1.2, 0.6], [-0.05, 1.45, 0], [-0.45, 1.5, 0.3], [0.4, 1.5, -0.3], [-1.1, 0.75, 0.9], [-1.25, 1.12, 0.8], [1.4, 0.5, -1], [1.55, 0.85, -1.2], [1.3, 1.25, -0.8]];
  spots.forEach(([x, z, a], i) => {
    const s = 1.05 + (i % 3) * 0.12;
    k.in([x, y(x, z), z], [0, a, 0], () => {
      k.box([0.2 * s, 0.05 * s, 0.17 * s], [0, 0.02 * s, 0], of('stone', 0x8f8a84), { edge: 0 });
      k.box([0.19 * s, 0.1 * s, 0.16 * s], [0, 0.09 * s, 0], of('planks', wood[i % 4]), { edge: 0 });
      for (const u of [-0.05, 0.05]) k.box([0.03 * s, 0.032 * s, 0.004], [u * s, 0.1 * s, 0.082 * s], of('neon', 0xffbe66, { g: 0.45 }), { edge: 0 });
      for (const e of [-1, 1]) k.box([0.004, 0.03 * s, 0.03 * s], [e * 0.096 * s, 0.1 * s, 0.02], of('neon', 0xffbe66, { g: 0.4 }), { edge: 0 });
      gable(k, 0.19 * s, 0.16 * s, 0.085 * s, [0, 0.14 * s, 0], of('planks', 0x5a3820), { turn: true, over: 0.026, wallS: of('planks', wood[i % 4]), snow: 0.02 });
      k.box([0.025, 0.06, 0.025], [0.045 * s, 0.2 * s, -0.03], of('stone', 0x77716a), { edge: 0 });
    });
  });
  // the lift: valley station, masts, top station
  const a: V3 = [0.28, 0, 0.42];
  const b: V3 = [peak[0] + 0.05, 0, peak[2] + 0.12];
  a[1] = y(a[0], a[2]) + 0.19;
  b[1] = y(b[0], b[2]) + 0.15;
  const dir = new THREE.Vector3(b[0] - a[0], 0, b[2] - a[2]).normalize();
  const side = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(0.055);
  const yaw = Math.atan2(-dir.z, dir.x);
  const along = (t: number, s: number): V3 => {
    const sag = Math.sin(t * PI) * -0.05;
    return [a[0] + (b[0] - a[0]) * t + side.x * s, a[1] + (b[1] - a[1]) * t + sag, a[2] + (b[2] - a[2]) * t + side.z * s];
  };
  for (const s of [-1, 1]) k.tube([0, 0.25, 0.5, 0.75, 1].map((t) => along(t, s)), 0.0035, DARK, { seg: 4, res: 14 });
  for (const [p, sc] of [[a, 1.15], [b, 0.8]] as [V3, number][])
    k.in([p[0], p[1] - 0.17, p[2]], [0, yaw, 0], () => {
      k.box([0.22 * sc, 0.2, 0.2 * sc], [0, 0.08, 0], of('plain', 0xd9443c, { r: 0.45 }), { edge: 0.008 });
      k.box([0.225 * sc, 0.05, 0.205 * sc], [0, 0.11, 0], of('neon', 0xffd58a, { g: 0.25 }), { edge: 0 });
      k.box([0.27 * sc, 0.022, 0.25 * sc], [0, 0.2, 0], of('plain', 0x3a3f48), { edge: 0.006 });
    });
  for (const t of [0.33, 0.68]) {
    const p = along(t, 0);
    const gy = y(p[0], p[2]);
    k.rod([p[0], gy, p[2]], [p[0], p[1] + 0.03, p[2]], 0.011, STEEL, { seg: 6 });
    k.rod([p[0] - side.x * 1.3, p[1] + 0.012, p[2] - side.z * 1.3], [p[0] + side.x * 1.3, p[1] + 0.012, p[2] + side.z * 1.3], 0.008, STEEL, { seg: 5 });
  }
  // woods up to the tree line, slalom gates, a snowman, lamps
  for (let i = 0; i < (low ? 130 : 230); i++) {
    const an = D() * TAU;
    const r = R * Math.sqrt(D()) * 0.97;
    const x = Math.cos(an) * r;
    const z = Math.sin(an) * r;
    const h = y(x, z);
    const px = peak[0] + 0.32 * Math.sin((z - peak[2]) * 2.4);
    if (h > 0.78 || (Math.abs(x - px) < 0.2 && z > peak[2]) || Math.hypot((x - pond[0]) / 1.2, (z - pond[1]) / 0.8) < 0.47) continue;
    if (spots.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 0.2) || Math.hypot(x - a[0], z - a[2]) < 0.24) continue;
    fir(k, x, h - 0.01, z, 0.15 + D() * 0.12, [0x2f6a48, 0x3a7a50, 0x28583e][i % 3]);
  }
  const track = (t: number): V3 => {
    const z = peak[2] + 0.22 + t * 1.42;
    const x = peak[0] + 0.32 * Math.sin((z - peak[2]) * 2.4) + 0.075 * Math.sin(t * 34);
    return [x, y(x, z), z];
  };
  for (let i = 1; i < 9; i++) {
    const p = track(i / 9);
    for (const s of [-1, 1]) {
      k.rod([p[0] + s * 0.05, p[1], p[2]], [p[0] + s * 0.05, p[1] + 0.055, p[2]], 0.0025, DARK, { seg: 4 });
      k.box([0.022, 0.02, 0.002], [p[0] + s * 0.05 + 0.011, p[1] + 0.045, p[2]], of('cloth', i % 2 ? 0xd9443c : 0x2f6fd8), { edge: 0 });
    }
  }
  const sm: [number, number] = [0.05, 0.82];
  [0.034, 0.025, 0.017].forEach((r, i) => k.ball(r, [sm[0], y(...sm) + [0.03, 0.082, 0.118][i], sm[1]], of('snow', 0xffffff), { seg: 10 }));
  k.cone(0.004, 0.02, [sm[0], y(...sm) + 0.118, sm[1] + 0.014], of('plain', 0xf07f2a), { rot: [PI / 2, 0, 0], seg: 5 });
  for (let i = 0; i < 9; i++) {
    const t = (i / 9) * TAU;
    const x = pond[0] + Math.cos(t) * 0.56;
    const z = pond[1] + Math.sin(t) * 0.38;
    if (Math.hypot(x, z) > R - 0.06) continue;
    k.rod([x, y(x, z), z], [x, y(x, z) + 0.12, z], 0.003, DARK, { seg: 4 });
    k.ball(0.013, [x, y(x, z) + 0.125, z], LAMP, { seg: 6 });
  }

  // --- moving ---
  const movers: Mover[] = [];
  for (let i = 0; i < 6; i++) {
    const c = new Kit();
    c.rod([0, 0, 0], [0, -0.045, 0], 0.003, DARK, { seg: 4 });
    c.box([0.075, 0.062, 0.055], [0, -0.076, 0], of('enamel', [0xd9443c, 0xefc12f, 0x2f6fd8][i % 3]), { edge: 0.014 });
    c.box([0.078, 0.028, 0.057], [0, -0.07, 0], of('neon', 0xffe0a0, { g: 0.25 }), { edge: 0 });
    movers.push({
      o: mesh(c),
      move: (o, t) => {
        const u = (t * 0.035 + i / 6) % 1;
        const up = u < 0.5;
        const p = along(up ? u * 2 : 2 - u * 2, up ? 1 : -1);
        o.position.set(...p);
        o.rotation.set(0, yaw, Math.sin(t * 1.2 + i) * 0.05);
      },
    });
  }
  for (let i = 0; i < 5; i++) {
    const s = new Kit();
    for (const e of [-1, 1]) s.box([0.007, 0.003, 0.085], [e * 0.011, 0.002, 0], DARK, { edge: 0 });
    s.capsule(0.013, 0.028, [0, 0.032, -0.004], of('cloth', FOLK[(i * 3) % 8]), { rot: [0.35, 0, 0], seg: 6 });
    s.ball(0.0115, [0, 0.062, 0.012], of('enamel', FOLK[(i * 3 + 4) % 8]), { seg: 7 });
    movers.push({
      o: mesh(s),
      move: (o, t) => {
        const u = (t * (0.05 + i * 0.004) + i / 5) % 1;
        const p = track(u);
        const q = track(Math.min(1, u + 0.012));
        o.position.set(...p);
        const dx = q[0] - p[0];
        const dz = q[2] - p[2];
        o.rotation.set(Math.atan2(p[1] - q[1], Math.hypot(dx, dz)), Math.atan2(dx, dz), -dx * 5, 'YXZ');
        o.scale.setScalar(Math.max(0.01, smooth(0, 0.04, u) * smooth(1, 0.96, u)));
      },
    });
  }
  const skaters = new Kit();
  for (let i = 0; i < 6; i++) {
    const t = (i / 6) * TAU + (i % 2) * 0.4;
    folk(skaters, Math.cos(t) * (0.16 + (i % 3) * 0.06), 0, Math.sin(t) * (0.16 + (i % 3) * 0.06), FOLK[i], 0.055);
  }
  movers.push({ o: mesh(skaters), move: (o, t) => (o.position.set(pond[0], G + 0.074, pond[1]), (o.rotation.y = t * 0.35)) });

  // falling snow
  const N = low ? 220 : 650;
  const pts = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const an = D() * TAU;
    const r = R * 1.08 * Math.sqrt(D());
    pts.set([Math.cos(an) * r, D(), Math.sin(an) * r], i * 3);
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(pts, 3));
  sg.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), R + 1.5);
  const storm = { value: 0 };
  const sMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: uniforms.uTime, uStorm: storm },
    vertexShader: `uniform float uTime, uStorm; varying float vA;
      void main() {
        float s = fract(position.x * 71.3 + position.z * 37.7);
        float t = fract(position.y - uTime * mix(0.055, 0.22, uStorm) * (0.7 + 0.6 * s));
        vec3 p = vec3(position.x, 0.12 + t * 2.1, position.z);
        p.x += sin(uTime * 0.7 + s * 40.0) * 0.05 + uStorm * (t - 0.5) * 0.9;
        p.z += cos(uTime * 0.6 + s * 60.0) * 0.05;
        vA = smoothstep(0.0, 0.1, t) * smoothstep(1.0, 0.75, t) * (s < mix(0.55, 1.0, uStorm) ? 1.0 : 0.0);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(projectionMatrix[1][1] * 7.0 * (0.8 + s) / -mv.z, 1.0, 9.0) * ${low ? '1.0' : '1.6'};
      }`,
    fragmentShader: 'varying float vA; void main() { float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(1.0, 1.0, 1.0, vA * smoothstep(0.5, 0.2, d) * 0.85); }',
  });
  const snow = new THREE.Points(sg, sMat);
  snow.renderOrder = 6;
  return { still: k, movers, extra: [snow], snowy: true, state: (s) => (storm.value = s.storm ? 1 : 0) };
};

const chip: Build = (R) => {
  const k = new Kit();
  const D = dice(77);
  const base = G + 0.03;
  k.land(R, 24, () => base, of('plain', 0x0f3a3c, { r: 0.45, m: 0.15 }), {
    paint: (p, _n, c) => blend(c, 0x0d3336, 0x145052, 0.5 + 0.5 * Math.sin(p.x * 2.2) * Math.cos(p.z * 2.7)),
  });
  const C = 0x4fe8ff;
  // traces: gold lines with light running along them, bending in 45 degrees
  const traces: V3[][] = [];
  for (let i = 0; i < 44; i++) {
    const a0 = (i / 44) * TAU;
    const x0 = Math.cos(a0) * 0.62;
    const z0 = Math.sin(a0) * 0.62;
    const a = (Math.round((a0 / TAU) * 8) / 8) * TAU;
    const b = a + (D() < 0.5 ? PI / 4 : -PI / 4);
    const l1 = 0.18 + D() * 0.5;
    const l2 = 0.15 + D() * 0.4;
    const pts: V3[] = [[x0, base + 0.004, z0]];
    const go = (an: number, l: number) => {
      const p = pts[pts.length - 1];
      pts.push([p[0] + Math.cos(an) * l, p[1], p[2] + Math.sin(an) * l]);
    };
    go(a, l1);
    go(b, l2);
    go(a, 1.8);
    const keep: V3[] = [];
    for (const p of pts) {
      const r = Math.hypot(p[0], p[2]);
      if (r > R - 0.06) {
        const f = (R - 0.06) / r;
        keep.push([p[0] * f, p[1], p[2] * f]);
        break;
      }
      keep.push(p);
    }
    traces.push(keep);
    let len = 0;
    for (let j = 1; j < keep.length; j++) {
      const p = keep[j - 1];
      const q = keep[j];
      const L = Math.hypot(q[0] - p[0], q[2] - p[2]);
      const s0 = len;
      const live = i % 3 === 0;
      const at = new THREE.Vector3((p[0] + q[0]) / 2, p[1], (p[2] + q[2]) / 2);
      k.box([L + 0.012, 0.005, live ? 0.018 : 0.013], [at.x, at.y, at.z], live ? of('pulse', i % 6 ? C : 0xff5ac8) : of('metal', 0xc99a3f, { r: 0.35 }), { rot: [0, -Math.atan2(q[2] - p[2], q[0] - p[0]), 0], edge: 0, loc: (v) => [s0 + v.x + L / 2, 0, (i % 10) / 10] });
      len += L;
    }
    const e = keep[keep.length - 1];
    k.cyl(0.02, 0.02, 0.007, [e[0], base, e[2]], GOLD, { seg: 10 });
  }
  // the processor in the middle: a tower of glass and light
  k.box([1.02, 0.05, 1.02], [0, base + 0.025, 0], of('plain', 0x1a1e28, { r: 0.35 }), { edge: 0.012 });
  for (let i = 0; i < 14; i++) for (const s of [-1, 1]) {
    const u = -0.44 + i * 0.0677;
    k.box([0.026, 0.02, 0.07], [u, base + 0.012, s * 0.54], GOLD, { edge: 0 });
    k.box([0.07, 0.02, 0.026], [s * 0.54, base + 0.012, u], GOLD, { edge: 0 });
  }
  k.box([0.8, 0.07, 0.8], [0, base + 0.08, 0], of('metal', 0x9aa4b0, { r: 0.35 }), { edge: 0.016 });
  k.box([0.81, 0.008, 0.81], [0, base + 0.085, 0], of('neon', C, { g: 0.6 }), { edge: 0 });
  for (let i = 0; i < 4; i++) {
    const s = 0.42 - i * 0.075;
    const h = 0.2;
    const yy = base + 0.115 + i * (h + 0.012);
    k.box([s, h, s], [0, yy + h / 2, 0], of('windows', 0x3f6f90, { r: 0.14, m: 0.3 }), { rot: [0, i * 0.4, 0], loc: wall(0.03, 0.036, i * 0.2 + 0.1, -h / 2), edge: 0.008 });
    k.box([s + 0.02, 0.009, s + 0.02], [0, yy + h + 0.004, 0], of('neon', i % 2 ? 0xff5ac8 : C, { g: 0.7 }), { rot: [0, i * 0.4, 0], edge: 0 });
  }
  // the parts of the board are its houses
  const used: [number, number, number][] = [[0, 0, 0.78]];
  const free = (x: number, z: number, r: number) => Math.hypot(x, z) < R * 0.8 - r && !used.some(([a, b, c]) => Math.hypot(a - x, b - z) < c + r);
  for (let i = 0; i < 420 && used.length < 58; i++) {
    const a = D() * TAU;
    const rr = R * Math.sqrt(D());
    const x = Math.cos(a) * rr;
    const z = Math.sin(a) * rr;
    const what = D();
    const size = what < 0.35 ? 0.17 : 0.1;
    if (!free(x, z, size)) continue;
    used.push([x, z, size]);
    const yaw = Math.round(D() * 4) * (PI / 2);
    k.in([x, base, z], [0, yaw, 0], () => {
      if (what < 0.35) {
        // server blocks with lit fronts
        const h = 0.16 + D() * 0.34;
        const c = [0x4dffb0, 0x49c8ff, 0xff6ac0, 0xffc24d][Math.floor(D() * 4)];
        k.box([0.24, h, 0.17], [0, h / 2, 0], of('plain', 0x1c212c, { r: 0.35 }), { edge: 0.008 });
        for (const s of [-1, 1]) k.box([0.21, h - 0.04, 0.004], [0, h / 2, s * 0.086], of('screen', c), { loc: (p) => [p.x / 0.0105 + 10, p.y / 0.018 + 50, Math.round(D() * 90) / 100], edge: 0 });
        k.box([0.245, 0.007, 0.175], [0, h, 0], of('neon', c, { g: 0.6 }), { edge: 0 });
      } else if (what < 0.6) {
        // capacitors: round towers with silver tops
        const h = 0.12 + D() * 0.18;
        const c = [0x2f6fd8, 0x8a4fc8, 0x1ba596, 0x26282c][Math.floor(D() * 4)];
        k.cyl(0.062, 0.062, h, [0, 0, 0], of('enamel', c), { seg: 18 });
        k.cyl(0.054, 0.062, 0.014, [0, h, 0], STEEL, { seg: 18 });
        k.box([0.08, 0.004, 0.008], [0, h + 0.014, 0], DARK, { edge: 0 });
        k.box([0.008, 0.004, 0.08], [0, h + 0.014, 0], DARK, { edge: 0 });
      } else if (what < 0.8) {
        k.box([0.13, 0.035, 0.09], [0, 0.028, 0], DARK, { edge: 0.006 });
        for (let j = 0; j < 4; j++) for (const s of [-1, 1]) k.box([0.012, 0.02, 0.03], [-0.045 + j * 0.03, 0.012, s * 0.055], STEEL, { edge: 0 });
        k.ball(0.008, [0.045, 0.05, 0.025], of('neon', 0x4dffb0, { g: 1 }), { seg: 6 });
      } else {
        // a coil
        for (let j = 0; j < 5; j++) k.ring(0.045, 0.011, [0, 0.02 + j * 0.02, 0], of('metal', 0xd98a55, { r: 0.3 }), { seg: 18, tube: 6 });
        k.cyl(0.036, 0.036, 0.13, [0, 0, 0], DARK, { seg: 12 });
      }
    });
  }
  // the maglev on its ring
  const mr = R * 0.9;
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * TAU;
    k.rod([Math.cos(a) * mr, base, Math.sin(a) * mr], [Math.cos(a) * mr, base + 0.1, Math.sin(a) * mr], 0.012, of('plain', 0xdfe6ee, { r: 0.35 }), { seg: 6 });
  }
  k.ring(mr, 0.026, [0, base + 0.108, 0], of('plain', 0xdfe6ee, { r: 0.3 }), { seg: 90, tube: 5, scale: [1, 0.45, 1] });
  k.ring(mr + 0.02, 0.006, [0, base + 0.118, 0], of('pulse', C), { seg: 90, tube: 4, loc: (p) => [Math.atan2(p.z, p.x) * 4, 0, 0] });

  const lev = new Kit();
  for (let i = 0; i < 4; i++) {
    const a = -i * (0.24 / mr);
    lev.in([Math.cos(a) * mr, base + 0.128, Math.sin(a) * mr], [0, -a - PI / 2, 0], () => {
      lev.box([0.23, 0.058, 0.066], [0, 0.034, 0], of('plain', 0xf4f7fb, { r: 0.2 }), { edge: 0.02 });
      lev.box([0.2, 0.02, 0.068], [0, 0.042, 0], of('neon', C, { g: 0.6 }), { edge: 0 });
      if (i === 0 || i === 3) lev.ball(0.031, [i ? 0.11 : -0.11, 0.033, 0], of('plain', 0xf4f7fb, { r: 0.2 }), { scale: [1.9, 0.9, 1.04], seg: 12 });
    });
  }
  const drone = (c: number) => {
    const d = new Kit();
    d.box([0.05, 0.016, 0.05], [0, 0, 0], of('plain', 0xf4f7fb, { r: 0.25 }), { edge: 0.006 });
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      d.rod([0, 0, 0], [x * 0.045, 0.004, z * 0.045], 0.004, DARK, { seg: 4 });
      d.ring(0.024, 0.003, [x * 0.045, 0.01, z * 0.045], STEEL, { seg: 14, tube: 4 });
    }
    d.box([0.034, 0.03, 0.034], [0, -0.028, 0], of('paper', 0xc79a63), { edge: 0.002 });
    d.ball(0.007, [0.026, 0.008, 0], of('neon', c, { g: 1 }), { seg: 6 });
    return mesh(d);
  };

  // the hologram over the tower: the market, going up or down
  const hue = { value: new THREE.Color(0x4fe8ff) };
  const trend = { value: 0 };
  const holo = glowMaterial(
    `uniform vec3 uHue; uniform float uTrend;
     float bar(float i) { return 0.42 + 0.2 * sin(i * 2.3 + uTime * 0.35) + 0.12 * sin(i * 5.1 - uTime * 0.21) + uTrend * (i - 5.5) * 0.06; }
     void main() {
       vec2 q = vUv; float n = 12.0, i = floor(fract(q.x * 2.0) * n), f = fract(q.x * 2.0 * n);
       float h = clamp(bar(i), 0.06, 0.96);
       float on = step(0.16, f) * step(f, 0.84) * step(q.y, h);
       float edge = smoothstep(0.03, 0.0, abs(q.y - h)) * step(0.16, f) * step(f, 0.84);
       float grid = step(0.94, fract(q.y * 5.0)) * 0.25;
       float scan = 0.75 + 0.25 * sin(q.y * 90.0 - uTime * 4.0);
       float a = (on * (0.16 + 0.3 * q.y) + edge * 1.4 + grid) * scan;
       gl_FragColor = vec4(uHue * a * 0.95, 1.0);
     }`,
    { uHue: hue, uTrend: trend },
  );
  const board = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.42, 48, 1, true), holo);
  board.renderOrder = 5;
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.1, 0.16, 32, 1, true), glowMaterial('uniform vec3 uHue; void main() { gl_FragColor = vec4(uHue * 0.1 * vUv.y, 1.0); }', { uHue: hue }));
  foot.renderOrder = 5;
  const h0 = base + 1.02;
  return {
    still: k,
    snowy: false,
    extra: [],
    movers: [
      turning(lev, 0.3),
      { o: board, move: (o, t) => (o.position.set(0, h0 + 0.36, 0), (o.rotation.y = t * 0.22)) },
      { o: foot, move: (o) => o.position.set(0, h0 + 0.07, 0) },
      ...[0x4dffb0, 0xff5ac8, 0xffc24d, 0x49c8ff].map((c, i): Mover => ({
        o: drone(c),
        move: (o, t) => {
          const a = t * (0.16 + i * 0.03) * (i % 2 ? -1 : 1) + i * 1.7;
          const r = 1.05 + 0.25 * i + 0.16 * Math.sin(t * 0.3 + i);
          o.position.set(Math.cos(a) * r, 0.66 + i * 0.1 + Math.sin(t * 0.9 + i * 2) * 0.05, Math.sin(a) * r);
          o.rotation.set(0.12, -a, 0.08);
        },
      })),
    ],
    state: (s) => {
      hue.value.setHex(s.mood === 'boom' ? 0x4dff9a : s.mood === 'bust' ? 0xff4a5a : 0x4fe8ff);
      trend.value = s.mood === 'boom' ? 1 : s.mood === 'bust' ? -1 : 0;
    },
  };
};

const BUILD: Record<BoardId, Build> = { compact: village, big: city, seaside: bay, ski: mountain, tech: chip };
/** Enamel of the ring with the name. */
const BAND: Record<BoardId, number> = { compact: 0x1f5a3e, big: 0x1f3a5c, seaside: 0x0f6f80, ski: 0x7a2430, tech: 0x2a1d52 };

// ---------- the medallion ----------

/** The name of the game and of the board round the rim, in gold on enamel (flat, 16 letters high). */
function lettering(words: [string, string], ground: number, R: number, px: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  const around = TAU * (R + RIM / 2);
  c.width = Math.min(4096, Math.round(around * px));
  c.height = Math.max(24, Math.round((c.width / around) * (RIM - 0.05)));
  const x = c.getContext('2d')!;
  const G2 = '#f3cd74';
  x.fillStyle = `#${new THREE.Color(ground).getHexString()}`;
  x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = G2;
  x.textBaseline = 'middle';
  x.textAlign = 'left';
  const h = c.height;
  const font = (s: number) => `400 ${s}px "Alfa Slab One", Georgia, serif`;
  const size = h * 0.66;
  x.font = font(size);
  const gap = h * 0.42;
  const wide = (s: string) => [...s].reduce((a, ch) => a + x.measureText(ch).width + h * 0.05, 0);
  const star = (cx: number, r: number) => {
    x.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU - PI / 2;
      const q = i % 2 ? r * 0.42 : r;
      x.lineTo(cx + Math.cos(a) * q, h / 2 + Math.sin(a) * q);
    }
    x.fill();
  };
  const [a, b] = words.map((w) => w.toUpperCase());
  const unit = wide(a) + wide(b) + gap * 4 + h;
  const n = Math.max(1, Math.round(c.width / unit));
  const slot = c.width / n;
  const squeeze = Math.min(1, slot / unit);
  const rest = Math.max(0, (slot - unit) / 4);
  for (let i = 0; i < n; i++) {
    x.save();
    x.translate(i * slot, 0);
    x.scale(squeeze, 1);
    let u = gap + rest / 2;
    for (const w of [a, b]) {
      star(u + h * 0.18, h * 0.24);
      u += h * 0.42 + gap * 0.6 + rest;
      for (const ch of w) {
        x.fillText(ch, u, h * 0.54);
        u += x.measureText(ch).width + h * 0.05;
      }
      u += gap + rest;
    }
    x.restore();
  }
  // two fine lines
  x.fillRect(0, h * 0.045, c.width, h * 0.03);
  x.fillRect(0, h * 0.925, c.width, h * 0.03);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

export class World {
  readonly group = new THREE.Group();
  private movers: Mover[] = [];
  private state?: (s: WorldState) => void;
  private bandMat: THREE.MeshStandardMaterial;
  private band: THREE.Mesh;
  private owned: THREE.BufferGeometry[] = [];

  constructor(readonly board: BoardId, readonly R: number, private words: [string, string], private px: number, low: boolean) {
    setGrain(5);
    const made = BUILD[board](R, low);
    // the frame: turned brass with an enamel band
    const k = made.still;
    k.lathe([[R + RIM + 0.02, 0], [R + RIM + 0.02, 0.05], [R + RIM, 0.072], [R + RIM - 0.025, 0.074], [R + RIM - 0.035, 0.058]], [0, 0, 0], GOLD, { seg: 96 });
    k.lathe([[R + 0.03, 0.058], [R + 0.022, G + 0.04], [R + 0.004, G + 0.044], [R - 0.012, G + 0.03]], [0, 0, 0], GOLD, { seg: 96 });
    const still = mesh(k, made.snowy);
    still.name = 'world';
    setGrain(1);
    this.group.add(still);
    this.owned.push(still.geometry);
    // the enamel band with the lettering; the text runs clockwise, readable from outside
    const seg = 128;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * TAU;
      for (const [r, v] of [[R + 0.028, 1], [R + RIM - 0.033, 0]]) {
        pos.push(Math.sin(a) * r, 0.058, Math.cos(a) * r);
        uv.push(i / seg, v);
      }
      if (i < seg) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length / 3).fill([0, 1, 0]).flat(), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    this.owned.push(g);
    this.bandMat = new THREE.MeshStandardMaterial({ map: lettering(words, BAND[board], R, px), roughness: 0.25 });
    this.bandMat.onBeforeCompile = (sh) => {
      // the letters are gold, the ground is enamel
      sh.uniforms.uMirror = uniforms.uMirror;
      sh.fragmentShader = sh.fragmentShader
        .replace('void main() {', 'uniform float uMirror;\nvoid main() {')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = smoothstep(0.25, 0.5, diffuseColor.r);')
        .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n#ifdef USE_ENVMAP\nradiance *= mix(1.0, uMirror, metalnessFactor);\n#endif');
    };
    this.bandMat.customProgramCacheKey = () => 'lettering';
    this.band = new THREE.Mesh(g, this.bandMat);
    this.band.receiveShadow = true;
    this.group.add(this.band);
    this.movers = made.movers;
    for (const m of made.movers) {
      this.group.add(m.o);
      m.o.traverse((o) => {
        const q = (o as THREE.Mesh).geometry;
        if (q) this.owned.push(q);
        // the small things that move do not redraw the lamp's shadow every frame
        (o as THREE.Mesh).castShadow = false;
      });
    }
    for (const o of made.extra) {
      this.group.add(o);
      this.owned.push((o as THREE.Mesh).geometry);
    }
    this.state = made.state;
    this.update(uniforms.uTime.value);
  }

  /** Move everything to where it is at `t` (seconds of the living board). */
  update(t: number): void {
    for (const m of this.movers) m.move(m.o, t);
  }

  setState(s: WorldState): void {
    this.state?.(s);
  }

  /** In another language, or once the lettering's typeface has loaded. */
  relabel(words: [string, string] = this.words): void {
    this.words = words;
    this.bandMat.map?.dispose();
    this.bandMat.map = lettering(words, BAND[this.board], this.R, this.px);
  }

  dispose(): void {
    for (const g of this.owned) g.dispose();
    this.bandMat.map?.dispose();
    this.bandMat.dispose();
  }
}

// ---------- coins ----------

/** A gold coin lying flat. */
export function coin(k: Kit, pos: V3, rot: V3, r = 0.075): void {
  k.in(pos, rot, () => {
    k.lathe([[0, 0.006], [r * 0.78, 0.006], [r * 0.82, 0.011], [r * 0.96, 0.011], [r, 0.007], [r, -0.007], [r * 0.96, -0.011], [r * 0.82, -0.011], [r * 0.78, -0.006], [0, -0.006]], [0, 0, 0], GOLD, { seg: 18 });
    k.box([r * 0.22, 0.004, r * 0.95], [0, 0.007, 0], GOLD, { edge: 0 });
  });
}

/** The jackpot: a heap of coins, the higher the more is in it. */
export function coinHeap(n: number): THREE.Mesh {
  const k = new Kit();
  const D = dice(9);
  for (let i = 0; i < n; i++) {
    const layer = Math.floor(i / 9);
    const r = Math.max(0.02, 0.25 - layer * 0.032) * Math.sqrt(D());
    const a = D() * TAU;
    coin(k, [Math.cos(a) * r, 0.014 + layer * 0.03 + D() * 0.02, Math.sin(a) * r], [(D() - 0.5) * 0.5, D() * 6, (D() - 0.5) * 0.5]);
  }
  return mesh(k);
}
