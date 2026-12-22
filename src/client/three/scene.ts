// The 3D table: renderer, light, the printed board, pieces, buildings, dice and decks.
// Renders only when something changes or moves; pauses when hidden; survives a lost context.
// Built in small steps (BoardScene.create) so the menus can be used while it is being made.
import * as THREE from 'three';
import { getBoard } from '../../engine/boards';
import type { BoardId, ColorId, DeckId, GameView, PieceId } from '../../engine/types';
import { TEXTS } from '../../engine/texts/index';
import { PLAYER_COLORS } from '../core/colors';
import type { Lang } from '../core/profile';
import { t } from '../i18n/index';
import { CameraRig } from './cameraRig';
import { BOARD_H, makeFrame, printMaterial } from './boardModel';
import { deckSpots, drawCenter, drawRing, FONT, printFonts, printLayout, ringUV, type DeckSpot, type PrintLayout } from './boardPrint';
import { disposeBuildings, dropBuildings, makeBuildings } from './buildings';
import { Fx, type Spot } from './fx';
import { GameNight, MIN_PITCH } from './gameNight';
import { Kit, setCoarse } from './kit';
import { boardGeo, fieldAt, fieldPoint, travelYaw, worldRadius, type BoardGeo } from './layout';
import { canvasTexture, materials, PaintedTexture, releaseTexture, restoreTextures } from './materials';
import { DIE_SIZE, deckFaceTexture, dieMaterial, dieQuaternion, makeCard, makeDeck, makeDie, makeOwnerTile, ownerPlate } from './models';
import { makePiece } from './pieces';
import { Post } from './post';
import { goboTexture, ROOM_LOOKS, RoomView } from './rooms';
import { of, restoreStuff, setLean, setRich, stuff, world } from './stuff';
import { woodSteps } from './woodArt';
import { coinHeap, World, type WorldState } from './worlds';
import { marketNow, seasonOf, snowedIn } from '../../engine/rules';
import type { DiceLook, TableLook } from '../../host/protocol';

/** Tints of the table's wood for each table look. */
const TABLE_TINT: Record<TableLook, number> = { oak: 0xd8c2a8, walnut: 0x8a6650, cherry: 0xd48a6c, mint: 0x9fcfb4, midnight: 0x7d8bb8 };
import { detectGfx, frameGap, lowMemory, pace, qualityState, STEPS, type Gfx, type Tier } from './quality';
import { ease, Tweens } from './tween';

/** Seconds the little world keeps moving after the last thing that happened. */
const ALIVE = 25;

export type { Tier };

/** The printed top of the board: the ring of fields (dense) and the centre (coarse). */
interface Print {
  layout: PrintLayout;
  ring: PaintedTexture;
  center: PaintedTexture;
  ringMat: THREE.MeshStandardMaterial;
  centerMat: THREE.MeshStandardMaterial;
}

/** What the scene starts with (BoardScene.create). */
export interface StageInit {
  board: BoardId;
  lang: Lang;
  jackpot: boolean;
  saver: boolean;
}

interface PieceObj {
  id: string;
  group: THREE.Group;
  piece: PieceId;
  color: ColorId;
  /** Field shown (may lag behind the view during a hop). */
  field: number;
  busy: boolean;
}

export class BoardScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly rig = new CameraRig();
  readonly tweens = new Tweens();
  private raf = 0;
  /** Time of the last frame drawn (0 = nothing moved just before), and when the next may be drawn. */
  private lastDraw = 0;
  private due = 0;
  private lost = false;
  /** False until create() has built everything: nothing is drawn before. */
  private ready = false;
  private shown = false;
  /** Battery saver: 30 frames a second, the lowest quality (see qualityState). */
  private saver = false;
  private touch: MediaQueryList | null = null;
  /** The lamp's shadow is drawn again only when something on the table moved or changed. */
  private shadowsDirty = true;
  private shadowVersion = -1;
  private nightSize = '';
  private disposed = false;
  private tier: Tier;
  private gfx: Gfx;
  private sun!: THREE.SpotLight;
  private sky!: THREE.HemisphereLight;
  private fill!: THREE.DirectionalLight;
  private gobo: { kind: string; tex: THREE.Texture | null } = { kind: 'none', tex: null };
  private room!: RoomView;
  /** The finish of the picture, on devices that draw it easily. */
  private post: Post | null = null;
  private vignette!: THREE.Object3D;
  private fx = new Fx(BOARD_H);
  private blur = 0;
  /** The little town in the middle of the board, and how fast it is living right now (0 to 1). */
  private world: World | null = null;
  private pulse = 0;
  private aliveUntil = 0;
  private moving = false;
  private heap: { n: number; mesh: THREE.Mesh } | null = null;
  private boardGroup = new THREE.Group();
  private print: Print | null = null;
  private night!: GameNight;
  private stepIndex = 0;
  /** Lean shading (see setLean in stuff.ts). */
  private lean = false;
  /** No judging of frame times before this (shader compiles, texture uploads). */
  private settleUntil = 0;
  private busyFrames = 0;
  geo: BoardGeo = boardGeo(40);
  boardId: BoardId = 'big';
  private lang: Lang = 'en';
  private jackpot = false;
  private pieces = new Map<string, PieceObj>();
  private ownerTiles = new Map<number, THREE.Mesh>();
  private buildings = new Map<number, { n: number; color: string; group: THREE.Group }>();
  private stamps = new Map<number, THREE.Mesh>();
  private stampTex: THREE.Texture | null = null;
  private stampMat: THREE.MeshBasicMaterial | null = null;
  private stampGeo = new THREE.PlaneGeometry(0.8, 0.3);
  private highlight: THREE.Mesh;
  private dice: THREE.Mesh[] = [];
  private diceLook: DiceLook = 'ivory';
  private snow = new Map<number, THREE.Mesh>();
  private snowGeo: THREE.BufferGeometry | null = null;
  private decks = new Map<DeckId, { group: THREE.Group; spot: DeckSpot }>();
  private frameTimes: number[] = [];
  private spinUntil = 0;
  onFieldTap: (field: number | null) => void = () => {};
  /** The player whose piece the camera follows. */
  focusPlayer: string | null = null;
  reducedMotion = false;

  /**
   * Build the table in small steps with `pause()` in between (the menus stay usable while it is
   * made), upload the textures one by one and let the shaders compile without blocking. The
   * picture fades in with its first frame.
   */
  static async create(host: HTMLElement, init: StageInit, pause: () => Promise<void>): Promise<BoardScene> {
    const sc = new BoardScene(host);
    sc.saver = init.saver;
    sc.lang = init.lang;
    for (const step of woodSteps()) {
      await pause();
      step();
    }
    // the print needs its typefaces
    const fonts = await printFonts();
    await pause();
    sc.room = new RoomView(sc.renderer);
    sc.scene.add(sc.room.mesh);
    sc.setRoom(init.board);
    await pause();
    sc.night = new GameNight(sc.gfx.propTex, sc.renderer.capabilities.getMaxAnisotropy(), sc.lang);
    sc.scene.add(sc.night.group);
    await pause();
    sc.geo = boardGeo(getBoard(init.board).size);
    sc.boardId = init.board;
    sc.night.build(sc.geo.S, init.board);
    sc.nightSize = `${init.board}${sc.geo.S}`;
    await pause();
    sc.setBoard(init.board, init.lang, init.jackpot);
    sc.applyQuality();
    sc.focusOverview(null, true);
    sc.resize();
    for (const tex of sc.sceneTextures()) {
      await pause();
      sc.renderer.initTexture(tex);
    }
    await pause();
    try {
      // for the picture they are drawn into: straight to the screen the programs are others
      sc.renderer.setRenderTarget(sc.post?.target ?? null);
      await sc.renderer.compileAsync(sc.scene, sc.rig.camera);
    } catch {
      // compiled on the first frame instead
    }
    sc.renderer.setRenderTarget(null);
    // Browsers that cannot compile shaders in the background wait for each one on first use:
    // wait for them one at a time here instead of all at once in the first frame.
    for (const prog of sc.renderer.info.programs ?? []) {
      await pause();
      (prog as { getUniforms?: () => unknown }).getUniforms?.();
    }
    sc.ready = true;
    // typefaces that came too late: print again with them
    if (!fonts) void printFonts(60000).then((ok) => ok && (sc.redrawPrint(), sc.world?.relabel(), sc.invalidate()));
    sc.settleUntil = performance.now() + 4000;
    sc.invalidate();
    return sc;
  }

  /** Every texture the table uses (to upload them one at a time before the first frame). */
  private sceneTextures(): THREE.Texture[] {
    const out = new Set<THREE.Texture>();
    this.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      for (const x of Array.isArray(m) ? m : m ? [m] : []) {
        const map = (x as THREE.MeshStandardMaterial).map;
        if (map && !(map as THREE.Texture & { isRenderTargetTexture?: boolean }).isRenderTargetTexture) out.add(map);
      }
    });
    return [...out];
  }

  private constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: !lowMemory(), powerPreference: 'high-performance', alpha: false });
    this.gfx = detectGfx(this.renderer);
    this.tier = this.gfx.tier;
    setCoarse(this.tier === 'low' || !this.gfx.finish);
    this.renderer.setPixelRatio(this.gfx.prStart);
    this.settleUntil = performance.now() + 4000;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    try {
      this.touch = matchMedia('(pointer: coarse)');
    } catch {
      this.touch = null;
    }
    const canvas = this.renderer.domElement;
    canvas.className = 'stage-canvas';
    host.appendChild(canvas);
    this.setupWorld();
    this.highlight = this.makeHighlight();
    this.scene.add(this.fx.group);
    this.fx.wake = () => this.invalidate(false);
    this.fx.share = this.tier === 'low' ? 0.4 : 1;
    this.scene.add(this.boardGroup);
    this.rig.minPitch = MIN_PITCH;
    this.rig.onModeChange = () => this.invalidate(false);
    this.rig.attach(canvas, (x, y) => this.tap(x, y), () => this.invalidate(false));
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
      this.tweens.finishAll();
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.lost = false;
      // the big prints gave their pixels back after upload: draw them again
      restoreTextures();
      restoreStuff();
      this.redrawPrint();
      this.world?.relabel();
      this.room.retake();
      this.scene.environment = this.room.env;
      this.shadowsDirty = true;
      this.settleUntil = performance.now() + 4000;
      this.invalidate();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.tweens.finishAll();
        this.fx.clear();
      } else this.invalidate();
    });
    const ro = new ResizeObserver(() => this.resize());
    ro.observe(host);
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 200));
    this.resize();
  }

  get quality(): Tier {
    return this.tier;
  }

  /** Sizes and GPU memory of the board print and the props' textures (for checks). */
  printInfo(): Record<string, unknown> {
    const p = this.print;
    const mb = (b: number) => Math.round((b / 1048576) * 10) / 10;
    return {
      tier: this.tier,
      gpu: this.gfx.gpu,
      pixelRatio: this.renderer.getPixelRatio(),
      prFloor: this.gfx.prFloor,
      ring: p ? [p.ring.w, p.ring.h] : null,
      center: p ? [p.center.w, p.center.h] : null,
      ringPxPerUnit: p ? Math.round(p.layout.k) : null,
      centerPxPerUnit: p ? Math.round(p.layout.kc) : null,
      printMB: p ? mb(p.ring.bytes + p.center.bytes) : 0,
      propsMB: mb(this.night.textureBytes),
      shadowMap: this.sun.shadow.mapSize.x,
      steps: STEPS.slice(0, this.stepIndex),
    };
  }

  /** The room, its light and its reflections for a board. */
  private setRoom(board: BoardId): void {
    const L = ROOM_LOOKS[board];
    const s = this.scene;
    this.room.set(board);
    s.environment = this.room.env;
    s.environmentIntensity = L.mirror;
    this.renderer.toneMappingExposure = L.exposure;
    world.uNight.value = L.night;
    (s.fog as THREE.Fog).color.setHex(L.haze);
    this.setSky(L);
    this.fill.color.setHex(L.fill.color);
    this.fill.intensity = L.fill.power;
    this.fill.position.set(...L.fill.pos);
    this.sun.color.setHex(L.key.color);
    this.sun.intensity = L.key.power;
    this.sun.position.set(...L.key.pos);
    if (this.gobo.kind !== L.key.gobo) {
      this.gobo.tex?.dispose();
      this.gobo = { kind: L.key.gobo, tex: goboTexture(L.key.gobo) };
    }
    this.sun.map = this.renderer.shadowMap.enabled ? this.gobo.tex : null;
  }

  /** The light from all around; with lean shading the room's soft light and the weak second lamp are part of it. */
  private setSky(L = ROOM_LOOKS[this.boardId]): void {
    this.sky.color.setHex(L.sky);
    this.sky.groundColor.setHex(L.ground);
    this.sky.intensity = L.ambient;
    this.fill.visible = !this.lean;
    if (!this.lean) return;
    const lamp = new THREE.Color(L.fill.color).multiplyScalar((L.fill.power * L.fill.pos[1]) / Math.hypot(...L.fill.pos));
    const add = (c: THREE.Color, [r, g, b]: [number, number, number]) => c.multiplyScalar(L.ambient).add(new THREE.Color(r, g, b).multiplyScalar(Math.PI * L.mirror));
    add(this.sky.color, L.lift.up).add(lamp);
    add(this.sky.groundColor, L.lift.down);
    this.sky.intensity = 1;
  }

  private setupWorld(): void {
    const s = this.scene;
    s.background = new THREE.Color(0x0c0806);
    s.fog = new THREE.Fog(0x0c0806, 30, 80);
    this.sky = new THREE.HemisphereLight(0xffe3c4, 0x2a1a10, 0.42);
    s.add(this.sky);
    // the main light: the sun through a window, or the lamp over the table (rooms.ts)
    const sun = new THREE.SpotLight(0xffe7c4, 3.3, 0, 0.8, 0.4, 0);
    sun.castShadow = true;
    sun.shadow.mapSize.set(this.gfx.shadow, this.gfx.shadow);
    sun.shadow.bias = -0.0002;
    sun.shadow.normalBias = 0.02;
    sun.shadow.radius = 2.5;
    s.add(sun);
    s.add(sun.target);
    this.sun = sun;
    // a second, weak one from the other side
    this.fill = new THREE.DirectionalLight(0xb9ccff, 0.16);
    s.add(this.fill);
    s.add(this.rig.camera);
    this.vignette = this.makeVignette();
    this.rig.camera.add(this.vignette);
  }

  /** Darkens the corners of the picture a little (a quad drawn last, in screen space). */
  private makeVignette(): THREE.Mesh {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        transparent: true,
        depthTest: false,
        depthWrite: false,
        uniforms: {},
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader:
          'varying vec2 vUv; void main() { vec2 d = (vUv - 0.5) * vec2(1.15, 1.0); float a = smoothstep(0.42, 0.78, length(d)) * 0.42; gl_FragColor = vec4(0.03, 0.015, 0.0, a); }',
      }),
    );
    m.frustumCulled = false;
    m.renderOrder = 1000;
    return m;
  }

  /** Aim the light so the whole board lies in it, and the things on the table in its falloff. */
  private aimLamp(): void {
    const h = this.geo.S / 2;
    const L = this.sun;
    const look = ROOM_LOOKS[this.boardId].key;
    const P = L.position;
    const D = P.length();
    // the widest angle under which a circle of radius r on the table is seen from the light
    const cone = (r: number) => {
      let a = 0;
      for (let i = 0; i < 16; i++) {
        const t = (i / 16) * Math.PI * 2;
        const x = Math.cos(t) * r - P.x;
        const z = Math.sin(t) * r - P.z;
        a = Math.max(a, Math.acos(Math.min(1, -(x * P.x + z * P.z - P.y * P.y) / (Math.hypot(x, P.y, z) * D))));
      }
      return a;
    };
    const day = look.gobo !== 'none';
    const inner = cone(h * Math.SQRT2 + (day ? 3 : 0.6));
    L.angle = Math.min(1.35, cone(h * Math.SQRT2 + (day ? 12 : 6.5)));
    L.penumbra = Math.max(0.05, 1 - inner / L.angle);
    // shadows where they matter: the board and the things next to it
    L.shadow.focus = Math.min(1, cone(h + 6.8) / L.angle);
    L.shadow.camera.near = Math.max(1, D - h * 1.6 - 9);
    L.shadow.camera.far = D + h * 1.6 + 10;
  }

  private makeHighlight(): THREE.Mesh {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const ctx = c.getContext('2d')!;
    ctx.strokeStyle = '#ffd34d';
    ctx.lineWidth = 20;
    ctx.shadowColor = '#ffb300';
    ctx.shadowBlur = 18;
    ctx.strokeRect(14, 14, 228, 228);
    const tex = canvasTexture(c, 1);
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
    m.rotation.x = -Math.PI / 2;
    m.visible = false;
    m.renderOrder = 2;
    this.scene.add(m);
    return m;
  }

  // ---------- board ----------

  setBoard(id: BoardId, lang: Lang, jackpot: boolean): void {
    const changed = id !== this.boardId || !this.print;
    this.boardId = id;
    this.lang = lang;
    this.jackpot = jackpot;
    this.geo = boardGeo(getBoard(id).size);
    this.rig.boardSize = this.geo.S;
    if (changed && this.print) {
      // another room: the picture comes back once everything in it is there
      this.renderer.domElement.classList.remove('shown');
      this.shown = false;
      dropBuildings();
    }
    this.setRoom(id);
    this.aimLamp();
    const night = `${id}${this.geo.S}`;
    if (this.nightSize !== night) {
      this.night.build(this.geo.S, id);
      this.nightSize = night;
    }
    const print = this.print;
    if (changed) this.buildBoardMesh();
    // a new print (and new decks) were just drawn for this board and language
    if (this.print === print) this.redrawPrint();
    setLean(this.scene, this.lean);
    this.invalidate();
  }

  setLang(lang: Lang): void {
    if (lang === this.lang) return;
    this.lang = lang;
    this.redrawPrint();
    this.world?.relabel(this.words());
    this.night.setLang(lang);
    releaseTexture(this.stampTex);
    this.stampTex = null;
    this.stampMat?.dispose();
    this.stampMat = null;
    for (const [f, m] of this.stamps) {
      this.boardGroup.remove(m);
      this.stamps.delete(f);
    }
    this.invalidate();
  }

  /** The board's printed top: ring atlas + centre, sized for this device. */
  private makePrint(): Print {
    const old = this.print;
    if (old) {
      old.ring.dispose();
      old.center.dispose();
      old.ringMat.dispose();
      old.centerMat.dispose();
    }
    const layout = printLayout(this.geo, this.gfx.ringPx, this.gfx.centerPx, Math.min(this.gfx.maxTex, 8192));
    const aniso = this.renderer.capabilities.getMaxAnisotropy();
    const ring = new PaintedTexture(layout.ringW, layout.ringH, (c) => drawRing(c, layout, this.boardId, this.lang, this.jackpot), { anisotropy: aniso });
    const center = new PaintedTexture(layout.centerPx, layout.centerPx, (c) => drawCenter(c, layout, this.lang, this.boardId), { anisotropy: aniso });
    return {
      layout,
      ring,
      center,
      ringMat: printMaterial(ring.tex),
      centerMat: printMaterial(center.tex),
    };
  }

  /** Top surface of the board: four ring quads (one per atlas row) and the centre quad. */
  private topGeometry(L: PrintLayout): THREE.BufferGeometry {
    const h = L.S / 2;
    const y = BOARD_H;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const quad = (pts: [number, number][], uvs: [number, number][]) => {
      const b = pos.length / 3;
      pts.forEach(([x, z], i) => {
        pos.push(x, y, z);
        uv.push(...uvs[i]);
      });
      // counter-clockwise seen from above (+y)
      const a = pts[0];
      const c = pts[1];
      const d = pts[3];
      const cross = (c[0] - a[0]) * (d[1] - a[1]) - (c[1] - a[1]) * (d[0] - a[0]);
      if (cross < 0) idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      else idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
    };
    const len = L.S - L.C;
    for (const r of L.regions) {
      const p = (a: number, b: number): [number, number] => [r.p0[0] + r.u[0] * a + r.v[0] * b, r.p0[1] + r.u[1] * a + r.v[1] * b];
      const pts = [p(0, 0), p(len, 0), p(len, L.C), p(0, L.C)];
      quad(
        pts,
        pts.map(([x, z]) => ringUV(L, r, x, z)),
      );
    }
    const i = h - L.C;
    quad(
      [
        [-i, -i],
        [i, -i],
        [i, i],
        [-i, i],
      ],
      [
        [0, 1],
        [1, 1],
        [1, 0],
        [0, 0],
      ],
    );
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length / 3).fill([0, 1, 0]).flat(), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.addGroup(0, 24, 0);
    g.addGroup(24, 6, 1);
    return g;
  }

  private buildBoardMesh(): void {
    for (const c of [...this.boardGroup.children]) this.boardGroup.remove(c);
    this.ownerTiles.clear();
    this.snow.clear();
    this.buildings.clear();
    this.stamps.clear();
    for (const p of this.pieces.values()) this.scene.remove(p.group);
    this.pieces.clear();
    const S = this.geo.S;
    if (!this.print || this.print.layout.S !== S) this.print = this.makePrint();
    const P = this.print;
    this.boardGroup.add(makeFrame(this.boardId, S));
    const top = new THREE.Mesh(this.topGeometry(P.layout), [P.ringMat, P.centerMat]);
    top.receiveShadow = true;
    this.boardGroup.add(top);
    // decks
    this.decks.clear();
    for (const spot of deckSpots(S, this.geo.C)) {
      const g = makeDeck(spot.w, spot.h, deckFaceTexture(TEXTS[this.lang].decks[spot.deck], spot.deck));
      g.position.set(spot.x, BOARD_H, spot.z);
      g.rotation.y = spot.rot;
      this.boardGroup.add(g);
      this.decks.set(spot.deck, { group: g, spot });
    }
    // the little world in the middle
    this.world?.dispose();
    this.world = new World(this.boardId, worldRadius(S, this.geo.C), this.words(), this.tier === 'low' ? 200 : 380, this.tier === 'low');
    this.world.group.position.y = BOARD_H;
    this.boardGroup.add(this.world.group);
    this.heap = null;
    // the dice rest beside it
    this.dice = [makeDie(), makeDie()];
    const rest = this.diceSpot(this.geo.n + 1);
    this.dice.forEach((d, i) => {
      d.material = dieMaterial(this.diceLook);
      d.position.set(rest.x + (i ? 0.26 : -0.24), BOARD_H + DIE_SIZE / 2, rest.z + (i ? -0.12 : 0.1));
      d.quaternion.copy(dieQuaternion(i ? 3 : 5, 0.3 - i * 0.5));
      this.boardGroup.add(d);
    });
    this.settleUntil = performance.now() + 3000;
  }

  /** What is written round the little world. */
  private words(): [string, string] {
    return [t('boardLogo', undefined, this.lang), t(`board_${this.boardId}`, undefined, this.lang)];
  }

  /** Where the dice come to lie for somebody on `field`: between the fields and the little world, clear of the decks. */
  private diceSpot(field: number): { x: number; z: number; inX: number; inZ: number } {
    const f = this.geo.fields[field];
    const edge = this.geo.S / 2 - this.geo.C;
    const lane = edge - 0.46;
    const inX = Math.abs(f.x) > edge ? -Math.sign(f.x) : 0;
    const inZ = Math.abs(f.z) > edge ? -Math.sign(f.z) : 0;
    let x = inX ? -inX * lane : f.x;
    let z = inZ ? -inZ * lane : f.z;
    // the decks lie in two corners: stay this far from them
    for (const d of deckSpots(this.geo.S, this.geo.C)) {
      const free = Math.abs(d.x) - (d.w + d.h) / 2 / Math.SQRT2 - 0.5;
      const s = Math.sign(d.x);
      if (x * s > free && z * s > free) {
        if (inX && !inZ) z = s * free;
        else x = s * free;
      }
    }
    return { x, z, inX, inZ };
  }

  private redrawPrint(): void {
    const P = this.print;
    if (!P) return;
    P.ring.redraw((c) => drawRing(c, P.layout, this.boardId, this.lang, this.jackpot));
    P.center.redraw((c) => drawCenter(c, P.layout, this.lang, this.boardId));
    for (const [deck, d] of this.decks) {
      const top = d.group.userData.top as THREE.MeshStandardMaterial;
      const old = top.map;
      top.map = deckFaceTexture(TEXTS[this.lang].decks[deck], deck);
      top.needsUpdate = true;
      releaseTexture(old);
    }
  }

  // ---------- state ----------

  private pos(field: number, slot = 0, count = 1, impounded = false): { x: number; z: number; scale: number } {
    const f = this.geo.fields[field];
    let u = 0;
    let v = 0.12;
    let scale = 1;
    if (f.corner) {
      const grid = [
        [-0.42, 0.3],
        [0.42, 0.3],
        [0, 0.3],
        [-0.42, -0.3],
        [0.42, -0.3],
        [0, -0.3],
        [-0.42, 0],
        [0.42, 0],
      ];
      // impounded: behind the bars printed in the middle of the corner
      if (impounded) [u, v] = [[0, 0], [0.2, 0.2], [-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0, 0.28], [0, -0.28], [0.28, 0]][slot % 8];
      else if (field === getBoard(this.boardId).impoundIndex) [u, v] = [[-0.45, 0.5], [0.45, 0.5], [0, 0.55], [-0.6, 0.25], [0.6, 0.25], [-0.6, 0], [0.6, 0], [0, 0.3]][slot % 8];
      else if (count > 1) [u, v] = grid[slot % 8];
      scale = count > 3 ? 0.8 : 1;
    } else if (count > 1) {
      const col = slot % 2;
      const row = Math.floor(slot / 2);
      u = col ? 0.22 : -0.22;
      v = -0.28 + row * 0.27;
      scale = count > 2 ? 0.72 : 0.8;
    }
    const p = fieldPoint(f, u, v);
    return { ...p, scale };
  }

  /** Show exactly this state (no animation). */
  sync(view: GameView): void {
    if (view.config.board !== this.boardId || !this.print) this.setBoard(view.config.board, this.lang, view.config.jackpot);
    else if (view.config.jackpot !== this.jackpot) {
      this.jackpot = view.config.jackpot;
      this.redrawPrint();
    }
    // pieces
    const seen = new Set<string>();
    const byField = new Map<string, string[]>();
    for (const p of view.players) {
      if (p.bankrupt) continue;
      const key = `${p.position}:${p.impounded ? 1 : 0}`;
      const list = byField.get(key) ?? [];
      list.push(p.id);
      byField.set(key, list);
    }
    for (const p of view.players) {
      let obj = this.pieces.get(p.id);
      if (obj && (obj.piece !== p.piece || obj.color !== p.color)) {
        this.scene.remove(obj.group);
        obj = undefined;
      }
      if (!obj) {
        obj = { id: p.id, group: makePiece(p.piece, PLAYER_COLORS[p.color]), piece: p.piece, color: p.color, field: p.position, busy: false };
        this.pieces.set(p.id, obj);
        this.scene.add(obj.group);
      }
      seen.add(p.id);
      obj.group.visible = !p.bankrupt;
      if (p.bankrupt || obj.busy) continue;
      const key = `${p.position}:${p.impounded ? 1 : 0}`;
      const list = byField.get(key)!;
      const all = view.players.filter((x) => !x.bankrupt && x.position === p.position).length;
      const pp = this.pos(p.position, list.indexOf(p.id), Math.max(list.length, all), p.impounded);
      obj.group.position.set(pp.x, BOARD_H, pp.z);
      obj.group.scale.setScalar(pp.scale);
      obj.group.rotation.set(0, travelYaw(this.geo, p.position), 0);
      obj.field = p.position;
    }
    for (const [id, o] of this.pieces) {
      if (!seen.has(id)) {
        this.scene.remove(o.group);
        this.pieces.delete(id);
      }
    }
    // owners, buildings, mortgages
    view.fields.forEach((fs, i) => {
      const owner = fs.owner ? view.players.find((p) => p.id === fs.owner) : undefined;
      this.setOwner(i, owner ? PLAYER_COLORS[owner.color] : null, fs.mortgaged);
      this.setBuildings(i, fs.buildings, owner ? PLAYER_COLORS[owner.color] : '#d9443c');
      this.setStamp(i, !!fs.owner && fs.mortgaged);
      this.setSnow(i, snowedIn(view, i));
    });
    this.setHeap(view.config.jackpot ? view.jackpot : 0);
    this.setTown(view);
    this.invalidate();
  }

  /** Season, snowstorm and the market show in the little world. */
  private setTown(view: GameView): void {
    const storm = view.fields.some((_, i) => snowedIn(view, i));
    const mood = marketNow(view);
    const season: WorldState['season'] = getBoard(this.boardId).rule === 'seasons' ? seasonOf(view.round) : null;
    this.world?.setState({ season, storm, mood: mood === 'boom' || mood === 'bust' ? mood : null });
    world.uSnow.value = this.boardId === 'ski' ? (storm ? 1 : 0.85) : this.boardId === 'seaside' && season === 'winter' ? 0.7 : 0;
  }

  /** The jackpot lies as a heap of coins on its corner. */
  private setHeap(amount: number): void {
    const n = amount > 0 ? Math.min(60, Math.max(4, Math.round(amount / 25))) : 0;
    if ((this.heap?.n ?? 0) === n) return;
    if (this.heap) {
      this.boardGroup.remove(this.heap.mesh);
      this.heap.mesh.geometry.dispose();
      this.heap = null;
    }
    if (!n) return;
    const park = getBoard(this.boardId).fields.findIndex((f) => f.kind === 'park');
    const f = this.geo.fields[park];
    if (!f) return;
    const mesh = coinHeap(n);
    const q = 1 - 0.5 / Math.abs(f.x);
    mesh.position.set(f.x * q, BOARD_H, f.z * q);
    this.boardGroup.add(mesh);
    this.heap = { n, mesh };
  }

  /** The dice of the player who rolls next. */
  setDiceLook(look: DiceLook): void {
    if (look === this.diceLook) return;
    this.diceLook = look;
    for (const d of this.dice) {
      d.material = dieMaterial(look);
      setLean(d, this.lean);
    }
    this.invalidate();
  }

  /** The wood of the table (the host's look in online rooms). */
  setTableLook(look: TableLook): void {
    const tint = TABLE_TINT[look] ?? TABLE_TINT.oak;
    const m = materials().table;
    if (m.color.getHex() === tint) return;
    m.color.setHex(tint);
    this.invalidate();
  }

  /** A snowed-in street: a white blanket with drifts over the field. */
  private setSnow(field: number, on: boolean): void {
    const cur = this.snow.get(field);
    if (!on) {
      if (cur) {
        this.boardGroup.remove(cur);
        this.snow.delete(field);
      }
      return;
    }
    if (cur) return;
    const f = this.geo.fields[field];
    // the colour band (inner quarter) stays visible; snow lies over the name and price
    const depth = f.d * 0.74;
    const blanket = new THREE.Mesh((this.snowGeo ??= snowDrift(f.w * 0.96, depth)), stuff());
    const p = fieldPoint(f, 0, f.d / 2 - depth / 2 - f.d * 0.01);
    blanket.position.set(p.x, BOARD_H + 0.002, p.z);
    blanket.rotation.y = f.rot;
    blanket.receiveShadow = blanket.castShadow = true;
    this.boardGroup.add(blanket);
    this.snow.set(field, blanket);
  }

  private setOwner(field: number, color: string | null, mortgaged: boolean): void {
    let tile = this.ownerTiles.get(field);
    if (!color) {
      if (tile) {
        this.boardGroup.remove(tile);
        this.ownerTiles.delete(field);
      }
      return;
    }
    if (!tile) {
      tile = makeOwnerTile(color);
      const f = this.geo.fields[field];
      const p = fieldPoint(f, 0, f.d / 2 - 0.075);
      tile.position.set(p.x, BOARD_H, p.z);
      tile.rotation.y = f.rot;
      this.boardGroup.add(tile);
      this.ownerTiles.set(field, tile);
    }
    tile.geometry = ownerPlate(mortgaged ? '#7d746a' : color);
  }

  private setBuildings(field: number, n: number, color: string): void {
    const cur = this.buildings.get(field);
    if ((cur?.n ?? 0) === n && (!n || cur?.color === color)) return;
    if (cur) {
      this.boardGroup.remove(cur.group);
      disposeBuildings(cur.group);
    }
    this.buildings.delete(field);
    if (n <= 0) return;
    const f = this.geo.fields[field];
    const g = makeBuildings(this.boardId, field, n, color);
    const p = fieldPoint(f, 0, -f.d / 2 + 0.2);
    g.position.set(p.x, BOARD_H, p.z);
    g.rotation.y = f.rot;
    this.boardGroup.add(g);
    this.buildings.set(field, { n, color, group: g });
  }

  private setStamp(field: number, on: boolean): void {
    const cur = this.stamps.get(field);
    if (!on) {
      if (cur) {
        this.boardGroup.remove(cur);
        this.stamps.delete(field);
      }
      return;
    }
    if (cur) return;
    if (!this.stampTex || !this.stampMat) {
      // 640 px across 0.8 units: as dense as the print around it
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = 192;
      const ctx = c.getContext('2d')!;
      ctx.scale(2, 2);
      ctx.strokeStyle = 'rgba(190,40,34,0.88)';
      ctx.lineWidth = 7;
      ctx.strokeRect(6, 6, 244, 84);
      ctx.fillStyle = 'rgba(190,40,34,0.88)';
      let size = 44;
      const text = t('mortgagedStamp', undefined, this.lang);
      ctx.font = `900 ${size}px ${FONT}`;
      while (ctx.measureText(text).width > 220 && size > 16) ctx.font = `900 ${(size -= 2)}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, 128, 50);
      this.stampTex = canvasTexture(c, 1);
      this.stampTex.wrapS = this.stampTex.wrapT = THREE.ClampToEdgeWrapping;
      this.stampTex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
      this.stampMat = new THREE.MeshBasicMaterial({ map: this.stampTex, transparent: true, opacity: 0.85, depthWrite: false });
    }
    const f = this.geo.fields[field];
    const m = new THREE.Mesh(this.stampGeo, this.stampMat);
    m.rotation.set(-Math.PI / 2, f.rot + 0.2, 0, 'YXZ');
    // between the name and the price, so the name stays readable
    const p = fieldPoint(f, 0, f.corner ? 0 : 0.3);
    m.position.set(p.x, BOARD_H + 0.003, p.z);
    m.renderOrder = 1;
    this.boardGroup.add(m);
    this.stamps.set(field, m);
  }

  /** Outline a field (deed card open, buy decision); null hides it. */
  setHighlight(field: number | null): void {
    if (field === null || !this.geo.fields[field]) {
      this.highlight.visible = false;
    } else {
      const f = this.geo.fields[field];
      this.highlight.visible = true;
      this.highlight.position.set(f.x, BOARD_H + 0.004, f.z);
      this.highlight.scale.set(f.w + 0.08, f.d + 0.08, 1);
      this.highlight.rotation.set(-Math.PI / 2, f.corner ? f.rot - Math.PI / 4 : f.rot, 0, 'YXZ');
    }
    this.invalidate();
  }

  // ---------- camera focus ----------

  /** Frame a field (and optionally a second point) from that field's side of the board. */
  focusField(field: number, extra: number | null = null, instant = false): void {
    const f = this.geo.fields[field];
    if (!f) return;
    let x = f.x;
    let z = f.z;
    let r = this.rig.portrait ? 2.0 : 2.6;
    if (extra !== null && this.geo.fields[extra]) {
      const e = this.geo.fields[extra];
      x = (f.x + e.x) / 2;
      z = (f.z + e.z) / 2;
      r = Math.max(r, Math.hypot(f.x - e.x, f.z - e.z) / 2 + 1.3);
    }
    // look a little towards the board center so dice and buildings stay in view
    const len = Math.hypot(x, z) || 1;
    // (more in the corners, where most of the picture would be table)
    const inward = Math.min(len * 0.5, (this.rig.portrait ? 0.9 : 0.8) + (f.corner && extra === null ? 0.9 : 0));
    this.rig.lookAt(x - (x / len) * inward, z - (z / len) * inward, r, f.rot, 0.9, instant);
    this.invalidate(false);
  }

  focusOverview(yawField: number | null = null, instant = false): void {
    const f = yawField !== null ? this.geo.fields[yawField] : null;
    this.rig.lookAt(0, 0, this.geo.S * 0.56, f ? f.rot : 0, 1.05, instant);
    this.invalidate(false);
  }

  /** The view behind the menus: lower, so the room can be seen. */
  focusMenu(instant = false): void {
    this.rig.lookAt(0, 0, this.geo.S * 0.58, 0, 0.62, instant);
    this.invalidate(false);
  }

  // ---------- animations ----------

  private dur(ms: number): number {
    return document.hidden || this.lost ? 0 : ms;
  }

  tween(ms: number, fn: (t: number) => void, e = ease.inOut): Promise<void> {
    const p = this.tweens.run(this.dur(ms), fn, e);
    this.invalidate();
    return p;
  }

  wait(ms: number): Promise<void> {
    return this.tweens.wait(this.dur(ms));
  }

  /** Drive a piece field by field along `path`. msPerField 0 = jump. */
  async movePiece(pid: string, from: number, path: number[], msPerField: number, backwards = false): Promise<void> {
    const obj = this.pieces.get(pid);
    if (!obj || !path.length) return;
    obj.busy = true;
    obj.group.scale.setScalar(1);
    try {
      let cur = from;
      const spinners = obj.group.userData.spinners as THREE.Object3D[];
      this.spinUntil = performance.now() + path.length * msPerField + 400;
      for (const next of path) {
        const a = { x: obj.group.position.x, z: obj.group.position.z };
        const b = this.pos(next);
        const yaw0 = obj.group.rotation.y;
        let yaw1 = backwards ? travelYaw(this.geo, next) + Math.PI : travelYaw(this.geo, cur === next ? next : cur);
        if (!backwards && this.geo.fields[next].corner) yaw1 = travelYaw(this.geo, cur);
        let dy = yaw1 - yaw0;
        dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        const hop = this.reducedMotion ? 0 : obj.piece === 'helicopter' ? 0.42 : 0.26;
        await this.tween(
          msPerField,
          (t) => {
            obj.group.position.x = a.x + (b.x - a.x) * t;
            obj.group.position.z = a.z + (b.z - a.z) * t;
            obj.group.position.y = BOARD_H + Math.sin(Math.PI * t) * hop;
            obj.group.rotation.y = yaw0 + dy * Math.min(1, t * 2.2);
            // long in the air, flat when it lands
            const q = hop ? Math.sin(Math.PI * t) * 0.09 - Math.max(0, 1 - t * 7) * 0.13 : 0;
            obj.group.scale.set(1 - q * 0.5, 1 + q, 1 - q * 0.5);
            for (const s of spinners) {
              if (s.userData.spin === 'y') s.rotation.y += 0.5;
              else s.rotation.z += 0.6;
            }
          },
          ease.inOut,
        );
        obj.field = next;
        cur = next;
        if (this.rig.mode === 'follow' && path.length > 3) this.focusField(next);
      }
      if (!backwards) {
        const yaw0 = obj.group.rotation.y;
        let dy = travelYaw(this.geo, cur) - yaw0;
        dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        const p = obj.group.position;
        if (!this.reducedMotion && path.length > 1) this.fx.dust(p.x, p.z, 0.5);
        await this.tween(Math.min(180, msPerField), (t) => {
          obj.group.rotation.y = yaw0 + dy * t;
          const q = this.reducedMotion ? 0 : Math.sin(Math.PI * t) * -0.12;
          obj.group.scale.set(1 - q * 0.5, 1 + q, 1 - q * 0.5);
        });
      }
      obj.group.scale.setScalar(1);
    } finally {
      obj.busy = false;
    }
  }

  /** The tow truck: lift the piece and fly it to the impound lot. */
  async towPiece(pid: string, to: number, ms: number): Promise<void> {
    const obj = this.pieces.get(pid);
    if (!obj) return;
    obj.busy = true;
    try {
      const a = obj.group.position.clone();
      const b = this.pos(to, 0, 1, true);
      await this.tween(ms, (t) => {
        obj.group.position.x = a.x + (b.x - a.x) * t;
        obj.group.position.z = a.z + (b.z - a.z) * t;
        obj.group.position.y = BOARD_H + Math.sin(Math.PI * t) * 1.2;
        obj.group.rotation.z = Math.sin(Math.PI * t) * 0.25;
      });
      obj.group.rotation.z = 0;
      obj.field = to;
      this.invalidate();
    } finally {
      obj.busy = false;
    }
  }

  /** Throw both dice near a field; they tumble and land on the rolled numbers. */
  async rollDice(values: [number, number], nearField: number, ms: number): Promise<void> {
    if (this.dice.length < 2) return;
    const { x: cx, z: cz, inX: inwardX, inZ: inwardZ } = this.diceSpot(nearField);
    // side by side along the edge of the board
    const side = inwardZ ? new THREE.Vector2(1, 0) : new THREE.Vector2(0, 1);
    const between = (a: number, b: number) => a + Math.random() * (b - a);
    const from = Math.random() > 0.5 ? 1 : -1;
    const anims = this.dice.map((d, i) => {
      const yaw = (Math.random() - 0.5) * 1.2 + (Math.PI / 2) * Math.floor(Math.random() * 4);
      const qEnd = dieQuaternion(values[i], yaw);
      const end = new THREE.Vector3(cx + side.x * (i ? 0.25 : -0.25), BOARD_H + DIE_SIZE / 2, cz + side.y * (i ? 0.25 : -0.25));
      if (this.reducedMotion || ms <= 0) {
        d.position.copy(end);
        d.quaternion.copy(qEnd);
        return Promise.resolve();
      }
      // thrown along the edge of the board, tumbling over themselves until they lie
      const run = new THREE.Vector3(side.x * from * between(2.6, 3.2) - inwardX * 0.5, 0, side.y * from * between(2.6, 3.2) - inwardZ * 0.5);
      const far = run.length();
      const axis = new THREE.Vector3(-run.z, 0, run.x).normalize();
      const wobble = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      const tmp = new THREE.Quaternion();
      const tmp2 = new THREE.Quaternion();
      const high = 1.25 + i * 0.2;
      return this.tween(
        ms * (0.88 + i * 0.12),
        (t) => {
          const left = (1 - t) ** 2.2;
          d.position.copy(end).addScaledVector(run, left);
          // falls out of the hand, then three bounces that get smaller
          const y = t < 0.32 ? high * (1 - (t / 0.32) ** 2) : t < 0.62 ? Math.sin(((t - 0.32) / 0.3) * Math.PI) * 0.42 : t < 0.82 ? Math.sin(((t - 0.62) / 0.2) * Math.PI) * 0.14 : t < 0.94 ? Math.sin(((t - 0.82) / 0.12) * Math.PI) * 0.035 : 0;
          d.position.y = end.y + y;
          tmp.setFromAxisAngle(axis, (left * far) / (DIE_SIZE * 0.46));
          tmp2.setFromAxisAngle(wobble, left * 4);
          d.quaternion.copy(tmp.multiply(tmp2).multiply(qEnd));
        },
        ease.linear,
      );
    });
    await Promise.all(anims);
    // the dice lie still now (or jumped there at once): their shadows too
    if (values[0] === values[1] && !this.reducedMotion && ms > 0) {
      this.fx.ring(cx, cz, 1.1, 0xffc94a, 900);
      this.fx.sparks(cx, BOARD_H + 0.3, cz, 22, 0xffd36a, 0.8);
    }
    this.invalidate();
  }

  /** Lift the top card of a deck and turn it over. */
  async drawCard(deck: DeckId, ms: number): Promise<void> {
    const d = this.decks.get(deck);
    if (!d || ms <= 0 || this.reducedMotion) return;
    const top = d.group.userData.top as THREE.MeshStandardMaterial;
    const card = makeCard(d.spot.w, d.spot.h, top.map!);
    setLean(card, this.lean);
    card.position.set(d.spot.x, BOARD_H + 0.24, d.spot.z);
    card.rotation.y = d.spot.rot;
    this.boardGroup.add(card);
    // up from the deck, over, and on to the player: there the printed card opens
    const p0 = card.position.clone();
    const q0 = card.quaternion.clone();
    const cam = this.rig.camera;
    const p1 = new THREE.Vector3(0, 0, -2.2).applyQuaternion(cam.quaternion).add(cam.position);
    const flat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
    const q1 = cam.quaternion.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2));
    const lifted = p0.clone().add(new THREE.Vector3(0, 0.9, 0));
    const over = q0.clone().multiply(flat);
    await this.tween(ms * 1.25, (t) => {
      const a = ease.inOut(Math.min(1, t / 0.55));
      const b = ease.in(Math.max(0, (t - 0.4) / 0.6));
      card.position.lerpVectors(p0, lifted, a).lerp(p1, b);
      card.quaternion.slerpQuaternions(q0, over, a).slerp(q1, b);
      card.scale.setScalar(1 - 0.35 * b);
      if (b > 0.75) (card.material as THREE.Material[]).forEach((m) => {
        m.transparent = true;
        m.opacity = (1 - b) * 4;
      });
    }, ease.linear);
    this.boardGroup.remove(card);
    // its shadow goes with it
    this.invalidate();
  }

  /** What was built last drops onto the board and throws up dust. */
  async dropBuilding(field: number, ms: number): Promise<void> {
    const b = this.buildings.get(field);
    if (!b || ms <= 0) return;
    const m = b.group.userData.last as THREE.Object3D;
    const tower = b.n >= 5;
    if (this.reducedMotion) return;
    const high = tower ? 2.2 : 1.3;
    await this.tween(ms * 0.62, (t) => {
      m.position.y = high * (1 - t);
      m.rotation.y = (1 - t) * 0.7;
      m.scale.set(1 - 0.08 * t, 1 + 0.14 * t, 1 - 0.08 * t);
    }, ease.in);
    const at = m.getWorldPosition(new THREE.Vector3());
    this.fx.dust(at.x, at.z, tower ? 1.25 : 0.75);
    this.rig.shake(tower ? 0.06 : 0.022);
    if (tower) this.fx.sparks(at.x, BOARD_H + 0.6, at.z, 26, 0xffd36a, 1);
    // squashed by the landing, then straight again
    await this.tween(ms * 0.75, (t) => {
      const k = Math.exp(-t * 4.2) * Math.cos(t * 13) * (1 - t);
      m.scale.set(1 + 0.2 * k, 1 - 0.3 * k, 1 + 0.2 * k);
    }, ease.linear);
    m.scale.setScalar(1);
    m.position.y = 0;
    m.rotation.y = 0;
    this.invalidate();
  }

  // ---------- the big moments (fx.ts) ----------

  stopFx(): void {
    this.fx.clear();
  }

  private spot(field: number): Spot {
    const f = this.geo.fields[field];
    return { x: f.x, z: f.z, w: f.w, d: f.d, rot: f.corner ? 0 : f.rot };
  }

  private place(who: string | 'bank' | 'pot'): [number, number, number] | null {
    if (who === 'bank') return [this.geo.S / 2 + 3.6, 0.9, 0.4];
    if (who === 'pot') {
      const f = this.geo.fields[getBoard(this.boardId).fields.findIndex((x) => x.kind === 'park')];
      return f ? [f.x * 0.95, BOARD_H, f.z * 0.95] : null;
    }
    const p = this.pieces.get(who)?.group;
    return p?.visible ? [p.position.x, BOARD_H, p.position.z] : null;
  }

  /** Coins fly from one player to another, to or from the bank, or into the jackpot. */
  coins(from: string | 'bank' | 'pot', to: string | 'bank' | 'pot', amount: number, ms: number): void {
    const a = this.place(from);
    const b = this.place(to);
    if (!a || !b || this.reducedMotion || ms <= 0) return;
    this.fx.pay(a, b, Math.min(18, 4 + Math.sqrt(Math.abs(amount)) * 0.55), ms);
  }

  /** Light rises from fields (a complete district, the market). */
  glowFields(fields: number[], color: string, ms: number, power = 1): void {
    if (ms > 0) this.fx.glow(fields.map((f) => this.spot(f)), color, ms, power);
  }

  /** Snow falls on fields, or on the whole board. */
  snowOn(fields: number[] | null): void {
    if (!this.reducedMotion) this.fx.snow((fields ?? this.geo.fields.map((_, i) => i)).map((f) => this.spot(f)), 1.6);
  }

  puff(field: number, size: number, color: number): void {
    const s = this.spot(field);
    if (!this.reducedMotion) this.fx.dust(s.x, s.z, size, color);
  }

  /** The jackpot bursts out of its corner. */
  burstJackpot(pid: string, amount: number, ms: number): void {
    const p = this.place('pot');
    if (!p || ms <= 0 || this.reducedMotion) return;
    this.coins('pot', pid, amount * 2 + 400, ms * 1.4);
    this.fx.sparks(p[0], BOARD_H + 0.1, p[2], 60, 0xffcf5a, 1.25);
    this.fx.ring(p[0], p[2], 2.2, 0xffc94a, 1100);
    this.rig.shake(0.03);
  }

  /** Bankrupt: the piece topples over. */
  async topple(pid: string, ms: number): Promise<void> {
    const obj = this.pieces.get(pid);
    if (!obj || !obj.group.visible || ms <= 0 || this.reducedMotion) return;
    obj.busy = true;
    const inner = obj.group.userData.inner as THREE.Object3D;
    const z0 = inner.rotation.z;
    await this.tween(ms * 0.7, (t) => {
      const k = t < 0.62 ? (t / 0.62) ** 2.4 : 1 - 0.1 * Math.sin(((t - 0.62) / 0.38) * Math.PI);
      inner.rotation.z = z0 + k * (Math.PI / 2);
      obj.group.position.y = BOARD_H + Math.sin(Math.min(1, k) * (Math.PI / 2)) * 0.12;
    }, ease.linear);
    const p = obj.group.position;
    this.fx.dust(p.x, p.z, 0.7, 0xb8aea0);
    await this.tween(ms * 0.45, (t) => obj.group.scale.setScalar(Math.max(0.001, 1 - t)), ease.in);
    inner.rotation.z = z0;
    obj.busy = false;
  }

  /** The game is won: confetti over the board while the camera goes round it. */
  celebrate(pid: string | null, colors: string[]): void {
    if (this.reducedMotion) return;
    this.fx.confetti(this.geo.S, colors);
    this.rig.idleSpin = true;
    if (pid) void this.bouncePiece(pid, 1600);
  }

  /** Make a piece jump on the spot (bankrupt, jackpot…). */
  async bouncePiece(pid: string, ms: number): Promise<void> {
    const obj = this.pieces.get(pid);
    if (!obj || ms <= 0 || this.reducedMotion) return;
    const y0 = BOARD_H;
    await this.tween(ms, (t) => {
      obj.group.position.y = y0 + Math.abs(Math.sin(t * Math.PI * 2)) * 0.25 * (1 - t);
    });
    obj.group.position.y = y0;
    this.invalidate();
  }

  piecePositionField(pid: string): number | null {
    return this.pieces.get(pid)?.field ?? null;
  }

  // ---------- picking ----------

  private tap(x: number, y: number): void {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2((x / r.width) * 2 - 1, -(y / r.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.rig.camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BOARD_H);
    const hit = new THREE.Vector3();
    if (!ray.ray.intersectPlane(plane, hit)) return this.onFieldTap(null);
    this.onFieldTap(fieldAt(this.geo, hit.x, hit.z));
  }

  /** Screen position (CSS px) of a field center, for floating labels. */
  screenOf(field: number): { x: number; y: number } | null {
    const f = this.geo.fields[field];
    if (!f) return null;
    const v = new THREE.Vector3(f.x, BOARD_H, f.z).project(this.rig.camera);
    const r = this.renderer.domElement.getBoundingClientRect();
    return { x: ((v.x + 1) / 2) * r.width, y: ((1 - v.y) / 2) * r.height };
  }

  // ---------- loop ----------

  resize(): void {
    const w = this.host.clientWidth || window.innerWidth;
    const h = this.host.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.rig.resize(w, h);
    this.fx.resize((this.renderer.getDrawingBufferSize(new THREE.Vector2()).y / 2) * this.rig.camera.projectionMatrix.elements[5]);
    this.invalidate(false);
  }

  /**
   * Draw a frame soon. `changed` = something on the table changed (not only the camera), so the
   * lamp's shadow is drawn again too.
   */
  invalidate(changed = true): void {
    if (changed) this.shadowsDirty = true;
    this.aliveUntil = performance.now() + ALIVE * 1000;
    if (this.raf || this.disposed || !this.ready) return;
    this.raf = requestAnimationFrame(this.loop);
  }

  /** Battery saver on or off (see qualityState and frameGap). */
  setSaver(on: boolean): void {
    if (on === this.saver) return;
    this.saver = on;
    this.frameTimes = [];
    this.busyFrames = 0;
    this.settleUntil = performance.now() + 1500;
    if (this.ready) this.applyQuality();
  }

  get batterySaver(): boolean {
    return this.saver;
  }

  /** Milliseconds between frames right now (0 = every refresh of the screen). */
  frameGap(): number {
    return frameGap({ menu: this.rig.idleSpin, saver: this.saver, touch: !!this.touch?.matches });
  }

  /** The little world moves: never with the battery saver, on weak devices or for those who want no motion. */
  private get alive(): boolean {
    return !this.saver && !this.reducedMotion && this.gfx.tier !== 'low' && this.stepIndex < 5;
  }

  private loop = (now: number): void => {
    this.raf = 0;
    if (this.lost || document.hidden || !this.ready) return;
    // 30 frames a second are enough for it while nothing else moves
    const calm = !this.tweens.active && !this.fx.active && now >= this.spinUntil && !this.moving;
    const gap = Math.max(this.frameGap(), calm ? 1000 / 30 : 0);
    const p = pace(now, this.lastDraw, this.due, gap);
    this.due = p.due;
    if (!p.draw) {
      // too early for the frame rate we keep: wait for the next refresh of the screen
      this.raf = requestAnimationFrame(this.loop);
      return;
    }
    const prev = this.lastDraw;
    const dt = prev ? Math.min(0.1, (now - prev) / 1000) : 0.016;
    this.lastDraw = now;
    const spinning = now < this.spinUntil;
    this.tweens.tick(now);
    this.fx.update(now);
    const moving = (this.moving = this.rig.update(dt));
    // the little world wakes up and falls asleep gently
    const awake = this.alive && now < this.aliveUntil ? 1 : 0;
    this.pulse += (awake - this.pulse) * (1 - Math.exp(-dt * (awake ? 3 : 1.2)));
    if (this.pulse < 0.01) this.pulse = 0;
    if (this.pulse > 0) {
      world.uTime.value += dt * this.pulse;
      this.world?.update(world.uTime.value);
    }
    if (spinning) {
      for (const p of this.pieces.values()) {
        if (p.piece !== 'helicopter') continue;
        for (const s of p.group.userData.spinners as THREE.Object3D[]) {
          if (s.userData.spin === 'y') s.rotation.y += dt * 25;
          else s.rotation.z += dt * 30;
        }
      }
    }
    // the shadow map only when something on the table moved: the camera alone never changes it
    if (this.shadowsDirty || spinning || this.tweens.version !== this.shadowVersion) {
      this.renderer.shadowMap.needsUpdate = true;
      this.shadowsDirty = false;
      this.shadowVersion = this.tweens.version;
    }
    // the board never fogs; the table's far edge a little, into the haze of the room
    const fog = this.scene.fog as THREE.Fog;
    fog.near = this.rig.distance + this.geo.S * 0.9;
    fog.far = fog.near + 60 + this.geo.S;
    this.draw(dt);
    if (!this.shown) {
      this.shown = true;
      this.renderer.domElement.classList.add('shown');
    }
    const busy = this.tweens.active || this.fx.active || moving || now < this.spinUntil;
    if (busy && prev && now - prev < 200) this.watchFrame(now - prev, now, gap);
    if (busy || this.pulse > 0 || awake) this.raf = requestAnimationFrame(this.loop);
    else {
      this.lastDraw = 0;
      this.busyFrames = 0;
    }
  };

  private draw(dt: number): void {
    if (!this.post) {
      this.renderer.render(this.scene, this.rig.camera);
      return;
    }
    // whoever moves the camera wants to look round: everything is sharp then
    this.blur += ((this.rig.mode === 'follow' ? 1 : 0) - this.blur) * (1 - Math.exp(-dt * 5));
    const L = ROOM_LOOKS[this.boardId];
    this.post.render(this.scene, this.rig.camera, { focus: this.rig.distance, blur: this.blur, bloom: 0.09 + 0.09 * L.night, time: performance.now() / 1000, shade: L.shade, light: L.light, corners: 0.3 + 0.16 * L.night });
  }

  /**
   * Step quality down if frames stay slow while something moves. Never during the first seconds
   * (shaders compile, textures upload), never on the first frames of a movement, and never below
   * a pixel ratio that still looks sharp: shadow detail and extras go first. "Slow" is measured
   * against the frame rate kept on purpose (menus and the battery saver draw fewer frames), and
   * the battery saver is already the lowest level.
   */
  private watchFrame(ms: number, now: number, gap: number): void {
    if (this.saver || now < this.settleUntil || ++this.busyFrames < 10) return;
    this.frameTimes.push(ms);
    if (this.frameTimes.length < 60) return;
    const sorted = [...this.frameTimes].sort((a, b) => a - b);
    this.frameTimes = [];
    // the median: one hitch (a garbage collection, a texture upload) is not a slow device
    if (sorted[sorted.length >> 1] < Math.max(34, gap + 17)) return;
    const key = (n: number) => JSON.stringify(qualityState(this.gfx, n, false));
    const before = key(this.stepIndex);
    while (this.stepIndex < STEPS.length) {
      this.stepIndex++;
      if (key(this.stepIndex) !== before) break;
    }
    this.applyQuality();
    this.settleUntil = now + 1500;
  }

  /** Set shadows and resolution from the automatic steps taken so far and the battery saver. */
  private applyQuality(): void {
    const q = qualityState(this.gfx, this.stepIndex, this.saver);
    const sh = this.sun.shadow;
    if (sh.mapSize.x !== q.shadowMap) {
      sh.mapSize.set(q.shadowMap, q.shadowMap);
      sh.map?.dispose();
      sh.map = null;
    }
    if ((this.post ? (this.post.full ? 2 : 1) : 0) !== q.finish) {
      this.post?.dispose();
      this.post = q.finish ? new Post(this.renderer, q.finish === 2) : null;
      this.vignette.visible = !this.post;
    }
    this.night.setShadows(q.propShadows);
    if (this.lean !== (q.finish === 0)) {
      this.lean = q.finish === 0;
      setLean(this.scene, this.lean);
      this.setSky();
    }
    setRich(this.gfx.tier !== 'low' && q.shadows);
    if (this.renderer.shadowMap.enabled !== q.shadows) {
      this.renderer.shadowMap.enabled = q.shadows;
      this.sun.map = q.shadows ? this.gobo.tex : null;
      this.scene.traverse((o) => {
        const m = (o as THREE.Mesh).material;
        for (const x of Array.isArray(m) ? m : m ? [m] : []) x.needsUpdate = true;
      });
    }
    this.tier = q.shadows ? this.gfx.tier : 'low';
    if (Math.abs(this.renderer.getPixelRatio() - q.pixelRatio) > 1e-3) {
      this.renderer.setPixelRatio(q.pixelRatio);
      this.resize();
    }
    this.invalidate();
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.post?.dispose();
    this.renderer.dispose();
  }
}

/** Snow lying on a street: a soft blanket with drifts, thin at its edges. */
function snowDrift(w: number, d: number): THREE.BufferGeometry {
  const k = new Kit();
  const bumps = [[-0.28, 0.18, 0.13], [0.06, 0.28, 0.12], [0.3, 0.05, 0.1], [-0.12, -0.2, 0.09], [0.22, -0.3, 0.07], [-0.36, -0.36, 0.06]];
  k.land(0.5, 26, (x, z) => {
    const edge = Math.min(1, (0.5 - Math.abs(x)) * 9) * Math.min(1, (0.5 - Math.abs(z)) * 9);
    let y = 0.035 + 0.012 * Math.sin(x * 11 + z * 7);
    for (const [u, v, q] of bumps) y += q * Math.exp(-((x - u) ** 2 + (z - v) ** 2) * 60);
    return Math.max(0, y * Math.max(0, edge));
  }, of('snow', 0xeaf2fb), { square: true });
  const g = k.build();
  g.scale(w, 1, d);
  g.computeVertexNormals();
  return g;
}
