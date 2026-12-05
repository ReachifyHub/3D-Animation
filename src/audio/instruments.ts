import { AUDIO_SR, makeRng, nSamples, Rng, TAU } from "./dsp";

export interface InstrumentWaves {
  piano: PeriodicWave;
  strings: PeriodicWave;
  cello: PeriodicWave;
  harp: PeriodicWave;
  horn: PeriodicWave;
  musicBoxBuffers: Map<number, AudioBuffer>;
}

function buildWave(ctx: BaseAudioContext, harmonicAmps: number[]): PeriodicWave {
  const real = new Float32Array(harmonicAmps.length + 1);
  const imag = new Float32Array(harmonicAmps.length + 1);
  for (let k = 1; k <= harmonicAmps.length; k++) {
    // Cosine/sine phase spread for rich acoustic warmth
    const a = harmonicAmps[k - 1];
    imag[k] = a * (k % 2 === 0 ? 0.85 : 1.0);
    real[k] = a * (k % 3 === 0 ? 0.35 : -0.15);
  }
  return ctx.createPeriodicWave(real, imag, { disableNormalization: false });
}

/** Fast modal cantilever tine buffer for music-box / celesta (<1ms per pitch, cached) */
function synthMusicBoxBuf(ctx: BaseAudioContext, freq: number, r: Rng): AudioBuffer {
  const dur = 1.45;
  const sr = ctx.sampleRate;
  const n = Math.floor(dur * sr);
  const buf = ctx.createBuffer(1, n, sr);
  const out = buf.getChannelData(0);

  const modes: [number, number, number][] = [
    [freq, 1.0, 1.05],
    [freq * 2.0, 0.08, 0.42],
    [freq * 6.27, 0.14, 0.075],
    [freq * 17.55, 0.05, 0.02],
  ];

  for (const [f0, amp, tau] of modes) {
    if (f0 >= sr * 0.44) continue;
    const dphi = (TAU * f0) / sr;
    const cosD = Math.cos(dphi);
    const sinD = Math.sin(dphi);
    const dec = Math.exp(-1 / (tau * sr));
    const ph0 = r.uniform(0, TAU);
    let re = Math.cos(ph0) * amp * 0.32;
    let im = Math.sin(ph0) * amp * 0.32;
    for (let i = 0; i < n; i++) {
      out[i] += im;
      const nre = (re * cosD - im * sinD) * dec;
      const nim = (re * sinD + im * cosD) * dec;
      re = nre;
      im = nim;
    }
  }
  // Tiny mechanical tine pluck click
  for (let i = 0; i < Math.min(n, 220); i++) {
    out[i] += r.uniform(-0.08, 0.08) * Math.exp(-i / 24);
  }
  return buf;
}

export function createInstrumentWaves(ctx: BaseAudioContext): InstrumentWaves {
  const r = makeRng(192408);

  // Warm felt upright piano harmonics (gentle upper roll-off)
  const pianoAmps: number[] = [];
  for (let k = 1; k <= 14; k++) {
    pianoAmps.push(Math.pow(k, -1.45) * (1 / (1 + Math.pow(k / 7, 2))));
  }

  // Bowed solo cello & warm string ensemble harmonics with body formant shape
  const celloAmps: number[] = [];
  for (let k = 1; k <= 18; k++) {
    const form = 1 + 0.45 * Math.exp(-Math.pow((k - 3) / 2.2, 2)) + 0.25 * Math.exp(-Math.pow((k - 7) / 3, 2));
    celloAmps.push((1 / Math.pow(k, 1.08)) * form);
  }

  const stringAmps: number[] = [];
  for (let k = 1; k <= 16; k++) {
    stringAmps.push(1 / Math.pow(k, 1.25));
  }

  // Acoustic harp / nylon string comb harmonics
  const harpAmps: number[] = [];
  for (let k = 1; k <= 16; k++) {
    harpAmps.push(Math.abs(Math.sin(Math.PI * k * 0.19)) / Math.pow(k, 1.2));
  }

  // Warm French horn harmonics
  const hornAmps: number[] = [];
  for (let k = 1; k <= 12; k++) {
    hornAmps.push(Math.pow(k, -1.15) * (1 + 0.65 * Math.exp(-Math.pow((k - 2.5) / 1.8, 2))));
  }

  // Pre-render exact music-box / celesta pitches used in the score
  const musicBoxMidis = [65, 67, 69, 72, 74, 76, 77, 79, 81, 82, 84, 86, 89];
  const musicBoxBuffers = new Map<number, AudioBuffer>();
  for (const m of musicBoxMidis) {
    const f = 440 * Math.pow(2, (m - 69) / 12);
    musicBoxBuffers.set(m, synthMusicBoxBuf(ctx, f, r));
  }

  return {
    piano: buildWave(ctx, pianoAmps),
    strings: buildWave(ctx, stringAmps),
    cello: buildWave(ctx, celloAmps),
    harp: buildWave(ctx, harpAmps),
    horn: buildWave(ctx, hornAmps),
    musicBoxBuffers,
  };
}

/** Soft felt mallet thump buffer for piano key realism */
export function createPianoThumpBuffer(ctx: BaseAudioContext): AudioBuffer {
  const n = nSamples(0.08, AUDIO_SR);
  const buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const ch = buf.getChannelData(0);
  const r = makeRng(441);
  let lp = 0;
  for (let i = 0; i < Math.min(n, ch.length); i++) {
    const raw = r.uniform(-1, 1);
    lp = lp + 0.08 * (raw - lp);
    ch[i] = lp * Math.exp(-i / (0.016 * ctx.sampleRate)) * 0.45;
  }
  return buf;
}
