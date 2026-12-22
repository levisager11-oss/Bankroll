// The small things on the board that are not pieces or buildings: dice, card decks, single cards
// and the plates that show who owns a field.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { DiceLook } from '../../host/protocol';
import { DISPLAY, FOIL, FONT } from './boardPrint';
import { Kit } from './kit';
import { canvasTexture } from './materials';
import { of, stuff } from './stuff';

// ---------- dice ----------

const PIP_LAYOUT: Record<number, [number, number][]> = {
  1: [[0, 0]],
  2: [[-1, -1], [1, 1]],
  3: [[-1, -1], [0, 0], [1, 1]],
  4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
  6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
};

const diceMats = new Map<string, THREE.Material>();
/** Face order of BoxGeometry: +x, -x, +y, -y, +z, -z. Opposite faces add up to 7. */
export const DIE_FACES = [2, 5, 1, 6, 3, 4];

/** Dice looks: body (light, deep), pips, shine; `glow`: the pips shine by themselves. */
const DICE_STYLE: Record<DiceLook, { face: [string, string]; pip: string; rim: string; rough: number; metal?: number; glow?: number; clear?: boolean }> = {
  ivory: { face: ['#fffaf0', '#efe2c8'], pip: '#1c1714', rim: '#a8987c', rough: 0.2 },
  ruby: { face: ['#f0403c', '#8c0a18'], pip: '#fffdf8', rim: '#5a0610', rough: 0.08, clear: true },
  ocean: { face: ['#46b4f0', '#0b4a92'], pip: '#fffdf8', rim: '#08305e', rough: 0.08, clear: true },
  gold: { face: ['#f7cf68', '#e2a93a'], pip: '#2a1606', rim: '#8a5a14', rough: 0.2, metal: 1 },
  neon: { face: ['#262a40', '#12142a'], pip: '#6dffd0', rim: '#0a3a30', rough: 0.18, glow: 1.5 },
};

/** One texture with the six faces (3 x 2 cells of 256 px), so a die is one draw call. */
export function dieMaterial(look: DiceLook = 'ivory'): THREE.Material {
  const st = DICE_STYLE[look] ?? DICE_STYLE.ivory;
  const cached = diceMats.get(look);
  if (cached) return cached;
  const sheet = (draw: (ctx: CanvasRenderingContext2D, v: number) => void) => {
    const c = document.createElement('canvas');
    c.width = 768;
    c.height = 512;
    const ctx = c.getContext('2d')!;
    DIE_FACES.forEach((v, f) => {
      ctx.save();
      ctx.translate((f % 3) * 256, Math.floor(f / 3) * 256);
      ctx.beginPath();
      ctx.rect(0, 0, 256, 256);
      ctx.clip();
      draw(ctx, v);
      ctx.restore();
    });
    const tex = canvasTexture(c, 1);
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = 8;
    return tex;
  };
  const pips = (ctx: CanvasRenderingContext2D, v: number, fn: (x: number, y: number, r: number) => void) => {
    for (const [px, py] of PIP_LAYOUT[v]) fn(128 + px * 60, 128 + py * 60, v === 1 ? 33 : 25);
    void ctx;
  };
  const map = sheet((ctx, v) => {
    const g = ctx.createRadialGradient(128, 128, 10, 128, 128, 180);
    g.addColorStop(0, st.face[st.clear ? 0 : 0]);
    g.addColorStop(1, st.face[1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    pips(ctx, v, (x, y, r) => {
      // drilled into the die: a dark upper rim, a lit lower one
      const e = ctx.createLinearGradient(x, y - r, x, y + r);
      e.addColorStop(0, st.rim);
      e.addColorStop(1, st.face[0]);
      ctx.fillStyle = e;
      ctx.beginPath();
      ctx.arc(x, y, r + 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = st.pip;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      const d = ctx.createRadialGradient(x, y + r * 0.5, r * 0.1, x, y, r);
      d.addColorStop(0, 'rgba(255,255,255,0.18)');
      d.addColorStop(1, 'rgba(0,0,0,0.22)');
      ctx.fillStyle = d;
      ctx.fill();
    });
  });
  const mat = new THREE.MeshStandardMaterial({ map, roughness: st.rough, metalness: st.metal ?? 0, envMapIntensity: st.metal ? 1.6 : 1 });
  if (st.glow) {
    mat.emissiveMap = sheet((ctx, v) => {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = st.pip;
      pips(ctx, v, (x, y, r) => {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      });
    });
    mat.emissive.set(0xffffff);
    mat.emissiveIntensity = st.glow;
  }
  diceMats.set(look, mat);
  return mat;
}

export const DIE_SIZE = 0.34;

let dieGeo: THREE.BufferGeometry | null = null;
export function makeDie(): THREE.Mesh {
  if (!dieGeo) {
    dieGeo = new RoundedBoxGeometry(DIE_SIZE, DIE_SIZE, DIE_SIZE, 6, 0.075);
    const uv = dieGeo.attributes.uv as THREE.BufferAttribute;
    if (!dieGeo.index) dieGeo.setIndex([...Array(uv.count).keys()]);
    const index = dieGeo.index!;
    dieGeo.groups.forEach((gr, f) => {
      const seen = new Set<number>();
      for (let i = gr.start; i < gr.start + gr.count; i++) seen.add(index.getX(i));
      const col = f % 3;
      const row = Math.floor(f / 3);
      for (const k of seen) uv.setXY(k, (col + uv.getX(k)) / 3, (1 - row + uv.getY(k)) / 2);
    });
    dieGeo.clearGroups();
  }
  const m = new THREE.Mesh(dieGeo, dieMaterial());
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** Orientation that shows `value` on top (plus a yaw). */
export function dieQuaternion(value: number, yaw: number): THREE.Quaternion {
  const normals = [
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(-1, 0, 0),
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(0, -1, 0),
    new THREE.Vector3(0, 0, 1),
    new THREE.Vector3(0, 0, -1),
  ];
  const n = normals[DIE_FACES.indexOf(value)];
  const q = new THREE.Quaternion().setFromUnitVectors(n, new THREE.Vector3(0, 1, 0));
  return new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw).multiply(q);
}

// ---------- card decks ----------

export function deckFaceTexture(title: string, deck: 'news' | 'luck'): THREE.Texture {
  // 512 px across a card about 1 unit wide: as dense as the board print around it
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 706;
  const ctx = c.getContext('2d')!;
  ctx.scale(2, 2);
  const [a, b] = deck === 'news' ? ['#3f78c6', '#244e8e'] : ['#38a058', '#1c6636'];
  ctx.fillStyle = '#fbf5e6';
  ctx.fillRect(0, 0, 256, 353);
  const g = ctx.createRadialGradient(128, 150, 20, 128, 176, 210);
  g.addColorStop(0, a);
  g.addColorStop(1, b);
  ctx.fillStyle = g;
  ctx.fillRect(13, 13, 230, 327);
  // an engraved back like a playing card's
  ctx.save();
  ctx.beginPath();
  ctx.rect(13, 13, 230, 327);
  ctx.clip();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1.4;
  for (let i = -20; i < 44; i++) {
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(i * 13, 0);
      ctx.lineTo(i * 13 + s * 353, 353);
      ctx.stroke();
    }
  }
  ctx.restore();
  ctx.strokeStyle = FOIL;
  ctx.lineWidth = 4;
  ctx.strokeRect(23, 23, 210, 307);
  // a medallion with the question mark
  ctx.fillStyle = FOIL;
  ctx.beginPath();
  for (let i = 0; i < 48; i++) {
    const q = i % 2 ? 80 : 87;
    ctx.lineTo(128 + Math.cos((i / 48) * Math.PI * 2) * q, 138 + Math.sin((i / 48) * Math.PI * 2) * q);
  }
  ctx.fill();
  ctx.fillStyle = b;
  ctx.beginPath();
  ctx.arc(128, 138, 71, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fbf5e6';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `400 104px ${DISPLAY}`;
  ctx.fillText('?', 128, 142);
  let size = 40;
  const text = title.toUpperCase();
  ctx.font = `400 ${size}px ${DISPLAY}`;
  while (ctx.measureText(text).width > 188 && size > 14) ctx.font = `400 ${--size}px ${DISPLAY}`;
  ctx.fillText(text, 128, 274);
  const tex = canvasTexture(c, 1);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 8;
  return tex;
}

/** Reorder a box's faces into two groups, the top (+y) last: two draw calls instead of six. */
function topAndSides(g: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
  const index = g.index!;
  const top: number[] = [];
  const rest: number[] = [];
  g.groups.forEach((gr, f) => {
    for (let i = gr.start; i < gr.start + gr.count; i++) (f === 2 ? top : rest).push(index.getX(i));
  });
  g.setIndex([...rest, ...top]);
  g.clearGroups();
  g.addGroup(0, rest.length, 0);
  g.addGroup(rest.length, top.length, 1);
  return g;
}

/** A stack of cards: box with a printed top. */
export function makeDeck(w: number, h: number, tex: THREE.Texture): THREE.Group {
  const g = new THREE.Group();
  const side = new THREE.MeshStandardMaterial({ color: 0xece1c8, roughness: 0.9 });
  const top = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.38 });
  const box = new THREE.Mesh(topAndSides(new RoundedBoxGeometry(w, 0.2, h, 2, 0.02)), [side, top]);
  box.position.y = 0.1;
  box.castShadow = true;
  box.receiveShadow = true;
  g.add(box);
  // two slightly offset cards on top so it reads as a stack
  for (let i = 0; i < 2; i++) {
    const card = new THREE.Mesh(topAndSides(new RoundedBoxGeometry(w, 0.012, h, 2, 0.005)), [side, top]);
    card.position.set(0.01 * (i ? -1 : 1), 0.206 + i * 0.012, 0.008 * (i ? 1 : -1));
    card.rotation.y = i ? 0.02 : -0.015;
    card.castShadow = true;
    g.add(card);
  }
  g.userData.top = top;
  return g;
}

/** A single card (for the draw animation). */
export function makeCard(w: number, h: number, tex: THREE.Texture): THREE.Mesh {
  const side = new THREE.MeshStandardMaterial({ color: 0xf6eedb, roughness: 0.8 });
  const front = new THREE.MeshStandardMaterial({ color: 0xf6eedb, roughness: 0.7 });
  const back = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 });
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, 0.012, h, 2, 0.005), [side, side, back, front, side, side]);
  m.castShadow = true;
  return m;
}

// ---------- owner markers ----------

const plates = new Map<string, THREE.BufferGeometry>();
/** An enamel plate in a brass frame that shows who owns a field (lies at the field's outer edge). */
export function ownerPlate(color: string): THREE.BufferGeometry {
  let g = plates.get(color);
  if (!g) {
    const k = new Kit();
    const w = 0.86;
    const d = 0.105;
    k.box([w, 0.03, d], [0, 0.015, 0], of('metal', 0xe0ae4a, { r: 0.28 }), { edge: 0.008 });
    k.box([w - 0.036, 0.012, d - 0.036], [0, 0.032, 0], of('enamel', new THREE.Color(color).getHex(), { r: 0.16, m: 0.12 }), { edge: 0.005 });
    g = k.build();
    plates.set(color, g);
  }
  return g;
}
export function makeOwnerTile(color: string): THREE.Mesh {
  const m = new THREE.Mesh(ownerPlate(color), stuff());
  m.castShadow = m.receiveShadow = true;
  return m;
}
