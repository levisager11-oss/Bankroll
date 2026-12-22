// Board geometry: where each field lies on the square board (world units, y up).
// Field 0 (City Hall) is the bottom-right corner; play runs clockwise seen from above:
// left along the bottom, up the left side, right along the top, down the right side.

export interface FieldGeo {
  index: number;
  /** Center on the board (x right, z towards the viewer). */
  x: number;
  z: number;
  /** Width along the board edge and depth towards the center. */
  w: number;
  d: number;
  /** Rotation about y so that local +z points out of the board. Corners: diagonal. */
  rot: number;
  side: 0 | 1 | 2 | 3;
  corner: boolean;
}

export interface BoardGeo {
  size: number;
  /** Regular fields per side. */
  n: number;
  /** Corner size (= depth of regular fields). */
  C: number;
  /** Field width. */
  W: number;
  /** Board edge length. */
  S: number;
  fields: FieldGeo[];
}

/** Radius of the little world in the middle of the board, and width of the ring with the names round it. */
export const worldRadius = (S: number, C: number): number => S / 2 - C - 1.22;
export const RIM = 0.27;

const SIDE_ROT = [0, -Math.PI / 2, Math.PI, Math.PI / 2];

export function boardGeo(size: number): BoardGeo {
  const n = size / 4 - 1;
  const W = 1;
  const C = 1.62;
  const S = 2 * C + n * W;
  const h = S / 2;
  const fields: FieldGeo[] = [];
  for (let i = 0; i < size; i++) {
    const side = Math.floor(i / (n + 1)) as 0 | 1 | 2 | 3;
    const k = i % (n + 1);
    if (k === 0) {
      const pos = [
        [h - C / 2, h - C / 2],
        [-h + C / 2, h - C / 2],
        [-h + C / 2, -h + C / 2],
        [h - C / 2, -h + C / 2],
      ][side];
      fields.push({ index: i, x: pos[0], z: pos[1], w: C, d: C, rot: SIDE_ROT[side] + Math.PI / 4, side, corner: true });
      continue;
    }
    const along = h - C - (k - 0.5) * W;
    const edge = h - C / 2;
    let x = 0;
    let z = 0;
    if (side === 0) [x, z] = [along, edge];
    else if (side === 1) [x, z] = [-edge, along];
    else if (side === 2) [x, z] = [-along, -edge];
    else [x, z] = [edge, -along];
    fields.push({ index: i, x, z, w: W, d: C, rot: SIDE_ROT[side], side, corner: false });
  }
  return { size, n, C, W, S, fields };
}

/** Local (u along the edge, v outwards) to world x/z for a field. */
export function fieldPoint(f: FieldGeo, u: number, v: number): { x: number; z: number } {
  const r = f.corner ? f.rot - Math.PI / 4 : f.rot;
  const c = Math.cos(r);
  const s = Math.sin(r);
  // rotation about +y: local x -> (cos, -sin), local z -> (sin, cos)
  return { x: f.x + u * c + v * s, z: f.z - u * s + v * c };
}

/** Field under a point of the board top, or null. */
export function fieldAt(geo: BoardGeo, x: number, z: number): number | null {
  const h = geo.S / 2;
  if (Math.abs(x) > h || Math.abs(z) > h) return null;
  for (const f of geo.fields) {
    const r = f.corner ? f.rot - Math.PI / 4 : f.rot;
    const c = Math.cos(r);
    const s = Math.sin(r);
    const dx = x - f.x;
    const dz = z - f.z;
    const u = dx * c - dz * s;
    const v = dx * s + dz * c;
    if (Math.abs(u) <= f.w / 2 && Math.abs(v) <= f.d / 2) return f.index;
  }
  return null;
}

/** Direction of travel (yaw for a vehicle whose front is +x) when leaving field i. */
export function travelYaw(geo: BoardGeo, i: number): number {
  const f = geo.fields[i];
  // side 0 drives towards -x, side 1 towards -z, side 2 towards +x, side 3 towards +z
  const yaws = [Math.PI, Math.PI / 2, 0, -Math.PI / 2];
  return yaws[f.side];
}
