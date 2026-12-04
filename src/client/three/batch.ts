// Static props are built from many small parts but drawn with one mesh per material:
// parts are transformed and merged once. Nothing here ever moves.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const _e = new THREE.Euler();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

export interface Place {
  x?: number;
  y?: number;
  z?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  /** Uniform scale, or per axis. */
  s?: number;
  sx?: number;
  sy?: number;
  sz?: number;
}

/** How a part is painted when it is merged. */
export interface Paint {
  /** Vertex colour (for the shared plain material); white if not given. */
  color?: number;
  /** Squeeze the part's 0..1 texture coordinates into this rectangle of an atlas [u0, v0, u1, v1]. */
  uv?: [number, number, number, number];
  /** Flat normals (hard edges, e.g. a hexagonal pencil). */
  flat?: boolean;
}

export function matrixOf(o: Place): THREE.Matrix4 {
  _e.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0, 'YXZ');
  _q.setFromEuler(_e);
  const s = o.s ?? 1;
  return new THREE.Matrix4().compose(_p.set(o.x ?? 0, o.y ?? 0, o.z ?? 0), _q, _s.set(o.sx ?? s, o.sy ?? s, o.sz ?? s));
}

export class Batch {
  private parts = new Map<string, { mat: THREE.Material; cast: boolean; geos: THREE.BufferGeometry[] }>();
  private stack: THREE.Matrix4[] = [new THREE.Matrix4()];
  triangles = 0;

  private get top(): THREE.Matrix4 {
    return this.stack[this.stack.length - 1];
  }

  /** Build `fn`'s parts relative to a placed frame. */
  in(o: Place, fn: () => void): void {
    this.stack.push(this.top.clone().multiply(matrixOf(o)));
    try {
      fn();
    } finally {
      this.stack.pop();
    }
  }

  /** The current frame's matrix (to place instances the same way). */
  frame(o: Place = {}): THREE.Matrix4 {
    return this.top.clone().multiply(matrixOf(o));
  }

  /** Which materials' merged meshes cast shadows (default: all). */
  noShadow = new Set<THREE.Material>();

  add(geo: THREE.BufferGeometry, mat: THREE.Material, o: Place & Paint = {}): void {
    this.addMatrix(geo, mat, this.frame(o), o);
  }

  addMatrix(geo: THREE.BufferGeometry, mat: THREE.Material, m: THREE.Matrix4, paint: Paint = {}): void {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
    const n = g.attributes.position.count;
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
    if (!g.attributes.normal || paint.flat) g.computeVertexNormals();
    if (paint.uv) {
      const [u0, v0, u1, v1] = paint.uv;
      const uv = g.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < n; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
    }
    const c = new THREE.Color(paint.color ?? 0xffffff);
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.clearGroups();
    g.applyMatrix4(m);
    const key = mat.uuid;
    let p = this.parts.get(key);
    if (!p) this.parts.set(key, (p = { mat, cast: true, geos: [] }));
    p.geos.push(g);
    this.triangles += n / 3;
  }

  build(): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    for (const p of this.parts.values()) {
      const merged = mergeGeometries(p.geos, false);
      for (const g of p.geos) g.dispose();
      if (!merged) continue;
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, p.mat);
      mesh.castShadow = !this.noShadow.has(p.mat);
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      out.push(mesh);
    }
    this.parts.clear();
    return out;
  }
}

/**
 * Merge all meshes of a model into one mesh per material (a wooden toy of 30 parts becomes a
 * handful of draw calls). Parts marked `userData.spin` (rotors) stay separate so they can turn.
 */
export function mergeGroup(root: THREE.Object3D): void {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const B = new Batch();
  const done: THREE.Mesh[] = [];
  const walk = (o: THREE.Object3D) => {
    if (o !== root && o.userData.spin) return;
    const m = o as THREE.Mesh;
    if (m.isMesh && !Array.isArray(m.material)) {
      B.addMatrix(m.geometry, m.material, inv.clone().multiply(m.matrixWorld));
      done.push(m);
      return;
    }
    for (const c of o.children) walk(c);
  };
  walk(root);
  for (const m of done) m.removeFromParent();
  for (const m of B.build()) root.add(m);
}
