import type { LightMood } from "../story/timeline";

type C3 = [number, number, number];

export interface LightPreset {
  az: number;
  el: number;
  lit: C3;
  shade: C3;
  lift: C3;
  lambert: number;
  sideK: number;
  term: number;
  charTint: C3;
  charShade: number;
  charGrad: number;
  bodyGrad: number;
  sideTint: C3;
  actorShadow: boolean;
  fog: string;
  fogNear: number;
  fogFar: number;
  sunDisc: string;
  sunCol: string;
  sunI: number;
  sky: string;
  ground: string;
  hemiI: number;
  bias: number;
  normalBias: number;
  skyStops: { c: [string, string, string, string, string]; e: [number, number, number, number, number] };
  bounce: C3;
  sat: number;
  cloud: { lit: string; mid: string; shade: string };
}

export const LIGHTS: Record<LightMood, LightPreset> = {
  day: {
    az: 68,
    el: 46,
    lit: [1.56, 1.49, 1.33],
    shade: [0.31, 0.31, 0.39],
    lift: [0.05, 0.06, 0.11],
    lambert: 0.35,
    sideK: 0.85,
    term: 0.2,
    charTint: [1.0, 0.95, 0.93],
    charShade: 0.86,
    charGrad: 0.07,
    bodyGrad: 0.2,
    sideTint: [0.92, 0.91, 0.97],
    actorShadow: false,
    fog: "#bad2ee",
    fogNear: 28,
    fogFar: 260,
    sunDisc: "#000000",
    sunCol: "#fff4e2",
    sunI: 2.8,
    sky: "#dcecff",
    ground: "#b49a78",
    hemiI: 0.55,
    bias: -0.00025,
    normalBias: 0.015,
    skyStops: { c: ["#bad2ee", "#9ec1eb", "#6a9fe0", "#4f8cdb", "#3373cc"], e: [0, 3, 9, 18, 42] },
    bounce: [0, 0, 0],
    sat: 1.08,
    cloud: { lit: "#fbf8f1", mid: "#e1e5f3", shade: "#c3cbe9" },
  },
  morning: {
    az: 55,
    el: 32,
    lit: [1.62, 1.46, 1.24],
    shade: [0.34, 0.33, 0.45],
    lift: [0.06, 0.06, 0.12],
    lambert: 0.35,
    sideK: 0.85,
    term: 0.16,
    charTint: [1.0, 0.92, 0.86],
    charShade: 0.87,
    charGrad: 0.08,
    bodyGrad: 0.22,
    sideTint: [0.94, 0.9, 0.96],
    actorShadow: false,
    fog: "#d8d6e6",
    fogNear: 26,
    fogFar: 250,
    sunDisc: "#ffe4b8",
    sunCol: "#ffe6c0",
    sunI: 3.1,
    sky: "#efe6f8",
    ground: "#b99a7e",
    hemiI: 0.6,
    bias: -0.0003,
    normalBias: 0.018,
    skyStops: { c: ["#f4dcc8", "#e5cbe4", "#98b8ea", "#6396dc", "#4174c4"], e: [0, 4, 10, 20, 42] },
    bounce: [0.02, 0.01, 0],
    sat: 1.07,
    cloud: { lit: "#fff5ea", mid: "#e9dff0", shade: "#c4c6e5" },
  },
  golden: {
    az: 14,
    el: 8,
    lit: [1.54, 0.74, 0.28],
    shade: [0.16, 0.16, 0.32],
    lift: [0.05, 0.06, 0.16],
    lambert: 0.35,
    sideK: 0.82,
    term: 0.08,
    charTint: [1.0, 0.79, 0.58],
    charShade: 0.88,
    charGrad: 0.1,
    bodyGrad: 0.25,
    sideTint: [0.85, 0.8, 0.95],
    actorShadow: true,
    fog: "#efb489",
    fogNear: 26,
    fogFar: 240,
    sunDisc: "#ffcf9e",
    sunCol: "#ffab5e",
    sunI: 4.8,
    sky: "#d8b0b8",
    ground: "#8a6a60",
    hemiI: 0.5,
    bias: -0.0005,
    normalBias: 0.025,
    skyStops: { c: ["#ffc47c", "#f7ae78", "#e8967c", "#c4848e", "#8a6f8a"], e: [0, 4, 10, 20, 40] },
    bounce: [0.05, 0.025, 0.0],
    sat: 1.12,
    cloud: { lit: "#ffd2a8", mid: "#f2a08f", shade: "#a98fc4" },
  },
  summer: {
    az: 60,
    el: 68,
    lit: [1.74, 1.62, 1.24],
    shade: [0.36, 0.31, 0.34],
    lift: [0.07, 0.06, 0.08],
    lambert: 0.38,
    sideK: 0.86,
    term: 0.22,
    charTint: [1.0, 0.95, 0.86],
    charShade: 0.85,
    charGrad: 0.09,
    bodyGrad: 0.22,
    sideTint: [0.96, 0.88, 0.84],
    actorShadow: false,
    fog: "#f2e1b8",
    fogNear: 25,
    fogFar: 220,
    sunDisc: "#fff4b8",
    sunCol: "#fff0ba",
    sunI: 3.4,
    sky: "#dff4ff",
    ground: "#c9a46c",
    hemiI: 0.65,
    bias: -0.00025,
    normalBias: 0.015,
    skyStops: { c: ["#f2e3bc", "#b6e0f5", "#60b0eb", "#2c82d8", "#1d5eb5"], e: [0, 4, 10, 20, 42] },
    bounce: [0.05, 0.04, 0.01],
    sat: 1.18,
    cloud: { lit: "#fffdf4", mid: "#efe8de", shade: "#cbc5d8" },
  },
  winter: {
    az: 78,
    el: 28,
    lit: [1.38, 1.44, 1.56],
    shade: [0.33, 0.38, 0.52],
    lift: [0.08, 0.1, 0.17],
    lambert: 0.32,
    sideK: 0.88,
    term: 0.2,
    charTint: [0.94, 0.96, 1.0],
    charShade: 0.88,
    charGrad: 0.07,
    bodyGrad: 0.18,
    sideTint: [0.82, 0.88, 0.98],
    actorShadow: false,
    fog: "#d8e4f2",
    fogNear: 18,
    fogFar: 170,
    sunDisc: "#eef6ff",
    sunCol: "#e6f2ff",
    sunI: 2.3,
    sky: "#dfe9f5",
    ground: "#b2bccb",
    hemiI: 0.72,
    bias: -0.00025,
    normalBias: 0.015,
    skyStops: { c: ["#dfe8f4", "#c8d7ea", "#9bb5d6", "#7997be", "#5d7ba4"], e: [0, 4, 10, 20, 42] },
    bounce: [0.01, 0.02, 0.04],
    sat: 0.86,
    cloud: { lit: "#f5f8fc", mid: "#d8e2ef", shade: "#b3c0d4" },
  },
  twilight: {
    az: -28,
    el: 12,
    lit: [0.68, 0.82, 1.24],
    shade: [0.14, 0.18, 0.35],
    lift: [0.04, 0.07, 0.16],
    lambert: 0.32,
    sideK: 0.84,
    term: 0.18,
    charTint: [0.76, 0.86, 1.0],
    charShade: 0.82,
    charGrad: 0.09,
    bodyGrad: 0.24,
    sideTint: [0.64, 0.73, 0.96],
    actorShadow: false,
    fog: "#38548c",
    fogNear: 18,
    fogFar: 170,
    sunDisc: "#8eb2f2",
    sunCol: "#90b8ff",
    sunI: 1.9,
    sky: "#506ba8",
    ground: "#2f3d63",
    hemiI: 0.55,
    bias: -0.0003,
    normalBias: 0.018,
    skyStops: { c: ["#4a68a6", "#39528e", "#283d73", "#1b2b59", "#121d42"], e: [0, 4, 10, 20, 42] },
    bounce: [0.03, 0.04, 0.08],
    sat: 0.94,
    cloud: { lit: "#748ec4", mid: "#4e679e", shade: "#314373" },
  },
};

const lerpC3 = (a: C3, b: C3, t: number): C3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

function lerpHex(a: string, b: string, t: number): string {
  const A = parseInt(a.slice(1), 16);
  const B = parseInt(b.slice(1), 16);
  const ch = (shift: number) =>
    Math.round(((A >> shift) & 255) * (1 - t) + ((B >> shift) & 255) * t)
      .toString(16)
      .padStart(2, "0");
  return `#${ch(16)}${ch(8)}${ch(0)}`;
}

export function blendLights(from: LightMood, to: LightMood, t: number): LightPreset {
  if (t <= 0.001 || from === to) return LIGHTS[from];
  if (t >= 0.999) return LIGHTS[to];
  const A = LIGHTS[from];
  const B = LIGHTS[to];
  const L = (x: number, y: number) => x + (y - x) * t;
  return {
    az: L(A.az, B.az),
    el: L(A.el, B.el),
    lit: lerpC3(A.lit, B.lit, t),
    shade: lerpC3(A.shade, B.shade, t),
    lift: lerpC3(A.lift, B.lift, t),
    lambert: L(A.lambert, B.lambert),
    sideK: L(A.sideK, B.sideK),
    term: L(A.term, B.term),
    charTint: lerpC3(A.charTint, B.charTint, t),
    charShade: L(A.charShade, B.charShade),
    charGrad: L(A.charGrad, B.charGrad),
    bodyGrad: L(A.bodyGrad, B.bodyGrad),
    sideTint: lerpC3(A.sideTint, B.sideTint, t),
    actorShadow: t > 0.5 ? B.actorShadow : A.actorShadow,
    fog: lerpHex(A.fog, B.fog, t),
    fogNear: L(A.fogNear, B.fogNear),
    fogFar: L(A.fogFar, B.fogFar),
    sunDisc: lerpHex(A.sunDisc, B.sunDisc, t),
    sunCol: lerpHex(A.sunCol, B.sunCol, t),
    sunI: L(A.sunI, B.sunI),
    sky: lerpHex(A.sky, B.sky, t),
    ground: lerpHex(A.ground, B.ground, t),
    hemiI: L(A.hemiI, B.hemiI),
    bias: L(A.bias, B.bias),
    normalBias: L(A.normalBias, B.normalBias),
    skyStops: {
      c: [
        lerpHex(A.skyStops.c[0], B.skyStops.c[0], t),
        lerpHex(A.skyStops.c[1], B.skyStops.c[1], t),
        lerpHex(A.skyStops.c[2], B.skyStops.c[2], t),
        lerpHex(A.skyStops.c[3], B.skyStops.c[3], t),
        lerpHex(A.skyStops.c[4], B.skyStops.c[4], t),
      ],
      e: A.skyStops.e,
    },
    bounce: lerpC3(A.bounce, B.bounce, t),
    sat: L(A.sat, B.sat),
    cloud: {
      lit: lerpHex(A.cloud.lit, B.cloud.lit, t),
      mid: lerpHex(A.cloud.mid, B.cloud.mid, t),
      shade: lerpHex(A.cloud.shade, B.cloud.shade, t),
    },
  };
}
