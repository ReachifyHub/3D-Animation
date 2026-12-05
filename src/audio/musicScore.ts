import {
  computeSpeechDuckCurve,
  createHallIR,
  midiToHz,
} from "./dsp";
import { createInstrumentWaves, createPianoThumpBuffer } from "./instruments";
import { AUDIO_DURATION, CUES } from "../story/timestamps";

const NOTE: Record<string, number> = {
  D2: 38, F2: 41, G2: 43, A2: 45, Bb2: 46, C3: 48,
  D3: 50, E3: 52, F3: 53, G3: 55, A3: 57, Bb3: 58, B3: 59, C4: 60,
  D4: 62, E4: 64, F4: 65, G4: 67, A4: 69, Bb4: 70, B4: 71, C5: 72,
  D5: 74, E5: 76, F5: 77, G5: 79, A5: 81, Bb5: 82, C6: 84, D6: 86, F6: 89,
};

const M = (name: string): number => NOTE[name] ?? 60;

/**
 * Render the bespoke 82.5s Hachiko background score into a stereo AudioBuffer
 * using native Web Audio OfflineAudioContext + PeriodicWave + ConvolverNode hall reverb.
 * Runs off-thread in <150ms without blocking UI interactions.
 */
export async function renderOriginalMusicScore(ctxSampleRate: number): Promise<AudioBuffer> {
  const dur = AUDIO_DURATION + 0.6;
  const totalSamples = Math.ceil(dur * ctxSampleRate);
  const offline = new OfflineAudioContext(2, totalSamples, ctxSampleRate);

  const waves = createInstrumentWaves(offline);
  const thumpBuf = createPianoThumpBuffer(offline);

  const dryBus = offline.createGain();
  const wetBus = offline.createGain();
  const convolver = offline.createConvolver();
  convolver.buffer = createHallIR(offline, 1.55, 0.016, 0.55);

  const wetGain = offline.createGain();
  wetGain.gain.value = 0.48;

  // Mild vocal-clarity pocket EQ around 2.15 kHz so narration sits comfortably on top
  const vocalCarve = offline.createBiquadFilter();
  vocalCarve.type = "peaking";
  vocalCarve.frequency.value = 2150;
  vocalCarve.Q.value = 1.0;
  vocalCarve.gain.value = -2.8;

  // Deepgram speech ducking + end-tail fade
  const duckCtrl = computeSpeechDuckCurve(dur, 0.62, 100);
  const tailStart = AUDIO_DURATION - 1.4;
  for (let i = 0; i < duckCtrl.length; i++) {
    const t = i / 100;
    if (t > tailStart) {
      const fade = Math.max(0, Math.min(1, (AUDIO_DURATION - t) / 1.4));
      duckCtrl[i] *= fade * fade;
    }
  }
  const masterDuck = offline.createGain();
  masterDuck.gain.setValueCurveAtTime(duckCtrl, 0, Math.min(dur, (duckCtrl.length - 1) / 100));

  const hpf = offline.createBiquadFilter();
  hpf.type = "highpass";
  hpf.frequency.value = 38;

  dryBus.connect(vocalCarve);
  wetBus.connect(convolver);
  convolver.connect(wetGain);
  wetGain.connect(vocalCarve);
  vocalCarve.connect(masterDuck);
  masterDuck.connect(hpf);
  hpf.connect(offline.destination);

  const routeNote = (node: AudioNode, panAmt: number, sendAmt: number) => {
    const panner = offline.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, panAmt));
    node.connect(panner);
    panner.connect(dryBus);
    if (sendAmt > 0) {
      const send = offline.createGain();
      send.gain.value = sendAmt;
      panner.connect(send).connect(wetBus);
    }
  };

  // Warm Felt Upright Piano
  const piano = (t: number, note: string, d: number, vel: number, pan = -0.1, send = 0.28) => {
    const freq = midiToHz(M(note));
    const osc = offline.createOscillator();
    osc.setPeriodicWave(waves.piano);
    osc.frequency.setValueAtTime(freq, t);

    const lpf = offline.createBiquadFilter();
    lpf.type = "lowpass";
    lpf.Q.value = 0.7;
    lpf.frequency.setValueAtTime(Math.min(4800, freq * (3.5 + 2.5 * vel)), t);
    lpf.frequency.exponentialRampToValueAtTime(Math.max(260, freq * 1.4), t + d + 0.4);

    const g = offline.createGain();
    const rel = Math.min(1.5, Math.max(0.5, d * 0.6));
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.24 * vel, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.08 * vel, t + d);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d + rel);

    osc.connect(lpf).connect(g);
    routeNote(g, pan, send);
    osc.start(t);
    osc.stop(t + d + rel + 0.05);

    // Felt hammer thump transient
    const thump = offline.createBufferSource();
    thump.buffer = thumpBuf;
    const tg = offline.createGain();
    tg.gain.value = 0.08 * vel;
    thump.connect(tg);
    routeNote(tg, pan, 0.08);
    thump.start(t);
  };

  // Expressive Bowed Solo Cello with warm body resonance & delayed vibrato
  const cello = (t: number, note: string, d: number, vel: number, pan = -0.16, att = 0.14, send = 0.36) => {
    const freq = midiToHz(M(note));
    const osc = offline.createOscillator();
    osc.setPeriodicWave(waves.cello);
    osc.frequency.setValueAtTime(freq, t);

    // Delayed vibrato LFO
    const lfo = offline.createOscillator();
    lfo.frequency.value = 5.1;
    const lfoGain = offline.createGain();
    lfoGain.gain.setValueAtTime(0, t);
    lfoGain.gain.linearRampToValueAtTime(14, t + Math.min(0.45, att + 0.25));
    lfo.connect(lfoGain).connect(osc.detune);

    const body = offline.createBiquadFilter();
    body.type = "lowpass";
    body.Q.value = 0.8;
    body.frequency.setValueAtTime(1600, t);

    const g = offline.createGain();
    const rel = 0.42;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.22 * vel, t + att);
    g.gain.setValueAtTime(0.2 * vel, t + d);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d + rel);

    osc.connect(body).connect(g);
    routeNote(g, pan, send);
    osc.start(t);
    lfo.start(t);
    osc.stop(t + d + rel + 0.05);
    lfo.stop(t + d + rel + 0.05);
  };

  // Warm Orchestral String Pad (detuned voices spread stereo)
  const padChord = (t: number, notes: string[], d: number, vel: number, att = 0.45, rel = 0.85) => {
    const pans = [-0.48, -0.16, 0.18, 0.5];
    notes.forEach((nt, idx) => {
      const freq = midiToHz(M(nt));
      for (const det of [-6.5, 6.5]) {
        const osc = offline.createOscillator();
        osc.setPeriodicWave(waves.strings);
        osc.frequency.setValueAtTime(freq, t);
        osc.detune.setValueAtTime(det, t);

        const lpf = offline.createBiquadFilter();
        lpf.type = "lowpass";
        lpf.frequency.value = 1850;

        const g = offline.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.068 * vel, t + att);
        g.gain.setValueAtTime(0.064 * vel, t + d);
        g.gain.exponentialRampToValueAtTime(0.0001, t + d + rel);

        osc.connect(lpf).connect(g);
        routeNote(g, pans[idx % pans.length] + det * 0.02, 0.34);
        osc.start(t);
        osc.stop(t + d + rel + 0.05);
      }
    });
  };

  // Delicate Music Box / Celesta
  const mbox = (t: number, note: string, vel: number, pan = 0.22) => {
    const m = M(note);
    const buf = waves.musicBoxBuffers.get(m);
    if (!buf) return;
    const src = offline.createBufferSource();
    src.buffer = buf;
    const g = offline.createGain();
    g.gain.value = 0.28 * vel;
    src.connect(g);
    routeNote(g, pan, 0.36);
    src.start(t);
  };

  // Plucked Acoustic Harp / Nylon String
  const harp = (t: number, note: string, vel: number, d = 1.4, pan = 0.16) => {
    const freq = midiToHz(M(note));
    const osc = offline.createOscillator();
    osc.setPeriodicWave(waves.harp);
    osc.frequency.setValueAtTime(freq, t);

    const lpf = offline.createBiquadFilter();
    lpf.type = "lowpass";
    lpf.frequency.setValueAtTime(Math.min(4400, freq * 6), t);
    lpf.frequency.exponentialRampToValueAtTime(Math.max(320, freq * 1.5), t + d * 0.7);

    const g = offline.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.18 * vel, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);

    osc.connect(lpf).connect(g);
    routeNote(g, pan, 0.28);
    osc.start(t);
    osc.stop(t + d + 0.05);
  };

  // Warm French Horn Swell
  const horn = (t: number, note: string, d: number, vel: number, pan = 0.14) => {
    const freq = midiToHz(M(note));
    const osc = offline.createOscillator();
    osc.setPeriodicWave(waves.horn);
    osc.frequency.setValueAtTime(freq, t);
    osc.detune.setValueAtTime(-20, t);
    osc.detune.linearRampToValueAtTime(0, t + 0.06);

    const lpf = offline.createBiquadFilter();
    lpf.type = "lowpass";
    lpf.frequency.setValueAtTime(450, t);
    lpf.frequency.linearRampToValueAtTime(1400, t + 0.25);

    const g = offline.createGain();
    const rel = 0.55;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.16 * vel, t + 0.2);
    g.gain.setValueAtTime(0.15 * vel, t + d);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d + rel);

    osc.connect(lpf).connect(g);
    routeNote(g, pan, 0.34);
    osc.start(t);
    osc.stop(t + d + rel + 0.05);
  };

  // Kettle Drum / Soft Timpani Swell
  const timp = (t: number, note: string, vel: number) => {
    const freq = midiToHz(M(note));
    const osc = offline.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq * 1.05, t);
    osc.frequency.exponentialRampToValueAtTime(freq, t + 0.06);

    const g = offline.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.28 * vel, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.45);

    osc.connect(g);
    routeNote(g, -0.08, 0.26);
    osc.start(t);
    osc.stop(t + 1.5);
  };

  const arpChord = (t0: number, notes: string[], step: number, vel: number, inst: "piano" | "harp", d = 2.0) => {
    notes.forEach((nt, idx) => {
      if (inst === "piano") piano(t0 + idx * step, nt, d, vel, -0.22 + idx * 0.14);
      else harp(t0 + idx * step, nt, vel, d, -0.2 + idx * 0.15);
    });
  };

  // =========================================================================
  // 1. HOOK (0.00 - 6.88s): Bittersweet D minor 3:00 motif
  // =========================================================================
  cello(0.08, "D3", 3.4, 0.58, -0.15, 0.35);
  cello(3.5, "Bb2", 3.2, 0.54, -0.15, 0.3);
  piano(0.35, "A4", 1.5, 0.56);
  piano(1.05, "G4", 1.1, 0.48);
  piano(1.55, "F4", 1.6, 0.62);
  piano(2.55, "E4", 1.4, 0.5);
  piano(3.45, "D4", 2.2, 0.58);
  harp(3.6, "F3", 0.42, 1.8, 0.25);
  harp(4.1, "A3", 0.44, 1.8, 0.28);
  harp(4.65, "D4", 0.48, 2.0, 0.3);
  piano(5.35, "A4", 1.35, 0.5);
  piano(6.05, "F4", 0.75, 0.44);

  // =========================================================================
  // 2. 1924 ADOPTION & MORNING WALK (6.88 - 17.15s): Warm F Major Affection
  // =========================================================================
  padChord(6.95, ["F3", "A3", "C4"], 4.6, 0.5, 0.45, 0.8);
  arpChord(6.98, ["F3", "C4", "F4", "A4"], 0.16, 0.58, "piano", 2.2);
  const puppyMelody: [number, string, number][] = [
    [9.1, "F5", 0.45], [9.55, "G5", 0.45], [10.0, "A5", 0.54],
    [10.42, "C6", 0.62], [10.85, "A5", 0.56], [11.3, "G5", 0.5], [11.75, "F5", 0.6],
    [12.35, "A5", 0.58], [12.8, "G5", 0.5], [13.25, "F5", 0.54], [13.7, "D5", 0.48], [14.15, "F5", 0.64],
  ];
  for (const [t, nt, v] of puppyMelody) mbox(t, nt, v, 0.22);

  const walkBars: [number, string[]][] = [
    [9.1, ["F3", "A3", "C4", "F4"]],
    [11.1, ["Bb2", "F3", "Bb3", "D4"]],
    [13.1, ["C3", "G3", "Bb3", "E4"]],
    [15.05, ["F3", "A3", "C4", "F4"]],
  ];
  for (const [tb, ch] of walkBars) {
    piano(tb, ch[0], 1.85, 0.62, -0.2);
    harp(tb + 0.02, ch[1], 0.48, 1.4, 0.25);
    harp(tb + 0.48, ch[2], 0.46, 1.3, 0.28);
    harp(tb + 0.96, ch[3], 0.5, 1.3, 0.22);
    harp(tb + 1.44, ch[2], 0.42, 1.2, 0.26);
  }
  cello(12.5, "C4", 2.2, 0.6, -0.15, 0.18);
  cello(14.8, "A3", 2.1, 0.62, -0.15, 0.16);

  // =========================================================================
  // 3. SPRING DAY -> SUDDEN STROKE -> EMPTY TRAIN (17.155 - 22.755s)
  // =========================================================================
  arpChord(17.18, ["F3", "A3", "C4", "E4"], 0.12, 0.54, "piano", 1.8);
  cello(17.2, "C4", 1.6, 0.58, -0.1);
  padChord(CUES.GOLDEN_STROKE - 0.15, ["D3", "F3", "A3", "E4"], 2.6, 0.68, 0.22, 0.9);
  cello(19.05, "D3", 2.2, 0.74, -0.12, 0.12);
  cello(19.08, "A2", 2.2, 0.66, 0.18, 0.15);
  piano(19.35, "F4", 1.3, 0.56);
  piano(19.95, "E4", 1.2, 0.5);
  timp(CUES.STROKE_HIT, "D2", 0.9);
  piano(CUES.STROKE_HIT, "D3", 2.0, 0.74, -0.2);
  piano(CUES.STROKE_HIT + 0.02, "E4", 1.9, 0.6, 0.2);
  cello(21.3, "D2", 1.7, 0.58, 0);
  piano(21.45, "A5", 1.3, 0.46, 0.25);
  piano(22.1, "F5", 1.0, 0.4, -0.2);

  // =========================================================================
  // 4. YARD ESCAPE & PLAZA RUN (22.755 - 29.02s)
  // =========================================================================
  const escapeChords: [number, string[]][] = [
    [22.8, ["Bb2", "F3", "Bb3", "D4"]],
    [24.3, ["C3", "G3", "C4", "E4"]],
    [25.8, ["D3", "A3", "D4", "F4"]],
    [27.3, ["Bb2", "F3", "Bb3", "D4"]],
  ];
  for (const [tb, ch] of escapeChords) {
    piano(tb, ch[0], 1.4, 0.62, -0.22);
    for (let k = 0; k < 4; k++) {
      harp(tb + k * 0.36, ch[(k + 1) % ch.length], 0.48 + k * 0.03, 0.9, 0.18);
    }
  }
  cello(24.9, "F3", 0.9, 0.64, -0.15, 0.09);
  cello(25.75, "G3", 0.8, 0.68, -0.15, 0.08);
  cello(26.5, "A3", 1.1, 0.74, -0.15, 0.08);
  cello(27.55, "Bb3", 1.3, 0.7, -0.15, 0.1);
  timp(27.45, "Bb2", 0.58);

  // =========================================================================
  // 5 & 6. 3:00 PM VIGIL, WORKER SHOOING & POCKET WATCH (29.02 - 44.835s)
  // =========================================================================
  const ostinatoProg: [number, string, string, string][] = [
    [29.05, "D3", "A3", "F4"],
    [31.05, "C3", "G3", "E4"],
    [33.05, "Bb2", "F3", "D4"],
    [35.05, "A2", "E3", "E4"],
    [37.05, "D3", "A3", "F4"],
    [39.05, "Bb2", "F3", "D4"],
    [41.05, "C3", "G3", "E4"],
    [43.05, "F3", "C4", "A4"],
  ];
  for (const [tb, bass, fifth, top] of ostinatoProg) {
    piano(tb, bass, 1.85, 0.58, -0.25);
    for (let b = 0; b < 4; b++) {
      harp(tb + b * 0.48, b % 2 === 0 ? fifth : top, 0.4, 0.75, 0.24);
      if (b === 1 || b === 3) mbox(tb + b * 0.48, top.replace("4", "5"), 0.28, -0.3);
    }
  }
  const celloVigil: [number, string, number, number][] = [
    [29.4, "A3", 1.6, 0.64], [31.1, "G3", 1.8, 0.62], [33.0, "F3", 1.8, 0.66], [34.9, "E3", 1.9, 0.6],
    [37.0, "F3", 1.8, 0.66], [39.1, "Bb3", 1.8, 0.7], [41.0, "G3", 1.8, 0.68], [43.0, "A3", 1.7, 0.72],
  ];
  for (const [t, nt, d, v] of celloVigil) cello(t, nt, d, v, -0.12);
  horn(39.15, "F3", 2.0, 0.52, 0.22);
  horn(41.2, "G3", 2.0, 0.56, 0.22);

  // =========================================================================
  // 7. SUMMER HEAT -> WINTER SNOW -> NINE YEARS (44.835 - 50.755s)
  // =========================================================================
  padChord(44.85, ["Bb3", "D4", "F4"], 2.4, 0.65, 0.35, 0.8);
  padChord(47.2, ["C4", "E4", "G4"], 3.4, 0.72, 0.4, 0.9);
  cello(44.9, "Bb3", 2.2, 0.74, -0.15);
  cello(47.25, "C4", 3.2, 0.78, -0.15);
  const timelapseNotes = ["F5", "G5", "A5", "C6", "D6", "C6", "A5", "G5", "F5", "A5", "C6", "F6"];
  timelapseNotes.forEach((nt, i) => {
    mbox(46.2 + i * 0.35, nt, 0.46 + 0.02 * i, -0.35 + (i % 4) * 0.24);
  });

  // =========================================================================
  // 8. TWILIGHT BLUE INTIMATE CLOSE-UP & SLIDING DOOR HOPE (50.755 - 64.36s)
  // =========================================================================
  cello(50.8, "D3", 2.7, 0.62, -0.15, 0.25);
  piano(50.95, "A4", 1.6, 0.52);
  piano(51.85, "F4", 1.6, 0.48);
  piano(52.85, "E4", 1.8, 0.46);

  padChord(53.55, ["Bb2", "F3", "A3", "D4"], 3.2, 0.5, 0.5, 0.9);
  cello(53.65, "D4", 1.5, 0.68, -0.12);
  cello(55.25, "C4", 1.4, 0.65, -0.12);
  piano(54.2, "Bb3", 2.4, 0.52, -0.2);
  piano(55.9, "F4", 1.8, 0.5, 0.15);

  padChord(56.7, ["G3", "Bb3", "D4", "F4"], 2.8, 0.6, 0.45, 0.8);
  padChord(59.45, ["C3", "G3", "Bb3", "E4"], 4.7, 0.72, 0.55, 1.0);
  cello(56.8, "Bb3", 2.4, 0.72, -0.14);
  cello(59.5, "G3", 2.3, 0.76, -0.14);
  cello(61.9, "A3", 2.3, 0.8, -0.14);
  horn(60.5, "C4", 3.5, 0.56, 0.2);
  arpChord(60.75, ["G3", "C4", "E4", "G4", "C5"], 0.22, 0.5, "piano", 2.6);

  // =========================================================================
  // 9. BRIGHT DAYLIGHT NEWSPAPER & STRANGERS WITH TREATS (64.36 - 70.44s)
  // =========================================================================
  padChord(64.4, ["F3", "A3", "C4", "F4"], 3.0, 0.72, 0.25, 0.7);
  padChord(67.4, ["Bb3", "D4", "F4", "A4"], 3.0, 0.75, 0.3, 0.8);
  arpChord(64.42, ["F3", "C4", "F4", "A4", "C5", "F5"], 0.11, 0.6, "harp", 1.9);
  arpChord(67.42, ["Bb3", "D4", "F4", "A4", "D5"], 0.12, 0.62, "harp", 1.9);
  const brightMbox: [number, string, number][] = [
    [65.1, "A5", 0.54], [65.5, "C6", 0.58], [65.95, "F6", 0.62], [66.4, "C6", 0.52],
    [67.2, "D6", 0.58], [67.7, "C6", 0.56], [68.2, "Bb5", 0.54], [68.7, "A5", 0.58], [69.3, "G5", 0.56],
  ];
  for (const [t, nt, v] of brightMbox) mbox(t, nt, v, 0.25);
  cello(64.5, "A3", 2.7, 0.74, -0.15);
  cello(67.4, "Bb3", 2.8, 0.78, -0.15);

  // =========================================================================
  // 10 & 11. STATUE UNVEILING & HEROIC FINALE (70.44 - 82.486s)
  // =========================================================================
  padChord(70.5, ["F3", "A3", "C4", "F4"], 3.4, 0.78, 0.35, 0.9);
  padChord(73.9, ["Bb3", "D4", "F4", "A4"], 2.8, 0.84, 0.35, 0.9);
  padChord(76.65, ["C4", "E4", "G4", "C5"], 1.5, 0.9, 0.2, 0.9);
  padChord(78.05, ["F3", "A3", "C4", "F4"], 4.2, 0.8, 0.3, 1.2);

  timp(70.5, "F2", 0.68);
  timp(73.9, "Bb2", 0.74);
  timp(76.65, "C3", 0.88);
  timp(78.05, "F2", 0.95);

  horn(70.55, "F3", 3.2, 0.66, 0.22);
  horn(73.95, "G3", 2.6, 0.72, 0.22);
  horn(76.65, "C4", 1.5, 0.8, 0.2);
  horn(78.05, "A3", 3.6, 0.68, 0.18);

  cello(70.5, "C4", 3.3, 0.8, -0.14);
  cello(73.9, "D4", 2.7, 0.86, -0.14);
  cello(76.65, "E4", 1.4, 0.9, -0.14);
  cello(78.05, "F4", 3.8, 0.84, -0.14);

  arpChord(70.52, ["F2", "C3", "F3", "A3", "C4", "F4"], 0.14, 0.66, "piano", 2.8);
  arpChord(73.92, ["Bb2", "F3", "Bb3", "D4", "F4"], 0.14, 0.7, "piano", 2.6);
  arpChord(78.05, ["F2", "C3", "F3", "A3", "C4", "F4", "A4"], 0.15, 0.7, "piano", 3.8);

  piano(78.8, "A5", 1.2, 0.58, 0.15);
  piano(79.55, "G5", 1.0, 0.52, 0.15);
  piano(80.2, "F5", 1.4, 0.6, 0.15);
  mbox(80.9, "C6", 0.48, 0.28);
  piano(81.35, "A4", 1.2, 0.5, -0.1);
  piano(81.95, "F4", 1.1, 0.54, 0);

  return offline.startRendering();
}
