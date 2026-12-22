// Builds models out of plain shapes: every shape gets its stuff (stuff.ts), its place, and its own
// measurements for the pattern on it, and all of them become one mesh with one material.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { KIND, type Stuff } from './stuff';

export type V3 = [number, number, number];

export interface PartOpts {
  rot?: V3;
  scale?: V3;
  seg?: number;
  /** Colour per vertex from its place and normal (after the part was placed). */
  paint?: (p: THREE.Vector3, n: THREE.Vector3, out: THREE.Color) => void;
  /** The pattern's own coordinates per vertex, from its place before the part was placed and its normal. */
  loc?: (p: THREE.Vector3, n: THREE.Vector3, uv: THREE.Vector2) => V3;
  matrix?: THREE.Matrix4;
  /** Finer grain than life-size: how many times (for miniature timber, stone, cloth). */
  grain?: number;
}

/** The grain of parts that do not give one themselves (small worlds have small patterns). */
let fine = 1;
export function setGrain(n: number): void {
  fine = n;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _n = new THREE.Vector3();
const _c = new THREE.Color();
const _uv = new THREE.Vector2();
const UP = new THREE.Vector3(0, 1, 0);

/** Fewer sides on round things (the lowest quality). */
let coarse = false;
export function setCoarse(on: boolean): void {
  coarse = on;
}
const sides = (n: number) => (n <= 6 ? n : Math.max(6, Math.round(coarse ? n * 0.6 : n)));

/** A box with its edges taken off: every real edge catches a line of light. */
function chamferBox(w: number, h: number, d: number, b: number): THREE.BufferGeometry {
  const min = Math.min(w, h, d);
  b = Math.min(b, min * 0.45);
  if (coarse || b < 0.0008) return new THREE.BoxGeometry(w, h, d);
  const x = w / 2;
  const y = h / 2;
  const z = d / 2;
  const X = x - b;
  const Y = y - b;
  const Z = z - b;
  const pos: number[] = [];
  const nor: number[] = [];
  type K = [number, number, number, number];
  const P = ([sx, sy, sz, ax]: K): V3 => (ax === 0 ? [sx * x, sy * Y, sz * Z] : ax === 1 ? [sx * X, sy * y, sz * Z] : [sx * X, sy * Y, sz * z]);
  const N = ([sx, sy, sz, ax]: K): V3 => (ax === 0 ? [sx, 0, 0] : ax === 1 ? [0, sy, 0] : [0, 0, sz]);
  const A = new THREE.Vector3();
  const B = new THREE.Vector3();
  const C = new THREE.Vector3();
  const O = new THREE.Vector3();
  const tri = (v: K[]) => {
    const p = v.map(P);
    A.set(...p[0]);
    B.set(...p[1]);
    C.set(...p[2]);
    O.copy(A).add(B).add(C);
    const out = B.sub(A).cross(C.sub(A)).dot(O) > 0;
    for (const k of out ? [0, 1, 2] : [0, 2, 1]) {
      pos.push(...p[k]);
      nor.push(...N(v[k]));
    }
  };
  const quad = (a: K, b2: K, c: K, e: K) => {
    tri([a, b2, c]);
    tri([a, c, e]);
  };
  for (const s of [-1, 1]) {
    quad([s, -1, -1, 0], [s, 1, -1, 0], [s, 1, 1, 0], [s, -1, 1, 0]);
    quad([-1, s, -1, 1], [1, s, -1, 1], [1, s, 1, 1], [-1, s, 1, 1]);
    quad([-1, -1, s, 2], [1, -1, s, 2], [1, 1, s, 2], [-1, 1, s, 2]);
    for (const t of [-1, 1]) {
      quad([s, t, -1, 0], [s, t, 1, 0], [s, t, 1, 1], [s, t, -1, 1]);
      quad([s, -1, t, 0], [s, 1, t, 0], [s, 1, t, 2], [s, -1, t, 2]);
      quad([-1, s, t, 1], [1, s, t, 1], [1, s, t, 2], [-1, s, t, 2]);
      for (const u of [-1, 1]) tri([[s, t, u, 0], [s, t, u, 1], [s, t, u, 2]]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

/** Coordinates of a front counted in units of `u` by `v`: along the wall, up it, and which wall. */
export function wall(u: number, v: number, seed = 0, foot = 0): NonNullable<PartOpts['loc']> {
  return (p, n) => {
    const side = Math.abs(n.x) > Math.abs(n.z);
    return [(side ? p.z * Math.sign(n.x || 1) : p.x * Math.sign(n.z || 1)) / u + 40, (p.y - foot) / v + 40, seed + (side ? 0.31 : 0) + (n.x + n.z > 0 ? 0.13 : 0)];
  };
}

export class Kit {
  private parts: THREE.BufferGeometry[] = [];
  private stack: THREE.Matrix4[] = [new THREE.Matrix4()];
  triangles = 0;

  get empty(): boolean {
    return !this.parts.length;
  }

  /** Everything `fn` adds is placed relative to this frame. */
  in(pos: V3, rot: V3, fn: () => void, scale: number | V3 = 1): this {
    const s: V3 = typeof scale === 'number' ? [scale, scale, scale] : scale;
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2], 'YXZ')), new THREE.Vector3(...s));
    this.stack.push(this.stack[this.stack.length - 1].clone().multiply(m));
    try {
      fn();
    } finally {
      this.stack.pop();
    }
    return this;
  }

  add(src: THREE.BufferGeometry, pos: V3, s: Stuff, o: PartOpts = {}): this {
    const g = src.index ? src.toNonIndexed() : src;
    if (src.index) src.dispose();
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    _e.set(o.rot?.[0] ?? 0, o.rot?.[1] ?? 0, o.rot?.[2] ?? 0, 'YXZ');
    _q.setFromEuler(_e);
    _p.set(...pos);
    _s.set(...(o.scale ?? [1, 1, 1]));
    _m.compose(_p, _q, _s);
    if (o.matrix) _m.premultiply(o.matrix);
    _m.premultiply(this.stack[this.stack.length - 1]);
    const P = g.getAttribute('position') as THREE.BufferAttribute;
    const n = P.count;
    const N = g.getAttribute('normal') as THREE.BufferAttribute;
    const uv = g.getAttribute('uv') as THREE.BufferAttribute | undefined;
    // the pattern's measurements: the part's longest side first
    const loc = new Float32Array(n * 3);
    const sc = o.scale ?? [1, 1, 1];
    if (o.loc) {
      for (let i = 0; i < n; i++) {
        _p.fromBufferAttribute(P, i);
        _n.fromBufferAttribute(N, i);
        if (uv) _uv.fromBufferAttribute(uv, i);
        loc.set(o.loc(_p, _n, _uv), i * 3);
      }
    } else {
      g.computeBoundingBox();
      const bb = g.boundingBox!;
      const d = [(bb.max.x - bb.min.x) * Math.abs(sc[0]), (bb.max.y - bb.min.y) * Math.abs(sc[1]), (bb.max.z - bb.min.z) * Math.abs(sc[2])];
      const l = d[0] >= d[1] && d[0] >= d[2] ? 0 : d[1] >= d[2] ? 1 : 2;
      const off = (this.parts.length * 0.6180339) % 1;
      const v = [0, 0, 0];
      const f = o.grain ?? fine;
      for (let i = 0; i < n; i++) {
        v[0] = P.getX(i) * sc[0];
        v[1] = P.getY(i) * sc[1];
        v[2] = P.getZ(i) * sc[2];
        loc[i * 3] = v[l] * f + off;
        loc[i * 3 + 1] = v[(l + 1) % 3] * f + off;
        loc[i * 3 + 2] = v[(l + 2) % 3] * f;
      }
    }
    g.applyMatrix4(_m);
    if (_m.determinant() < 0) flip(g, loc);
    const col = new Uint8Array(n * 3);
    _c.setHex(s.c);
    const base = _c.clone();
    const put = (i: number, c: THREE.Color) => {
      // kept in the print's own (sRGB) steps, so dark colours stay smooth
      col[i * 3] = Math.round(Math.min(1, Math.sqrt(Math.max(0, c.r))) * 255);
      col[i * 3 + 1] = Math.round(Math.min(1, Math.sqrt(Math.max(0, c.g))) * 255);
      col[i * 3 + 2] = Math.round(Math.min(1, Math.sqrt(Math.max(0, c.b))) * 255);
    };
    for (let i = 0; i < n; i++) {
      if (o.paint) {
        _c.copy(base);
        o.paint(_p.fromBufferAttribute(P, i), _n.fromBufferAttribute(N, i), _c);
        put(i, _c);
      } else put(i, base);
    }
    const mat = new Uint8Array(n * 4);
    const code = [Math.round(s.r * 255), Math.round(s.m * 255), Math.round(s.g * 255), KIND[s.k]];
    for (let i = 0; i < n; i++) mat.set(code, i * 4);
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', P);
    out.setAttribute('normal', N);
    out.setAttribute('color', new THREE.BufferAttribute(col, 3, true));
    out.setAttribute('aMat', new THREE.BufferAttribute(mat, 4, true));
    out.setAttribute('aLoc', new THREE.BufferAttribute(loc, 3));
    this.parts.push(out);
    this.triangles += n / 3;
    return this;
  }

  /** A copy of something built before (by another kit). */
  put(g: THREE.BufferGeometry, pos: V3, rot: V3 = [0, 0, 0], scale = 1): this {
    _m.compose(_p.set(...pos), _q.setFromEuler(_e.set(rot[0], rot[1], rot[2], 'YXZ')), _s.setScalar(scale)).premultiply(this.stack[this.stack.length - 1]);
    const c = g.clone().applyMatrix4(_m);
    this.parts.push(c);
    this.triangles += c.getAttribute('position').count / 3;
    return this;
  }

  box(size: V3, pos: V3, s: Stuff, o: PartOpts & { edge?: number } = {}): this {
    return this.add(chamferBox(size[0], size[1], size[2], o.edge ?? Math.min(0.012, Math.min(...size) * 0.14)), pos, s, o);
  }
  /** A cylinder standing on pos (its foot) along y. */
  cyl(rTop: number, rBot: number, h: number, pos: V3, s: Stuff, o: PartOpts & { open?: boolean } = {}): this {
    return this.add(new THREE.CylinderGeometry(rTop, rBot, h, sides(o.seg ?? 16), 1, o.open ?? false).translate(0, h / 2, 0), pos, s, o);
  }
  cone(r: number, h: number, pos: V3, s: Stuff, o: PartOpts = {}): this {
    return this.add(new THREE.ConeGeometry(r, h, sides(o.seg ?? 12)).translate(0, h / 2, 0), pos, s, o);
  }
  ball(r: number, pos: V3, s: Stuff, o: PartOpts = {}): this {
    const k = sides(o.seg ?? 14);
    return this.add(new THREE.SphereGeometry(r, k, Math.max(5, Math.round(k * 0.7))), pos, s, o);
  }
  /** Half a ball standing on pos. */
  dome(r: number, pos: V3, s: Stuff, o: PartOpts = {}): this {
    const k = sides(o.seg ?? 16);
    return this.add(new THREE.SphereGeometry(r, k, Math.max(4, Math.round(k * 0.4)), 0, Math.PI * 2, 0, Math.PI / 2), pos, s, o);
  }
  ico(r: number, pos: V3, s: Stuff, o: PartOpts & { detail?: number } = {}): this {
    return this.add(new THREE.IcosahedronGeometry(r, o.detail ?? 1), pos, s, o);
  }
  capsule(r: number, len: number, pos: V3, s: Stuff, o: PartOpts = {}): this {
    return this.add(new THREE.CapsuleGeometry(r, len, coarse ? 3 : 5, sides(o.seg ?? 14)), pos, s, o);
  }
  /** A ring lying flat (its axis is y). */
  ring(R: number, r: number, pos: V3, s: Stuff, o: PartOpts & { tube?: number; arc?: number } = {}): this {
    return this.add(new THREE.TorusGeometry(R, r, sides(o.tube ?? 8), sides(o.seg ?? 28), o.arc ?? Math.PI * 2).rotateX(Math.PI / 2), pos, s, o);
  }
  /** Turned round y from [radius, y] points. */
  lathe(pts: [number, number][], pos: V3, s: Stuff, o: PartOpts = {}): this {
    return this.add(new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), sides(o.seg ?? 24)), pos, s, o);
  }
  rod(a: V3, b: V3, r: number, s: Stuff, o: PartOpts & { r2?: number } = {}): this {
    const A = new THREE.Vector3(...a);
    const B = new THREE.Vector3(...b);
    const d = B.clone().sub(A);
    const len = d.length() || 1e-6;
    const g = new THREE.CylinderGeometry(o.r2 ?? r, r, len, sides(o.seg ?? 8), 1);
    const m = new THREE.Matrix4().compose(A.add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()), new THREE.Vector3(1, 1, 1));
    if (o.matrix) m.premultiply(o.matrix);
    return this.add(g, [0, 0, 0], s, { ...o, matrix: m, rot: undefined, scale: undefined });
  }
  tube(pts: V3[], r: number, s: Stuff, o: PartOpts & { res?: number; closed?: boolean } = {}): this {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), o.closed ?? false);
    const len = curve.getLength();
    const g = new THREE.TubeGeometry(curve, Math.max(2, Math.round((o.res ?? pts.length * 4) * (coarse ? 0.6 : 1))), r, sides(o.seg ?? 7), o.closed ?? false);
    return this.add(g, [0, 0, 0], s, { ...o, loc: o.loc ?? ((_a, _b, uv) => [uv.x * len, Math.cos(uv.y * 6.283) * r, Math.sin(uv.y * 6.283) * r]) });
  }
  /** An outline in the x/y plane, pushed `depth` along z (centred). */
  shape(pts: [number, number][], depth: number, pos: V3, s: Stuff, o: PartOpts & { bevel?: number; holes?: [number, number][][]; smooth?: boolean; curve?: number } = {}): this {
    let line = pts;
    if (o.smooth) {
      const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], 0)), true, 'catmullrom', 0.5);
      line = c.getPoints(pts.length * (coarse ? 2 : 4)).map((p) => [p.x, p.y] as [number, number]);
      line.pop();
    }
    const sh = new THREE.Shape(line.map((p) => new THREE.Vector2(p[0], p[1])));
    for (const h of o.holes ?? []) sh.holes.push(new THREE.Path(h.map((p) => new THREE.Vector2(p[0], p[1]))));
    const b = Math.min(o.bevel ?? 0, depth * 0.45);
    const g = new THREE.ExtrudeGeometry(sh, { depth: Math.max(1e-4, depth - b * 2), bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: coarse ? 1 : 2, curveSegments: o.curve ?? 6 });
    g.translate(0, 0, -(depth - b * 2) / 2);
    g.deleteAttribute('uv');
    return this.add(g, pos, s, o);
  }
  /** A skin over rings of points (each the same length); `closed` joins the ends of each ring. */
  loft(rings: V3[][], s: Stuff, o: PartOpts & { closed?: boolean; flip?: boolean; flat?: boolean; caps?: boolean } = {}): this {
    const n = rings[0].length;
    const pos: number[] = [];
    const idx: number[] = [];
    for (const r of rings) for (const p of r) pos.push(...p);
    const m = o.closed ? n : n - 1;
    for (let i = 0; i < rings.length - 1; i++)
      for (let j = 0; j < m; j++) {
        const a = i * n + j;
        const b = i * n + ((j + 1) % n);
        const c = a + n;
        const d = b + n;
        if (o.flip) idx.push(a, c, b, b, c, d);
        else idx.push(a, b, c, b, d, c);
      }
    let g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    if (o.flat) {
      const f = g.toNonIndexed();
      g.dispose();
      g = f;
    }
    g.computeVertexNormals();
    this.add(g, [0, 0, 0], s, o);
    if (o.caps)
      for (const [ring, f] of [
        [rings[0], !o.flip],
        [rings[rings.length - 1], !!o.flip],
      ] as [V3[], boolean][]) {
        const c = ring.reduce((a, p) => [a[0] + p[0] / n, a[1] + p[1] / n, a[2] + p[2] / n] as V3, [0, 0, 0] as V3);
        const t: number[] = [];
        for (let i = 0; i < n; i++) t.push(...c, ...ring[f ? (i + 1) % n : i], ...ring[f ? i : (i + 1) % n]);
        const cg = new THREE.BufferGeometry();
        cg.setAttribute('position', new THREE.Float32BufferAttribute(t, 3));
        cg.computeVertexNormals();
        this.add(cg, [0, 0, 0], s, o);
      }
    return this;
  }
  /** Ground: height and stuff from a function of x and z, over a round or square patch. */
  land(R: number, res: number, y: (x: number, z: number) => number, s: Stuff, o: PartOpts & { square?: boolean; hole?: (x: number, z: number) => boolean } = {}): this {
    const pos: number[] = [];
    const k = Math.max(8, Math.round(res * (coarse ? 0.6 : 1)));
    if (o.square) {
      const at = (i: number, j: number): V3 => {
        const x = (i / k - 0.5) * 2 * R;
        const z = (j / k - 0.5) * 2 * R;
        return [x, y(x, z), z];
      };
      for (let i = 0; i < k; i++)
        for (let j = 0; j < k; j++) {
          const a = at(i, j);
          const b = at(i + 1, j);
          const c = at(i, j + 1);
          const d = at(i + 1, j + 1);
          if (o.hole?.((a[0] + d[0]) / 2, (a[2] + d[2]) / 2)) continue;
          pos.push(...a, ...c, ...b, ...b, ...c, ...d);
        }
    } else {
      const seg = k * 3;
      const at = (i: number, j: number): V3 => {
        const r = (i / k) * R;
        const a = ((j % seg) / seg) * Math.PI * 2;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        return [x, y(x, z), z];
      };
      for (let i = 0; i < k; i++)
        for (let j = 0; j < seg; j++) {
          const a = at(i, j);
          const b = at(i, j + 1);
          const c = at(i + 1, j);
          const d = at(i + 1, j + 1);
          if (o.hole?.((a[0] + d[0]) / 2, (a[2] + d[2]) / 2)) continue;
          if (i) pos.push(...a, ...b, ...c);
          pos.push(...b, ...d, ...c);
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    // smooth: the slope of the ground itself
    const N = new Float32Array(pos.length);
    const e = R / k / 2;
    for (let i = 0; i < pos.length; i += 3) {
      const x = pos[i];
      const z = pos[i + 2];
      _n.set(y(x - e, z) - y(x + e, z), 2 * e, y(x, z - e) - y(x, z + e)).normalize();
      N.set([_n.x, _n.y, _n.z], i);
    }
    g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    return this.add(g, [0, 0, 0], s, o);
  }

  build(): THREE.BufferGeometry {
    if (!this.parts.length) return new THREE.BufferGeometry();
    const g = mergeGeometries(this.parts, false)!;
    this.parts = [];
    g.computeBoundingSphere();
    return g;
  }
}

function flip(g: THREE.BufferGeometry, loc: Float32Array): void {
  for (const arr of [g.getAttribute('position').array as Float32Array, g.getAttribute('normal').array as Float32Array, loc])
    for (let i = 0; i < arr.length; i += 9)
      for (let k = 0; k < 3; k++) {
        const t = arr[i + 3 + k];
        arr[i + 3 + k] = arr[i + 6 + k];
        arr[i + 6 + k] = t;
      }
}

/** The same numbers every time. */
export function dice(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
