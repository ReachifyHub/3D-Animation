import { AUDIO_DURATION, TIMESTAMPS } from "../story/timestamps";

export const AUDIO_SR = 44100;
export const TAU = Math.PI * 2;

export function nSamples(sec: number, sr = AUDIO_SR): number {
  return Math.max(1, Math.round(sec * sr));
}

export function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** Deterministic seeded PRNG (Mulberry32) so sound synthesis is reproducible */
export function makeRng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    uniform: (lo = 0, hi = 1) => lo + (hi - lo) * next(),
    normal: (mean = 0, std = 1) => {
      const u1 = Math.max(1e-7, next());
      const u2 = next();
      return mean + std * Math.sqrt(-2 * Math.log(u1)) * Math.cos(TAU * u2);
    },
    int: (lo: number, hi: number) => Math.floor(lo + (hi - lo) * next()),
  };
}

export type Rng = ReturnType<typeof makeRng>;

export interface BiquadCoeffs {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

export function calcBiquad(
  kind: "lowpass" | "highpass" | "bandpass" | "peak" | "lowshelf" | "highshelf",
  freq: number,
  q = 0.707,
  gainDb = 0,
  sr = AUDIO_SR,
): BiquadCoeffs {
  const f = Math.max(20, Math.min(sr * 0.45, freq));
  const w0 = (TAU * f) / sr;
  const cosW = Math.cos(w0);
  const sinW = Math.sin(w0);
  const alpha = sinW / (2 * Math.max(0.1, q));
  const A = Math.pow(10, gainDb / 40);

  let b0 = 1;
  let b1 = 0;
  let b2 = 0;
  let a0 = 1;
  let a1 = 0;
  let a2 = 0;

  if (kind === "lowpass") {
    b0 = (1 - cosW) * 0.5;
    b1 = 1 - cosW;
    b2 = (1 - cosW) * 0.5;
    a0 = 1 + alpha;
    a1 = -2 * cosW;
    a2 = 1 - alpha;
  } else if (kind === "highpass") {
    b0 = (1 + cosW) * 0.5;
    b1 = -(1 + cosW);
    b2 = (1 + cosW) * 0.5;
    a0 = 1 + alpha;
    a1 = -2 * cosW;
    a2 = 1 - alpha;
  } else if (kind === "bandpass") {
    b0 = alpha;
    b1 = 0;
    b2 = -alpha;
    a0 = 1 + alpha;
    a1 = -2 * cosW;
    a2 = 1 - alpha;
  } else if (kind === "peak") {
    b0 = 1 + alpha * A;
    b1 = -2 * cosW;
    b2 = 1 - alpha * A;
    a0 = 1 + alpha / A;
    a1 = -2 * cosW;
    a2 = 1 - alpha / A;
  } else if (kind === "lowshelf") {
    const sa = 2 * Math.sqrt(A) * alpha;
    b0 = A * (A + 1 - (A - 1) * cosW + sa);
    b1 = 2 * A * (A - 1 - (A + 1) * cosW);
    b2 = A * (A + 1 - (A - 1) * cosW - sa);
    a0 = A + 1 + (A - 1) * cosW + sa;
    a1 = -2 * (A - 1 + (A + 1) * cosW);
    a2 = A + 1 + (A - 1) * cosW - sa;
  } else {
    const sa = 2 * Math.sqrt(A) * alpha;
    b0 = A * (A + 1 + (A - 1) * cosW + sa);
    b1 = -2 * A * (A - 1 + (A + 1) * cosW);
    b2 = A * (A + 1 + (A - 1) * cosW - sa);
    a0 = A + 1 - (A - 1) * cosW + sa;
    a1 = 2 * (A - 1 - (A + 1) * cosW);
    a2 = A + 1 - (A - 1) * cosW - sa;
  }

  return {
    b0: b0 / a0,
    b1: b1 / a0,
    b2: b2 / a0,
    a1: a1 / a0,
    a2: a2 / a0,
  };
}

export function applyBiquad(x: Float32Array, c: BiquadCoeffs): Float32Array {
  const y = new Float32Array(x.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const x0 = x[i];
    const y0 = c.b0 * x0 + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
    y[i] = y0;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
  }
  return y;
}

export function lpFilter(x: Float32Array, freq: number, q = 0.707, sr = AUDIO_SR): Float32Array {
  return applyBiquad(x, calcBiquad("lowpass", freq, q, 0, sr));
}

export function hpFilter(x: Float32Array, freq: number, q = 0.707, sr = AUDIO_SR): Float32Array {
  return applyBiquad(x, calcBiquad("highpass", freq, q, 0, sr));
}

export function bpFilter(x: Float32Array, freq: number, q = 1.5, sr = AUDIO_SR): Float32Array {
  return applyBiquad(x, calcBiquad("bandpass", freq, q, 0, sr));
}

export function peakFilter(x: Float32Array, freq: number, gainDb: number, q = 1.0, sr = AUDIO_SR): Float32Array {
  return applyBiquad(x, calcBiquad("peak", freq, q, gainDb, sr));
}

/** Parallel modal resonator bank: modes = [freq, q, gain] */
export function resBank(x: Float32Array, modes: readonly [number, number, number][], sr = AUDIO_SR): Float32Array {
  const out = new Float32Array(x.length);
  for (const [f, q, g] of modes) {
    if (f >= sr * 0.44) continue;
    const band = bpFilter(x, f, q, sr);
    for (let i = 0; i < out.length; i++) {
      out[i] += g * band[i];
    }
  }
  return out;
}

/** Pink-ish / brown-ish noise generator via Paul Kellet / leaky integrator approximation */
export function coloredNoise(n: number, r: Rng, color: "white" | "pink" | "brown" = "pink"): Float32Array {
  const out = new Float32Array(n);
  if (color === "white") {
    for (let i = 0; i < n; i++) out[i] = r.uniform(-1, 1);
    return out;
  }
  if (color === "brown") {
    let last = 0;
    for (let i = 0; i < n; i++) {
      last = (last + 0.04 * r.uniform(-1, 1)) / 1.02;
      out[i] = last * 3.5;
    }
    return out;
  }
  // Voss-McCartney / Kellet 3-pole pink noise
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  for (let i = 0; i < n; i++) {
    const w = r.uniform(-1, 1);
    b0 = 0.99765 * b0 + w * 0.099046;
    b1 = 0.963 * b1 + w * 0.2965164;
    b2 = 0.57 * b2 + w * 1.0526913;
    out[i] = (b0 + b1 + b2 + b3 + w * 0.1848) * 0.22;
    b3 = w * 0.115926;
  }
  return out;
}

/** Smooth low-frequency control noise (Hz) normalized roughly to [-1, 1] */
export function smoothControl(n: number, r: Rng, rateHz = 1.5, sr = AUDIO_SR): Float32Array {
  const ctrlSr = 100;
  const m = Math.max(6, Math.ceil((n / sr) * ctrlSr) + 4);
  const raw = new Float32Array(m);
  for (let i = 0; i < m; i++) raw[i] = r.normal(0, 1);
  const filt = lpFilter(lpFilter(raw, rateHz, 0.7, ctrlSr), rateHz, 0.7, ctrlSr);
  let maxAbs = 1e-6;
  for (let i = 0; i < m; i++) {
    const a = Math.abs(filt[i]);
    if (a > maxAbs) maxAbs = a;
  }
  const out = new Float32Array(n);
  const scale = ctrlSr / sr;
  for (let i = 0; i < n; i++) {
    const idx = i * scale;
    const i0 = Math.min(m - 2, Math.floor(idx));
    const f = idx - i0;
    out[i] = (filt[i0] * (1 - f) + filt[i0 + 1] * f) / maxAbs;
  }
  return out;
}

/** Exponentially decaying modal partial bank with optional initial pitch glide */
export function modalSynth(
  dur: number,
  modes: readonly [number, number, number][],
  r: Rng,
  glide = 0,
  glideTau = 0.02,
  sr = AUDIO_SR,
): Float32Array {
  const n = nSamples(dur, sr);
  const out = new Float32Array(n);
  for (const [f0, amp, tau] of modes) {
    if (f0 >= sr * 0.44 || amp <= 0) continue;
    let ph = r.uniform(0, TAU);
    const step = (TAU * f0) / sr;
    const decay = Math.exp(-1 / (tau * sr));
    let env = amp;
    if (glide === 0) {
      for (let i = 0; i < n; i++) {
        out[i] += env * Math.sin(ph);
        ph += step;
        env *= decay;
      }
    } else {
      const gDec = Math.exp(-1 / (glideTau * sr));
      let g = glide;
      for (let i = 0; i < n; i++) {
        out[i] += env * Math.sin(ph);
        ph += step * (1 + g);
        g *= gDec;
        env *= decay;
      }
    }
  }
  return out;
}

/** Stick-slip friction impulse train (wooden hinges, creaks) */
export function stickSlipImpulses(
  dur: number,
  rateStart: number,
  rateEnd: number,
  r: Rng,
  jitter = 0.14,
  sr = AUDIO_SR,
): Float32Array {
  const n = nSamples(dur, sr);
  const out = new Float32Array(n);
  let t = r.uniform(0, 0.01);
  while (t < dur) {
    const u = t / dur;
    const rate = rateStart + (rateEnd - rateStart) * u;
    const k = Math.min(n - 1, Math.floor(t * sr));
    const bell = Math.sin(Math.PI * Math.min(1, u));
    out[k] += (0.55 + 0.45 * bell) * r.uniform(0.55, 1.0);
    t += (1 / Math.max(8, rate)) * Math.max(0.25, 1 + r.normal(0, jitter));
  }
  return out;
}

/** Apply cosine fade-in / fade-out in-place and return buffer */
export function applyFades(x: Float32Array, fadeInSec = 0.004, fadeOutSec = 0.02, sr = AUDIO_SR): Float32Array {
  const fin = Math.min(x.length, Math.floor(fadeInSec * sr));
  const fout = Math.min(x.length, Math.floor(fadeOutSec * sr));
  for (let i = 0; i < fin; i++) {
    const u = i / Math.max(1, fin);
    x[i] *= 0.5 - 0.5 * Math.cos(Math.PI * u);
  }
  const startOut = x.length - fout;
  for (let i = 0; i < fout; i++) {
    const u = i / Math.max(1, fout);
    x[startOut + i] *= 0.5 + 0.5 * Math.cos(Math.PI * u);
  }
  return x;
}

export function normalizePeak(x: Float32Array, peakTarget = 0.92): Float32Array {
  let max = 1e-8;
  for (let i = 0; i < x.length; i++) {
    const a = Math.abs(x[i]);
    if (a > max) max = a;
  }
  const scale = peakTarget / max;
  for (let i = 0; i < x.length; i++) x[i] *= scale;
  return x;
}

/** Constant-power stereo pan placement into stereo buffers L/R */
export function addToStereo(
  L: Float32Array,
  R: Float32Array,
  mono: Float32Array,
  startSec: number,
  gain = 1,
  pan = 0,
  sr = AUDIO_SR,
) {
  const clampedPan = Math.max(-1, Math.min(1, pan));
  const theta = ((clampedPan + 1) * Math.PI) / 4;
  const gl = gain * Math.cos(theta) * Math.SQRT2;
  const gr = gain * Math.sin(theta) * Math.SQRT2;
  const idx0 = Math.round(startSec * sr);
  const a = Math.max(0, idx0);
  const b = Math.min(L.length, idx0 + mono.length);
  for (let i = a; i < b; i++) {
    const s = mono[i - idx0];
    L[i] += s * gl;
    R[i] += s * gr;
  }
}

export function addMonoToMono(dst: Float32Array, src: Float32Array, startSec: number, gain = 1, sr = AUDIO_SR) {
  const idx0 = Math.round(startSec * sr);
  const a = Math.max(0, idx0);
  const b = Math.min(dst.length, idx0 + src.length);
  for (let i = a; i < b; i++) {
    dst[i] += src[i - idx0] * gain;
  }
}

/** Create realistic stereo room / station-hall convolution impulse response for Web Audio ConvolverNode */
export function createHallIR(ctx: BaseAudioContext, rt60 = 1.45, preDelaySec = 0.014, hfDamp = 0.55): AudioBuffer {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * (rt60 * 1.15 + preDelaySec));
  const buf = ctx.createBuffer(2, len, sr);
  const rng = makeRng(192403);
  const preN = Math.floor(preDelaySec * sr);

  // Early reflections (Taisho wooden-stone station concourse / warm concert hall)
  const early: [number, number, number][] = [
    [0.018, 0.34, -0.45],
    [0.029, 0.28, 0.52],
    [0.044, 0.21, -0.22],
    [0.067, 0.16, 0.38],
    [0.091, 0.11, -0.6],
  ];

  for (let ch = 0; ch < 2; ch++) {
    const out = buf.getChannelData(ch);
    let lpState = 0;
    const normDecay = 6.91 / rt60;
    for (let i = preN; i < len; i++) {
      const t = (i - preN) / sr;
      const env = Math.exp(-normDecay * t) * Math.min(1, t / 0.025);
      const raw = rng.normal(0, 1);
      const dampCoeff = Math.max(0.08, 1 - hfDamp * Math.min(0.85, t / rt60));
      lpState = lpState + dampCoeff * (raw - lpState);
      out[i] = lpState * env * 0.18;
    }
    for (const [et, eg, ep] of early) {
      const k = Math.min(len - 1, preN + Math.floor(et * sr));
      const panGain = ch === 0 ? Math.cos(((ep + 1) * Math.PI) / 4) : Math.sin(((ep + 1) * Math.PI) / 4);
      out[k] += eg * panGain * 0.45;
    }
  }
  return buf;
}

/**
 * Compute smooth voice-first ducking gain curve (100 Hz control rate) from Deepgram TIMESTAMPS.words.
 * Keeps narration crisp on top while letting music & ambience bloom in natural pauses.
 */
export function computeSpeechDuckCurve(
  duration = AUDIO_DURATION + 0.5,
  duckLinear = 0.64,
  ctrlHz = 100,
): Float32Array {
  const n = Math.ceil(duration * ctrlHz) + 2;
  const active = new Uint8Array(n);
  for (const w of TIMESTAMPS.words) {
    const s = Math.max(0, Math.floor((w.start - 0.1) * ctrlHz));
    const e = Math.min(n - 1, Math.ceil((w.end + 0.14) * ctrlHz));
    for (let i = s; i <= e; i++) active[i] = 1;
  }
  // Smooth asymmetric attack (75ms) & gentle release (440ms)
  const kAtt = 1 - Math.exp(-1 / (0.075 * ctrlHz));
  const kRel = 1 - Math.exp(-1 / (0.44 * ctrlHz));
  const env = new Float32Array(n);
  let state = 0;
  for (let i = 0; i < n; i++) {
    const target = active[i] ? 1 : 0;
    state += (target - state) * (target > state ? kAtt : kRel);
    env[i] = 1 - (1 - duckLinear) * state;
  }
  return env;
}

export function sampleControlCurve(curve: Float32Array, sec: number, ctrlHz = 100): number {
  const pos = Math.max(0, Math.min(curve.length - 1.001, sec * ctrlHz));
  const i0 = Math.floor(pos);
  const f = pos - i0;
  return curve[i0] * (1 - f) + curve[i0 + 1] * f;
}
