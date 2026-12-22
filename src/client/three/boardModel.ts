// The board as a thing: a frame with polished corners round the print, and the print itself, whose
// gold lines shine like foil on fine linen paper.
import * as THREE from 'three';
import type { BoardId } from '../../engine/types';
import { FOIL } from './boardPrint';
import { Kit } from './kit';
import { of, stuff, world, type Stuff } from './stuff';

/** Height of the printed top over the table. */
export const BOARD_H = 0.22;
/** Width of the frame round the print. */
export const FRAME = 0.26;

const brass = of('metal', 0xe0ae4a, { r: 0.24 });
const FRAMES: Record<BoardId, { wood: Stuff; corner: Stuff; line?: Stuff }> = {
  compact: { wood: of('wood', 0x9a5a30, { r: 0.4 }), corner: brass },
  big: { wood: of('wood', 0x4a2418, { r: 0.28 }), corner: brass },
  seaside: { wood: of('wood', 0xf0e8d6, { r: 0.5 }), corner: of('metal', 0xd08a58, { r: 0.38 }) },
  ski: { wood: of('wood', 0x8a5228, { r: 0.45 }), corner: of('metal', 0xa9adb6, { r: 0.42 }) },
  tech: { wood: of('metal', 0x2c2e40, { r: 0.3 }), corner: of('metal', 0x6a6f8c, { r: 0.25 }), line: of('neon', 0x9a5cff, { g: 0.45 }) },
};

/** The frame and the body of a board of edge length S (without its printed top). */
export function makeFrame(board: BoardId, S: number): THREE.Mesh {
  const F = FRAMES[board];
  const k = new Kit();
  const h = S / 2;
  const top = BOARD_H + 0.035;
  k.box([S, BOARD_H - 0.01, S], [0, (BOARD_H - 0.01) / 2, 0], of('plain', 0x3a2a1c, { r: 0.9 }), { edge: 0 });
  for (let i = 0; i < 4; i++)
    k.in([0, 0, 0], [0, (i * Math.PI) / 2, 0], () => {
      const z = h + FRAME / 2;
      // a moulding: a step down to the print, a round shoulder, a foot
      const pts: [number, number][] = [[-FRAME / 2, 0], [-FRAME / 2, BOARD_H + 0.012], [-FRAME / 2 + 0.035, BOARD_H + 0.016], [-FRAME / 2 + 0.05, top], [0, top + 0.012], [0.07, top - 0.006], [0.112, top - 0.05], [0.12, 0.12], [0.13, 0.05], [0.13, 0]];
      const len = h + FRAME / 2;
      const end = (s: number) => pts.map(([u, y]) => [s * len, y, z + u] as [number, number, number]);
      k.loft([end(-1), end(1)], F.wood, { flat: false, flip: false, grain: 0.7, loc: (p) => [p.x, p.y + p.z, i * 0.37] });
      if (F.line) k.box([S + 0.06, 0.02, 0.022], [0, BOARD_H + 0.014, h + 0.03], F.line, { edge: 0 });
      else k.box([S + 0.04, 0.012, 0.02], [0, BOARD_H + 0.014, h + 0.022], F.corner, { edge: 0 });
    });
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const c = h + FRAME / 2;
      k.box([FRAME + 0.06, BOARD_H + 0.075, FRAME + 0.06], [sx * (c + 0.004), (BOARD_H + 0.075) / 2, sz * (c + 0.004)], F.corner, { edge: 0.045 });
      k.dome(0.05, [sx * c, BOARD_H + 0.07, sz * c], F.corner, { seg: 14, scale: [1, 0.55, 1] });
      // its two arms along the frame
      k.box([0.34, 0.03, FRAME * 0.62], [sx * (c - 0.26), top + 0.004, sz * (c + 0.0)], F.corner, { edge: 0.012 });
      k.box([FRAME * 0.62, 0.03, 0.34], [sx * (c + 0.0), top + 0.004, sz * (c - 0.26)], F.corner, { edge: 0.012 });
    }
  const m = new THREE.Mesh(k.build(), stuff());
  m.castShadow = m.receiveShadow = true;
  return m;
}

/** Printed linen paper; everything in the colour of the foil is metal. */
export function printMaterial(map: THREE.Texture): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.84 });
  stuff(); // makes the noise
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uNoise: world.uNoise, uMirror: world.uMirror, uFoil: { value: new THREE.Color(FOIL) } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPlace;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlace = position.xz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('void main() {', 'varying vec2 vPlace; uniform sampler2D uNoise; uniform float uMirror; uniform vec3 uFoil;\nvoid main() {\nfloat foil = 0.0;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        foil = smoothstep(0.16, 0.05, distance(diffuseColor.rgb, uFoil));
        #ifdef LEAN
          float tone = 0.5;
        #else
          float seen = clamp(1.5 - length(fwidth(vPlace)) * 70.0, 0.0, 1.0);
          vec2 thread = sin(vPlace * 280.0);
          float linen = thread.x * thread.y, tone = texture2D(uNoise, vPlace * 0.21).r;
          diffuseColor.rgb *= 1.0 + linen * 0.03 * seen;
        #endif
        diffuseColor.rgb *= 0.955 + 0.07 * tone;`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor - 0.1 * tone, 0.3, foil);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = foil;')
      .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )\nradiance *= mix(1.0, uMirror, metalnessFactor);\n#endif');
  };
  m.customProgramCacheKey = () => 'print';
  return m;
}
