import {
  addMonoToMono,
  addToStereo,
  applyFades,
  AUDIO_SR,
  bpFilter,
  coloredNoise,
  computeSpeechDuckCurve,
  createHallIR,
  hpFilter,
  lpFilter,
  makeRng,
  modalSynth,
  nSamples,
  peakFilter,
  resBank,
  Rng,
  smoothControl,
  stickSlipImpulses,
  TAU,
} from "./dsp";
import { AUDIO_DURATION, CUES } from "../story/timestamps";

const WOOD_MODES: readonly [number, number, number][] = [
  [210, 8, 1.0],
  [485, 11, 0.78],
  [890, 14, 0.52],
  [1580, 16, 0.3],
];

const METAL_RAIL_MODES: readonly [number, number, number][] = [
  [320, 16, 0.8],
  [740, 22, 1.0],
  [1360, 26, 0.6],
  [2250, 30, 0.35],
];

function toMonoBuffer(ctx: BaseAudioContext, mono: Float32Array): AudioBuffer {
  const buf = ctx.createBuffer(1, mono.length, AUDIO_SR);
  buf.getChannelData(0).set(mono);
  return buf;
}

function toStereoBuffer(ctx: BaseAudioContext, L: Float32Array, R: Float32Array): AudioBuffer {
  const buf = ctx.createBuffer(2, L.length, AUDIO_SR);
  buf.getChannelData(0).set(L);
  buf.getChannelData(1).set(R);
  return buf;
}

/** Mechanical brass clock / pocket-watch escapement tick */
function genClockTick(high: boolean, r: Rng): Float32Array {
  const dur = 0.085;
  const n = nSamples(dur);
  const fPing = high ? 3280 : 2540;
  const ring = modalSynth(
    dur,
    [
      [fPing, 0.7, 0.011],
      [fPing * 1.72, 0.45, 0.007],
      [high ? 680 : 510, 0.55, 0.016],
    ],
    r,
  );
  const click = bpFilter(coloredNoise(n, r, "white"), high ? 4200 : 3400, 1.8);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / AUDIO_SR;
    out[i] = ring[i] * 0.6 + click[i] * Math.exp(-t / 0.0014) * 0.85;
  }
  return applyFades(out, 0.0003, 0.015);
}

/** Heavy cast bronze/brass 1920s Shibuya clock tower bell */
function genStationBell(r: Rng): Float32Array {
  const dur = 2.5;
  const f = 523.25; // C5 bright tower bell
  const bell = modalSynth(
    dur,
    [
      [f * 0.5, 0.32, 2.2], // hum
      [f, 1.0, 1.7], // prime
      [f * 1.2, 0.52, 1.25], // minor third tierce
      [f * 1.5, 0.38, 1.0], // fifth
      [f * 2.0, 0.6, 0.85], // nominal
      [f * 2.98, 0.25, 0.45],
      [f * 4.18, 0.14, 0.22],
    ],
    r,
  );
  const thud = lpFilter(coloredNoise(nSamples(0.12), r, "brown"), 420, 0.9);
  for (let i = 0; i < thud.length; i++) {
    bell[i] += thud[i] * Math.exp(-i / (0.009 * AUDIO_SR)) * 0.38;
  }
  return applyFades(bell, 0.001, 0.2);
}

/** Formant-filtered vocal-tract Akita dog vocalization (puppy yip vs adult bark) */
function synthCanineVocal(
  fStart: number,
  fPeak: number,
  fEnd: number,
  dur: number,
  f1: number,
  f2: number,
  r: Rng,
): Float32Array {
  const n = nSamples(dur);
  const src = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const u = i / n;
    const pitch = u < 0.24 ? fStart + (fPeak - fStart) * (u / 0.24) : fPeak + (fEnd - fPeak) * ((u - 0.24) / 0.76);
    ph += (TAU * pitch) / AUDIO_SR;
    // Glottal pulse harmonics (1..8)
    let g = 0;
    for (let k = 1; k <= 8; k++) {
      g += (1 / Math.pow(k, 0.95)) * Math.sin(k * ph);
    }
    const env = Math.min(1, u / 0.12) * Math.exp(-Math.max(0, u - 0.12) / 0.38);
    src[i] = g * env * 0.28;
  }
  // Dual vocal-tract snout formants + breath puff
  const form1 = bpFilter(src, f1, 3.2);
  const form2 = bpFilter(src, f2, 4.0);
  const air = bpFilter(coloredNoise(n, r, "pink"), f2 * 1.1, 1.5);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const u = i / n;
    const airEnv = Math.exp(-u / 0.35) * Math.min(1, u / 0.08);
    out[i] = form1[i] * 1.15 + form2[i] * 0.78 + air[i] * airEnv * 0.24;
  }
  return applyFades(out, 0.003, 0.03);
}

function genPuppyYip(r: Rng): Float32Array {
  const out = new Float32Array(nSamples(0.55));
  const y1 = synthCanineVocal(410, 680, 490, 0.14, 780, 1650, r);
  const y2 = synthCanineVocal(440, 740, 520, 0.16, 820, 1750, r);
  addMonoToMono(out, y1, 0.0, 0.85, AUDIO_SR);
  addMonoToMono(out, y2, 0.21, 0.95, AUDIO_SR);
  return out;
}

function genDogBark(r: Rng): Float32Array {
  return synthCanineVocal(175, 295, 160, 0.2, 460, 1020, r);
}

/** Realistic wet nasal inhalation sniffs */
function genDogSniff(r: Rng): Float32Array {
  const dur = 0.42;
  const out = new Float32Array(nSamples(dur));
  for (const offset of [0, 0.16]) {
    const len = nSamples(0.11);
    const nz = coloredNoise(len, r, "pink");
    const n1 = bpFilter(nz, 1550, 2.8);
    const n2 = bpFilter(nz, 2650, 3.2);
    const puff = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const u = i / len;
      const env = Math.sin(Math.PI * u) * (0.55 + 0.45 * u);
      puff[i] = (n1[i] * 0.7 + n2[i] * 0.55) * env;
    }
    addMonoToMono(out, applyFades(puff, 0.008, 0.02), offset, 1.0, AUDIO_SR);
  }
  return out;
}

/** Leather dress-shoe heel steps on Shibuya brick plaza */
function genHumanFootsteps(r: Rng): Float32Array {
  const count = 6;
  const stepSec = 0.34;
  const out = new Float32Array(nSamples(count * stepSec + 0.25));
  for (let s = 0; s < count; s++) {
    const dur = 0.18;
    const len = nSamples(dur);
    const baseF = 88 + (s % 2) * 14 + r.uniform(-6, 6);
    const brick = modalSynth(
      dur,
      [
        [baseF, 0.9, 0.028],
        [r.uniform(210, 270), 0.5, 0.016],
        [r.uniform(520, 740), 0.25, 0.01],
      ],
      r,
      0.16,
      0.012,
    );
    const grit = bpFilter(coloredNoise(len, r, "pink"), 1800, 1.2);
    const hit = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const t = i / AUDIO_SR;
      hit[i] = brick[i] * 0.65 + grit[i] * Math.exp(-t / 0.008) * 0.32;
    }
    addMonoToMono(out, applyFades(hit, 0.001, 0.02), s * stepSec, 0.72 + (s % 2) * 0.14, AUDIO_SR);
  }
  return out;
}

/** Canine paw pads + subtle nail click on brick / yard */
function genPawSteps(count: number, stepSec: number, r: Rng): Float32Array {
  const out = new Float32Array(nSamples(count * stepSec + 0.2));
  for (let s = 0; s < count; s++) {
    const len = nSamples(0.08);
    const nz = coloredNoise(len, r, "brown");
    const pad = lpFilter(nz, 550, 0.9);
    const nail = hpFilter(coloredNoise(len, r, "white"), 2800);
    const step = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const t = i / AUDIO_SR;
      const e1 = Math.exp(-t / 0.011);
      const e2 = Math.exp(-Math.max(0, t - 0.006) / 0.0025);
      step[i] = pad[i] * e1 * 0.9 + nail[i] * e2 * 0.24;
    }
    addMonoToMono(out, applyFades(step, 0.001, 0.01), s * stepSec + r.uniform(-0.008, 0.008), 0.75 + (s % 2) * 0.15, AUDIO_SR);
  }
  return out;
}

/** Taisho railway brass ticket punch click + wooden gate clack */
function genTicketGate(r: Rng): Float32Array {
  const dur = 0.28;
  const punch = modalSynth(
    dur,
    [
      [1820, 0.7, 0.018],
      [3450, 0.55, 0.011],
      [320, 0.4, 0.035],
    ],
    r,
  );
  const wood = modalSynth(dur, [[210, 0.6, 0.03], [490, 0.4, 0.02]], r);
  const out = new Float32Array(punch.length);
  addMonoToMono(out, punch, 0.0, 0.8, AUDIO_SR);
  addMonoToMono(out, wood, 0.09, 0.65, AUDIO_SR);
  return applyFades(out, 0.0005, 0.03);
}

/** 1920s Brass Twin-Chime Railway Steam Whistle with gentle breath vibrato */
function genBrassWhistle(f1: number, f2: number, dur: number, droop: number, r: Rng): Float32Array {
  const n = nSamples(dur);
  const out = new Float32Array(n);
  const steam = bpFilter(coloredNoise(n, r, "pink"), f1 * 2.2, 1.3);
  let p1 = r.uniform(0, TAU);
  let p2 = r.uniform(0, TAU);
  for (let i = 0; i < n; i++) {
    const t = i / AUDIO_SR;
    const u = t / dur;
    const pitchDrop = 1 - droop * u * u;
    const vib = 1 + 0.006 * Math.sin(TAU * 5.2 * t);
    p1 += (TAU * f1 * pitchDrop * vib) / AUDIO_SR;
    p2 += (TAU * f2 * pitchDrop * vib) / AUDIO_SR;
    const tone1 = Math.sin(p1) + 0.34 * Math.sin(2 * p1 + 0.4) + 0.14 * Math.sin(3 * p1);
    const tone2 = Math.sin(p2) + 0.3 * Math.sin(2 * p2 + 0.6) + 0.12 * Math.sin(3 * p2);
    const env = Math.min(1, t / 0.12) * Math.exp(-Math.max(0, t - dur * 0.45) / (dur * 0.38));
    out[i] = ((tone1 + tone2 * 0.88) * 0.25 + steam[i] * 0.14) * env;
  }
  return applyFades(out, 0.02, 0.14);
}

/** Arriving 1920s express train: rolling bogies, rail joint clacks, air brake release, brass whistle */
function genTrainArrive(r: Rng): Float32Array {
  const dur = 2.6;
  const n = nSamples(dur);
  const out = new Float32Array(n);

  // Heavy iron undercarriage rumble slowing down
  const rumble = lpFilter(coloredNoise(n, r, "brown"), 190, 0.8);
  const airBrake = bpFilter(coloredNoise(n, r, "pink"), 1450, 0.9);
  for (let i = 0; i < n; i++) {
    const t = i / AUDIO_SR;
    const rEnv = Math.min(1, t / 0.35) * Math.exp(-Math.max(0, t - 1.2) / 0.85);
    const bEnv = Math.min(1, Math.max(0, t - 0.55) / 0.25) * Math.exp(-Math.max(0, t - 0.95) / 0.55);
    out[i] = rumble[i] * rEnv * 0.45 + airBrake[i] * bEnv * 0.34;
  }

  // Steel rail joint clack-clacks slowing cleanly to halt
  for (const jt of [0.12, 0.25, 0.55, 0.72, 1.12, 1.34]) {
    const clack = modalSynth(0.09, [[145, 0.8, 0.025], [460, 0.5, 0.015], [1250, 0.3, 0.009]], r);
    addMonoToMono(out, clack, jt, 0.42, AUDIO_SR);
  }

  // Warm railway whistle
  const whistle = genBrassWhistle(392, 493.88, 1.25, 0.015, r);
  addMonoToMono(out, whistle, 0.18, 0.62, AUDIO_SR);
  return applyFades(out, 0.03, 0.18);
}

/** Lonely departing empty train (Shot 3c): fading steam whistle + accelerating track clacks */
function genTrainDepart(r: Rng): Float32Array {
  const dur = 2.6;
  const n = nSamples(dur);
  const out = new Float32Array(n);
  const whistle = genBrassWhistle(349.23, 440, 1.75, 0.065, r); // F4 + A4 falling Doppler
  addMonoToMono(out, whistle, 0.08, 0.65, AUDIO_SR);

  const rumble = lpFilter(coloredNoise(n, r, "brown"), 165, 0.8);
  for (let i = 0; i < n; i++) {
    const t = i / AUDIO_SR;
    const env = Math.min(1, t / 0.3) * Math.exp(-Math.max(0, t - 1.0) / 1.1);
    out[i] += rumble[i] * env * 0.38;
  }
  for (const jt of [0.35, 0.49, 0.92, 1.04, 1.42, 1.53, 1.85, 1.94]) {
    const clack = modalSynth(0.08, [[130, 0.7, 0.022], [510, 0.45, 0.012]], r);
    addMonoToMono(out, clack, jt, 0.36 * (1 - jt / 3.2), AUDIO_SR);
  }
  return applyFades(out, 0.02, 0.22);
}

/** Heavy wooden/steel train sliding carriage door rolling open on iron rail */
function genSlidingDoor(r: Rng): Float32Array {
  const dur = 0.88;
  const imp = stickSlipImpulses(dur, 48, 86, r, 0.2);
  const track = resBank(imp, METAL_RAIL_MODES);
  const airRoll = bpFilter(coloredNoise(nSamples(dur), r, "brown"), 360, 0.85);
  const out = new Float32Array(nSamples(dur));
  for (let i = 0; i < out.length; i++) {
    const t = i / AUDIO_SR;
    const env = Math.sin(Math.PI * Math.min(1, t / dur));
    out[i] = (track[i] * 0.75 + airRoll[i] * 0.45) * env;
  }
  // Wooden latch click at open end
  const latch = modalSynth(0.14, [[175, 0.9, 0.025], [640, 0.5, 0.014]], r);
  addMonoToMono(out, latch, 0.66, 0.7, AUDIO_SR);
  return applyFades(out, 0.01, 0.06);
}

/** Sudden stroke heart thump + muffled briefcase drop on stone courtyard */
function genStrokeImpact(r: Rng): Float32Array {
  const dur = 1.25;
  const out = new Float32Array(nSamples(dur));
  // Lub-dub deep cardiac pulse
  const lub = modalSynth(0.28, [[58, 1.0, 0.09], [112, 0.45, 0.05]], r, 0.28, 0.03);
  const dub = modalSynth(0.32, [[49, 0.95, 0.11], [96, 0.4, 0.06]], r, 0.24, 0.03);
  addMonoToMono(out, lub, 0.0, 0.85, AUDIO_SR);
  addMonoToMono(out, dub, 0.22, 0.95, AUDIO_SR);

  // Briefcase leather/brass thud onto courtyard slabs
  const caseThud = modalSynth(0.22, [[105, 0.8, 0.038], [260, 0.45, 0.02], [1180, 0.25, 0.012]], r);
  addMonoToMono(out, caseThud, 0.34, 0.72, AUDIO_SR);
  return applyFades(out, 0.002, 0.15);
}

/** Suburban yard wooden gate stick-slip creak + iron latch clink + post thump */
function genYardGate(r: Rng): Float32Array {
  const dur = 0.62;
  const n = nSamples(dur);
  const imp = stickSlipImpulses(0.45, 95, 165, r, 0.15);
  const hinge = resBank(imp, WOOD_MODES);
  const latch = modalSynth(0.12, [[2200, 0.7, 0.012], [3900, 0.45, 0.007]], r);
  const stopThump = modalSynth(0.18, [[115, 0.85, 0.035], [290, 0.5, 0.02]], r);

  const out = new Float32Array(n);
  addMonoToMono(out, latch, 0.0, 0.65, AUDIO_SR);
  addMonoToMono(out, hinge, 0.04, 0.85, AUDIO_SR);
  addMonoToMono(out, stopThump, 0.42, 0.75, AUDIO_SR);
  return applyFades(out, 0.002, 0.05);
}

/** Skid on brick plaza tiles */
function genPlazaSlide(r: Rng): Float32Array {
  const dur = 0.58;
  const n = nSamples(dur);
  const grit = bpFilter(coloredNoise(n, r, "pink"), 1450, 1.3);
  const scrape = bpFilter(coloredNoise(n, r, "brown"), 480, 1.1);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const u = i / n;
    const env = Math.min(1, u / 0.1) * Math.exp(-Math.max(0, u - 0.1) / 0.32);
    out[i] = (grit[i] * 0.65 + scrape[i] * 0.55) * env;
  }
  return applyFades(out, 0.004, 0.05);
}

/** Straw broom bristles sweeping briskly across stone bricks */
function genBroomWhoosh(r: Rng): Float32Array {
  const dur = 0.38;
  const n = nSamples(dur);
  const bristle = hpFilter(coloredNoise(n, r, "pink"), 1150);
  const air = bpFilter(coloredNoise(n, r, "brown"), 620, 1.2);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const u = i / n;
    const env = Math.pow(Math.sin(Math.PI * u), 1.4);
    out[i] = (bristle[i] * 0.58 + air[i] * 0.52) * env;
  }
  return applyFades(out, 0.008, 0.04);
}

/** Express rumble passing nearby */
function genExpressRumble(r: Rng): Float32Array {
  const dur = 2.6;
  const n = nSamples(dur);
  const sub = lpFilter(coloredNoise(n, r, "brown"), 145, 0.75);
  const body = bpFilter(coloredNoise(n, r, "brown"), 260, 0.9);
  const mod = smoothControl(n, r, 3.2);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const u = i / n;
    const env = Math.sin(Math.PI * Math.pow(u, 0.85));
    out[i] = (sub[i] * 0.82 + body[i] * 0.38) * (0.78 + 0.22 * mod[i]) * env;
  }
  return applyFades(out, 0.06, 0.25);
}

/** Broadsheet newspaper crisp paper crackle & snap */
function genNewspaperSnap(r: Rng): Float32Array {
  const dur = 0.34;
  const n = nSamples(dur);
  const paper = hpFilter(coloredNoise(n, r, "white"), 1900);
  const fold = bpFilter(coloredNoise(n, r, "pink"), 920, 1.1);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / AUDIO_SR;
    const e1 = Math.exp(-t / 0.032) * (1 - Math.exp(-t / 0.003));
    const e2 = Math.exp(-Math.max(0, t - 0.11) / 0.045) * (t > 0.11 ? 1 : 0);
    out[i] = (paper[i] * 0.75 + fold[i] * 0.4) * (e1 + 0.65 * e2);
  }
  return applyFades(out, 0.001, 0.04);
}

/** Plush heavy velvet drape sliding down bronze statue */
function genVelvetWhoosh(r: Rng): Float32Array {
  const dur = 1.15;
  const n = nSamples(dur);
  const silk = bpFilter(coloredNoise(n, r, "pink"), 780, 0.9);
  const rustle = hpFilter(coloredNoise(n, r, "pink"), 2100);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const u = i / n;
    const env = Math.sin(Math.PI * Math.pow(u, 0.8));
    out[i] = (silk[i] * 0.65 + rustle[i] * 0.22) * env;
  }
  return applyFades(out, 0.02, 0.12);
}

/** Warm 28-person stereo crowd applause swell */
function genCrowdApplause(r: Rng): [Float32Array, Float32Array] {
  const dur = 3.2;
  const n = nSamples(dur);
  const L = new Float32Array(n);
  const R = new Float32Array(n);

  for (let p = 0; p < 28; p++) {
    const rate = r.uniform(3.4, 5.4);
    const fc = r.uniform(950, 2400);
    const cup = r.uniform(0.15, 0.65);
    const pan = r.uniform(-0.88, 0.88);
    let tm = r.uniform(0.05, 0.35);
    const track = new Float32Array(n);

    while (tm < dur - 0.12) {
      const u = tm / dur;
      const swell = Math.sin(Math.PI * Math.pow(u, 0.75));
      const cLen = nSamples(0.045);
      const nz = coloredNoise(cLen, r, "pink");
      const palm = bpFilter(nz, fc * r.uniform(0.9, 1.1), 1.6);
      const hollow = bpFilter(nz, r.uniform(440, 680), 3.4);
      const clap = new Float32Array(cLen);
      for (let i = 0; i < cLen; i++) {
        const t = i / AUDIO_SR;
        clap[i] = (palm[i] + cup * hollow[i]) * Math.exp(-t / r.uniform(0.006, 0.011)) * swell;
      }
      addMonoToMono(track, clap, tm, r.uniform(0.35, 0.85), AUDIO_SR);
      tm += (1 / rate) * r.uniform(0.82, 1.18);
    }
    addToStereo(L, R, track, 0, 0.26, pan, AUDIO_SR);
  }
  return [applyFades(L, 0.1, 0.5), applyFades(R, 0.1, 0.5)];
}

/** Soft airy flash shimmer transition */
function genShimmerFlash(r: Rng): Float32Array {
  const dur = 0.72;
  const n = nSamples(dur);
  const whoosh = bpFilter(coloredNoise(n, r, "pink"), 1100, 0.9);
  const chime = modalSynth(
    dur,
    [
      [1046.5, 0.35, 0.4],
      [1318.5, 0.28, 0.42],
      [1567.98, 0.24, 0.45],
    ],
    r,
  );
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const u = i / n;
    const env = Math.sin(Math.PI * u);
    out[i] = whoosh[i] * env * 0.4 + chime[i] * 0.45;
  }
  return applyFades(out, 0.01, 0.12);
}

/**
 * Synthesize continuous 82.5s atmospheric soundscape bed matched scene-by-scene:
 * - Shibuya daytime plaza breeze + sparse sparrows + soft distant Taisho chatter
 * - Blazing summer Japanese cicada chorus (Shot 7)
 * - Howling winter snow wind (Shot 7)
 * - Quiet twilight evening crickets (Shot 8)
 */
export async function renderAmbienceBed(ctxSampleRate: number): Promise<AudioBuffer> {
  const dur = AUDIO_DURATION + 0.6;
  const outN = Math.ceil(dur * ctxSampleRate);
  const offline = new OfflineAudioContext(2, outN, ctxSampleRate);
  const r = makeRng(192809);

  // 3-second seamless pink noise loop (rendered once in <3ms)
  const loopLen = nSamples(3.0, AUDIO_SR);
  const pinkL = coloredNoise(loopLen, r, "pink");
  const pinkR = coloredNoise(loopLen, r, "pink");
  const pinkBuf = offline.createBuffer(2, loopLen, AUDIO_SR);
  pinkBuf.getChannelData(0).set(pinkL);
  pinkBuf.getChannelData(1).set(pinkR);

  // Speech-ducked master ambience bus
  const duck = computeSpeechDuckCurve(dur, 0.7, 100);
  const tailStart = AUDIO_DURATION - 1.0;
  for (let i = 0; i < duck.length; i++) {
    const t = i / 100;
    if (t > tailStart) duck[i] *= Math.max(0, (AUDIO_DURATION - t) / 1.0);
  }
  const master = offline.createGain();
  master.gain.setValueCurveAtTime(duck, 0, Math.min(dur, (duck.length - 1) / 100));
  master.connect(offline.destination);

  // 1. Continuous gentle outdoor air bed (60 - 650 Hz)
  const airSrc = offline.createBufferSource();
  airSrc.buffer = pinkBuf;
  airSrc.loop = true;
  const airLp = offline.createBiquadFilter();
  airLp.type = "lowpass";
  airLp.frequency.value = 640;
  const airHp = offline.createBiquadFilter();
  airHp.type = "highpass";
  airHp.frequency.value = 65;
  const airGain = offline.createGain();
  airGain.gain.value = 0.045;
  airSrc.connect(airHp).connect(airLp).connect(airGain).connect(master);
  airSrc.start(0);

  // 2. Summer cicadas chorus (Shot 7: 44.7..46.3s)
  const cicSrc = offline.createBufferSource();
  cicSrc.buffer = pinkBuf;
  cicSrc.loop = true;
  const cicBp = offline.createBiquadFilter();
  cicBp.type = "bandpass";
  cicBp.frequency.value = 4650;
  cicBp.Q.value = 3.2;
  const cicGain = offline.createGain();
  cicGain.gain.setValueAtTime(0.0001, CUES.SUMMER_HEAT - 0.1);
  cicGain.gain.linearRampToValueAtTime(0.11, CUES.SUMMER_HEAT + 0.35);
  cicGain.gain.exponentialRampToValueAtTime(0.0001, 46.25);
  cicSrc.connect(cicBp).connect(cicGain).connect(master);
  cicSrc.start(CUES.SUMMER_HEAT - 0.1);
  cicSrc.stop(46.35);

  // 3. Howling winter snow wind gusts (Shot 7: 45.85..48.35s)
  const windSrc = offline.createBufferSource();
  windSrc.buffer = pinkBuf;
  windSrc.loop = true;
  const windBp = offline.createBiquadFilter();
  windBp.type = "bandpass";
  windBp.frequency.setValueAtTime(380, 45.85);
  windBp.frequency.linearRampToValueAtTime(760, 46.7);
  windBp.frequency.linearRampToValueAtTime(420, 48.2);
  windBp.Q.value = 2.6;
  const windGain = offline.createGain();
  windGain.gain.setValueAtTime(0.0001, 45.85);
  windGain.gain.linearRampToValueAtTime(0.16, 46.45);
  windGain.gain.exponentialRampToValueAtTime(0.0001, 48.3);
  windSrc.connect(windBp).connect(windGain).connect(master);
  windSrc.start(45.85);
  windSrc.stop(48.35);

  // 4. Sparse sunny morning & finale sparrows
  const birdWindows: [number, number][] = [
    [7.5, 16.5],
    [23.0, 26.2],
    [65.0, 74.0],
  ];
  for (const [a, b] of birdWindows) {
    let tm = a + r.uniform(0.2, 0.9);
    while (tm < b) {
      const f0 = r.uniform(3400, 4900);
      const osc = offline.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(f0, tm);
      osc.frequency.linearRampToValueAtTime(f0 * 1.24, tm + 0.03);
      osc.frequency.linearRampToValueAtTime(f0 * 0.95, tm + 0.065);
      const bg = offline.createGain();
      bg.gain.setValueAtTime(0.0001, tm);
      bg.gain.linearRampToValueAtTime(0.025, tm + 0.02);
      bg.gain.exponentialRampToValueAtTime(0.0001, tm + 0.068);
      const bp = offline.createStereoPanner();
      bp.pan.value = r.uniform(-0.75, 0.75);
      osc.connect(bg).connect(bp).connect(master);
      osc.start(tm);
      osc.stop(tm + 0.075);
      tm += r.uniform(0.95, 2.3);
    }
  }

  return offline.startRendering();
}

export interface FoleyBank {
  clockTickHi: AudioBuffer;
  clockTickLo: AudioBuffer;
  stationBell: AudioBuffer;
  puppyYip: AudioBuffer;
  dogBark: AudioBuffer;
  dogSniff: AudioBuffer;
  humanSteps: AudioBuffer;
  pawSteps6: AudioBuffer;
  pawSteps8: AudioBuffer;
  ticketGate: AudioBuffer;
  trainArrive: AudioBuffer;
  trainDepart: AudioBuffer;
  slidingDoor: AudioBuffer;
  strokeImpact: AudioBuffer;
  yardGate: AudioBuffer;
  plazaSlide: AudioBuffer;
  broomWhoosh: AudioBuffer;
  expressRumble: AudioBuffer;
  newspaperSnap: AudioBuffer;
  velvetWhoosh: AudioBuffer;
  crowdApplause: AudioBuffer;
  shimmerFlash: AudioBuffer;
  hallIR: AudioBuffer;
}

export function buildFoleyBank(ctx: BaseAudioContext): FoleyBank {
  const r = makeRng(19250521);
  const [appL, appR] = genCrowdApplause(r);
  return {
    clockTickHi: toMonoBuffer(ctx, peakFilter(genClockTick(true, r), 1800, 1.5, 1.0)),
    clockTickLo: toMonoBuffer(ctx, peakFilter(genClockTick(false, r), 1500, 1.5, 1.0)),
    stationBell: toMonoBuffer(ctx, genStationBell(r)),
    puppyYip: toMonoBuffer(ctx, genPuppyYip(r)),
    dogBark: toMonoBuffer(ctx, genDogBark(r)),
    dogSniff: toMonoBuffer(ctx, genDogSniff(r)),
    humanSteps: toMonoBuffer(ctx, genHumanFootsteps(r)),
    pawSteps6: toMonoBuffer(ctx, genPawSteps(6, 0.13, r)),
    pawSteps8: toMonoBuffer(ctx, genPawSteps(8, 0.13, r)),
    ticketGate: toMonoBuffer(ctx, genTicketGate(r)),
    trainArrive: toMonoBuffer(ctx, genTrainArrive(r)),
    trainDepart: toMonoBuffer(ctx, genTrainDepart(r)),
    slidingDoor: toMonoBuffer(ctx, genSlidingDoor(r)),
    strokeImpact: toMonoBuffer(ctx, genStrokeImpact(r)),
    yardGate: toMonoBuffer(ctx, genYardGate(r)),
    plazaSlide: toMonoBuffer(ctx, genPlazaSlide(r)),
    broomWhoosh: toMonoBuffer(ctx, genBroomWhoosh(r)),
    expressRumble: toMonoBuffer(ctx, genExpressRumble(r)),
    newspaperSnap: toMonoBuffer(ctx, genNewspaperSnap(r)),
    velvetWhoosh: toMonoBuffer(ctx, genVelvetWhoosh(r)),
    crowdApplause: toStereoBuffer(ctx, appL, appR),
    shimmerFlash: toMonoBuffer(ctx, genShimmerFlash(r)),
    hallIR: createHallIR(ctx, 1.15, 0.012, 0.65),
  };
}
