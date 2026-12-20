// Wooden toy models built from primitives: the eight city vehicles, shops, the tower,
// dice and card decks. Vehicles face +x, stand on y = 0 and are about 0.6 units long.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { PieceId } from '../../engine/types';
import type { DiceLook } from '../../host/protocol';
import { mergeGroup } from './batch';
import { canvasTexture, materials } from './materials';
import { FONT } from './boardPrint';

const geoCache = new Map<string, THREE.BufferGeometry>();

function rbox(w: number, h: number, d: number, r = 0.02): THREE.BufferGeometry {
  const key = `rb:${w}:${h}:${d}:${r}`;
  let g = geoCache.get(key);
  if (!g) {
    g = new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4));
    geoCache.set(key, g);
  }
  return g;
}

function cyl(rt: number, rb: number, h: number, seg = 20): THREE.BufferGeometry {
  const key = `cy:${rt}:${rb}:${h}:${seg}`;
  let g = geoCache.get(key);
  if (!g) {
    g = new THREE.CylinderGeometry(rt, rb, h, seg);
    geoCache.set(key, g);
  }
  return g;
}

function sphere(r: number, seg = 20): THREE.BufferGeometry {
  const key = `sp:${r}:${seg}`;
  let g = geoCache.get(key);
  if (!g) {
    g = new THREE.SphereGeometry(r, seg, Math.round(seg * 0.7));
    geoCache.set(key, g);
  }
  return g;
}

function mesh(g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.castShadow = true;
  o.receiveShadow = true;
  return o;
}

/** A wooden wheel: tire ring + light hub, axis along z. */
function wheel(r: number, w: number, x: number, z: number): THREE.Group {
  const M = materials();
  const g = new THREE.Group();
  const tire = mesh(cyl(r, r, w, 22), M.tire);
  tire.rotation.x = Math.PI / 2;
  const hub = mesh(cyl(r * 0.55, r * 0.55, w * 1.08, 16), M.woodLight);
  hub.rotation.x = Math.PI / 2;
  g.add(tire, hub);
  g.position.set(x, r, z);
  return g;
}

function wheels(r: number, w: number, xs: number[], halfTrack: number): THREE.Group {
  const g = new THREE.Group();
  for (const x of xs) for (const z of [-halfTrack, halfTrack]) g.add(wheel(r, w, x, z));
  g.userData.wheels = true;
  return g;
}

/** Side windows: one dark box slightly wider than the body so it shows on both sides. */
function windowBand(len: number, h: number, depth: number, x: number, y: number): THREE.Mesh {
  return mesh(rbox(len, h, depth, 0.012), materials().glass, x, y, 0);
}

function lights(x: number, y: number, halfW: number, front = true): THREE.Group {
  const M = materials();
  const g = new THREE.Group();
  for (const z of [-halfW, halfW]) {
    const l = mesh(cyl(0.022, 0.022, 0.012, 12), front ? M.lamp : M.towerPaint);
    l.rotation.z = Math.PI / 2;
    l.position.set(x, y, z);
    g.add(l);
  }
  return g;
}

let taxiSignTex: THREE.Texture | null = null;
function taxiSign(): THREE.Material {
  if (!taxiSignTex) {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 48;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#f6c94a';
    ctx.fillRect(0, 0, 128, 48);
    ctx.fillStyle = '#2b1d14';
    ctx.font = `900 34px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('TAXI', 64, 26);
    taxiSignTex = canvasTexture(c, 1);
    taxiSignTex.wrapS = taxiSignTex.wrapT = THREE.ClampToEdgeWrapping;
  }
  return new THREE.MeshStandardMaterial({ map: taxiSignTex, roughness: 0.45, emissive: 0x2a1c00, emissiveIntensity: 0.15 });
}

let checkerTex: THREE.Texture | null = null;
function checker(): THREE.Material {
  if (!checkerTex) {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 16;
    const ctx = c.getContext('2d')!;
    for (let i = 0; i < 16; i++)
      for (let j = 0; j < 2; j++) {
        ctx.fillStyle = (i + j) % 2 ? '#2b1d14' : '#f4ead6';
        ctx.fillRect(i * 8, j * 8, 8, 8);
      }
    checkerTex = canvasTexture(c, 1);
    checkerTex.wrapS = checkerTex.wrapT = THREE.ClampToEdgeWrapping;
    checkerTex.magFilter = THREE.NearestFilter;
  }
  return new THREE.MeshStandardMaterial({ map: checkerTex, roughness: 0.5 });
}

function taxi(paint: THREE.Material): THREE.Group {
  const M = materials();
  const g = new THREE.Group();
  g.add(mesh(rbox(0.58, 0.13, 0.28, 0.05), paint, 0, 0.115, 0));
  g.add(mesh(rbox(0.3, 0.12, 0.25, 0.045), paint, -0.03, 0.225, 0));
  g.add(windowBand(0.25, 0.075, 0.256, -0.03, 0.235));
  // windshield + rear window
  const ws = mesh(rbox(0.012, 0.075, 0.2, 0.004), M.glass, 0.115, 0.235, 0);
  ws.rotation.z = -0.5;
  g.add(ws);
  const rw = mesh(rbox(0.012, 0.075, 0.2, 0.004), M.glass, -0.175, 0.235, 0);
  rw.rotation.z = 0.5;
  g.add(rw);
  // checker stripe on both sides
  for (const z of [-0.141, 0.141]) {
    const s = mesh(new THREE.PlaneGeometry(0.46, 0.035), checker(), 0, 0.12, z);
    if (z < 0) s.rotation.y = Math.PI;
    s.castShadow = false;
    g.add(s);
  }
  // roof sign
  const sign = mesh(rbox(0.13, 0.055, 0.07, 0.015), taxiSign(), -0.03, 0.312, 0);
  sign.rotation.y = Math.PI / 2;
  g.add(sign);
  g.add(mesh(rbox(0.04, 0.03, 0.24, 0.01), M.metal, 0.29, 0.07, 0));
  g.add(mesh(rbox(0.04, 0.03, 0.24, 0.01), M.metal, -0.29, 0.07, 0));
  g.add(lights(0.29, 0.13, 0.09));
  g.add(lights(-0.29, 0.13, 0.09, false));
  g.add(wheels(0.07, 0.05, [0.18, -0.18], 0.125));
  return g;
}

function foodtruck(paint: THREE.Material): THREE.Group {
  const M = materials();
  const g = new THREE.Group();
  // box body + cab
  g.add(mesh(rbox(0.42, 0.3, 0.3, 0.04), paint, -0.07, 0.22, 0));
  g.add(mesh(rbox(0.17, 0.2, 0.28, 0.045), paint, 0.21, 0.17, 0));
  g.add(mesh(rbox(0.02, 0.08, 0.22, 0.008), M.glass, 0.296, 0.22, 0));
  g.add(windowBand(0.1, 0.07, 0.285, 0.21, 0.22));
  // white roof trim
  g.add(mesh(rbox(0.44, 0.03, 0.31, 0.012), M.cream, -0.07, 0.38, 0));
  // serving hatch (dark opening with counter) and striped awning on the +z side
  g.add(mesh(rbox(0.24, 0.11, 0.02, 0.008), M.glass, -0.08, 0.25, 0.146));
  g.add(mesh(rbox(0.26, 0.02, 0.05, 0.008), M.woodLight, -0.08, 0.19, 0.16));
  for (let i = 0; i < 4; i++) {
    const a = mesh(rbox(0.07, 0.012, 0.09, 0.004), i % 2 ? M.cream : M.towerPaint, -0.185 + i * 0.07, 0.33, 0.185);
    a.rotation.x = 0.45;
    g.add(a);
  }
  // ice cream cone on the roof: a clear "food" sign
  const cone = mesh(cyl(0.045, 0.008, 0.1, 16), M.woodMid, -0.07, 0.44, 0);
  cone.rotation.x = Math.PI;
  cone.position.y = 0.445;
  g.add(cone);
  g.add(mesh(sphere(0.05, 18), M.cream, -0.07, 0.51, 0));
  g.add(mesh(sphere(0.02, 10), M.towerPaint, -0.07, 0.56, 0));
  g.add(lights(0.297, 0.12, 0.09));
  g.add(wheels(0.07, 0.05, [0.19, -0.17], 0.13));
  return g;
}

function scooter(paint: THREE.Material): THREE.Group {
  const M = materials();
  const g = new THREE.Group();
  // floor board, rear body with seat, front shield, steering column with handlebar
  g.add(mesh(rbox(0.28, 0.035, 0.11, 0.015), paint, 0.0, 0.085, 0));
  g.add(mesh(rbox(0.2, 0.12, 0.15, 0.055), paint, -0.12, 0.15, 0));
  g.add(mesh(rbox(0.17, 0.04, 0.12, 0.018), M.woodDark, -0.11, 0.228, 0));
  const shield = mesh(rbox(0.05, 0.2, 0.13, 0.025), paint, 0.12, 0.17, 0);
  shield.rotation.z = -0.25;
  g.add(shield);
  const col = mesh(cyl(0.014, 0.014, 0.18, 10), M.metal, 0.155, 0.29, 0);
  col.rotation.z = -0.25;
  g.add(col);
  const bar = mesh(cyl(0.012, 0.012, 0.2, 10), M.metal, 0.175, 0.37, 0);
  bar.rotation.x = Math.PI / 2;
  g.add(bar);
  for (const z of [-0.1, 0.1]) g.add(mesh(cyl(0.018, 0.018, 0.04, 10), M.tire, 0.175, 0.37, z).rotateX(Math.PI / 2));
  g.add(mesh(sphere(0.03, 14), M.lamp, 0.19, 0.33, 0));
  // mudguard over the front wheel
  const guard = mesh(new THREE.TorusGeometry(0.075, 0.018, 8, 18, Math.PI), paint, 0.17, 0.07, 0);
  g.add(guard);
  const w1 = wheel(0.06, 0.045, 0.17, 0);
  const w2 = wheel(0.06, 0.045, -0.15, 0);
  const ws = new THREE.Group();
  ws.add(w1, w2);
  ws.userData.wheels = true;
  g.add(ws);
  // spare box on the back
  g.add(mesh(rbox(0.09, 0.07, 0.11, 0.02), M.cream, -0.22, 0.27, 0));
  g.scale.setScalar(1.25);
  return g;
}

function tram(paint: THREE.Material): THREE.Group {
  const M = materials();
  const g = new THREE.Group();
  g.add(mesh(rbox(0.64, 0.12, 0.22, 0.05), paint, 0, 0.13, 0));
  g.add(mesh(rbox(0.64, 0.1, 0.215, 0.04), M.cream, 0, 0.24, 0));
  // window band with pillars
  g.add(windowBand(0.6, 0.075, 0.222, 0, 0.245));
  for (const x of [-0.2, -0.07, 0.07, 0.2]) g.add(mesh(rbox(0.02, 0.08, 0.226, 0.005), M.cream, x, 0.245, 0));
  g.add(mesh(rbox(0.6, 0.035, 0.2, 0.015), paint, 0, 0.305, 0));
  // pantograph
  const base = mesh(rbox(0.1, 0.02, 0.08, 0.006), M.woodDark, 0, 0.33, 0);
  g.add(base);
  const arm1 = mesh(cyl(0.008, 0.008, 0.14, 8), M.metal, -0.03, 0.385, 0);
  arm1.rotation.z = 0.7;
  const arm2 = mesh(cyl(0.008, 0.008, 0.14, 8), M.metal, 0.03, 0.385, 0);
  arm2.rotation.z = -0.7;
  g.add(arm1, arm2);
  const shoe = mesh(cyl(0.008, 0.008, 0.16, 8), M.metal, 0, 0.44, 0);
  shoe.rotation.x = Math.PI / 2;
  g.add(shoe);
  // bogies with small wheels, lamps both ends
  for (const x of [-0.2, 0.2]) g.add(mesh(rbox(0.16, 0.05, 0.18, 0.015), M.woodDark, x, 0.06, 0));
  g.add(wheels(0.04, 0.03, [-0.25, -0.15, 0.15, 0.25], 0.09));
  g.add(lights(0.322, 0.15, 0.07));
  g.add(lights(-0.322, 0.15, 0.07, false));
  return g;
}

function crane(paint: THREE.Material): THREE.Group {
  const M = materials();
  const g = new THREE.Group();
  g.add(mesh(rbox(0.62, 0.07, 0.24, 0.02), M.woodDark, 0, 0.1, 0));
  // cab
  g.add(mesh(rbox(0.15, 0.17, 0.24, 0.04), paint, 0.22, 0.22, 0));
  g.add(windowBand(0.08, 0.07, 0.245, 0.23, 0.25));
  g.add(mesh(rbox(0.02, 0.07, 0.19, 0.006), M.glass, 0.296, 0.25, 0));
  // turntable + boom house
  g.add(mesh(cyl(0.1, 0.1, 0.04, 24), M.woodMid, -0.08, 0.155, 0));
  g.add(mesh(rbox(0.2, 0.1, 0.18, 0.03), paint, -0.1, 0.22, 0));
  // boom (angled lattice-like arm in warning stripes)
  const boom = new THREE.Group();
  boom.position.set(-0.08, 0.28, 0);
  boom.rotation.z = 0.55;
  const arm = mesh(rbox(0.5, 0.05, 0.06, 0.012), M.sign, 0.25, 0, 0);
  boom.add(arm);
  for (let i = 0; i < 4; i++) boom.add(mesh(rbox(0.04, 0.052, 0.062, 0.006), M.woodDark, 0.06 + i * 0.12, 0, 0));
  g.add(boom);
  const tip = new THREE.Vector3(0.48, 0, 0).applyEuler(boom.rotation).add(boom.position);
  const cable = mesh(cyl(0.004, 0.004, 0.16, 6), M.tire, tip.x, tip.y - 0.08, 0);
  g.add(cable);
  const hook = mesh(new THREE.TorusGeometry(0.022, 0.007, 8, 14, Math.PI * 1.4), M.metal, tip.x, tip.y - 0.18, 0);
  hook.rotation.z = Math.PI * 0.8;
  g.add(hook);
  g.add(mesh(rbox(0.035, 0.03, 0.035, 0.008), M.woodDark, tip.x, tip.y - 0.155, 0));
  // outriggers
  for (const x of [-0.26, 0.12]) g.add(mesh(rbox(0.04, 0.025, 0.34, 0.008), M.sign, x, 0.08, 0));
  g.add(lights(0.297, 0.16, 0.08));
  g.add(wheels(0.065, 0.05, [0.2, -0.1, -0.22], 0.12));
  return g;
}

function helicopter(paint: THREE.Material): THREE.Group {
  const M = materials();
  const g = new THREE.Group();
  // body: a squashed egg, glass nose
  const body = mesh(sphere(0.15, 28), paint, 0.03, 0.2, 0);
  body.scale.set(1.35, 0.95, 0.92);
  g.add(body);
  const nose = mesh(sphere(0.12, 24), M.glass, 0.1, 0.22, 0);
  nose.scale.set(1.0, 0.8, 0.86);
  g.add(nose);
  // tail boom, fin, tail rotor
  const boom = mesh(cyl(0.025, 0.045, 0.3, 14), paint, -0.25, 0.23, 0);
  boom.rotation.z = Math.PI / 2;
  g.add(boom);
  const fin = mesh(rbox(0.07, 0.11, 0.02, 0.01), paint, -0.39, 0.27, 0);
  fin.rotation.z = 0.35;
  g.add(fin);
  const tr = new THREE.Group();
  tr.position.set(-0.39, 0.28, 0.022);
  tr.add(mesh(rbox(0.012, 0.12, 0.01, 0.004), M.woodLight));
  tr.add(mesh(rbox(0.12, 0.012, 0.01, 0.004), M.woodLight));
  tr.userData.spin = 'z';
  g.add(tr);
  // mast and main rotor
  g.add(mesh(cyl(0.018, 0.022, 0.07, 12), M.woodDark, 0.02, 0.36, 0));
  const rotor = new THREE.Group();
  rotor.position.set(0.02, 0.4, 0);
  rotor.add(mesh(cyl(0.03, 0.03, 0.02, 14), M.woodMid));
  for (const a of [0, Math.PI / 2]) {
    const blade = mesh(rbox(0.68, 0.01, 0.045, 0.005), M.woodLight);
    blade.rotation.y = a + 0.3;
    rotor.add(blade);
  }
  rotor.userData.spin = 'y';
  g.add(rotor);
  // skids
  for (const z of [-0.1, 0.1]) {
    const skid = mesh(cyl(0.012, 0.012, 0.36, 10), M.woodDark, 0.03, 0.03, z);
    skid.rotation.z = Math.PI / 2;
    g.add(skid);
    for (const x of [-0.06, 0.12]) {
      const st = mesh(cyl(0.009, 0.009, 0.11, 8), M.woodDark, x, 0.08, z * 0.8);
      st.rotation.x = z > 0 ? 0.35 : -0.35;
      g.add(st);
    }
  }
  return g;
}

function bus(paint: THREE.Material): THREE.Group {
  const M = materials();
  const g = new THREE.Group();
  // double-decker: two decks with window bands, cream stripe between
  g.add(mesh(rbox(0.66, 0.36, 0.24, 0.05), paint, 0, 0.245, 0));
  g.add(windowBand(0.6, 0.07, 0.246, -0.01, 0.2));
  g.add(windowBand(0.6, 0.07, 0.246, -0.01, 0.335));
  g.add(mesh(rbox(0.665, 0.025, 0.245, 0.01), M.cream, 0, 0.265, 0));
  for (const x of [-0.17, 0.0, 0.17]) {
    g.add(mesh(rbox(0.018, 0.075, 0.25, 0.004), paint, x, 0.2, 0));
    g.add(mesh(rbox(0.018, 0.075, 0.25, 0.004), paint, x, 0.335, 0));
  }
  // front: windshield, destination sign
  g.add(mesh(rbox(0.02, 0.08, 0.2, 0.008), M.glass, 0.326, 0.19, 0));
  g.add(mesh(rbox(0.02, 0.04, 0.16, 0.008), M.sign, 0.327, 0.3, 0));
  g.add(mesh(rbox(0.02, 0.06, 0.2, 0.008), M.glass, 0.326, 0.36, 0));
  g.add(lights(0.33, 0.1, 0.09));
  g.add(lights(-0.33, 0.1, 0.09, false));
  g.add(wheels(0.07, 0.05, [0.2, -0.2], 0.115));
  return g;
}

function van(paint: THREE.Material): THREE.Group {
  const M = materials();
  const g = new THREE.Group();
  g.add(mesh(rbox(0.4, 0.26, 0.27, 0.045), paint, -0.06, 0.19, 0));
  g.add(mesh(rbox(0.16, 0.13, 0.26, 0.045), paint, 0.2, 0.135, 0));
  // sloped windshield
  const ws = mesh(rbox(0.02, 0.12, 0.22, 0.006), M.glass, 0.13, 0.25, 0);
  ws.rotation.z = -0.55;
  g.add(ws);
  g.add(windowBand(0.08, 0.07, 0.275, 0.08, 0.25));
  // sliding door groove and handle
  for (const z of [-0.136, 0.136]) {
    g.add(mesh(rbox(0.006, 0.2, 0.004, 0.002), M.woodDark, -0.02, 0.19, z));
    g.add(mesh(rbox(0.04, 0.012, 0.006, 0.003), M.metal, -0.05, 0.2, z * 1.02));
  }
  // roof rack
  for (const z of [-0.1, 0.1]) g.add(mesh(rbox(0.34, 0.015, 0.015, 0.005), M.metal, -0.06, 0.335, z));
  for (const x of [-0.18, -0.06, 0.06]) g.add(mesh(rbox(0.015, 0.012, 0.21, 0.004), M.metal, x, 0.335, 0));
  // little parcel on the rack
  g.add(mesh(rbox(0.1, 0.06, 0.08, 0.01), M.woodMid, -0.1, 0.375, 0));
  g.add(mesh(rbox(0.04, 0.03, 0.25, 0.01), M.metal, 0.282, 0.08, 0));
  g.add(lights(0.282, 0.14, 0.09));
  g.add(lights(-0.262, 0.15, 0.1, false));
  g.add(wheels(0.07, 0.05, [0.18, -0.17], 0.13));
  return g;
}

// ---------- unlockable pieces ----------

function sailboat(paint: THREE.Material): THREE.Group {
  const M = materials();
  const g = new THREE.Group();
  // hull: a long rounded box with a pointed bow, on a little wooden stand (it drives on land too)
  g.add(mesh(rbox(0.46, 0.09, 0.2, 0.04), paint, -0.02, 0.1, 0));
  const bow = mesh(cyl(0.0, 0.1, 0.16, 4), paint, 0.25, 0.1, 0);
  bow.rotation.z = -Math.PI / 2;
  bow.rotation.x = Math.PI / 4;
  bow.scale.set(1, 1, 0.9);
  g.add(bow);
  g.add(mesh(rbox(0.38, 0.02, 0.17, 0.008), M.woodLight, -0.03, 0.15, 0));
  g.add(mesh(rbox(0.1, 0.06, 0.12, 0.02), M.cream, -0.12, 0.18, 0));
  // mast, boom and two sails
  g.add(mesh(cyl(0.012, 0.014, 0.42, 10), M.woodDark, 0.04, 0.36, 0));
  const boom = mesh(cyl(0.009, 0.009, 0.24, 8), M.woodDark, -0.07, 0.19, 0);
  boom.rotation.z = Math.PI / 2;
  g.add(boom);
  const main = mesh(rbox(0.2, 0.3, 0.008, 0.004), M.cream, -0.06, 0.34, 0);
  main.scale.set(1, 1, 1);
  g.add(main);
  const jib = mesh(rbox(0.13, 0.22, 0.008, 0.004), paint, 0.12, 0.3, 0);
  jib.rotation.z = -0.25;
  g.add(jib);
  g.add(mesh(rbox(0.06, 0.03, 0.008, 0.004), M.towerPaint, 0.06, 0.58, 0));
  // stand
  for (const x of [-0.14, 0.12]) g.add(mesh(rbox(0.03, 0.06, 0.16, 0.01), M.woodMid, x, 0.03, 0));
  return g;
}

function snowmobile(paint: THREE.Material): THREE.Group {
  const M = materials();
  const g = new THREE.Group();
  // body and nose cowl
  g.add(mesh(rbox(0.36, 0.1, 0.22, 0.04), paint, -0.02, 0.12, 0));
  const nose = mesh(rbox(0.16, 0.08, 0.2, 0.035), paint, 0.17, 0.1, 0);
  nose.rotation.z = -0.25;
  g.add(nose);
  // windshield, seat, handlebar
  const ws = mesh(rbox(0.015, 0.09, 0.16, 0.006), M.glass, 0.1, 0.21, 0);
  ws.rotation.z = -0.5;
  g.add(ws);
  g.add(mesh(rbox(0.2, 0.05, 0.14, 0.02), M.tire, -0.08, 0.19, 0));
  g.add(mesh(rbox(0.02, 0.02, 0.2, 0.006), M.metal, 0.06, 0.22, 0));
  // track at the back
  g.add(mesh(rbox(0.26, 0.07, 0.16, 0.03), M.tire, -0.07, 0.045, 0));
  // two skis in front
  for (const z of [-0.09, 0.09]) {
    g.add(mesh(rbox(0.26, 0.015, 0.035, 0.007), M.metal, 0.15, 0.012, z));
    const tip = mesh(rbox(0.05, 0.015, 0.035, 0.007), M.metal, 0.29, 0.03, z);
    tip.rotation.z = 0.6;
    g.add(tip);
    g.add(mesh(rbox(0.02, 0.08, 0.02, 0.006), M.woodDark, 0.15, 0.05, z));
  }
  g.add(lights(0.24, 0.11, 0.06));
  return g;
}

function robot(paint: THREE.Material): THREE.Group {
  const M = materials();
  const g = new THREE.Group();
  // a little delivery robot: box body on six wheels, a lid, a flag on a pole
  g.add(mesh(rbox(0.36, 0.18, 0.24, 0.05), paint, 0, 0.17, 0));
  g.add(mesh(rbox(0.3, 0.03, 0.2, 0.015), M.cream, -0.01, 0.275, 0));
  // face with two eyes
  g.add(mesh(rbox(0.02, 0.08, 0.17, 0.01), M.glass, 0.18, 0.19, 0));
  for (const z of [-0.04, 0.04]) {
    const eye = mesh(sphere(0.016, 10), M.lamp, 0.192, 0.2, z);
    g.add(eye);
  }
  g.add(wheels(0.05, 0.04, [0.12, 0, -0.12], 0.13));
  // flag pole at the back
  g.add(mesh(cyl(0.006, 0.006, 0.34, 8), M.metal, -0.15, 0.43, 0.08));
  const flag = mesh(rbox(0.08, 0.05, 0.006, 0.003), M.towerPaint, -0.11, 0.58, 0.08);
  flag.userData.spin = undefined;
  g.add(flag);
  return g;
}

function limo(paint: THREE.Material): THREE.Group {
  const M = materials();
  const g = new THREE.Group();
  // a long stretch car with a gold trim line
  g.add(mesh(rbox(0.72, 0.11, 0.26, 0.045), paint, 0, 0.11, 0));
  g.add(mesh(rbox(0.46, 0.1, 0.24, 0.04), paint, -0.04, 0.21, 0));
  g.add(windowBand(0.42, 0.06, 0.245, -0.04, 0.215));
  for (const x of [-0.18, 0.04]) g.add(mesh(rbox(0.015, 0.065, 0.25, 0.004), paint, x, 0.215, 0));
  g.add(mesh(rbox(0.725, 0.015, 0.265, 0.006), M.sign, 0, 0.14, 0));
  const ws = mesh(rbox(0.02, 0.09, 0.2, 0.006), M.glass, 0.2, 0.2, 0);
  ws.rotation.z = -0.6;
  g.add(ws);
  // hood ornament
  g.add(mesh(sphere(0.018, 10), M.sign, 0.34, 0.18, 0));
  g.add(lights(0.36, 0.11, 0.09));
  g.add(lights(-0.36, 0.12, 0.09, false));
  g.add(wheels(0.06, 0.045, [0.24, -0.24], 0.12));
  return g;
}

const BUILDERS: Record<PieceId, (paint: THREE.Material) => THREE.Group> = { taxi, foodtruck, scooter, tram, crane, helicopter, bus, van, sailboat, snowmobile, robot, limo };

/** A vehicle painted in `color`, wrapped so the outer group can be moved and turned freely. */
export function makePiece(piece: PieceId, color: string): THREE.Group {
  const inner = BUILDERS[piece](materials().paint(color));
  inner.scale.multiplyScalar(0.9);
  mergeGroup(inner);
  const outer = new THREE.Group();
  outer.add(inner);
  outer.userData.piece = piece;
  outer.userData.spinners = [] as THREE.Object3D[];
  inner.traverse((o) => {
    if (o.userData.spin) (outer.userData.spinners as THREE.Object3D[]).push(o);
  });
  return outer;
}

// ---------- buildings ----------

let shopGeo: THREE.BufferGeometry | null = null;
function roofGeo(): THREE.BufferGeometry {
  if (!shopGeo) {
    const s = new THREE.Shape();
    s.moveTo(-0.085, 0);
    s.lineTo(0.085, 0);
    s.lineTo(0, 0.07);
    s.closePath();
    shopGeo = new THREE.ExtrudeGeometry(s, { depth: 0.15, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2 });
    shopGeo.translate(0, 0, -0.075);
  }
  return shopGeo;
}

/** A small wooden shop with a gabled roof and an awning (about 0.16 wide). */
export function makeShop(): THREE.Group {
  const M = materials();
  const g = new THREE.Group();
  g.add(mesh(rbox(0.15, 0.12, 0.14, 0.015), M.woodLight, 0, 0.06, 0));
  const roof = mesh(roofGeo(), M.roof, 0, 0.12, 0);
  g.add(roof);
  g.add(mesh(rbox(0.05, 0.07, 0.01, 0.004), M.woodDark, 0, 0.035, 0.071));
  g.add(mesh(rbox(0.13, 0.012, 0.035, 0.004), M.towerPaint, 0, 0.09, 0.082));
  mergeGroup(g);
  return g;
}

/** The tower: a tall wooden block with window rows and a stepped crown. */
export function makeTower(): THREE.Group {
  const M = materials();
  const g = new THREE.Group();
  g.add(mesh(rbox(0.26, 0.46, 0.22, 0.03), M.towerPaint, 0, 0.23, 0));
  g.add(mesh(rbox(0.2, 0.08, 0.17, 0.025), M.woodLight, 0, 0.5, 0));
  g.add(mesh(rbox(0.12, 0.05, 0.1, 0.02), M.towerPaint, 0, 0.565, 0));
  g.add(mesh(cyl(0.008, 0.008, 0.1, 8), M.woodDark, 0, 0.64, 0));
  for (let row = 0; row < 4; row++)
    for (const x of [-0.07, 0, 0.07]) g.add(mesh(rbox(0.04, 0.05, 0.012, 0.006), M.glass, x, 0.1 + row * 0.095, 0.108));
  for (let row = 0; row < 4; row++)
    for (const z of [-0.05, 0.05]) g.add(mesh(rbox(0.012, 0.05, 0.04, 0.006), M.glass, 0.128, 0.1 + row * 0.095, z));
  g.add(mesh(rbox(0.08, 0.07, 0.014, 0.006), M.woodDark, 0, 0.035, 0.11));
  mergeGroup(g);
  return g;
}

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

/** Dice looks: face colours (centre, edge), grain colour, pip colours (dark, mid, rim), shine. */
const DICE_STYLE: Record<DiceLook, { face: [string, string]; grain: string; pip: [string, string, string]; rough: number; metal?: number }> = {
  ivory: { face: ['#f2dcb4', '#dfc092'], grain: '#8a5a2e', pip: ['#120a05', '#3a2414', '#8a6040'], rough: 0.55 },
  ruby: { face: ['#d8443a', '#a62a24'], grain: '#5a0f0c', pip: ['#ffffff', '#f4ead6', '#e2c9b0'], rough: 0.35 },
  ocean: { face: ['#4d9bd6', '#2c6aa6'], grain: '#0f2f55', pip: ['#ffffff', '#eaf4fb', '#bcd7ee'], rough: 0.35 },
  gold: { face: ['#f6d77a', '#c99a2e'], grain: '#7a5410', pip: ['#2a1a05', '#4a3010', '#8a6420'], rough: 0.3, metal: 0.45 },
  neon: { face: ['#3a3f58', '#20233a'], grain: '#7cf3c8', pip: ['#7cf3c8', '#59e0b0', '#2aa07a'], rough: 0.4 },
};

/** One texture with the six faces (3 x 2 cells of 256 px), so a die is one draw call. */
export function dieMaterial(look: DiceLook = 'ivory'): THREE.Material {
  const st = DICE_STYLE[look] ?? DICE_STYLE.ivory;
  const cached = diceMats.get(look);
  if (cached) return cached;
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  DIE_FACES.forEach((v, f) => {
    ctx.save();
    ctx.translate((f % 3) * 256, Math.floor(f / 3) * 256);
    const grad = ctx.createRadialGradient(128, 128, 20, 128, 128, 190);
    grad.addColorStop(0, st.face[0]);
    grad.addColorStop(1, st.face[1]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
    ctx.globalAlpha = 0.12;
    ctx.strokeStyle = st.grain;
    for (let i = 0; i < 14; i++) {
      ctx.lineWidth = 1 + (i % 3);
      ctx.beginPath();
      ctx.moveTo(0, 10 + i * 18);
      ctx.bezierCurveTo(80, 0 + i * 18, 170, 24 + i * 18, 256, 8 + i * 18);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    for (const [px, py] of PIP_LAYOUT[v]) {
      const x = 128 + px * 62;
      const y = 128 + py * 62;
      const g2 = ctx.createRadialGradient(x - 5, y - 5, 2, x, y, 24);
      g2.addColorStop(0, st.pip[0]);
      g2.addColorStop(0.8, st.pip[1]);
      g2.addColorStop(1, st.pip[2]);
      ctx.fillStyle = g2;
      ctx.beginPath();
      ctx.arc(x, y, v === 1 ? 30 : 23, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  });
  const tex = canvasTexture(c, 1);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 8;
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: st.rough, metalness: st.metal ?? 0 });
  diceMats.set(look, mat);
  return mat;
}

export const DIE_SIZE = 0.34;

let dieGeo: THREE.BufferGeometry | null = null;
export function makeDie(): THREE.Mesh {
  if (!dieGeo) {
    dieGeo = new RoundedBoxGeometry(DIE_SIZE, DIE_SIZE, DIE_SIZE, 4, 0.055);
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
  // 512 px across a card about 1.1 units wide: as dense as the board print around it
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 744;
  const ctx = c.getContext('2d')!;
  ctx.scale(2, 2);
  const base = deck === 'news' ? '#3d6fb6' : '#2e8a4a';
  ctx.fillStyle = '#f6eedb';
  ctx.fillRect(0, 0, 256, 372);
  ctx.fillStyle = base;
  ctx.fillRect(14, 14, 228, 344);
  ctx.strokeStyle = '#f6eedb';
  ctx.lineWidth = 4;
  ctx.strokeRect(26, 26, 204, 320);
  ctx.fillStyle = '#f6eedb';
  ctx.font = `900 150px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', 128, 160);
  let size = 30;
  ctx.font = `900 ${size}px ${FONT}`;
  while (ctx.measureText(title.toUpperCase()).width > 190 && size > 14) {
    size -= 2;
    ctx.font = `900 ${size}px ${FONT}`;
  }
  ctx.fillText(title.toUpperCase(), 128, 292);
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
  const top = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 });
  const box = new THREE.Mesh(topAndSides(new RoundedBoxGeometry(w, 0.12, h, 2, 0.02)), [side, top]);
  box.position.y = 0.06;
  box.castShadow = true;
  box.receiveShadow = true;
  g.add(box);
  // two slightly offset cards on top so it reads as a stack
  for (let i = 0; i < 2; i++) {
    const card = new THREE.Mesh(topAndSides(new RoundedBoxGeometry(w, 0.012, h, 2, 0.005)), [side, top]);
    card.position.set(0.01 * (i ? -1 : 1), 0.126 + i * 0.012, 0.008 * (i ? 1 : -1));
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

/** A painted wooden tile showing who owns a field (lies at the field's outer edge). */
export function makeOwnerTile(color: string): THREE.Mesh {
  const m = new THREE.Mesh(rbox(0.84, 0.035, 0.085, 0.015), materials().paint(color));
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
