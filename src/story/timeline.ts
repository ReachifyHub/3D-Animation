import { AUDIO_DURATION, CUES, FPS } from "./timestamps";

export type V3 = [number, number, number];
export type LightMood = "day" | "morning" | "golden" | "summer" | "winter" | "twilight";

export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => {
  const u = clamp01(x);
  return u * u * (3 - 2 * u);
};
export const glide = (u: number) => {
  const x = clamp01(u);
  return x * x * x * (x * (6 * x - 15) + 10);
};
export const mix1 = (a: number, b: number, t: number) => a + (b - a) * t;
export const mixV3 = (a: V3, b: V3, t: number): V3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

// ---- World stage anchors (metres) ----
export const HACHI_SPOT: V3 = [1.25, 0, -4.4];
export const STATUE_SPOT: V3 = [2.65, 0, -4.5];
export const GATE_POS: V3 = [0, 0, -9.2];
export const CLOCK_POS: V3 = [0, 5.95, -9.49];
export const TRAIN_Z = -15.6;
export const YARD_ORIGIN: V3 = [96, 0, 0];
export const YARD_GATE: V3 = [96, 0, -3.4];
export const WORK_ORIGIN: V3 = [-96, 0, 0];

export interface ShotDef {
  id: number;
  a: number; // start sec
  b: number; // end sec
  place: "plaza" | "yard" | "work" | "mixed";
  mood: (t: number) => { from: LightMood; to: LightMood; mix: number };
}

const solidMood = (m: LightMood) => () => ({ from: m, to: m, mix: 0 });

export const SHOTS: ShotDef[] = [
  // 1: Hook — Hachiko outside 1920s Shibuya Station as clock strikes 3:00
  { id: 1, a: 0, b: CUES.FLASH_TO_1924, place: "plaza", mood: solidMood("day") },
  // 2: 1924 Adoption + warm morning walk up to the ticket gate
  { id: 2, a: CUES.FLASH_TO_1924, b: CUES.SPRING_DAY, place: "plaza", mood: solidMood("morning") },
  // 3: Spring day -> sudden golden-hour stroke at work (18.90..21.35) -> empty departing train at Shibuya (21.35..22.755)
  {
    id: 3,
    a: CUES.SPRING_DAY,
    b: CUES.MOVED_YARD,
    place: "mixed",
    mood: (t) => ({
      from: "morning",
      to: "golden",
      mix: smooth((t - 18.6) / 0.45),
    }),
  },
  // 4: Suburban yard escape (22.76..26.35) -> slide back onto brick plaza (26.35..29.02)
  { id: 4, a: CUES.MOVED_YARD, b: CUES.VIGIL_THREE, place: "mixed", mood: solidMood("day") },
  // 5: 3:00 PM vigil + stern station worker trying to shoo Hachiko off
  { id: 5, a: CUES.VIGIL_THREE, b: CUES.COMMUTER_WATCH, place: "plaza", mood: solidMood("day") },
  // 6: Commuters glance between brass pocket watch & arriving express train
  { id: 6, a: CUES.COMMUTER_WATCH, b: CUES.SUMMER_HEAT, place: "plaza", mood: solidMood("day") },
  // 7: Rapid weather cycle (summer sun -> winter snow) + nine years on the same bricks
  {
    id: 7,
    a: CUES.SUMMER_HEAT,
    b: CUES.TWILIGHT_START,
    place: "plaza",
    mood: (t) => {
      if (t < 45.95) return { from: "day", to: "summer", mix: smooth((t - CUES.SUMMER_HEAT) / 0.45) };
      if (t < 47.45) return { from: "summer", to: "winter", mix: smooth((t - 45.95) / 0.55) };
      if (t < 49.1) return { from: "winter", to: "golden", mix: smooth((t - 47.55) / 1.1) };
      return { from: "golden", to: "day", mix: smooth((t - 49.1) / 1.1) };
    },
  },
  // 8: Cool twilight blue intimate close-up: wristwatch contrast, twitching nose/ears, wavy scent trails, express rumble, sliding doors
  {
    id: 8,
    a: CUES.TWILIGHT_START,
    b: CUES.NEWSPAPER_DAY,
    place: "plaza",
    mood: (t) => ({
      from: "day",
      to: "twilight",
      mix: smooth((t - CUES.TWILIGHT_START) / 0.85),
    }),
  },
  // 9: Snap back to bright daylight + spinning newspaper headline + strangers with treats
  { id: 9, a: CUES.NEWSPAPER_DAY, b: CUES.STATUE_FUNDED, place: "plaza", mood: solidMood("day") },
  // 10: Funded bronze statue + dramatic push-in + red velvet cloth drop unveiling
  {
    id: 10,
    a: CUES.STATUE_FUNDED,
    b: CUES.FINALE_HOLD,
    place: "plaza",
    mood: (t) => ({
      from: "day",
      to: "golden",
      mix: 0.35 * smooth((t - 74.5) / 2.5),
    }),
  },
  // 11: Heroic finale — Hachiko sitting beside his bronze statue watching the gate
  {
    id: 11,
    a: CUES.FINALE_HOLD,
    b: AUDIO_DURATION + 0.1,
    place: "plaza",
    mood: (t) => ({
      from: "day",
      to: "golden",
      mix: 0.35 + 0.25 * smooth((t - CUES.FINALE_HOLD) / 3.5),
    }),
  },
];

export function shotAtTime(t: number): ShotDef {
  for (let i = 0; i < SHOTS.length; i++) {
    if (t >= SHOTS[i].a && t < SHOTS[i].b) return SHOTS[i];
  }
  return SHOTS[SHOTS.length - 1];
}

/** Sub-scene selector for Shot 3 & 4 */
export function activeLocaleAt(t: number): "plaza" | "work" | "yard" {
  if (t >= 18.9 && t < 21.35) return "work";
  if (t >= CUES.MOVED_YARD && t < 26.35) return "yard";
  return "plaza";
}

/** 4-frame white flash transition intensity (0..1) right after the 6.88s hook and 64.36s daylight snap */
export function flashAlphaAt(t: number): number {
  const f1 = Math.max(0, 1 - Math.abs(t - CUES.FLASH_TO_1924) / (2.5 / FPS));
  const f2 = 0.72 * Math.max(0, 1 - Math.abs(t - CUES.NEWSPAPER_DAY) / (2 / FPS));
  return Math.max(f1, f2);
}

// ---- Camera Grammar (reference motion.md) ----
export interface CamState {
  pos: V3;
  look: V3;
  fov: number;
  roll: number;
  focusDist?: number;
  cInf: number;
}

interface CamKey {
  t: number;
  dur?: number;
  cut?: boolean;
  s: (t: number) => Omit<CamState, "fov" | "roll" | "cInf"> & { fov?: number; roll?: number; cInf?: number };
}

const pushK = (t: number, t0: number, ratePerSec: number, punchPerSec = 0, punchDur = 1.1) => {
  const x = Math.max(0, t - t0);
  let s = ratePerSec * x;
  if (punchPerSec > ratePerSec) {
    const p = Math.min(x, punchDur);
    s += (punchPerSec - ratePerSec) * p * 0.75;
  }
  return Math.exp(-s);
};

const dolly = (
  pos: V3,
  look: V3,
  k: number,
  rest: Partial<CamState> = {},
): Omit<CamState, "fov" | "roll" | "cInf"> & { fov?: number; roll?: number; cInf?: number } => ({
  pos: [
    look[0] + (pos[0] - look[0]) * k,
    look[1] + (pos[1] - look[1]) * k,
    look[2] + (pos[2] - look[2]) * k,
  ],
  look,
  ...rest,
});

const fullCam = (c: ReturnType<CamKey["s"]>): CamState => ({
  fov: 40,
  roll: 0,
  cInf: 0,
  ...c,
});

const mixCam = (a: CamState, b: CamState, k: number): CamState => ({
  pos: mixV3(a.pos, b.pos, k),
  look: mixV3(a.look, b.look, k),
  fov: mix1(a.fov, b.fov, k),
  roll: mix1(a.roll, b.roll, k),
  cInf: mix1(a.cInf, b.cInf, k),
  focusDist:
    a.focusDist !== undefined && b.focusDist !== undefined
      ? mix1(a.focusDist, b.focusDist, k)
      : b.focusDist ?? a.focusDist,
});

/** 7-frame alternating impact kicks on clock strike, stroke shock, express rumble, sliding halt, and cloth unveil */
const KICKS: [number, number][] = [
  [CUES.CLOCK_STRIKE_1, 0.9],
  [CUES.STROKE_HIT, 1.2],
  [CUES.PLAZA_SLIDE + 0.15, 0.85],
  [CUES.CLOCK_STRIKE_2, 0.7],
  [CUES.RUMBLE_KICK, 1.35],
  [CUES.CLOTH_DROP_START + 0.1, 0.65],
];

export function kickAt(t: number): number {
  let a = 0;
  for (const [t0, g] of KICKS) {
    const n = Math.floor((t - t0) * FPS + 1e-6);
    if (n >= 0 && n < 7) {
      a += g * (n % 2 ? -1 : 1) * (1 - n / 7) ** 1.5;
    }
  }
  return a;
}

const CAM_KEYS: CamKey[] = [
  // Shot 1: Medium close-up on Hachiko outside 1920s Shibuya Station with Clock Tower completely inside frame
  {
    t: 0,
    cut: true,
    s: (t) => dolly([2.45, 1.12, 0.9], [0.55, 2.25, -7.8], pushK(t, 0, 0.04, 0.07, 1.2), { fov: 46, cInf: 8, roll: -0.015 }),
  },
  // Pull back slightly to frame clock striking 3 & commuters at the open gate
  {
    t: 2.1,
    dur: 1.0,
    s: (t) => dolly([3.2, 1.35, 2.5], [0.5, 2.3, -8.4], pushK(t, 2.1, 0.035), { fov: 46, cInf: 6, roll: 0.018 }),
  },
  // Shot 2 (6.88s Flash -> 1924): Warm morning adoption & walk to ticket gate
  {
    t: CUES.FLASH_TO_1924,
    cut: true,
    s: (t) => dolly([-3.8, 1.32, 3.2], [-1.3, 0.78, -2.5], pushK(t, CUES.FLASH_TO_1924, 0.045), { fov: 42, cInf: 9 }),
  },
  // Tracking Professor + Hachiko walking cleanly up to the open center Shibuya gate
  {
    t: CUES.MORNING_WALK - 0.1,
    dur: 0.9,
    s: (t) => dolly([1.85, 1.4, -0.4], [-0.05, 1.22, -9.8], pushK(t, CUES.MORNING_WALK, 0.05), { fov: 42, cInf: 7 }),
  },
  // Shot 3a (17.155..18.90s): Spring afternoon — Hachiko waiting attentively toward open center gate
  {
    t: CUES.SPRING_DAY,
    cut: true,
    s: (t) => dolly([0.2, 1.12, -0.7], [0.55, 1.1, -9.6], pushK(t, CUES.SPRING_DAY, 0.045), { fov: 42, cInf: 7 }),
  },
  // Shot 3b (18.90..21.35s): Sudden golden-hour stroke at Professor Ueno's University Courtyard (unobstructed!)
  {
    t: 18.9,
    cut: true,
    s: (t) =>
      dolly(
        [WORK_ORIGIN[0] + 2.15, 1.22, -5.1],
        [WORK_ORIGIN[0], 0.82, -0.6],
        pushK(t, 18.9, 0.06, 0.12, 1.4),
        { fov: 40, cInf: 9, roll: t >= CUES.STROKE_HIT ? 0.065 : 0.015 },
      ),
  },
  // Shot 3c (21.35..22.755s): Empty departing express train seen clearly through the open Shibuya ticket gate
  {
    t: 21.35,
    cut: true,
    s: (t) => dolly([-0.35, 1.18, -0.9], [0.35, 1.28, -14.2], pushK(t, 21.35, 0.05), { fov: 41, cInf: 8 }),
  },
  // Shot 4a (22.755..26.35s): Suburban Yard & outward-opening gate escape (3/4 front-left view along path!)
  {
    t: CUES.MOVED_YARD,
    cut: true,
    s: (t) => dolly([YARD_ORIGIN[0] + 4.3, 1.42, -7.8], [YARD_ORIGIN[0] - 0.1, 0.78, -2.0], pushK(t, CUES.MOVED_YARD, 0.035), { fov: 42, cInf: 8 }),
  },
  {
    t: CUES.YARD_ESCAPE - 0.1,
    dur: 0.5,
    s: (t) => dolly([YARD_ORIGIN[0] + 3.4, 1.05, -7.6], [YARD_ORIGIN[0] + 0.1, 0.68, -3.5], pushK(t, CUES.YARD_ESCAPE, 0.07), { fov: 41, cInf: 6, roll: -0.03 }),
  },
  // Shot 4b (26.35..29.02s): Hard cut back to Shibuya plaza for Hachiko's fast trot & slide back onto his bricks
  {
    t: 26.35,
    cut: true,
    s: (t) => dolly([0.2, 0.92, 1.45], [-0.45, 0.68, -3.8], pushK(t, 26.35, 0.06), { fov: 44, cInf: 8, roll: 0.025 }),
  },
  // Shot 5 (29.02..38.46s): 03:00 vigil + stern attendant chasing him away
  {
    t: CUES.VIGIL_THREE,
    cut: true,
    s: (t) => dolly([2.75, 1.42, 2.2], [0.45, 2.1, -8.5], pushK(t, CUES.VIGIL_THREE, 0.035), { fov: 45, cInf: 6 }),
  },
  {
    t: CUES.WORKER_SHOO - 0.1,
    dur: 0.65,
    s: (t) => dolly([-1.45, 1.15, -0.4], [0.65, 0.95, -5.0], pushK(t, CUES.WORKER_SHOO, 0.055), { fov: 40, cInf: 8, roll: -0.028 }),
  },
  // Shot 6 (39.02..44.835s): Commuters glancing between foreground brass pocket watch & arriving express through open gate
  {
    t: CUES.COMMUTER_WATCH,
    cut: true,
    s: (t) => dolly([-1.35, 1.32, 1.2], [0.35, 1.35, -9.8], pushK(t, CUES.COMMUTER_WATCH, 0.045), { fov: 40, cInf: 10, focusDist: 3.3 }),
  },
  // Shot 7 (44.835..50.755s): Rapid weather cycling (summer -> winter -> 9 years) around unmoved Hachiko
  {
    t: CUES.SUMMER_HEAT,
    cut: true,
    s: (t) => dolly([2.75, 1.12, -0.35], [0.95, 1.05, -5.5], pushK(t, CUES.SUMMER_HEAT, 0.035), { fov: 42, cInf: 6 }),
  },
  // Shot 8 (50.755..64.36s): Twilight blue — wristwatch contrast, then intimate close-up on nose/ears & scent trails, then open archway doors
  {
    t: CUES.TWILIGHT_START,
    cut: true,
    s: (t) => dolly([2.45, 1.1, -1.25], [1.2, 0.72, -4.5], pushK(t, CUES.TWILIGHT_START, 0.045), { fov: 38, cInf: 11 }),
  },
  // Intimate close-up on Hachiko's twitching nose & ears with scent trails drifting past
  {
    t: CUES.SCENT_TRAILS - 0.15,
    dur: 0.75,
    s: (t) => dolly([0.35, 0.72, -2.2], [1.22, 0.58, -4.45], pushK(t, CUES.SCENT_TRAILS, 0.06), { fov: 33, cInf: 14, focusDist: 2.3 }),
  },
  // Rumble & sliding door hope framed cleanly down center ticket archway
  {
    t: CUES.SLIDING_DOOR - 0.15,
    dur: 0.8,
    s: (t) => dolly([1.05, 1.22, -1.2], [0.05, 1.4, -14.2], pushK(t, CUES.SLIDING_DOOR, 0.055), { fov: 39, cInf: 10, focusDist: 5.2 }),
  },
  // Shot 9 (64.36..70.44s): Bright daylight snap — spinning newspaper + crowds with treats
  {
    t: CUES.NEWSPAPER_DAY,
    cut: true,
    s: (t) => dolly([1.5, 1.32, 0.2], [1.25, 1.0, -4.6], pushK(t, CUES.NEWSPAPER_DAY, 0.04), { fov: 42, cInf: 8 }),
  },
  {
    t: CUES.STRANGERS_TREATS - 0.15,
    dur: 0.75,
    s: (t) => dolly([-1.8, 1.45, 0.85], [1.25, 0.92, -4.7], pushK(t, CUES.STRANGERS_TREATS, 0.045), { fov: 43, cInf: 6 }),
  },
  // Shot 10 (70.44..78.01s): Commuters fund bronze statue -> dramatic push-in on velvet cloth unveiling
  {
    t: CUES.STATUE_FUNDED,
    cut: true,
    s: (t) => dolly([3.85, 1.42, 0.35], [1.95, 1.05, -4.55], pushK(t, CUES.STATUE_FUNDED, 0.045), { fov: 40, cInf: 7 }),
  },
  {
    t: CUES.UNVEILING_START - 0.1,
    dur: 0.65,
    s: (t) => dolly([3.4, 1.22, -1.05], [2.15, 0.98, -4.5], pushK(t, CUES.UNVEILING_START, 0.085, 0.14, 1.5), { fov: 36, cInf: 10, roll: -0.02 }),
  },
  // Shot 11 (78.01..82.486s): Heroic Finale — slow pull-back showing real Hachiko beside his bronze Akita twin facing the gate
  {
    t: CUES.FINALE_HOLD,
    dur: 1.0,
    s: (t) => {
      const u = glide((t - CUES.FINALE_HOLD) / 4.2);
      const pos = mixV3([3.45, 1.18, -1.2], [4.75, 1.78, 2.0], u);
      const look = mixV3([1.95, 0.95, -4.5], [1.35, 1.28, -6.5], u);
      return { pos, look, fov: 37 + 5 * u, roll: 0, cInf: 7 - 3.5 * u };
    },
  },
];

export function camAtTime(t: number): CamState {
  let cur = fullCam(CAM_KEYS[0].s(t));
  for (let i = 1; i < CAM_KEYS.length; i++) {
    const k = CAM_KEYS[i];
    if (t < k.t) break;
    if (k.cut) {
      cur = fullCam(k.s(t));
    } else {
      cur = mixCam(cur, fullCam(k.s(t)), glide((t - k.t) / (k.dur ?? 0.75)));
    }
  }
  const kick = kickAt(t);
  if (kick !== 0) {
    const dx = cur.look[0] - cur.pos[0];
    const dy = cur.look[1] - cur.pos[1];
    const dz = cur.look[2] - cur.pos[2];
    const L = Math.hypot(dx, dy, dz) || 1;
    const h = Math.hypot(dx, dz) || 1;
    const m = (3.5 / 640) * Math.tan((cur.fov * Math.PI) / 360) * L * kick;
    cur = {
      ...cur,
      look: [cur.look[0] - (dz / h) * m, cur.look[1] + 0.65 * m, cur.look[2] + (dx / h) * m],
      roll: cur.roll + kick * 0.005,
    };
  }
  return cur;
}

// ---- Exact Audio-Locked Prop & Animation Functions ----

/** Clock minute hand angle (rad, 0 = 12 o'clock / top, clockwise negative) and hour hand angle */
export function clockHandsAt(t: number): { hourRad: number; minRad: number } {
  if (t < CUES.FLASH_TO_1924) {
    const u = smooth((t - 0.1) / (CUES.CLOCK_STRIKE_1 - 0.1));
    const min = mix1(Math.PI * 0.16, 0, u);
    const hour = -Math.PI * 0.5 + mix1(0.05, 0, u);
    return { hourRad: hour, minRad: min };
  }
  if (t < CUES.SPRING_DAY) {
    const u = smooth((t - CUES.MORNING_WALK) / 4.2);
    const min = -u * Math.PI * 2;
    const hour = mix1((-8 / 12) * Math.PI * 2, -Math.PI * 0.5, u);
    return { hourRad: hour, minRad: min };
  }
  if (t >= CUES.VIGIL_THREE && t < CUES.COMMUTER_WATCH) {
    const u = smooth((t - 29.15) / (CUES.CLOCK_STRIKE_2 - 29.15));
    return { hourRad: -Math.PI * 0.5, minRad: mix1(Math.PI * 0.12, 0, u) };
  }
  if (t >= CUES.NINE_YEARS && t < CUES.TWILIGHT_START) {
    const spin = (t - CUES.NINE_YEARS) * 7.5;
    return { hourRad: -Math.PI * 0.5 - spin * 0.25, minRad: -spin };
  }
  return { hourRad: -Math.PI * 0.5, minRad: 0 };
}

/** 1920s Express Train X position along platform track & sliding door opening (0 = shut, 1 = wide open) */
export function trainStateAt(t: number): { x: number; doorOpen: number; visible: boolean } {
  if (t >= 11.5 && t < CUES.SPRING_DAY) {
    const u = smooth((t - 14.4) / 2.3);
    return { x: mix1(-36, 0, u), doorOpen: smooth((t - 16.5) / 0.5), visible: true };
  }
  // Shot 3: empty train departs clearly down platform during golden shift & post-stroke cut
  if (t >= CUES.SPRING_DAY && t < CUES.MOVED_YARD) {
    const u = smooth((t - 20.6) / 2.1);
    return { x: mix1(0, 14, u * u), doorOpen: 0, visible: true };
  }
  if (t >= 26.35 && t < CUES.COMMUTER_WATCH) {
    const u = smooth((t - 29.4) / 2.6);
    const door = smooth((t - 31.6) / 0.55) * (1 - smooth((t - 34.4) / 0.5));
    return { x: mix1(-28, 0, u), doorOpen: door, visible: true };
  }
  if (t >= CUES.COMMUTER_WATCH && t < CUES.SUMMER_HEAT) {
    const u = smooth((t - 40.4) / 3.5);
    return { x: mix1(-42, 0, u), doorOpen: smooth((t - 43.7) / 0.55), visible: true };
  }
  if (t >= CUES.SCENT_TRAILS && t < CUES.NEWSPAPER_DAY) {
    const u = smooth((t - 56.2) / 3.2);
    const door = smooth((t - CUES.DOOR_OPEN + 0.15) / 0.85);
    return { x: mix1(-32, 0, u), doorOpen: door, visible: true };
  }
  return { x: 0, doorOpen: t >= CUES.STRANGERS_TREATS ? 0.65 : 0, visible: t < CUES.MOVED_YARD || t >= 26.35 };
}

/** Suburban yard wooden gate swing angle (rad): swings OUTWARD (+1.5 rad toward -z) as Hachiko dashes out! */
export function yardGateAngleAt(t: number): number {
  if (t < CUES.YARD_ESCAPE - 0.15) return 0;
  const u = smooth((t - (CUES.YARD_ESCAPE - 0.15)) / 0.38);
  return 1.52 * u;
}

/** Weather intensities (summerHeat 0..1, snowFall 0..1) */
export function weatherAt(t: number): { heat: number; snow: number } {
  if (t >= CUES.SUMMER_HEAT && t < 46.15) {
    return { heat: smooth((t - CUES.SUMMER_HEAT) / 0.35) * (1 - smooth((t - 45.9) / 0.3)), snow: 0 };
  }
  if (t >= 45.9 && t < 48.2) {
    const snow = smooth((t - 46.0) / 0.35) * (1 - smooth((t - 47.45) / 0.65));
    return { heat: 0, snow };
  }
  return { heat: 0, snow: 0 };
}

/** Red velvet cloth drop progress (0 = draped tightly over statue, 1 = dropped to base) + statue visibility */
export function unveilingAt(t: number): { showStatue: boolean; clothDrop: number } {
  if (t < CUES.STATUE_FUNDED) return { showStatue: false, clothDrop: 0 };
  const drop = smooth((t - CUES.CLOTH_DROP_START) / (CUES.CLOTH_DROP_END - CUES.CLOTH_DROP_START));
  return { showStatue: true, clothDrop: drop };
}

/** Hero spinning newspaper progress (0 = hidden, 0..1 = flying/spinning in & resting) */
export function newspaperAt(t: number): { visible: boolean; spin: number; scale: number; alpha: number } {
  if (t < CUES.NEWSPAPER_DAY + 0.1 || t > 67.3) {
    return { visible: false, spin: 0, scale: 0, alpha: 0 };
  }
  const enter = smooth((t - (CUES.NEWSPAPER_DAY + 0.12)) / 0.75);
  const exit = smooth((t - 66.55) / 0.65);
  return {
    visible: true,
    spin: (1 - enter) * Math.PI * 4.2 + 0.08 * Math.sin(t * 2.5),
    scale: enter * (1 - exit * 0.85),
    alpha: Math.min(1, enter * 2) * (1 - exit),
  };
}
