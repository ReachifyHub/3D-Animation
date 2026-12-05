export const INK = "#241726";
export const SKIN = "#ffe2c2";
const WHITE = "#ffffff";
const MOUTH = "#5a1e28";
const TONGUE = "#e86e78";
type C3 = [number, number, number];
const SH_SKIN: C3 = [0.96, 0.86, 0.84];
const SH_CLOTH: C3 = [0.64, 0.66, 0.74];
const SH_FELT: C3 = [0.62, 0.62, 0.7];
const SH_FUR: C3 = [0.78, 0.64, 0.62];

export type Build = "adult" | "stout" | "kid";
export type HatKind = "fedora" | "cap_rail" | "hair" | "bun" | "flatcap" | null;
export interface Outfit {
  jacket: string;
  pants: string;
  boots: string;
  hat?: HatKind;
  buttons?: string;
  moustache?: string;
  skin?: string;
  cap?: string;
  hair?: string;
  kimono?: string;
  obi?: string;
  build?: Build;
}

type P2 = [number, number];
const rad = (d: number) => (d * Math.PI) / 180;
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

export const mul = (c: string, m: C3) => {
  const n = parseInt(c.slice(1), 16);
  const ch = (v: number, k: number) => Math.min(255, Math.round(v * k)).toString(16).padStart(2, "0");
  return `#${ch((n >> 16) & 255, m[0])}${ch((n >> 8) & 255, m[1])}${ch(n & 255, m[2])}`;
};
export const shade = (c: string, k: number) => mul(c, [k, k, k]);
export const mix = (a: string, b: string, t: number) => {
  const A = parseInt(a.slice(1), 16);
  const B = parseInt(b.slice(1), 16);
  const ch = (s: number) =>
    Math.round(((A >> s) & 255) * (1 - t) + ((B >> s) & 255) * t)
      .toString(16)
      .padStart(2, "0");
  return `#${ch(16)}${ch(8)}${ch(0)}`;
};
const rnd = (seed: number, k: number) => {
  const x = Math.sin(seed * 127.1 + k * 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const rotPts = (pts: P2[], a: number, cx: number, cy: number): P2[] =>
  pts.map(([x, y]) => [
    cx + (x - cx) * Math.cos(a) - (y - cy) * Math.sin(a),
    cy + (x - cx) * Math.sin(a) + (y - cy) * Math.cos(a),
  ]);
const rotAbout = (q: P2, a: number, c: P2): P2 => rotPts([q], a, c[0], c[1])[0];
const curve = (a: P2, k: P2, b: P2, n = 10): P2[] => {
  const c: P2 = [2 * k[0] - (a[0] + b[0]) / 2, 2 * k[1] - (a[1] + b[1]) / 2];
  const out: P2[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const s = 1 - t;
    out.push([s * s * a[0] + 2 * s * t * c[0] + t * t * b[0], s * s * a[1] + 2 * s * t * c[1] + t * t * b[1]]);
  }
  return out;
};

export const PROFESSOR: Outfit = {
  jacket: "#7d5b44",
  pants: "#473c36",
  boots: "#281c16",
  hat: "fedora",
  cap: "#5e4637",
  buttons: "#d9b76a",
  moustache: "#443026",
  skin: "#f7cfa8",
};

export const WORKER: Outfit = {
  jacket: "#2c384e",
  pants: "#252c3b",
  boots: INK,
  hat: "cap_rail",
  cap: "#232d42",
  buttons: "#e6c35c",
  moustache: "#2b201c",
  skin: "#efc198",
  build: "stout",
};

export const commuterOutfit = (v: number): Outfit => {
  const coats = ["#3c5270", "#6a4854", "#4f5c45", "#6c5844", "#454a5c", "#7d4f48"];
  const skins = ["#f7cfa8", "#f3c49b", "#edd1b6", "#e4b88f"];
  const isKimono = v % 3 === 1;
  return isKimono
    ? {
        jacket: coats[v % coats.length],
        kimono: ["#b6545f", "#4a6fa0", "#7c659e", "#5b8464"][v % 4],
        obi: "#d8ad56",
        pants: "#3a3538",
        boots: "#5c412f",
        hat: "bun",
        hair: "#241d26",
        skin: skins[v % skins.length],
      }
    : {
        jacket: coats[v % coats.length],
        pants: "#363842",
        boots: "#261d19",
        hat: v % 2 === 0 ? "fedora" : "flatcap",
        cap: ["#4a4644", "#5c4a3c", "#3a3e48"][v % 3],
        hair: "#2b2226",
        skin: skins[v % skins.length],
        build: v % 5 === 4 ? "kid" : "adult",
      };
};

export class Pen {
  g: CanvasRenderingContext2D;
  ol = 10;
  rot: number[] | null = null;
  constructor(g: CanvasRenderingContext2D) {
    this.g = g;
  }
  P(x: number, y: number): P2 {
    if (!this.rot) return [x, y];
    const r = this.rot;
    const a = r[0];
    const cx = r[1];
    const cy = r[2];
    const dx = r.length > 3 ? r[3] : 0;
    const dy = r.length > 4 ? r[4] : 0;
    const c = Math.cos(a);
    const s = Math.sin(a);
    return [cx + (x - cx) * c - (y - cy) * s + dx, cy + (x - cx) * s + (y - cy) * c + dy];
  }
  path(pts: P2[], close: boolean) {
    const g = this.g;
    g.beginPath();
    pts.forEach((p, i) => {
      const [x, y] = this.P(p[0], p[1]);
      if (i) g.lineTo(x, y);
      else g.moveTo(x, y);
    });
    if (close) g.closePath();
  }
  poly(pts: P2[], fill: string | null, ol?: number) {
    const g = this.g;
    const w = ol ?? this.ol;
    this.path(pts, true);
    if (fill) {
      g.fillStyle = fill;
      g.fill();
    }
    if (w) {
      g.lineWidth = w;
      g.strokeStyle = INK;
      g.lineJoin = "round";
      g.stroke();
    }
  }
  ell(cx: number, cy: number, rx: number, ry: number, fill: string | null, ol?: number, a0 = 0, a1 = 360, rot = 0) {
    this.poly(ellPts(cx, cy, rx, ry, a0, a1, rot), fill, ol);
  }
  line(pts: P2[], fill: string, w: number, ink = true) {
    const g = this.g;
    g.lineCap = "round";
    g.lineJoin = "round";
    if (ink) {
      this.path(pts, false);
      g.strokeStyle = INK;
      g.lineWidth = w + 2 * this.ol * 0.9;
      g.stroke();
    }
    this.path(pts, false);
    g.strokeStyle = fill;
    g.lineWidth = w;
    g.stroke();
  }
  stroke(pts: P2[], w: number, fill = INK) {
    const g = this.g;
    g.lineCap = "round";
    g.lineJoin = "round";
    this.path(pts, false);
    g.strokeStyle = fill;
    g.lineWidth = w;
    g.stroke();
  }
  arc(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, w: number, fill = INK) {
    const pts: P2[] = [];
    for (let i = 0; i <= 24; i++) {
      pts.push([cx + rx * Math.cos(rad(a0 + ((a1 - a0) * i) / 24)), cy + ry * Math.sin(rad(a0 + ((a1 - a0) * i) / 24))]);
    }
    this.stroke(pts, w, fill);
  }
  dot(cx: number, cy: number, r: number, fill = INK) {
    const [x, y] = this.P(cx, cy);
    this.g.beginPath();
    this.g.arc(x, y, r, 0, Math.PI * 2);
    this.g.fillStyle = fill;
    this.g.fill();
  }
  clip(pts: P2[], fn: () => void) {
    const g = this.g;
    g.save();
    this.path(pts, true);
    g.clip();
    fn();
    g.restore();
  }
  shadedFill(pts: P2[], base: string, shadow: string, light: number, R: number, shift = 0.45, r0 = 1.05, r1 = 1.25) {
    const g = this.g;
    const n = pts.length;
    let cx = 0;
    let cy = 0;
    for (const [x, y] of pts) {
      cx += x / n;
      cy += y / n;
    }
    const [gx, gy] = this.P(cx + Math.cos(light) * shift * R, cy + Math.sin(light) * shift * R);
    const gr = g.createRadialGradient(gx, gy, 0, gx, gy, r1 * R);
    gr.addColorStop(0, base);
    gr.addColorStop(r0 / r1, base);
    gr.addColorStop(1, shadow);
    this.path(pts, true);
    g.fillStyle = gr;
    g.fill();
  }
  gradFill(pts: P2[], base: string, shadow: string, light: number, flat = 0.22) {
    const g = this.g;
    const dx = Math.cos(light);
    const dy = Math.sin(light);
    const n = pts.length;
    let cx = 0;
    let cy = 0;
    let lo = Infinity;
    let hi = -Infinity;
    for (const [x, y] of pts) {
      cx += x / n;
      cy += y / n;
      const d = x * dx + y * dy;
      lo = Math.min(lo, d);
      hi = Math.max(hi, d);
    }
    const dc = cx * dx + cy * dy;
    const [ax, ay] = this.P(cx + dx * (hi - dc), cy + dy * (hi - dc));
    const [bx, by] = this.P(cx + dx * (lo - dc), cy + dy * (lo - dc));
    const gr = g.createLinearGradient(ax, ay, bx, by);
    gr.addColorStop(0, base);
    gr.addColorStop(flat, base);
    gr.addColorStop(1, shadow);
    this.path(pts, true);
    g.fillStyle = gr;
    g.fill();
  }
  inkRing(pts: P2[], w0: number, thick: number, k = 0.45, col = INK) {
    const n = pts.length;
    let cx = 0;
    let cy = 0;
    for (const [x, y] of pts) {
      cx += x / n;
      cy += y / n;
    }
    const out: P2[] = [];
    const inn: P2[] = [];
    pts.forEach((q, i) => {
      const a = pts[(i + n - 1) % n];
      const b = pts[(i + 1) % n];
      let nx = b[1] - a[1];
      let ny = a[0] - b[0];
      const l = Math.hypot(nx, ny) || 1;
      nx /= l;
      ny /= l;
      const h = 0.5 * w0 * (1 + k * Math.cos(Math.atan2(q[1] - cy, q[0] - cx) - thick));
      out.push([q[0] + nx * h, q[1] + ny * h]);
      inn.push([q[0] - nx * h, q[1] - ny * h]);
    });
    const g = this.g;
    const trace = (r: P2[]) => {
      r.forEach(([x0, y0], i) => {
        const [x, y] = this.P(x0, y0);
        if (i) g.lineTo(x, y);
        else g.moveTo(x, y);
      });
      g.closePath();
    };
    g.beginPath();
    trace(out);
    trace(inn.reverse());
    g.fillStyle = col;
    g.fill("evenodd");
  }
  band(pts: P2[], fill: string, w: number, rim: number, cap: CanvasLineCap = "butt") {
    const g = this.g;
    g.lineCap = cap;
    g.lineJoin = "round";
    this.path(pts, false);
    g.strokeStyle = INK;
    g.lineWidth = w + 2 * rim;
    g.stroke();
    this.path(pts, false);
    g.strokeStyle = fill;
    g.lineWidth = w;
    g.stroke();
    g.lineCap = "round";
  }
}

const ellPts = (cx: number, cy: number, rx: number, ry: number, a0 = 0, a1 = 360, rot = 0, n = 40): P2[] => {
  const r = rad(rot);
  const pts: P2[] = [];
  for (let i = 0; i <= n; i++) {
    const a = rad(a0 + ((a1 - a0) * i) / n);
    const x = rx * Math.cos(a);
    const y = ry * Math.sin(a);
    pts.push([cx + x * Math.cos(r) - y * Math.sin(r), cy + x * Math.sin(r) + y * Math.cos(r)]);
  }
  return pts;
};

const rrect = (x0: number, y0: number, x1: number, y1: number, r: number, n = 6): P2[] => {
  const pts: P2[] = [];
  for (const [cx, cy, a] of [
    [x1 - r, y0 + r, -90],
    [x1 - r, y1 - r, 0],
    [x0 + r, y1 - r, 90],
    [x0 + r, y0 + r, 180],
  ]) {
    for (let i = 0; i <= n; i++) {
      pts.push([cx + r * Math.cos(rad(a + (90 * i) / n)), cy + r * Math.sin(rad(a + (90 * i) / n))]);
    }
  }
  return pts;
};

const taper = (p: Pen, a: P2, b: P2, wa: number, wb: number, col = INK) => {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l = Math.hypot(dx, dy) || 1;
  const nx = -dy / l;
  const ny = dx / l;
  p.poly(
    [
      [a[0] + (nx * wa) / 2, a[1] + (ny * wa) / 2],
      [b[0] + (nx * wb) / 2, b[1] + (ny * wb) / 2],
      [b[0] - (nx * wb) / 2, b[1] - (ny * wb) / 2],
      [a[0] - (nx * wa) / 2, a[1] - (ny * wa) / 2],
    ],
    col,
    0,
  );
  p.dot(a[0], a[1], wa / 2, col);
  p.dot(b[0], b[1], wb / 2, col);
};

export interface Blob {
  a: number;
  b: number;
  nTop: number;
  nBot: number;
  egg: number;
  asym: number;
  rot: number;
  noise: number;
  seed: number;
}

export const blobPts = (cx: number, cy: number, B: Blob, n = 64): P2[] => {
  const ph = [rnd(B.seed, 11), rnd(B.seed, 12), rnd(B.seed, 13)].map((v) => v * Math.PI * 2);
  const pts: P2[] = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    const c = Math.cos(t);
    const s = Math.sin(t);
    const e = 2 / (s < 0 ? B.nTop : B.nBot);
    let X = Math.sign(c) * Math.abs(c) ** e;
    const Y = Math.sign(s) * Math.abs(s) ** e;
    X *= (1 + B.egg * Y) * (1 + B.asym * Math.sign(X));
    const r = 1 + B.noise * (Math.cos(2 * t + ph[0]) + 0.7 * Math.cos(3 * t + ph[1]) + 0.5 * Math.cos(4 * t + ph[2]));
    const x = B.a * X * r;
    const y = B.b * Y * r;
    pts.push([cx + x * Math.cos(B.rot) - y * Math.sin(B.rot), cy + x * Math.sin(B.rot) + y * Math.cos(B.rot)]);
  }
  return pts;
};

export const headBlob = (seed: number, a = 114, facing = 0): Blob => ({
  a,
  b: a * (0.94 + 0.08 * (rnd(seed, 1) - 0.5)),
  nTop: 1.75 + 0.3 * (rnd(seed, 2) - 0.5),
  nBot: 2.3 + 0.3 * (rnd(seed, 3) - 0.5),
  egg: -0.12 + 0.06 * (rnd(seed, 4) - 0.5),
  asym: (0.06 + 0.04 * rnd(seed, 5)) * (facing || (rnd(seed, 6) < 0.5 ? -1 : 1)),
  rot: rad(8 * (rnd(seed, 7) - 0.5)),
  noise: 0.008,
  seed,
});

export const thickAngle = (light: number) => Math.atan2(-Math.sin(light) + 0.8, -Math.cos(light));
const DEF_LIGHT = rad(-120);

export type Expr = "neutral" | "stern" | "grin" | "smile" | "smile_closed" | "kind" | "shock";
type EyeK = "dot" | "lid" | "slit" | "happy" | "dash" | "shock";
type MouthK = "dash" | "frown" | "smirk" | "smile" | "grin" | "O";

const FACE: Record<Expr, { eye: [EyeK, EyeK]; brow: [number, number]; mouth: MouthK }> = {
  neutral: { eye: ["lid", "lid"], brow: [0, -1], mouth: "dash" },
  stern: { eye: ["lid", "lid"], brow: [4, -2], mouth: "frown" },
  grin: { eye: ["happy", "happy"], brow: [-3, -3], mouth: "grin" },
  smile: { eye: ["dot", "dot"], brow: [0, -1], mouth: "smirk" },
  smile_closed: { eye: ["happy", "happy"], brow: [0, -1], mouth: "smile" },
  kind: { eye: ["dot", "dot"], brow: [-2, 1], mouth: "smile" },
  shock: { eye: ["shock", "shock"], brow: [-7, -6], mouth: "O" },
};

const eyeKind = (k: EyeK, lid: number): EyeK => (lid >= 1 && k !== "happy" ? "dash" : lid > 0 && k === "dot" ? "lid" : lid > 0 && k === "lid" ? "slit" : k);

const eye = (p: Pen, kind: EyeK, x: number, ey: number, u: number, look: number) => {
  const lx = x + look * 3.5 * u;
  const lw = 3.8 * u;
  switch (kind) {
    case "dot":
      p.ell(lx, ey, 3.8 * u, 5.2 * u, INK, 0);
      break;
    case "lid":
      p.ell(lx, ey - u, 7 * u, 6 * u, INK, 0, 0, 180);
      p.stroke([[x - 9 * u, ey - u], [x + 9 * u, ey - u]], lw);
      break;
    case "slit":
      p.ell(lx, ey, 7 * u, 2.6 * u, INK, 0, 0, 180);
      p.stroke([[x - 9 * u, ey], [x + 9 * u, ey]], lw);
      break;
    case "happy":
      p.arc(x, ey + 3 * u, 8 * u, 6 * u, 200, 340, lw);
      break;
    case "dash":
      p.stroke([[x - 8.5 * u, ey], [x + 8.5 * u, ey]], lw);
      break;
    case "shock":
      p.ell(x, ey, 10 * u, 10 * u, WHITE, 2.6 * u);
      p.dot(lx, ey + u, 3.2 * u);
      break;
  }
};

const mouth = (p: Pen, kind: MouthK, mx: number, my: number, u: number, k = 1) => {
  const mw = 4 * u;
  switch (kind) {
    case "dash":
      p.stroke([[mx - 5.5 * u * k, my], [mx + 5.5 * u * k, my - 0.8 * u]], mw);
      break;
    case "frown":
      p.arc(mx, my + 3.5 * u, 6.5 * u * k, 3.5 * u, 200, 340, mw);
      break;
    case "smirk":
      p.arc(mx + u, my - 3 * u, 7 * u * k, 4 * u, 10, 150, mw);
      break;
    case "smile":
      p.arc(mx, my - 3 * u, 8 * u * k, 4.5 * u, 20, 160, mw);
      break;
    case "grin":
      p.ell(mx, my - u, 11 * u * k, 7.5 * u, MOUTH, 0, 0, 180);
      p.ell(mx, my - u, 11 * u * k, 7.5 * u, null, 3 * u, 0, 180);
      break;
    case "O":
      p.ell(mx, my + 2 * u, 8 * u * k, 10 * u, MOUTH, 3 * u);
      break;
  }
};

const hatOn = (
  p: Pen,
  o: Outfit,
  hp: P2[],
  H: Blob,
  cx: number,
  hc: number,
  light: number,
  seed: number,
  facing: number,
  side: boolean,
) => {
  const W = 2 * H.a;
  const HH = 2 * H.b;
  const u = W / 100;
  const crown = hc - H.b;
  const ow = 0.85 * 5 * u;
  const a = H.rot + rad(3 * (rnd(seed, 20) - 0.5));
  const R = (pts: P2[]) => rotPts(pts, a, cx, hc);

  if (o.hat === "fedora" || o.hat === "cap_rail" || o.hat === "flatcap") {
    const col = o.cap ?? "#3d3b42";
    const yb = crown + 0.25 * HH;
    const ht = o.hat === "flatcap" ? 0.25 * HH : o.hat === "cap_rail" ? 0.36 * HH : 0.44 * HH;
    const wb = 46 * u;
    const wt = o.hat === "fedora" ? 38 * u : 48 * u;
    const body = R([
      [cx - wb, yb],
      [cx + wb, yb],
      [cx + wt, yb - ht],
      [cx - wt, yb - ht],
    ]);
    p.shadedFill(body, col, mul(col, SH_FELT), light, wt, 0.4);
    p.poly(body, null, ow);
    if (o.hat === "fedora") {
      p.band(R([[cx - wb * 0.96, yb - 5 * u], [cx + wb * 0.96, yb - 5 * u]]), "#241d26", 8 * u, 1.5 * u);
      const [bx, by] = R([[cx, yb + 2 * u]])[0];
      p.ell(bx, by, 0.56 * W, 0.055 * HH, shade(col, 0.78), ow, 0, 360, (a * 180) / Math.PI);
    } else {
      const deg = (a * 180) / Math.PI;
      if (o.hat === "cap_rail") {
        p.band(R([[cx - wt, yb - 4 * u], [cx + wt, yb - 4 * u]]), "#d9b44a", 5 * u, 1.2 * u);
      }
      if (side) {
        p.poly(R([[cx + 38 * u, yb - 2 * u], [cx + 68 * u, yb + 6 * u], [cx + 38 * u, yb + 6 * u]]), "#18171c", 2.5 * u);
      } else {
        const [px, py] = R([[cx + 3 * u * facing, yb + 3 * u]])[0];
        p.ell(px, py, 34 * u, 0.05 * HH, "#18171c", 2.5 * u, 0, 180, deg);
      }
    }
  } else if (o.hat === "hair" || o.hat === "bun") {
    const cut = crown + 0.42 * HH;
    const keep = (x: number, y: number) => y < cut || (side && x < cx - 6 * u && y < hc + 0.4 * H.b);
    const n = hp.length;
    const startIdx = Math.max(
      0,
      hp.findIndex(([x, y], i) => keep(x, y) && !keep(hp[(i + n - 1) % n][0], hp[(i + n - 1) % n][1])),
    );
    const arc = [...hp.slice(startIdx), ...hp.slice(0, startIdx)]
      .filter(([x, y]) => keep(x, y))
      .map(([x, y]) => [cx + (x - cx) * 1.03, hc + (y - hc) * 1.03] as P2);
    if (arc.length >= 3) {
      const col = o.hair ?? "#262028";
      p.shadedFill(arc, col, mul(col, SH_FELT), light, H.a, 0.35);
      p.poly(arc, null, ow);
    }
    if (o.hat === "bun") {
      const [bx, by] = R([[cx - (side ? 48 * u : 0), crown - 8 * u]])[0];
      p.ell(bx, by, 19 * u, 17 * u, o.hair ?? "#262028", ow * 0.8);
    }
  }
};

export type HumanProp = null | "briefcase" | "broom" | "pocketwatch" | "treats";
export interface HumanOpts {
  phase?: number;
  expr?: Expr;
  mode?: "walk" | "stand" | "crouch" | "shoo" | "stroke" | "fallen";
  look?: number;
  blink?: number;
  prop?: HumanProp;
  wave?: number;
  clap?: number;
  light?: number;
  facing?: -1 | 0 | 1;
  seed?: number;
  side?: boolean;
}

const BUILD: Record<Build, { a: number; torso: number; legs: number; tw: number }> = {
  adult: { a: 114, torso: 1.12, legs: 1.38, tw: 0.8 },
  stout: { a: 116, torso: 1.15, legs: 1.3, tw: 0.94 },
  kid: { a: 108, torso: 0.86, legs: 1.0, tw: 0.72 },
};

export const drawHuman = (p: Pen, o: Outfit, opts: HumanOpts) => {
  const {
    phase = 0,
    expr = "neutral",
    mode = "walk",
    look = 0,
    blink = 0,
    prop = null,
    wave = 0,
    clap = 0,
    light = DEF_LIGHT,
    facing = 0,
    seed = 1,
    side = false,
  } = opts;
  const Bd = BUILD[o.build ?? "adult"];
  const skin = o.skin ?? SKIN;
  const two = Math.PI * 2;
  const H = headBlob(seed, Bd.a, side ? 1 : facing);
  const W = 2 * H.a;
  const HH = 2 * H.b;
  const u = W / 100;
  const sole = 975;
  const bob =
    mode === "walk"
      ? 0.02 * (1 + Bd.torso + Bd.legs) * HH * Math.cos(2 * two * phase)
      : mode === "crouch"
        ? 95
        : mode === "stroke"
          ? 38
          : mode === "fallen"
            ? 240
            : 0;
  const torsoBot = sole - Bd.legs * HH + bob;
  const chin = torsoBot - Bd.torso * HH;
  const hc = chin - H.b;
  const hipY = torsoBot - 0.12 * HH;
  const thick = thickAngle(light);
  const ow = 4.8 * u;
  const legCol = mix(o.pants, INK, 0.55);
  const armCol = mix(o.kimono ?? o.jacket, INK, 0.45);
  const footCol = o.boots;
  const legW = 5.6 * u;
  const footW = 7.2 * u;

  // Legs
  p.rot = null;
  if (o.kimono) {
    for (const s of [-1, 1]) {
      const fx = 300 + s * 11 * u;
      p.stroke([[fx, sole - 0.35 * HH], [fx + s * u, sole - 5 * u]], legW, legCol);
      p.stroke([[fx - s * 2 * u, sole - 5 * u], [fx + s * 10 * u, sole - 4 * u]], footW, footCol);
    }
  } else {
    const stride = mode === "walk" ? 42 * Math.sin(two * phase) : 0;
    for (const [s, ph] of [[-1, 0], [1, 0.5]] as const) {
      const up = mode === "walk" ? Math.max(0, Math.sin(two * (phase + ph))) * 44 : 0;
      const hx = 300 + (side ? 0 : s * 15 * u);
      const fx = 300 + (side ? stride * (s === 1 ? 1 : -1) * 2.4 : s * 20 * u);
      const fy = sole - 4 * u - up;
      const kx = (hx + fx) / 2 + (side ? 12 * u : s * 2 * u);
      const ky = (hipY + fy) / 2 - up * 0.08;
      p.stroke(curve([hx, hipY], [kx, ky], [fx, fy]), legW, legCol);
      p.stroke([[fx - (side ? 4 : s * 3) * u, fy], [fx + (side ? 14 : s * 12) * u, fy]], footW, footCol);
    }
  }

  // Dropped briefcase on the ground during stroke / fallen collapse
  if ((mode === "stroke" || mode === "fallen") && prop === "briefcase") {
    p.poly(rrect(300 - 115 * u, sole - 36 * u, 300 - 65 * u, sole - 2 * u, 6 * u), "#5c3621", 2.8 * u);
  }

  // Torso
  const lean =
    mode === "crouch"
      ? 16
      : mode === "stroke"
        ? -14 + 4 * Math.sin(two * phase * 4)
        : mode === "fallen"
          ? -56
          : mode === "shoo"
            ? 9 * Math.sin(two * phase * 2)
            : mode === "walk"
              ? 1.5 * Math.sin(two * phase)
              : 0;
  p.rot = lean ? [rad(lean), 300, hipY] : null;
  const T: Blob = {
    a: side ? 0.31 * W : ((Bd.tw / 2) * W) / 1.06,
    b: 0.5 * (torsoBot - (chin - 0.24 * HH)),
    nTop: 2.2,
    nBot: 2.6,
    egg: o.build === "stout" ? 0.17 : 0.11,
    asym: 0.04 * (side ? 1 : facing),
    rot: 0,
    noise: 0.006,
    seed: seed + 7,
  };
  const tcx = 300 + 3 * u * (side ? 1 : facing);
  const tcy = torsoBot - T.b;
  const tp = blobPts(tcx, tcy, T);

  // Kimono skirt or Coat torso
  if (o.kimono) {
    const skirt: Blob = { a: 0.44 * W, b: 0.5 * (sole - 0.16 * HH - (chin - 0.12 * HH)), nTop: 2.0, nBot: 3.1, egg: 0.25, asym: 0, rot: 0, noise: 0.005, seed: seed + 8 };
    const sp = blobPts(tcx, sole - 0.16 * HH - skirt.b, skirt);
    p.gradFill(sp, o.kimono, mul(o.kimono, SH_CLOTH), light);
    if (o.obi) p.clip(sp, () => p.band([[tcx - W, tcy + 20 * u], [tcx + W, tcy + 20 * u]], o.obi!, 0.18 * HH, 1.4 * u));
    p.inkRing(sp, ow, thick);
  } else {
    p.gradFill(tp, o.jacket, mul(o.jacket, SH_CLOTH), light);
    p.clip(tp, () => {
      for (let i = 0; i < 4; i++) {
        const y = chin + 0.15 * HH + i * 0.21 * HH;
        const bx = tcx + (side ? 0.68 * T.a : 2 * u * facing);
        p.dot(bx, y, 2.8 * u, INK);
        p.dot(bx, y, 2.0 * u, o.buttons ?? shade(o.jacket, 0.72));
      }
    });
    p.inkRing(tp, ow, thick);
  }

  // Arms & Props
  const sh = (s: number): P2 => [tcx + (side ? 0.05 * T.a : s * 0.86 * T.a), chin + 0.14 * HH];
  const sw = mode === "walk" ? Math.sin(two * phase) : 0;

  if (mode === "stroke" || mode === "fallen") {
    // Both hands clutching upper left chest in sudden shock/pain
    const gripX = tcx + 0.14 * T.a;
    const gripY = chin + 0.34 * HH;
    for (const s of [-1, 1]) {
      const S = sh(s);
      p.stroke(curve(S, [tcx + s * 0.65 * T.a, S[1] + 0.38 * HH], [gripX + s * 6 * u, gripY]), 5.2 * u, armCol);
      p.dot(gripX + s * 6 * u, gripY, 5.4 * u);
    }
  } else if (mode === "shoo") {
    const sAng = 0.65 * Math.sin(two * phase * 2.2);
    const S = sh(1);
    const Hpt: P2 = [tcx + 1.25 * T.a + 24 * u + 32 * u * Math.sin(sAng), S[1] - 0.35 * HH + 18 * u * Math.cos(sAng)];
    p.stroke(curve(S, [tcx + 1.15 * T.a, S[1] + 0.15 * HH], Hpt), 5.2 * u, armCol);
    p.dot(Hpt[0], Hpt[1], 5.5 * u);
    // Broom held in shooing hand
    const B0: P2 = [Hpt[0] - 28 * u, Hpt[1] + 45 * u];
    const B1: P2 = [Hpt[0] + 58 * u, Hpt[1] - 58 * u];
    p.band([B0, B1], "#8f613b", 4.5 * u, 1.5 * u, "round");
    p.poly([[B1[0] - 12 * u, B1[1] - 4 * u], [B1[0] + 24 * u, B1[1] - 28 * u], [B1[0] + 10 * u, B1[1] + 14 * u]], "#d8b468", 2.2 * u);
    const S2 = sh(-1);
    p.stroke(curve(S2, [tcx - 1.1 * T.a, S2[1] + 0.35 * HH], [tcx - 1.25 * T.a, S2[1] + 0.1 * HH]), 5.2 * u, armCol);
    p.dot(tcx - 1.25 * T.a, S2[1] + 0.1 * HH, 5.5 * u);
  } else if (clap > 0.1) {
    const c = 0.5 + 0.5 * Math.sin(clap * 16);
    for (const s of [-1, 1]) {
      const S = sh(s);
      p.stroke(curve(S, [tcx + s * 0.8 * T.a, S[1] + 0.4 * HH], [tcx + s * (6 + 18 * c) * u, S[1] + 0.25 * HH]), 5 * u, armCol);
      p.dot(tcx + s * (6 + 18 * c) * u, S[1] + 0.25 * HH, 5.2 * u);
    }
  } else {
    for (const s of side ? [1] : [-1, 1]) {
      const S = sh(s);
      if (s === 1 && wave > 0.05) {
        const hpW: P2 = [tcx + 1.2 * T.a + 14 * u * Math.sin(wave * 7), S[1] - 0.55 * HH];
        p.stroke(curve(S, [tcx + 1.15 * T.a + 8 * u, S[1] - 0.2 * HH], hpW), 5 * u, armCol);
        p.dot(hpW[0], hpW[1], 5.4 * u);
      } else if (s === 1 && prop === "treats") {
        const hpT: P2 = [tcx + 0.9 * T.a, S[1] + 0.35 * HH];
        p.stroke(curve(S, [tcx + 1.05 * T.a, S[1] + 0.42 * HH], hpT), 5 * u, armCol);
        p.dot(hpT[0], hpT[1], 5.4 * u);
        // Yakitori skewer / white rice ball treat
        p.poly([[hpT[0] - 8 * u, hpT[1] - 26 * u], [hpT[0] + 10 * u, hpT[1] - 26 * u], [hpT[0] + 1 * u, hpT[1] - 4 * u]], "#c8783e", 2.2 * u);
        p.ell(hpT[0] + u, hpT[1] - 28 * u, 11 * u, 9 * u, "#fbf5e8", 2.4 * u);
      } else if (s === -1 && prop === "briefcase") {
        const hpB: P2 = [tcx - (side ? 0.3 : 1.06) * T.a, S[1] + 0.85 * HH];
        p.stroke(curve(S, [S[0] - 4 * u, S[1] + 0.42 * HH], hpB), 5 * u, armCol);
        p.poly(rrect(hpB[0] - 22 * u, hpB[1] + 4 * u, hpB[0] + 22 * u, hpB[1] + 38 * u, 6 * u), "#5c3621", 2.8 * u);
        p.dot(hpB[0], hpB[1], 5.4 * u);
      } else {
        const fwd = s === 1 ? sw : -sw;
        const hx = S[0] + (side ? 26 * u * fwd : s * 8 * u);
        const hy = S[1] + 0.86 * HH - Math.abs(fwd) * 8 * u;
        p.stroke(curve(S, [S[0] + (side ? 10 * u * fwd : s * 10 * u), S[1] + 0.44 * HH], [hx, hy]), 5 * u, armCol);
        p.dot(hx, hy, 5.4 * u);
      }
    }
  }

  // Head
  const hx = side ? 300 + 4 * u : 300;
  const hp = blobPts(hx, hc, H);
  p.shadedFill(hp, skin, mul(skin, SH_SKIN), light, H.a);
  p.inkRing(hp, ow, thick);
  hatOn(p, o, hp, H, hx, hc, light, seed, facing, side);

  const brim = o.hat === "fedora" || o.hat === "cap_rail" || o.hat === "flatcap";
  const F = FACE[expr];
  if (side) {
    const ex = hx + 27 * u;
    const ey = hc;
    const k = eyeKind(F.eye[1], blink);
    eye(p, k, ex, ey, u, 0.5);
    const by = ey - (brim ? 16 : 19) * u;
    taper(p, [ex + 8 * u, by + F.brow[0] * u], [ex - 7 * u, by + F.brow[1] * u], 4.5 * u, 2.2 * u);
    p.stroke([[hx + 44 * u, hc + 4 * u], [hx + 47 * u, hc + 9 * u], [hx + 43 * u, hc + 10 * u]], 2.8 * u);
    mouth(p, F.mouth, hx + 33 * u, hc + 20 * u, u, 0.62);
    if (o.moustache) taper(p, [hx + 40 * u, hc + 13 * u], [hx + 25 * u, hc + 14 * u], 4.5 * u, 1.5 * u, o.moustache);
  } else {
    const fx = hx + 7 * u * facing;
    const ex = 13 * u;
    const ey = hc;
    for (const s of [-1, 1]) {
      const x = fx + s * ex;
      const k = eyeKind(F.eye[s > 0 ? 1 : 0], blink);
      eye(p, k, x, ey, u, look);
      const by = ey - (brim ? 16 : 19) * u;
      taper(p, [x - s * 8 * u, by + F.brow[0] * u], [x + s * 8 * u, by + F.brow[1] * u], 4.5 * u, 2.2 * u);
    }
    const mx = hx + 8 * u * facing;
    mouth(p, F.mouth, mx, hc + 20 * u, u);
    if (o.moustache) {
      for (const s of [-1, 1]) {
        taper(p, [mx + s * 2 * u, hc + 12 * u], [mx + s * 15 * u, hc + 14.5 * u], 4.5 * u, 1.6 * u, o.moustache);
      }
    }
  }
  p.rot = null;
};

// ---------------- Expressive 2D Akita Hachiko ----------------
export type HachiPose = "sit" | "trot" | "slide" | "closeup";
export interface HachiOpts {
  pose: HachiPose;
  side?: boolean;
  phase?: number;
  blink?: number;
  tailWag?: number;
  noseTwitch?: number;
  earPerk?: number;
  look?: number;
  pant?: boolean;
  puppy?: boolean;
  aged?: boolean;
  snowDusted?: boolean;
  hopeful?: boolean;
  light?: number;
}

/** Expressive Hachiko Akita rendered in the exact #241726 weighted plum ink & painted crescent aesthetic */
export function drawHachiko(p: Pen, opts: HachiOpts) {
  const {
    pose,
    side = false,
    phase = 0,
    blink = 0,
    tailWag = 0,
    noseTwitch = 0,
    earPerk = 0,
    look = 0,
    pant = false,
    puppy = false,
    aged = false,
    snowDusted = false,
    hopeful = false,
    light = DEF_LIGHT,
  } = opts;

  const baseFur = puppy ? "#e4ab58" : aged ? "#ce944f" : "#d89c4e";
  const creamFur = aged ? "#fbf6ec" : "#fff4df";
  const shadowFur = mul(baseFur, SH_FUR);
  const thick = thickAngle(light);
  const two = Math.PI * 2;
  const tailBob = Math.sin(tailWag * 9) * 14;

  // ---- Intimate Extreme Close-up Head & Twitching Nose / Flickering Ears (Shot 8) ----
  if (pose === "closeup") {
    const cx = 300;
    const cy = 540;
    const R = 215;
    const earL: P2[] = [
      [cx - 125, cy - 115],
      [cx - 182 - earPerk * 12, cy - 305 - earPerk * 24],
      [cx - 52, cy - 175],
    ];
    const earR: P2[] = [
      [cx + 125, cy - 115],
      [cx + 178 + earPerk * 8, cy - 280 - earPerk * 18],
      [cx + 52, cy - 175],
    ];
    for (const ep of [earL, earR]) {
      p.shadedFill(ep, baseFur, shadowFur, light, 110);
      p.poly(ep, null, 13);
      p.poly([ep[0], [ep[1][0] * 0.96 + cx * 0.04, ep[1][1] + 28], ep[2]], "#f3cfa2", 0);
    }

    const head = blobPts(cx, cy, { a: R, b: R * 0.92, nTop: 2.0, nBot: 2.4, egg: -0.08, asym: 0.02, rot: 0, noise: 0.008, seed: 3 });
    p.shadedFill(head, baseFur, shadowFur, light, R);
    p.clip(head, () => {
      // Soft cream Akita cheeks & lower muzzle
      p.ell(cx, cy + 74, 155, 118, creamFur, 0);
      p.ell(cx - 72, cy + 16, 78, 56, creamFur, 0);
      p.ell(cx + 72, cy + 16, 78, 56, creamFur, 0);
      if (snowDusted) {
        p.ell(cx, cy - 175, 140, 32, "#f4f8ff", 0);
      }
    });
    p.inkRing(head, 15, thick);

    // Expressive eyes
    const ey = cy - 26;
    for (const s of [-1, 1]) {
      const ex = cx + s * 86 + look * 12;
      if (blink >= 0.9) {
        p.stroke([[ex - 20, ey], [ex + 20, ey]], 11, INK);
      } else if (hopeful) {
        p.ell(ex, ey, 19, 22, INK, 0);
        p.dot(ex - 5, ey - 7, 6.5, WHITE);
      } else {
        p.ell(ex, ey, 17, 19, INK, 0);
        p.dot(ex - 4, ey - 6, 5.5, WHITE);
      }
      // Subtle soulful brow line
      p.arc(ex, ey - 28, 24, 10, s < 0 ? 200 : 210, s < 0 ? 330 : 340, 6.5, INK);
    }

    // Whisker pads & Twitching Black Nose!
    const nx = cx + Math.sin(noseTwitch * 19) * 5;
    const ny = cy + 36 + Math.cos(noseTwitch * 27) * 4;
    p.ell(cx, cy + 68, 92, 58, creamFur, 8);
    p.ell(nx, ny, 38 + Math.sin(noseTwitch * 22) * 3, 25 + Math.cos(noseTwitch * 22) * 2, INK, 0);
    p.ell(nx - 10, ny - 7, 11, 5, "#59485e", 0);
    p.stroke([[cx, ny + 22], [cx, ny + 48]], 8, INK);
    p.arc(cx - 22, ny + 46, 22, 13, 15, 165, 7.5, INK);
    p.arc(cx + 22, ny + 46, 22, 13, 15, 165, 7.5, INK);
    return;
  }

  // ---- Side Profile (Trotting / Running / Sliding onto Plaza) ----
  if (side) {
    const sole = 960;
    const stride = pose === "slide" ? 0 : Math.sin(two * phase);
    const bounce = pose === "trot" ? Math.abs(Math.cos(two * phase)) * 22 : 0;
    const slideTilt = pose === "slide" ? -14 : pose === "trot" ? 4 * Math.cos(two * phase) : 0;
    const bodyY = (puppy ? 720 : 650) - bounce;
    const sc = puppy ? 0.78 : 1.0;

    p.rot = slideTilt ? [rad(slideTilt), 300, sole - 80] : null;

    // Fluffy curled Akita tail on left (-x)
    const tx = 300 - 135 * sc;
    const ty = bodyY - 22 * sc + tailBob * 0.4;
    p.ell(tx, ty, 52 * sc, 48 * sc, baseFur, 11);
    p.ell(tx + 8 * sc, ty - 6 * sc, 24 * sc, 20 * sc, creamFur, 0);

    // Far legs
    const fl = (dx: number, lift: number) => {
      const hy = bodyY + 40 * sc;
      const fx = dx + (pose === "slide" ? 48 * sc : stride * 54 * sc);
      const fy = sole - lift;
      p.stroke(curve([dx, hy], [(dx + fx) / 2 + 12 * sc, (hy + fy) / 2], [fx, fy]), 26 * sc, shade(baseFur, 0.72));
      p.ell(fx + 10 * sc, fy, 20 * sc, 11 * sc, shade(creamFur, 0.8), 7);
    };
    fl(300 - 80 * sc, pose === "trot" ? Math.max(0, -stride) * 38 : 0);
    fl(300 + 70 * sc, pose === "trot" ? Math.max(0, stride) * 38 : 0);

    // Body oval
    const bp = blobPts(300, bodyY, { a: 148 * sc, b: 84 * sc, nTop: 2.1, nBot: 2.3, egg: 0.05, asym: 0.04, rot: 0, noise: 0.008, seed: 4 });
    p.shadedFill(bp, baseFur, shadowFur, light, 148 * sc);
    p.clip(bp, () => {
      p.ell(300 + 68 * sc, bodyY + 34 * sc, 82 * sc, 56 * sc, creamFur, 0);
      if (snowDusted) p.ell(300, bodyY - 72 * sc, 120 * sc, 22 * sc, "#f4f8ff", 0);
    });
    p.inkRing(bp, 12, thick);

    // Near legs
    const nl = (dx: number, sgn: number) => {
      const hy = bodyY + 42 * sc;
      const fx = dx + (pose === "slide" ? 64 * sc : sgn * stride * 62 * sc);
      const lift = pose === "trot" ? Math.max(0, sgn * stride) * 44 : 0;
      const fy = sole - lift;
      p.stroke(curve([dx, hy], [(dx + fx) / 2 + 10 * sc, (hy + fy) / 2], [fx, fy]), 28 * sc, INK);
      p.stroke(curve([dx, hy], [(dx + fx) / 2 + 10 * sc, (hy + fy) / 2], [fx, fy]), 16 * sc, baseFur);
      p.ell(fx + 12 * sc, fy, 21 * sc, 12 * sc, creamFur, 8);
    };
    nl(300 - 72 * sc, -1);
    nl(300 + 78 * sc, 1);

    // Side Head facing right (+x)
    const hx = 300 + 145 * sc;
    const hy = bodyY - 92 * sc;
    const earDroop = puppy ? 0.35 : 0;
    p.poly(
      [
        [hx - 28 * sc, hy - 54 * sc],
        [hx - 14 * sc + earDroop * 36, hy - (125 - earDroop * 65 - earPerk * 14) * sc],
        [hx + 22 * sc, hy - 62 * sc],
      ],
      baseFur,
      11,
    );
    const hp = blobPts(hx, hy, { a: 88 * sc, b: 78 * sc, nTop: 2.0, nBot: 2.2, egg: -0.05, asym: 0.1, rot: 0, noise: 0.008, seed: 2 });
    p.shadedFill(hp, baseFur, shadowFur, light, 88 * sc);
    p.clip(hp, () => {
      p.ell(hx + 46 * sc, hy + 28 * sc, 54 * sc, 42 * sc, creamFur, 0);
    });
    p.inkRing(hp, 12, thick);

    // Muzzle + nose + eye
    p.ell(hx + 76 * sc, hy + 18 * sc, 36 * sc, 25 * sc, creamFur, 9);
    p.ell(hx + 106 * sc, hy + 10 * sc, 13 * sc, 10 * sc, INK, 0);
    if (blink >= 0.9) p.stroke([[hx + 24 * sc, hy - 14 * sc], [hx + 46 * sc, hy - 14 * sc]], 7, INK);
    else p.dot(hx + 36 * sc, hy - 14 * sc, 9 * sc, INK);
    p.rot = null;
    return;
  }

  // ---- Front / 3-4 Sitting Faithful Pose (Hero Plaza Silhouette!) ----
  const sole = 965;
  const sc = puppy ? 0.76 : 1.0;
  const cx = 300;
  const bodyY = sole - 175 * sc;

  // Curled Akita tail peeking to side behind haunches
  const tailX = cx - 96 * sc + tailBob * 0.55;
  p.ell(tailX, sole - 145 * sc, 46 * sc, 44 * sc, baseFur, 11);
  p.ell(tailX + 4 * sc, sole - 148 * sc, 22 * sc, 20 * sc, creamFur, 0);

  // Seated haunches
  for (const s of [-1, 1]) {
    p.ell(cx + s * 64 * sc, sole - 68 * sc, 46 * sc, 64 * sc, shade(baseFur, 0.9), 11);
    p.ell(cx + s * 78 * sc, sole - 14 * sc, 26 * sc, 14 * sc, creamFur, 8);
  }

  // Chest / torso bean
  const tp = blobPts(cx, bodyY, { a: 108 * sc, b: 142 * sc, nTop: 2.0, nBot: 2.5, egg: 0.16, asym: 0, rot: 0, noise: 0.008, seed: 5 });
  p.shadedFill(tp, baseFur, shadowFur, light, 120 * sc);
  p.clip(tp, () => {
    p.ell(cx, bodyY + 12 * sc, 62 * sc, 118 * sc, creamFur, 0);
    if (snowDusted) p.ell(cx, bodyY - 96 * sc, 80 * sc, 20 * sc, "#f4f8ff", 0);
  });
  p.inkRing(tp, 12, thick);

  // Straight front legs & paws planted cleanly at y = sole
  for (const s of [-1, 1]) {
    const lx = cx + s * 36 * sc;
    p.stroke([[lx, bodyY + 25 * sc], [lx, sole - 14 * sc]], 28 * sc, INK);
    p.stroke([[lx, bodyY + 25 * sc], [lx, sole - 14 * sc]], 16 * sc, creamFur);
    p.ell(lx + s * 4 * sc, sole - 10 * sc, 22 * sc, 13 * sc, creamFur, 8);
  }

  // Head
  const hx = cx + look * 8 * sc;
  const hy = bodyY - 178 * sc;
  const earDroopL = puppy ? 0.3 : 0;
  const earDroopR = puppy ? 0.35 : aged ? 0.25 : 0; // classic older Hachiko right-ear droop!
  const earPtsL: P2[] = [
    [hx - 74 * sc, hy - 54 * sc],
    [hx - (106 + earPerk * 8) * sc, hy - (168 - earDroopL * 78 + earPerk * 12) * sc],
    [hx - 24 * sc, hy - 94 * sc],
  ];
  const earPtsR: P2[] = [
    [hx + 74 * sc, hy - 54 * sc],
    [hx + (106 + earDroopR * 22 + earPerk * 8) * sc, hy - (168 - earDroopR * 86 + earPerk * 12) * sc],
    [hx + 24 * sc, hy - 94 * sc],
  ];
  for (const ep of [earPtsL, earPtsR]) {
    p.shadedFill(ep, baseFur, shadowFur, light, 80 * sc);
    p.poly(ep, null, 11);
    p.poly([ep[0], [ep[1][0] * 0.92 + hx * 0.08, ep[1][1] + 18 * sc], ep[2]], "#f2cba0", 0);
  }

  const hp = blobPts(hx, hy, { a: 108 * sc, b: 95 * sc, nTop: 1.9, nBot: 2.3, egg: -0.06, asym: 0.02, rot: 0, noise: 0.008, seed: 9 });
  p.shadedFill(hp, baseFur, shadowFur, light, 108 * sc);
  p.clip(hp, () => {
    p.ell(hx, hy + 40 * sc, 80 * sc, 56 * sc, creamFur, 0);
    p.ell(hx - 36 * sc, hy + 10 * sc, 40 * sc, 28 * sc, creamFur, 0);
    p.ell(hx + 36 * sc, hy + 10 * sc, 40 * sc, 28 * sc, creamFur, 0);
    if (snowDusted) p.ell(hx, hy - 86 * sc, 72 * sc, 18 * sc, "#f4f8ff", 0);
  });
  p.inkRing(hp, 12.5, thick);

  // Eyes, twitching nose & joyful pant/smile
  const ey = hy - 14 * sc;
  for (const s of [-1, 1]) {
    const ex = hx + s * 42 * sc + look * 8 * sc;
    if (blink >= 0.9) p.stroke([[ex - 11 * sc, ey], [ex + 11 * sc, ey]], 7 * sc, INK);
    else if (pant) p.arc(ex, ey + 4 * sc, 11 * sc, 8 * sc, 200, 340, 7 * sc, INK);
    else {
      p.ell(ex, ey, 9.5 * sc, 11 * sc, INK, 0);
      p.dot(ex - 2.5 * sc, ey - 3.5 * sc, 3 * sc, WHITE);
    }
  }
  const ny = hy + 20 * sc + Math.sin(noseTwitch * 18) * 2.5;
  p.ell(hx + Math.cos(noseTwitch * 14) * 2, ny, 20 * sc, 13 * sc, INK, 0);
  p.stroke([[hx, ny + 12 * sc], [hx, ny + 26 * sc]], 5 * sc, INK);
  if (pant) {
    p.ell(hx + 4 * sc, ny + 34 * sc, 13 * sc, 18 * sc, TONGUE, 5 * sc);
  }
  p.arc(hx - 12 * sc, ny + 26 * sc, 12 * sc, 7 * sc, 15, 165, 5 * sc, INK);
  p.arc(hx + 12 * sc, ny + 26 * sc, 12 * sc, 7 * sc, 15, 165, 5 * sc, INK);
}

// ---------------- Expressive 2D Effects ----------------

/** Wavy twilight scent trails drifting past Hachiko's nose (Shot 8) */
export const fxScentTrail = (p: Pen, phase: number, variant = 0) => {
  const g = p.g;
  const col = variant % 2 ? "rgba(255, 214, 150, 0.72)" : "rgba(182, 206, 255, 0.68)";
  const edge = variant % 2 ? "rgba(255, 240, 205, 0.9)" : "rgba(220, 236, 255, 0.85)";
  g.lineCap = "round";
  for (let k = 0; k < 2; k++) {
    const pts: P2[] = [];
    const y0 = 130 + k * 75;
    for (let i = 0; i <= 24; i++) {
      const u = i / 24;
      const x = 30 + u * 540;
      const wave = Math.sin(u * Math.PI * 3.2 - phase * Math.PI * 2 + k * 1.4) * (24 + 14 * Math.sin(u * Math.PI));
      pts.push([x, y0 + wave]);
    }
    p.stroke(pts, 18, col);
    p.stroke(pts, 6, edge);
  }
};

/** Concentric express train rumble & vibration lines (Shot 8) */
export const fxVibration = (p: Pen, t: number) => {
  const g = p.g;
  g.lineCap = "round";
  for (let k = 0; k < 3; k++) {
    const u = (t + k * 0.33) % 1;
    const radX = 75 + u * 210;
    const radY = 38 + u * 105;
    g.strokeStyle = `rgba(255, 236, 175, ${(1 - u) * 0.85})`;
    g.lineWidth = 10 * (1 - u) + 3;
    g.beginPath();
    g.ellipse(300, 200, radX, radY, 0, 0, Math.PI * 2);
    g.stroke();
  }
};

/** Blazing summer heat shimmer arcs (Shot 7) */
export const fxHeatShimmer = (p: Pen, phase: number) => {
  const g = p.g;
  g.lineCap = "round";
  for (let i = 0; i < 3; i++) {
    const pts: P2[] = [];
    const x0 = 90 + i * 110;
    for (let j = 0; j <= 16; j++) {
      const u = j / 16;
      pts.push([x0 + Math.sin(u * Math.PI * 3 + phase * 6 + i) * 18, 260 - u * 220]);
    }
    p.stroke(pts, 8, "rgba(255, 235, 165, 0.55)");
  }
};

export const fxBurst = (p: Pen, t: number, col = "#fff3b0", rays = 10, r0 = 40, r1 = 225) => {
  const c = 250;
  const e = 1 - (1 - t) ** 3;
  for (let i = 0; i < rays; i++) {
    const a = rad((i * 360) / rays + 7 * (i % 2));
    const ra = r0 + (r1 - r0) * e * (0.75 + 0.25 * (i % 2));
    p.poly(
      [
        [c + r0 * 0.5 * Math.cos(a + 0.18), c + r0 * 0.5 * Math.sin(a + 0.18)],
        [c + ra * Math.cos(a), c + ra * Math.sin(a)],
        [c + r0 * 0.5 * Math.cos(a - 0.18), c + r0 * 0.5 * Math.sin(a - 0.18)],
      ],
      col,
      Math.max(3, 8 * (1 - t)),
    );
  }
  if (t < 0.5) p.ell(c, c, r0 * (1.4 - t), r0 * (1.4 - t), WHITE, 8);
};

export const fxPuff = (p: Pen, t: number) => {
  for (let i = 0; i < 5; i++) {
    const a = rad(160 + i * 55);
    const d = 35 + 75 * t;
    const r = (34 + 20 * (i % 2)) * (1 - 0.55 * t);
    p.ell(150 + d * Math.cos(a), 180 + d * 0.45 * Math.sin(a), r, r * 0.8, `rgba(242,228,205,${(1 - t).toFixed(3)})`, 0);
  }
};

export const fxCreak = (p: Pen, t: number) => {
  const j = 6 * Math.sin(t * 40);
  for (const a of [-30, 0, 30]) {
    const b = rad(a - 90);
    p.stroke(
      [
        [150 + 68 * Math.cos(b) + j, 225 + 68 * Math.sin(b)],
        [150 + 98 * Math.cos(b) + 10 + j, 225 + 98 * Math.sin(b)],
        [150 + 128 * Math.cos(b) + j, 225 + 128 * Math.sin(b)],
      ],
      10,
      "#e84c3d",
    );
  }
};

export const fxShadow = (p: Pen, col: string) => {
  const g = p.g;
  g.fillStyle = WHITE;
  g.fillRect(0, 0, 128, 256);
  g.save();
  g.filter = "blur(9px)";
  const lg = g.createLinearGradient(0, 205, 0, 22);
  lg.addColorStop(0, mix(col, WHITE, 0.08));
  lg.addColorStop(0.55, mix(col, WHITE, 0.3));
  lg.addColorStop(1, mix(col, WHITE, 0.85));
  g.fillStyle = lg;
  g.beginPath();
  g.moveTo(40, 205);
  g.bezierCurveTo(36, 120, 46, 50, 64, 30);
  g.bezierCurveTo(82, 50, 92, 120, 88, 205);
  g.closePath();
  g.fill();
  g.fillStyle = col;
  g.beginPath();
  g.ellipse(64, 205, 30, 17, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();
};

export const fxContact = (p: Pen, col: string) => {
  const g = p.g;
  g.fillStyle = WHITE;
  g.fillRect(0, 0, 128, 128);
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [r, k] of [
    [0, 0],
    [0.32, 0.02],
    [0.5, 0.22],
    [0.66, 0.58],
    [0.82, 0.88],
    [1, 1],
  ] as const) {
    gr.addColorStop(r, mix(col, WHITE, k));
  }
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
};
