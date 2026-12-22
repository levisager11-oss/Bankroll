// The finish of the picture, as if the table were photographed: soft shade where things meet
// (ambient occlusion), lights that glow, a lens that blurs what is much nearer or farther than what
// the camera looks at, and the room's own grading. Weak devices skip all this and draw straight to
// the screen with the same tone curve.
import * as THREE from 'three';

const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const DEPTH = 'uniform highp sampler2D depth; uniform vec2 nf; float zAt(vec2 uv) { float d = texture2D(depth, uv).r; return nf.x * nf.y / (nf.y - d * (nf.y - nf.x)); }';
type Values = Record<string, unknown>;

export interface Finish {
  /** Distance of what the lens is set to. */
  focus: number;
  /** How strongly the lens blurs, 0 to 1. */
  blur: number;
  bloom: number;
  time: number;
  /** Tint of the dark and of the bright parts. */
  shade: [number, number, number];
  light: [number, number, number];
  /** Darker corners, 0 to 1. */
  corners: number;
}

export class Post {
  readonly target: THREE.WebGLRenderTarget;
  private ao: THREE.WebGLRenderTarget;
  private ao2: THREE.WebGLRenderTarget;
  private down: THREE.WebGLRenderTarget[] = [];
  private up: THREE.WebGLRenderTarget[] = [];
  private scene = new THREE.Scene();
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad: THREE.Mesh;
  private aoMat: THREE.ShaderMaterial;
  private aoBlur: THREE.ShaderMaterial;
  private downMat: THREE.ShaderMaterial;
  private upMat: THREE.ShaderMaterial;
  private last: THREE.ShaderMaterial;
  private size = new THREE.Vector2();

  /** `full`: with ambient occlusion and the lens; otherwise only the glow and the grading. */
  constructor(private renderer: THREE.WebGLRenderer, readonly full: boolean, samples = 4) {
    const make = (type: THREE.TextureDataType = THREE.HalfFloatType, msaa = 0) =>
      new THREE.WebGLRenderTarget(4, 4, { type, samples: msaa, depthBuffer: msaa > 0, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    this.target = make(THREE.HalfFloatType, samples);
    this.target.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.ao = make(THREE.UnsignedByteType);
    this.ao2 = make(THREE.UnsignedByteType);
    for (let i = 0; i < 5; i++) {
      this.down.push(make());
      if (i < 4) this.up.push(make());
    }
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    this.quad = new THREE.Mesh(tri);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    const pass = (fragmentShader: string, names: string[], toneMapped = false) =>
      new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms: Object.fromEntries(names.map((n) => [n, { value: null }])), depthTest: false, depthWrite: false, toneMapped });
    // ambient occlusion: how much of the space round a point is filled
    this.aoMat = pass(
      `varying vec2 vUv; uniform vec2 lens, px, shift; uniform float radius; ${DEPTH}
      vec3 at(vec2 uv) { float z = zAt(uv); return vec3((uv * 2.0 - 1.0 + shift) * lens * z, -z); }
      float hash(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
      void main() {
        float z = zAt(vUv);
        if (z > nf.y * 0.4) { gl_FragColor = vec4(1.0); return; }
        vec3 p = at(vUv), px1 = at(vUv + vec2(px.x, 0.0)) - p, px2 = p - at(vUv - vec2(px.x, 0.0)), py1 = at(vUv + vec2(0.0, px.y)) - p, py2 = p - at(vUv - vec2(0.0, px.y));
        vec3 n = normalize(cross(abs(px1.z) < abs(px2.z) ? px1 : px2, abs(py1.z) < abs(py2.z) ? py1 : py2));
        float screen = clamp(radius / (z * lens.y) * 0.5, px.y * 2.5, 0.09), occ = 0.0, a = hash(gl_FragCoord.xy) * 6.283;
        float r = screen * 2.0 * z * lens.y;
        for (int i = 0; i < 9; i++) {
          float t = (float(i) + 0.6) / 9.0, b = a + float(i) * 2.4;
          vec2 o = vec2(cos(b) * lens.y / lens.x, sin(b)) * t * screen;
          vec3 v = at(vUv + o) - p;
          float d2 = dot(v, v), nd = dot(v, n) - 0.0006 * z;
          occ += max(0.0, nd / sqrt(d2 + 1e-6) - 0.08) * clamp(1.0 - d2 / (r * r * 2.2), 0.0, 1.0);
        }
        gl_FragColor = vec4(vec3(clamp(1.0 - occ / 9.0 * 2.4, 0.0, 1.0)), 1.0);
      }`,
      ['depth', 'nf', 'lens', 'px', 'shift', 'radius'],
    );
    this.aoBlur = pass(
      `varying vec2 vUv; uniform sampler2D map; uniform vec2 px; ${DEPTH}
      void main() {
        float z = zAt(vUv), s = 0.0, w = 0.0;
        for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) {
          vec2 uv = vUv + (vec2(float(x), float(y)) + 0.5) * px;
          float k = 1.0 / (0.004 + abs(zAt(uv) - z) / z);
          s += texture2D(map, uv).r * k; w += k;
        }
        gl_FragColor = vec4(vec3(s / w), 1.0);
      }`,
      ['map', 'depth', 'nf', 'px'],
    );
    this.downMat = pass(
      `uniform sampler2D map; uniform vec2 px; uniform float first; varying vec2 vUv;
      vec3 tap(vec2 o) { vec3 c = min(texture2D(map, vUv + o * px).rgb, vec3(24.0)); return first > 0.5 ? c / (1.0 + max(c.r, max(c.g, c.b))) : c; }
      void main() {
        vec3 c = (tap(vec2(0.0)) * 4.0 + tap(vec2(-1.0, -1.0)) + tap(vec2(1.0, -1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0, 1.0))) / 8.0;
        if (first > 0.5) { c /= max(0.02, 1.0 - max(c.r, max(c.g, c.b))); c *= smoothstep(0.95, 2.4, max(c.r, max(c.g, c.b))); }
        gl_FragColor = vec4(c, 1.0);
      }`,
      ['map', 'px', 'first'],
    );
    this.upMat = pass(
      `uniform sampler2D map, same; uniform vec2 px; varying vec2 vUv;
      void main() {
        vec3 c = vec3(0.0);
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { float w = (x == 0 ? 2.0 : 1.0) * (y == 0 ? 2.0 : 1.0); c += texture2D(map, vUv + vec2(float(x), float(y)) * px).rgb * w; }
        gl_FragColor = vec4(texture2D(same, vUv).rgb + c / 16.0, 1.0);
      }`,
      ['map', 'same', 'px'],
    );
    this.last = pass(
      `uniform sampler2D map, glow, ao; uniform float bloom, blur, focus, aspect, time, corners; uniform vec3 shade, light; varying vec2 vUv; ${DEPTH}
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float lens(float z) { return smoothstep(0.34, 1.7, z < focus ? (focus - z) / focus * 1.1 : (z - focus) / focus * 0.72) * blur; }
      void main() {
        vec3 c = texture2D(map, vUv).rgb;
        ${
          full
            ? `float z = zAt(vUv), k = lens(z);
        float dim = texture2D(ao, vUv).r;
        dim = mix(dim, 1.0, clamp(dot(c, vec3(0.2)) - 0.7, 0.0, 0.8));
        c *= mix(vec3(0.2, 0.16, 0.17), vec3(1.0), dim);
        if (k > 0.02) {
          vec3 s = c; float w = 1.0, a = hash(gl_FragCoord.xy) * 6.283;
          for (int i = 0; i < 20; i++) {
            float t = sqrt((float(i) + 0.5) / 20.0), b = a + float(i) * 2.39996;
            vec2 o = vec2(cos(b) / aspect, sin(b)) * t * k * 0.0085, q = vUv + o;
            float zq = zAt(q), m = zq < z * 0.97 ? smoothstep(0.0, 1.0, lens(zq) / k + 0.1) : 1.0;
            s += texture2D(map, q).rgb * m; w += m;
          }
          c = s / w;
        }`
            : ''
        }
        c += texture2D(glow, vUv).rgb * bloom;
        float r = length((vUv - 0.5) * vec2(min(aspect, 1.5), 1.0));
        c *= 1.0 - corners * smoothstep(0.38, 1.0, r);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        float g = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
        gl_FragColor.rgb *= mix(shade, light, smoothstep(0.1, 0.8, g));
        gl_FragColor.rgb = mix(vec3(g), gl_FragColor.rgb, 1.06) + (hash(vUv * 1311.0 + fract(time)) - 0.5) * 0.01;
      }`,
      ['map', 'glow', 'ao', 'depth', 'nf', 'bloom', 'blur', 'focus', 'aspect', 'time', 'corners', 'shade', 'light'],
      true,
    );
  }

  private run(mat: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null, values: Values): void {
    for (const k in values) mat.uniforms[k].value = values[k];
    this.quad.material = mat;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.cam);
  }

  private fit(): void {
    const s = this.renderer.getDrawingBufferSize(this.size);
    if (this.target.width === s.x && this.target.height === s.y) return;
    this.target.setSize(s.x, s.y);
    let w = s.x;
    let h = s.y;
    for (const t of [this.ao, this.ao2]) t.setSize(Math.max(2, w >> 1), Math.max(2, h >> 1));
    for (let k = 0; k < 5; k++) {
      w = Math.max(2, w >> 1);
      h = Math.max(2, h >> 1);
      this.down[k].setSize(w, h);
      this.up[k]?.setSize(w, h);
    }
  }

  render(world: THREE.Scene, camera: THREE.PerspectiveCamera, o: Finish): void {
    this.fit();
    const R = this.renderer;
    R.setRenderTarget(this.target);
    R.render(world, camera);
    const auto = R.shadowMap.autoUpdate;
    R.shadowMap.autoUpdate = false;
    const nf = new THREE.Vector2(camera.near, camera.far);
    const depth = this.target.depthTexture;
    if (this.full) {
      // the lens may be shifted (the board sits in the free part of the screen)
      const P = camera.projectionMatrix.elements;
      const px = new THREE.Vector2(1 / this.ao.width, 1 / this.ao.height);
      this.run(this.aoMat, this.ao, { depth, nf, lens: new THREE.Vector2(1 / P[0], 1 / P[5]), shift: new THREE.Vector2(P[8], P[9]), px, radius: 0.34 + o.focus * 0.012 });
      this.run(this.aoBlur, this.ao2, { map: this.ao.texture, depth, nf, px });
    }
    let from = this.target;
    for (let k = 0; k < 5; k++) {
      this.run(this.downMat, this.down[k], { map: from.texture, px: new THREE.Vector2(1 / from.width, 1 / from.height), first: k ? 0 : 1 });
      from = this.down[k];
    }
    for (let k = 3; k >= 0; k--) {
      this.run(this.upMat, this.up[k], { map: from.texture, same: this.down[k].texture, px: new THREE.Vector2(1 / from.width, 1 / from.height) });
      from = this.up[k];
    }
    this.run(this.last, null, {
      map: this.target.texture, glow: from.texture, ao: this.ao2.texture, depth, nf, bloom: o.bloom, blur: o.blur, focus: o.focus,
      aspect: this.size.x / this.size.y, time: o.time % 10, corners: o.corners, shade: new THREE.Vector3(...o.shade), light: new THREE.Vector3(...o.light),
    });
    R.shadowMap.autoUpdate = auto;
  }

  dispose(): void {
    this.target.depthTexture?.dispose();
    for (const t of [this.target, this.ao, this.ao2, ...this.down, ...this.up]) t.dispose();
    for (const m of [this.aoMat, this.aoBlur, this.downMat, this.upMat, this.last]) m.dispose();
    this.quad.geometry.dispose();
  }
}
