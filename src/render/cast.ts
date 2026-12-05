import * as THREE from "three";
import {
  commuterOutfit,
  drawHachiko,
  drawHuman,
  Expr,
  fxBurst,
  fxContact,
  fxCreak,
  fxHeatShimmer,
  fxPuff,
  fxScentTrail,
  fxShadow,
  fxVibration,
  HachiOpts,
  HumanOpts,
  Outfit,
  Pen,
  PROFESSOR,
  WORKER,
} from "./toon";
import { cardShade, blobMaterial, CARD_K } from "./cardshade";
import { NOINK } from "./ink";
import { CUES, FPS } from "../story/timestamps";
import { clamp01, GATE_POS, HACHI_SPOT, mix1, shotAtTime, smooth, WORK_ORIGIN, YARD_GATE, YARD_ORIGIN } from "../story/timeline";

interface Entry {
  cv: HTMLCanvasElement;
  tex: THREE.CanvasTexture;
  w: number;
  h: number;
}

export interface Req {
  key: string;
  w: number;
  h: number;
  k: number;
  draw: (p: Pen) => void;
  tex?: THREE.CanvasTexture;
}

const makeEntry = (w: number, h: number): Entry => {
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return { cv, tex, w, h };
};

const destroyEntry = (e: Entry) => {
  e.tex.dispose();
  e.cv.width = 0;
  e.cv.height = 0;
};

export const SU = 0.00192;

export class Pool {
  private live = new Map<string, Entry>();
  private free: Entry[] = [];
  private reqs: Req[] = [];
  private readonly maxTotal: number;
  private readonly maxFree: number;

  readonly blank: THREE.CanvasTexture;
  readonly bodyGeo: THREE.PlaneGeometry;
  readonly cardGeo: THREE.PlaneGeometry;

  constructor(maxTotal = 24, maxFree = 6) {
    this.maxTotal = maxTotal;
    this.maxFree = maxFree;

    const c = document.createElement("canvas");
    c.width = c.height = 2;
    this.blank = new THREE.CanvasTexture(c);

    this.bodyGeo = new THREE.PlaneGeometry(600 * SU, 1000 * SU);
    this.bodyGeo.translate(0, (975 - 500) * SU, 0);
    this.cardGeo = new THREE.PlaneGeometry(1, 1);
  }

  req(key: string, w: number, h: number, k: number, draw: (p: Pen) => void): Req {
    const r: Req = { key: `${w}x${h}|${key}`, w, h, k, draw };
    this.reqs.push(r);
    return r;
  }

  flush() {
    const want = new Map<string, Req[]>();
    for (const r of this.reqs) {
      const l = want.get(r.key);
      if (l) l.push(r);
      else want.set(r.key, [r]);
    }
    for (const [key, e] of this.live) {
      if (!want.has(key)) {
        this.live.delete(key);
        if (this.free.length < this.maxFree && this.live.size + this.free.length < this.maxTotal) {
          this.free.push(e);
        } else {
          destroyEntry(e);
        }
      }
    }
    for (const [key, rs] of want) {
      let e = this.live.get(key);
      if (!e) {
        const r = rs[0];
        const i = this.free.findIndex((x) => x.w === r.w && x.h === r.h);
        if (i >= 0) {
          e = this.free.splice(i, 1)[0];
        } else {
          while (this.free.length > 0 && this.live.size + this.free.length >= this.maxTotal) {
            destroyEntry(this.free.shift()!);
          }
          e = makeEntry(r.w, r.h);
        }
        const g = e.cv.getContext("2d")!;
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.clearRect(0, 0, e.w, e.h);
        g.setTransform(r.k, 0, 0, r.k, 0, 0);
        r.draw(new Pen(g));
        e.tex.needsUpdate = true;
        this.live.set(key, e);
      }
      for (const r of rs) r.tex = e.tex;
    }
    while (this.free.length > this.maxFree || this.live.size + this.free.length > this.maxTotal) {
      const evicted = this.free.shift();
      if (!evicted) break;
      destroyEntry(evicted);
    }
    this.reqs = [];
  }

  dispose() {
    for (const e of this.live.values()) destroyEntry(e);
    for (const e of this.free) destroyEntry(e);
    this.live.clear();
    this.free = [];
    this.reqs = [];
    const blankImg = this.blank.image as HTMLCanvasElement | undefined;
    this.blank.dispose();
    if (blankImg) {
      blankImg.width = 0;
      blankImg.height = 0;
    }
    this.bodyGeo.dispose();
    this.cardGeo.dispose();
  }
}

export class Actor {
  mesh: THREE.Mesh;
  mat: THREE.MeshLambertMaterial;
  dmat: THREE.MeshDepthMaterial;
  r: Req | null = null;
  private blank: THREE.Texture;

  constructor(parent: THREE.Object3D, pool: Pool) {
    this.blank = pool.blank;
    this.mat = cardShade(new THREE.MeshLambertMaterial({ map: this.blank, alphaTest: 0.5, side: THREE.DoubleSide }));
    this.mat.alphaToCoverage = false;
    this.dmat = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      map: this.blank,
      alphaTest: 0.5,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(pool.bodyGeo, this.mat);
    this.mesh.customDepthMaterial = this.dmat;
    this.mesh.onBeforeRender = (r) => {
      const rt = r.getRenderTarget();
      CARD_K.uPx.value = (rt ? rt.height : r.domElement.height) / 1080;
    };
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = true;
    this.mesh.visible = false;
    this.mesh.rotation.order = "YXZ";
    this.mesh.renderOrder = 1;
    this.mesh.layers.set(NOINK);
    parent.add(this.mesh);
  }
  bind() {
    const t = this.r?.tex;
    if (t) {
      this.mat.map = t;
      this.dmat.map = t;
    }
  }
  clearMap() {
    this.r = null;
    this.mat.map = this.blank;
    this.dmat.map = this.blank;
  }
  dispose() {
    this.clearMap();
    this.mesh.parent?.remove(this.mesh);
    this.mat.dispose();
    this.dmat.dispose();
  }
}

export class FxCard {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  soft: THREE.MeshBasicMaterial;
  blob: THREE.MeshBasicMaterial;
  r: Req | null = null;
  private blank: THREE.Texture;

  constructor(parent: THREE.Object3D, pool: Pool) {
    this.blank = pool.blank;
    this.mat = new THREE.MeshBasicMaterial({ map: this.blank, alphaTest: 0.5, side: THREE.DoubleSide });
    this.soft = new THREE.MeshBasicMaterial({ map: this.blank, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    this.blob = blobMaterial(this.blank);
    this.mesh = new THREE.Mesh(pool.cardGeo, this.mat);
    this.mesh.visible = false;
    this.mesh.layers.set(NOINK);
    parent.add(this.mesh);
  }
  use(soft: boolean, opacity = 1) {
    this.mesh.material = soft ? this.soft : this.mat;
    if (soft) this.soft.opacity = opacity;
  }
  bind() {
    const t = this.r?.tex;
    if (!t) return;
    if (this.r!.key.includes("|blob|")) {
      if (t.generateMipmaps) {
        t.generateMipmaps = false;
        t.minFilter = THREE.LinearFilter;
        t.needsUpdate = true;
      }
      this.blob.map = t;
      this.mesh.material = this.blob;
      this.mesh.renderOrder = 0.5;
    } else {
      this.mat.map = t;
      this.soft.map = t;
      this.mesh.renderOrder = 0;
    }
  }
  clearMap() {
    this.r = null;
    this.mat.map = this.blank;
    this.soft.map = this.blank;
    this.blob.map = this.blank;
  }
  dispose() {
    this.clearMap();
    this.mesh.parent?.remove(this.mesh);
    this.mat.dispose();
    this.soft.dispose();
    this.blob.dispose();
  }
}

export interface Place {
  key: string;
  draw: (p: Pen) => void;
  x: number;
  y: number;
  z: number;
  scale?: number;
  mirror?: boolean;
  size: [number, number, number];
}

export interface FxPlace {
  key: string;
  cw: number;
  ch: number;
  draw: (p: Pen) => void;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  flat?: boolean;
  rot?: number;
  soft?: boolean;
  opacity?: number;
}

export interface Stage {
  places: Place[];
  fx: FxPlace[];
}

const hh = (i: number, s = 0) => {
  const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const q = (v: number, n = 45) => Math.round(v * n) / n;
const hhColor = (c: [number, number, number], k: number) =>
  "#" +
  c
    .map((v) => {
      const val = clamp01(1 - (1 - v) * k);
      const srgb = val <= 0.0031308 ? 12.92 * val : 1.055 * val ** (1 / 2.4) - 0.055;
      return Math.round(255 * srgb)
        .toString(16)
        .padStart(2, "0");
    })
    .join("");

const LID = [0.5, 1, 1, 0.5];
const lidAt = (t: number, i: number) => {
  const f = Math.round(t * FPS);
  let s = Math.round(-50 * hh(i, 9));
  for (let n = 0; s <= f && n < 500; n++) {
    const k = f - s;
    if (k >= 0 && k < 4) return LID[k];
    s += Math.round(24 + 54 * hh(i * 31 + n, 13));
  }
  return 0;
};

const tier = (d: number): [number, number, number] =>
  d < 3.6 ? [900, 1500, 1.5] : d < 8 ? [600, 1000, 1.0] : [360, 600, 0.6];

const _tmp = new THREE.Vector3();
const sideMirror = (vx: number, vz: number, camRight: THREE.Vector3) => vx * camRight.x + vz * camRight.z < 0;
const light2D = (sun: THREE.Vector3, right: THREE.Vector3, mirror: boolean) => {
  const sx = sun.dot(right) * (mirror ? -1 : 1);
  const sy = -sun.y;
  return Math.round(Math.atan2(sy, sx) / (Math.PI / 4)) * (Math.PI / 4);
};

function addBlob(out: Stage, x: number, y: number, z: number, sun: THREE.Vector3, sc = 1, tail = true) {
  const hl = Math.hypot(sun.x, sun.z) || 1;
  const ox = -sun.x / hl;
  const oz = -sun.z / hl;
  const rot = Math.atan2(-ox, -oz);
  if (tail) {
    const el = Math.asin(Math.min(0.99, Math.max(0.14, sun.y)));
    const len = Math.min(2.2, Math.max(0.55, 1.4 / Math.tan(el))) * sc;
    const h = len + 0.5 * sc;
    const c = 0.28 * h;
    const tc = hhColor([0.42, 0.44, 0.62], 0.9);
    out.fx.push({
      key: `blob|shadow|${tc}`,
      cw: 128,
      ch: 256,
      draw: (p) => fxShadow(p, tc),
      x: x + ox * c,
      y: y + 0.015,
      z: z + oz * c,
      w: 0.65 * sc,
      h,
      flat: true,
      rot,
    });
  }
  const cc = hhColor([0.2, 0.21, 0.33], 0.95);
  out.fx.push({
    key: `blob|contact|${cc}`,
    cw: 128,
    ch: 128,
    draw: (p) => fxContact(p, cc),
    x: x + ox * 0.02 * sc,
    y: y + 0.02,
    z: z + oz * 0.02 * sc,
    w: 0.48 * sc,
    h: 0.38 * sc,
    flat: true,
    rot,
  });
}

function addHuman(
  out: Stage,
  camPos: THREE.Vector3,
  camRight: THREE.Vector3,
  sun: THREE.Vector3,
  id: number,
  okey: string,
  o: Outfit,
  x: number,
  y: number,
  z: number,
  opts: HumanOpts,
  scale = 1,
  mirror = false,
) {
  const d = camPos.distanceTo(_tmp.set(x, y + 1.0, z)) / scale;
  const [w, h, k] = tier(d);
  const light = light2D(sun, camRight, mirror);
  const full: HumanOpts = {
    ...opts,
    light,
    seed: ((id * 5 + 3) % 7) + 1,
    phase: opts.phase !== undefined ? q(opts.phase, 36) : undefined,
    wave: opts.wave !== undefined ? q(opts.wave, 20) : undefined,
    clap: opts.clap !== undefined ? q(opts.clap, 20) : undefined,
  };
  const key = `H|${okey}|${JSON.stringify(full)}`;
  out.places.push({
    key,
    x,
    y,
    z,
    scale,
    mirror,
    size: [w, h, k],
    draw: (p) => drawHuman(p, o, full),
  });
  addBlob(out, x, y, z, sun, scale * 0.95);
}

function addHachiko(
  out: Stage,
  camPos: THREE.Vector3,
  camRight: THREE.Vector3,
  sun: THREE.Vector3,
  x: number,
  y: number,
  z: number,
  opts: HachiOpts,
  scale = 0.85,
  mirror = false,
) {
  const d = camPos.distanceTo(_tmp.set(x, y + 0.6, z)) / scale;
  const [w, h, k] = tier(d);
  const light = light2D(sun, camRight, mirror);
  const full: HachiOpts = {
    ...opts,
    light,
    phase: opts.phase !== undefined ? q(opts.phase, 36) : undefined,
    tailWag: opts.tailWag !== undefined ? q(opts.tailWag, 24) : 0,
    noseTwitch: opts.noseTwitch !== undefined ? q(opts.noseTwitch, 20) : 0,
    earPerk: opts.earPerk !== undefined ? q(opts.earPerk, 16) : 0,
  };
  const key = `HACHI|${JSON.stringify(full)}`;
  out.places.push({
    key,
    x,
    y,
    z,
    scale,
    mirror,
    size: [w, h, k],
    draw: (p) => drawHachiko(p, full),
  });
  addBlob(out, x, y, z, sun, scale * 0.78);
}

/** Build all animated characters & 2D effects synced directly to time `t` */
export function buildStageAt(
  t: number,
  camPos: THREE.Vector3,
  camRight: THREE.Vector3,
  sun: THREE.Vector3,
): Stage {
  const out: Stage = { places: [], fx: [] };
  const shot = shotAtTime(t);
  const hBlink = lidAt(t, 1);

  // ---- Shot 1 (0.00..6.88s): Hook — Hachiko outside Shibuya as clock strikes 3:00 ----
  if (shot.id === 1) {
    const walkU = smooth((t - 2.3) / 1.8);
    const hx = mix1(0.15, HACHI_SPOT[0], walkU);
    const hz = mix1(-2.4, HACHI_SPOT[2], walkU);
    const walking = t >= 2.25 && t < 4.15;
    addHachiko(
      out,
      camPos,
      camRight,
      sun,
      hx,
      0,
      hz,
      {
        pose: walking ? "trot" : "sit",
        side: walking,
        phase: walking ? (t * 2.2) % 1 : 0,
        blink: hBlink,
        earPerk: t >= CUES.CLOCK_STRIKE_1 ? 0.55 : 0.1,
        aged: true,
      },
      0.86,
      walking ? sideMirror(HACHI_SPOT[0] - 0.15, HACHI_SPOT[2] + 2.4, camRight) : false,
    );
    // Clock chime sparkle burst right on "three" (1.28s)
    if (t >= CUES.CLOCK_STRIKE_1 && t < CUES.CLOCK_STRIKE_1 + 0.55) {
      const u = q((t - CUES.CLOCK_STRIKE_1) / 0.55, 24);
      out.fx.push({ key: `burst${u}`, cw: 500, ch: 500, draw: (p) => fxBurst(p, u), x: 0.45, y: 5.95, z: -9.1, w: 1.5, h: 1.5 });
    }
    // Commuters passing silently through gate ("for a man who never returned")
    for (let i = 0; i < 4; i++) {
      const cyc = ((t * 0.25 + i * 0.27) % 1);
      const cz = mix1(-9.6, -2.5, cyc);
      const cx = (i % 2 ? -1 : 1) * (1.2 + i * 0.55);
      addHuman(out, camPos, camRight, sun, 10 + i, `c${i}`, commuterOutfit(i), cx, 0, cz, {
        mode: "walk",
        phase: (t * 1.4 + i * 0.3) % 1,
        expr: "neutral",
        blink: lidAt(t, 10 + i),
      });
    }
  }

  // ---- Shot 2 (6.88..17.155s): 1924 Adoption + Warm Morning Walk to Ticket Gate ----
  if (shot.id === 2) {
    if (t < CUES.MORNING_WALK) {
      // Adoption moment: Professor crouching warmly beside golden puppy Hachiko
      addHuman(out, camPos, camRight, sun, 20, "prof", PROFESSOR, -2.2, 0, -2.8, {
        mode: "crouch",
        expr: "kind",
        facing: 1,
        blink: lidAt(t, 20),
        prop: "briefcase",
      });
      addHachiko(
        out,
        camPos,
        camRight,
        sun,
        -1.15,
        0,
        -2.6,
        { pose: "sit", puppy: true, blink: hBlink, tailWag: t, pant: true },
        0.58,
      );
    } else {
      // Morning walk up to the open ticket gate (12.48..14.96) + wait for afternoon train (15.39..17.15)
      const u = smooth((t - CUES.MORNING_WALK) / 2.5);
      const px = mix1(-1.8, -0.35, u);
      const pz = mix1(-2.8, -8.3, u);
      const walking = t < 15.05;
      addHuman(out, camPos, camRight, sun, 20, "prof", PROFESSOR, px, 0, pz, {
        mode: walking ? "walk" : "stand",
        phase: walking ? (t * 1.6) % 1 : 0,
        expr: "smile",
        wave: t >= 14.4 && t < 16.2 ? t - 14.4 : 0,
        prop: "briefcase",
        blink: lidAt(t, 20),
      });
      const hx = mix1(-0.95, 0.85, u);
      const hz = mix1(-2.6, -6.0, u);
      addHachiko(
        out,
        camPos,
        camRight,
        sun,
        hx,
        0,
        hz,
        {
          pose: walking ? "trot" : "sit",
          side: false,
          phase: walking ? (t * 2.1) % 1 : 0,
          puppy: true,
          blink: hBlink,
          tailWag: t,
          earPerk: 0.4,
        },
        0.66,
      );
    }
  }

  // ---- Shot 3 (17.155..22.755s): Spring Day -> Sudden Stroke at Work -> Empty Departing Train ----
  if (shot.id === 3) {
    if (t >= 18.9 && t < 21.35) {
      // Shot 3b: Professor Ueno suffers sudden stroke at the University Courtyard
      const walkU = smooth((t - 18.9) / 1.2);
      const px = WORK_ORIGIN[0] + mix1(-1.4, 0.0, walkU);
      const pz = WORK_ORIGIN[2] - 0.8;
      const isStroke = t >= 20.1 && t < 20.82;
      const isFallen = t >= 20.82;
      addHuman(
        out,
        camPos,
        camRight,
        sun,
        20,
        "profWork",
        PROFESSOR,
        px,
        0,
        pz,
        {
          mode: isFallen ? "fallen" : isStroke ? "stroke" : "walk",
          phase: (t * 1.5) % 1,
          expr: isStroke || isFallen ? "shock" : "neutral",
          prop: "briefcase",
          side: !isStroke && !isFallen,
          blink: isFallen ? 1 : lidAt(t, 20),
        },
        1,
        !isStroke && !isFallen ? sideMirror(1.4, 0, camRight) : false,
      );
      if (t >= CUES.STROKE_HIT - 0.15 && t < CUES.STROKE_HIT + 0.65) {
        const u = q(clamp01((t - (CUES.STROKE_HIT - 0.15)) / 0.8), 24);
        out.fx.push({
          key: `strokeBurst${u}`,
          cw: 500,
          ch: 500,
          draw: (p) => fxBurst(p, u, "#ffbf6b", 12, 35, 195),
          x: px,
          y: 1.15,
          z: pz - 0.1,
          w: 1.45,
          h: 1.45,
        });
      }
    } else {
      // Shot 3a (waiting in spring) & 3c (alone watching empty departing train through open gate)
      addHachiko(
        out,
        camPos,
        camRight,
        sun,
        HACHI_SPOT[0],
        0,
        HACHI_SPOT[2],
        { pose: "sit", blink: hBlink, earPerk: t < 19.2 ? 0.65 : -0.15, look: 0 },
        0.84,
      );
    }
  }

  // ---- Shot 4 (22.755..29.02s): Suburban Yard Escape -> Trotting & Slide Back onto Plaza ----
  if (shot.id === 4) {
    if (t < 26.35) {
      // Suburban Yard: Hachiko sits near stepping stones, gate swings OUTWARD, then sprints cleanly through!
      const startX = YARD_ORIGIN[0] - 0.15;
      const startZ = YARD_ORIGIN[2] + 0.15;
      const endX = YARD_GATE[0] + 0.35;
      const endZ = YARD_GATE[2] - 3.6;
      const esc = smooth((t - CUES.YARD_ESCAPE) / 1.0);
      const hx = mix1(startX, endX, esc);
      const hz = mix1(startZ, endZ, esc);
      const running = t >= CUES.YARD_ESCAPE;
      addHachiko(
        out,
        camPos,
        camRight,
        sun,
        hx,
        0,
        hz,
        {
          pose: running ? "trot" : "sit",
          side: running,
          phase: running ? (t * 3.1) % 1 : 0,
          blink: hBlink,
          earPerk: running ? 0.6 : 0.25,
        },
        0.84,
        running ? sideMirror(endX - startX, endZ - startZ, camRight) : false,
      );
      if (t >= CUES.YARD_ESCAPE && t < CUES.YARD_ESCAPE + 0.8) {
        const u = q((t - CUES.YARD_ESCAPE) / 0.8, 20);
        out.fx.push({ key: `puff${u}`, cw: 300, ch: 300, draw: (p) => fxPuff(p, u), x: YARD_GATE[0] + 0.05, y: 0.35, z: YARD_GATE[2] - 0.25, w: 1.3, h: 1.3, soft: true });
      }
    } else {
      // Slide back onto Shibuya brick plaza!
      const trotU = smooth((t - 26.35) / 1.35);
      const startX = -4.2;
      const startZ = -2.1;
      const hx = mix1(startX, HACHI_SPOT[0], trotU);
      const hz = mix1(startZ, HACHI_SPOT[2], trotU);
      const sliding = t >= 27.35 && t < 28.05;
      addHachiko(
        out,
        camPos,
        camRight,
        sun,
        hx,
        0,
        hz,
        {
          pose: sliding ? "slide" : t < 27.35 ? "trot" : "sit",
          side: t < 28.05,
          phase: (t * 3.1) % 1,
          blink: hBlink,
          earPerk: 0.5,
        },
        0.86,
        t < 28.05 ? sideMirror(HACHI_SPOT[0] - startX, HACHI_SPOT[2] - startZ, camRight) : false,
      );
      if (t >= 27.35 && t < 28.25) {
        const u = q((t - 27.35) / 0.9, 20);
        out.fx.push({ key: `puffS${u}`, cw: 300, ch: 300, draw: (p) => fxPuff(p, u), x: hx - 0.5, y: 0.3, z: hz + 0.25, w: 1.35, h: 1.35, soft: true });
      }
    }
  }

  // ---- Shot 5 (29.02..38.46s): 03:00 Vigil + Stern Worker Chasing Him Away ----
  if (shot.id === 5) {
    const dodge = t >= CUES.SHOO_BURST ? Math.sin(smooth((t - CUES.SHOO_BURST) / 1.4) * Math.PI) * 1.15 : 0;
    addHachiko(
      out,
      camPos,
      camRight,
      sun,
      HACHI_SPOT[0] + dodge,
      0,
      HACHI_SPOT[2] + dodge * 0.4,
      {
        pose: dodge > 0.2 ? "trot" : "sit",
        side: dodge > 0.2,
        phase: (t * 2.5) % 1,
        blink: hBlink,
        look: Math.sin(t * 2.6) > 0 ? 1 : -1,
      },
      0.86,
      dodge > 0.2 ? sideMirror(1, 0.4, camRight) : false,
    );
    if (t >= CUES.CLOCK_STRIKE_2 && t < CUES.CLOCK_STRIKE_2 + 0.5) {
      const u = q((t - CUES.CLOCK_STRIKE_2) / 0.5, 24);
      out.fx.push({ key: `burst2${u}`, cw: 500, ch: 500, draw: (p) => fxBurst(p, u), x: 0.4, y: 5.95, z: -9.1, w: 1.4, h: 1.4 });
    }
    // Commuters exiting ticket gate (29.5..34.0)
    for (let i = 0; i < 5; i++) {
      const cyc = ((t * 0.34 + i * 0.21) % 1);
      addHuman(out, camPos, camRight, sun, 30 + i, `cm${i}`, commuterOutfit(i + 1), (i % 2 ? -1 : 1) * (0.7 + i * 0.55), 0, mix1(GATE_POS[2], -1.8, cyc), {
        mode: "walk",
        phase: (t * 1.6 + i * 0.35) % 1,
        expr: "neutral",
        blink: lidAt(t, 30 + i),
      });
    }
    // Stern Station Worker trying to shoo Hachiko off (33.90..38.46)
    if (t >= CUES.WORKER_SHOO - 0.1) {
      addHuman(out, camPos, camRight, sun, 50, "worker", WORKER, -0.35, 0, -5.05, {
        mode: "shoo",
        phase: (t * 1.4) % 1,
        expr: "stern",
        facing: 1,
        prop: "broom",
        blink: lidAt(t, 50),
      });
      const cu = q((t * 1.4) % 1, 20);
      out.fx.push({ key: `creak${cu}`, cw: 300, ch: 300, draw: (p) => fxCreak(p, cu), x: -0.35, y: 2.05, z: -5.05, w: 0.72, h: 0.72 });
    }
  }

  // ---- Shot 6 (38.46..44.835s): Commuters Glance Between Pocket Watch & Express ----
  if (shot.id === 6) {
    addHachiko(
      out,
      camPos,
      camRight,
      sun,
      HACHI_SPOT[0],
      0,
      HACHI_SPOT[2],
      { pose: "sit", blink: hBlink, earPerk: 0.65, tailWag: t * 0.6 },
      0.86,
    );
    const glance = Math.sin(t * 3.1) > 0 ? 1 : -1;
    for (const [idx, cx, cz] of [
      [0, -0.65, -5.2],
      [1, 2.55, -5.6],
      [2, -1.75, -6.8],
    ] as const) {
      addHuman(out, camPos, camRight, sun, 40 + idx, `cw${idx}`, commuterOutfit(idx + 2), cx, 0, cz, {
        mode: "stand",
        expr: idx === 0 ? "shock" : "smile",
        look: idx === 0 ? glance : -glance,
        blink: lidAt(t, 40 + idx),
      });
    }
  }

  // ---- Shot 7 (44.835..50.755s): Blazing Summer Heat -> Winter Snow -> Nine Years Unmoved ----
  if (shot.id === 7) {
    const isSummer = t < 46.05;
    const isWinter = t >= 46.05 && t < 47.65;
    addHachiko(
      out,
      camPos,
      camRight,
      sun,
      HACHI_SPOT[0],
      0,
      HACHI_SPOT[2],
      {
        pose: "sit",
        blink: hBlink,
        pant: isSummer,
        snowDusted: isWinter,
        aged: t >= CUES.NINE_YEARS,
        earPerk: isWinter ? -0.25 : 0.2,
      },
      0.86,
    );
    if (isSummer) {
      for (const sx of [0.2, 2.15]) {
        const ph = q((t * 1.2 + sx) % 1, 20);
        out.fx.push({ key: `heat${ph}`, cw: 400, ch: 300, draw: (p) => fxHeatShimmer(p, ph), x: sx, y: 1.05, z: -4.2, w: 1.2, h: 1.1, soft: true, opacity: 0.8 });
      }
    }
    if (t >= CUES.NINE_YEARS) {
      // Rapid time-lapse commuters blurring past unmoved Hachiko over 9 years
      for (let i = 0; i < 6; i++) {
        const cyc = ((t * 0.85 + i * 0.17) % 1);
        const goRight = i % 2 === 1;
        addHuman(out, camPos, camRight, sun, 60 + i, `yr${i}`, commuterOutfit(i), mix1(-4.5, 4.8, goRight ? cyc : 1 - cyc), 0, -6.4 - (i % 3) * 0.8, {
          mode: "walk",
          phase: (t * 2.8 + i * 0.25) % 1,
          expr: "neutral",
          side: true,
          blink: 0,
        }, 1, sideMirror(goRight ? 1 : -1, 0, camRight));
      }
    }
  }

  // ---- Shot 8 (50.755..64.36s): Twilight Blue Close-Up (Twitching Nose & Ears, Wavy Scent Trails, Express Rumble, Sliding Doors) ----
  if (shot.id === 8) {
    const close = t >= CUES.SCENT_TRAILS - 0.2 && t < CUES.SLIDING_DOOR + 0.1;
    addHachiko(
      out,
      camPos,
      camRight,
      sun,
      HACHI_SPOT[0],
      0,
      HACHI_SPOT[2],
      {
        pose: close ? "closeup" : "sit",
        blink: hBlink,
        noseTwitch: t,
        earPerk: t >= CUES.SLIDING_DOOR ? 0.85 : 0.25 + 0.35 * Math.sin(t * 4.5),
        hopeful: t >= CUES.SLIDING_DOOR,
        aged: true,
      },
      close ? 0.88 : 0.86,
    );
    // Wavy painterly scent trails drifting past Hachiko's twitching nose
    if (t >= CUES.SCENT_TRAILS - 0.1 && t < CUES.SLIDING_DOOR + 0.4) {
      for (let s = 0; s < 3; s++) {
        const u = ((t * 0.65 + s * 0.33) % 1);
        const ph = q(u, 24);
        out.fx.push({
          key: `scent${s % 2}|${ph}`,
          cw: 600,
          ch: 280,
          draw: (p) => fxScentTrail(p, ph, s),
          x: HACHI_SPOT[0] + 0.25 - u * 0.9,
          y: 0.72 + s * 0.16,
          z: HACHI_SPOT[2] + 0.65,
          w: 1.45,
          h: 0.65,
          soft: true,
          opacity: Math.sin(u * Math.PI) * 0.9,
        });
      }
    }
    // Train rumble vibration rings pulsing past from tracks
    if (t >= CUES.EXPRESS_RUMBLE - 0.15 && t < CUES.SLIDING_DOOR + 0.6) {
      const u = q((t * 1.45) % 1, 24);
      out.fx.push({
        key: `vib${u}`,
        cw: 600,
        ch: 400,
        draw: (p) => fxVibration(p, u),
        x: 0.35,
        y: 1.35,
        z: -9.8,
        w: 3.4,
        h: 2.2,
        soft: true,
        opacity: 0.78,
      });
    }
  }

  // ---- Shot 9 (64.36..70.44s): Snap Back to Daylight — Newspaper & Crowds Gathering with Treats ----
  if (shot.id === 9) {
    addHachiko(
      out,
      camPos,
      camRight,
      sun,
      HACHI_SPOT[0],
      0,
      HACHI_SPOT[2],
      { pose: "sit", blink: hBlink, tailWag: t * 1.2, pant: t >= CUES.STRANGERS_TREATS, earPerk: 0.55, aged: true },
      0.86,
    );
    if (t >= CUES.STRANGERS_TREATS - 0.2) {
      const crowdSpots: [number, number, number, boolean][] = [
        [0, -0.35, -4.75, true],
        [1, 2.5, -4.95, true],
        [2, -1.65, -5.8, false],
        [3, 3.25, -6.1, false],
        [4, 0.25, -6.8, true],
      ];
      for (const [idx, cx, cz, hasTreat] of crowdSpots) {
        const o = commuterOutfit(idx + 3);
        addHuman(out, camPos, camRight, sun, 70 + idx, `tr${idx}`, o, cx, 0, cz, {
          mode: "stand",
          expr: idx % 2 ? "grin" : "smile_closed",
          prop: hasTreat ? "treats" : null,
          facing: cx < HACHI_SPOT[0] ? 1 : -1,
          blink: lidAt(t, 70 + idx),
        }, o.build === "kid" ? 0.78 : 1);
      }
      const bu = q((t - CUES.STRANGERS_TREATS) % 0.85, 20);
      out.fx.push({ key: `burstT${bu}`, cw: 500, ch: 500, draw: (p) => fxBurst(p, bu, "#ffe896", 8, 30, 150), x: HACHI_SPOT[0], y: 1.45, z: HACHI_SPOT[2], w: 1.0, h: 1.0, soft: true, opacity: 0.75 });
    }
  }

  // ---- Shot 10 & 11 (70.44..82.49s): Statue Unveiling & Heroic Finale ----
  if (shot.id === 10 || shot.id === 11) {
    addHachiko(
      out,
      camPos,
      camRight,
      sun,
      HACHI_SPOT[0],
      0,
      HACHI_SPOT[2],
      { pose: "sit", blink: hBlink, earPerk: 0.45, tailWag: shot.id === 10 ? t * 0.7 : t * 0.25, aged: true },
      0.86,
    );
    if (shot.id === 10) {
      // Former stern worker + commuters clapping warmly around the bronze statue unveiling!
      const cl = t >= CUES.CLOTH_DROP_START ? t : 0;
      addHuman(out, camPos, camRight, sun, 50, "workerHappy", WORKER, -0.5, 0, -5.2, {
        mode: "stand",
        expr: "grin",
        clap: cl || 1.2,
        facing: 1,
        blink: lidAt(t, 50),
      });
      for (const [idx, cx, cz] of [
        [0, 4.1, -5.3],
        [1, -1.75, -6.3],
        [2, 3.85, -6.8],
      ] as const) {
        addHuman(out, camPos, camRight, sun, 80 + idx, `unv${idx}`, commuterOutfit(idx), cx, 0, cz, {
          mode: "stand",
          expr: "smile_closed",
          clap: cl || 1.5 + idx * 0.3,
          facing: cx < 2 ? 1 : -1,
          blink: lidAt(t, 80 + idx),
        });
      }
      if (t >= CUES.CLOTH_DROP_END - 0.3 && t < CUES.CLOTH_DROP_END + 0.6) {
        const u = q(clamp01((t - (CUES.CLOTH_DROP_END - 0.3)) / 0.9), 20);
        out.fx.push({ key: `burstU${u}`, cw: 500, ch: 500, draw: (p) => fxBurst(p, u, "#ffdf78", 12, 40, 210), x: 2.65, y: 1.55, z: -4.4, w: 1.5, h: 1.5, soft: true, opacity: 0.9 });
      }
    }
  }

  return out;
}
