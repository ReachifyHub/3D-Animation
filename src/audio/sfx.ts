import { CUES } from "../story/timestamps";
import { renderOriginalMusicScore } from "./musicScore";
import { buildFoleyBank, FoleyBank, renderAmbienceBed } from "./sfxGen";

interface AudioPipe {
  ctx: AudioContext;
  source: MediaElementAudioSourceNode;
  master: GainNode;
  limiter: DynamicsCompressorNode;
  narrationGain: GainNode;
  musicGain: GainNode;
  sfxGain: GainNode;
  sfxDry: GainNode;
  sfxReverb: ConvolverNode;
  sfxReverbSend: GainNode;
  streamDest: MediaStreamAudioDestinationNode;
}

const PIPE_MAP = new WeakMap<HTMLAudioElement, AudioPipe>();

interface CueDef {
  id: string;
  t: number;
  fn: (se: StorySfxEngine, f: FoleyBank) => void;
}

export class StorySfxEngine {
  private pipe: AudioPipe;
  private foley: FoleyBank | null = null;
  private musicBuffer: AudioBuffer | null = null;
  private ambienceBuffer: AudioBuffer | null = null;
  private musicSrc: AudioBufferSourceNode | null = null;
  private ambienceSrc: AudioBufferSourceNode | null = null;
  private activeRate = 1;
  private preparePromise: Promise<void> | null = null;

  private fired = new Set<string>();
  private lastT = -1;
  private wasPlaying = false;
  private sfxEnabled = true;
  private musicEnabled = true;
  private muted = false;
  private cues: CueDef[];

  constructor(audioEl: HTMLAudioElement) {
    let pipe = PIPE_MAP.get(audioEl);
    if (!pipe) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AC();
      const source = ctx.createMediaElementSource(audioEl);

      const narrationGain = ctx.createGain();
      narrationGain.gain.value = 1.0;

      const musicGain = ctx.createGain();
      musicGain.gain.value = 0.42;

      const sfxGain = ctx.createGain();
      sfxGain.gain.value = 0.68;

      const sfxDry = ctx.createGain();
      sfxDry.gain.value = 1.0;

      const sfxReverb = ctx.createConvolver();
      const sfxReverbSend = ctx.createGain();
      sfxReverbSend.gain.value = 0.26;

      const master = ctx.createGain();
      master.gain.value = 1.0;

      // Gentle master safety limiter (prevents clipping during thunderous finale/applause)
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -2.5;
      limiter.knee.value = 4.0;
      limiter.ratio.value = 8.0;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.14;

      const streamDest = ctx.createMediaStreamDestination();

      source.connect(narrationGain);
      narrationGain.connect(master);
      musicGain.connect(master);

      sfxDry.connect(sfxGain);
      sfxReverbSend.connect(sfxReverb);
      sfxReverb.connect(sfxGain);
      sfxGain.connect(master);

      master.connect(limiter);
      limiter.connect(ctx.destination);
      limiter.connect(streamDest);

      pipe = {
        ctx,
        source,
        master,
        limiter,
        narrationGain,
        musicGain,
        sfxGain,
        sfxDry,
        sfxReverb,
        sfxReverbSend,
        streamDest,
      };
      PIPE_MAP.set(audioEl, pipe);
    }

    this.pipe = pipe;
    this.cues = this.buildCues();

    // Begin rendering original background score + foley + atmospheric bed asynchronously
    void this.prepare();
  }

  private get ctx() {
    return this.pipe.ctx;
  }

  prepare(): Promise<void> {
    if (!this.preparePromise) {
      this.preparePromise = new Promise<void>((resolve) => {
        setTimeout(() => {
          try {
            const bank = buildFoleyBank(this.ctx);
            this.foley = bank;
            this.pipe.sfxReverb.buffer = bank.hallIR;
          } catch {
            // Keep going cleanly if foley synth fails
          }
          Promise.all([
            renderOriginalMusicScore(this.ctx.sampleRate),
            renderAmbienceBed(this.ctx.sampleRate),
          ])
            .then(([music, amb]) => {
              this.musicBuffer = music;
              this.ambienceBuffer = amb;
              resolve();
            })
            .catch(() => resolve());
        }, 0);
      });
    }
    return this.preparePromise;
  }

  unlock(): void {
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }
    void this.prepare();
  }

  async unlockAsync(): Promise<void> {
    if (this.ctx.state === "suspended") {
      try {
        await this.ctx.resume();
      } catch {
        // Ignore resume rejection if blocked
      }
    }
    await this.prepare();
  }

  setMuted(m: boolean) {
    this.muted = m;
    this.pipe.master.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.02);
  }

  setSfxEnabled(enabled: boolean) {
    this.sfxEnabled = enabled;
    this.pipe.sfxGain.gain.setTargetAtTime(enabled ? 0.68 : 0, this.ctx.currentTime, 0.03);
  }

  setMusicEnabled(enabled: boolean) {
    this.musicEnabled = enabled;
    this.pipe.musicGain.gain.setTargetAtTime(enabled ? 0.42 : 0, this.ctx.currentTime, 0.05);
  }

  setPlaybackRate(rate: number) {
    this.activeRate = rate;
    if (this.musicSrc) this.musicSrc.playbackRate.value = rate;
    if (this.ambienceSrc) this.ambienceSrc.playbackRate.value = rate;
  }

  getCaptureAudioStream(): MediaStream {
    return this.pipe.streamDest.stream;
  }

  private stopBeds() {
    if (this.musicSrc) {
      try {
        this.musicSrc.stop();
      } catch {
        // Already stopped
      }
      this.musicSrc.disconnect();
      this.musicSrc = null;
    }
    if (this.ambienceSrc) {
      try {
        this.ambienceSrc.stop();
      } catch {
        // Already stopped
      }
      this.ambienceSrc.disconnect();
      this.ambienceSrc = null;
    }
  }

  private startBedsAt(t: number) {
    this.stopBeds();
    const offset = Math.max(0, t);
    const now = this.ctx.currentTime;

    if (this.musicBuffer && offset < this.musicBuffer.duration - 0.05) {
      const m = this.ctx.createBufferSource();
      m.buffer = this.musicBuffer;
      m.playbackRate.value = this.activeRate;
      m.connect(this.pipe.musicGain);
      m.start(now, offset);
      this.musicSrc = m;
    }

    if (this.ambienceBuffer && offset < this.ambienceBuffer.duration - 0.05) {
      const a = this.ctx.createBufferSource();
      a.buffer = this.ambienceBuffer;
      a.playbackRate.value = this.activeRate;
      a.connect(this.pipe.sfxDry);
      a.start(now, offset);
      this.ambienceSrc = a;
    }
  }

  resetAt(t: number) {
    this.fired.clear();
    for (const c of this.cues) {
      if (c.t < t - 0.05) this.fired.add(c.id);
    }
    this.lastT = t;
    if (this.wasPlaying) {
      this.startBedsAt(t);
    } else {
      this.stopBeds();
    }
  }

  update(t: number, isPlaying: boolean) {
    if (!isPlaying) {
      if (this.wasPlaying) {
        this.wasPlaying = false;
        this.stopBeds();
      }
      this.lastT = t;
      return;
    }

    const justStarted = !this.wasPlaying;
    const sought = Math.abs(t - this.lastT) > 0.35;
    if (t < this.lastT - 0.25) {
      this.resetAt(t);
    }

    if (justStarted || sought || (!this.musicSrc && this.musicBuffer)) {
      this.wasPlaying = true;
      this.startBedsAt(t);
    }

    if (this.sfxEnabled && !this.muted && this.foley) {
      for (const c of this.cues) {
        if (!this.fired.has(c.id) && t >= c.t && t - c.t < 0.45) {
          this.fired.add(c.id);
          c.fn(this, this.foley);
        }
      }
    }
    this.lastT = t;
  }

  private playBuffer(
    buf: AudioBuffer,
    gainAmt: number,
    panAmt = 0,
    rate = 1,
    reverbSend = 0.28,
  ) {
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;

    const g = this.ctx.createGain();
    g.gain.value = gainAmt;

    if (Math.abs(panAmt) > 0.02 && typeof this.ctx.createStereoPanner === "function") {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, panAmt));
      src.connect(g).connect(panner);
      panner.connect(this.pipe.sfxDry);
      if (reverbSend > 0) {
        const send = this.ctx.createGain();
        send.gain.value = reverbSend;
        panner.connect(send).connect(this.pipe.sfxReverbSend);
      }
    } else {
      src.connect(g);
      g.connect(this.pipe.sfxDry);
      if (reverbSend > 0) {
        const send = this.ctx.createGain();
        send.gain.value = reverbSend;
        g.connect(send).connect(this.pipe.sfxReverbSend);
      }
    }

    src.start(this.ctx.currentTime);
  }

  // ---- Story Cue Table synchronized with Deepgram word timestamps ----
  private buildCues(): CueDef[] {
    const cues: CueDef[] = [
      // Shot 1: 3:00 PM Hook (0.00..6.88)
      { id: "tick1_a", t: 0.12, fn: (s, f) => s.playBuffer(f.clockTickHi, 0.34, 0.0, 1.0, 0.22) },
      { id: "tick1_b", t: 0.68, fn: (s, f) => s.playBuffer(f.clockTickLo, 0.34, 0.0, 1.0, 0.22) },
      { id: "bell_1a", t: CUES.CLOCK_STRIKE_1, fn: (s, f) => s.playBuffer(f.stationBell, 0.42, 0.0, 1.0, 0.48) },
      { id: "bell_1b", t: CUES.CLOCK_STRIKE_1 + 0.88, fn: (s, f) => s.playBuffer(f.stationBell, 0.3, 0.0, 1.0, 0.48) },
      { id: "bell_1c", t: CUES.CLOCK_STRIKE_1 + 1.76, fn: (s, f) => s.playBuffer(f.stationBell, 0.22, 0.0, 1.0, 0.48) },
      { id: "foot_hook_1", t: 2.35, fn: (s, f) => s.playBuffer(f.pawSteps6, 0.36, 0.12, 1.0, 0.15) },

      // Shot 2: Flash to 1924 & Morning Walk (6.88..17.15)
      { id: "flash_1924", t: CUES.FLASH_TO_1924, fn: (s, f) => s.playBuffer(f.shimmerFlash, 0.45, 0.0, 1.0, 0.42) },
      { id: "puppy_yip", t: CUES.PUPPY_REVEAL, fn: (s, f) => s.playBuffer(f.puppyYip, 0.44, -0.2, 1.0, 0.25) },
      { id: "morning_steps", t: CUES.MORNING_WALK + 0.1, fn: (s, f) => s.playBuffer(f.humanSteps, 0.36, 0.05, 1.0, 0.22) },
      { id: "ticket_gate", t: CUES.TICKET_GATE, fn: (s, f) => s.playBuffer(f.ticketGate, 0.48, 0.0, 1.0, 0.28) },
      { id: "train_arr_1", t: 14.95, fn: (s, f) => s.playBuffer(f.trainArrive, 0.42, -0.1, 1.0, 0.38) },
      { id: "train_door_1", t: 16.5, fn: (s, f) => s.playBuffer(f.slidingDoor, 0.36, 0.0, 1.0, 0.25) },

      // Shot 3: Spring day -> sudden stroke -> empty departing train (17.15..22.75)
      { id: "stroke_thud", t: CUES.STROKE_HIT, fn: (s, f) => s.playBuffer(f.strokeImpact, 0.62, 0.0, 1.0, 0.35) },
      { id: "empty_depart", t: 21.1, fn: (s, f) => s.playBuffer(f.trainDepart, 0.45, 0.15, 1.0, 0.42) },

      // Shot 4: Suburban Yard Escape & Brick Plaza Slide (22.75..29.02)
      { id: "gate_creak", t: CUES.YARD_ESCAPE, fn: (s, f) => s.playBuffer(f.yardGate, 0.52, -0.15, 1.0, 0.22) },
      { id: "yard_run", t: CUES.YARD_ESCAPE + 0.22, fn: (s, f) => s.playBuffer(f.pawSteps8, 0.44, 0.0, 1.08, 0.15) },
      { id: "plaza_run", t: 26.42, fn: (s, f) => s.playBuffer(f.pawSteps6, 0.48, 0.15, 1.1, 0.18) },
      { id: "plaza_slide", t: 27.38, fn: (s, f) => s.playBuffer(f.plazaSlide, 0.5, 0.1, 1.0, 0.25) },

      // Shot 5: 3:00 Vigil & Worker Shooing (29.02..38.46)
      { id: "bell_2", t: CUES.CLOCK_STRIKE_2, fn: (s, f) => s.playBuffer(f.stationBell, 0.36, 0.0, 1.0, 0.45) },
      { id: "train_arr_2", t: 30.4, fn: (s, f) => s.playBuffer(f.trainArrive, 0.32, -0.05, 1.0, 0.35) },
      { id: "shoo_broom_1", t: CUES.WORKER_SHOO + 0.1, fn: (s, f) => s.playBuffer(f.broomWhoosh, 0.45, -0.22, 1.0, 0.2) },
      { id: "shoo_broom_2", t: CUES.SHOO_BURST, fn: (s, f) => s.playBuffer(f.broomWhoosh, 0.52, -0.1, 0.94, 0.2) },
      { id: "shoo_bark", t: CUES.SHOO_BURST + 0.35, fn: (s, f) => s.playBuffer(f.dogBark, 0.45, 0.25, 1.0, 0.28) },
      { id: "shoo_broom_3", t: 36.2, fn: (s, f) => s.playBuffer(f.broomWhoosh, 0.42, -0.18, 1.06, 0.2) },

      // Shot 6: Pocket Watch & Express Timetable (38.46..44.835)
      { id: "pw_tick1", t: CUES.COMMUTER_WATCH + 0.2, fn: (s, f) => s.playBuffer(f.clockTickHi, 0.38, -0.32, 1.06, 0.14) },
      { id: "pw_tick2", t: CUES.COMMUTER_WATCH + 0.75, fn: (s, f) => s.playBuffer(f.clockTickLo, 0.38, -0.32, 1.06, 0.14) },
      { id: "pw_tick3", t: CUES.COMMUTER_WATCH + 1.3, fn: (s, f) => s.playBuffer(f.clockTickHi, 0.38, -0.32, 1.06, 0.14) },
      { id: "pw_tick4", t: CUES.COMMUTER_WATCH + 1.85, fn: (s, f) => s.playBuffer(f.clockTickLo, 0.38, -0.32, 1.06, 0.14) },
      { id: "train_arr_3", t: 41.2, fn: (s, f) => s.playBuffer(f.trainArrive, 0.42, 0.08, 1.0, 0.38) },
      { id: "timetable_ding", t: CUES.TIMETABLE_TRAIN, fn: (s, f) => s.playBuffer(f.ticketGate, 0.44, 0.12, 1.0, 0.28) },

      // Shot 8: Twilight Blue Close-Up (Wristwatch, Sniffs, Rumble, Sliding Door) (50.755..64.36)
      { id: "ww_tick1", t: CUES.TWILIGHT_START + 0.2, fn: (s, f) => s.playBuffer(f.clockTickHi, 0.28, -0.3, 1.15, 0.12) },
      { id: "ww_tick2", t: CUES.TWILIGHT_START + 0.7, fn: (s, f) => s.playBuffer(f.clockTickLo, 0.22, -0.3, 1.15, 0.12) },
      { id: "ww_tick3", t: CUES.WRISTWATCH_CUE, fn: (s, f) => s.playBuffer(f.clockTickHi, 0.16, -0.3, 1.15, 0.12) },
      { id: "sniff_1", t: CUES.SCENT_TRAILS + 0.25, fn: (s, f) => s.playBuffer(f.dogSniff, 0.56, 0.05, 1.0, 0.14) },
      { id: "sniff_2", t: CUES.SCENT_TRAILS + 1.35, fn: (s, f) => s.playBuffer(f.dogSniff, 0.52, 0.05, 0.96, 0.14) },
      { id: "rumble_express", t: CUES.EXPRESS_RUMBLE, fn: (s, f) => s.playBuffer(f.expressRumble, 0.55, 0.0, 1.0, 0.35) },
      { id: "door_open", t: CUES.DOOR_OPEN, fn: (s, f) => s.playBuffer(f.slidingDoor, 0.5, 0.0, 0.95, 0.3) },

      // Shot 9: Newspaper & Crowds with Treats (64.36..70.44)
      { id: "flash_news", t: CUES.NEWSPAPER_DAY, fn: (s, f) => s.playBuffer(f.shimmerFlash, 0.4, 0.0, 1.05, 0.38) },
      { id: "paper_snap", t: CUES.NEWSPAPER_SPIN, fn: (s, f) => s.playBuffer(f.newspaperSnap, 0.55, -0.15, 1.0, 0.18) },
      { id: "treats_bark", t: CUES.STRANGERS_TREATS + 0.35, fn: (s, f) => s.playBuffer(f.dogBark, 0.42, 0.15, 1.05, 0.25) },

      // Shot 10 & 11: Bronze Statue Unveiling & Finale (70.44..82.486)
      { id: "cloth_drop", t: CUES.CLOTH_DROP_START, fn: (s, f) => s.playBuffer(f.velvetWhoosh, 0.52, 0.1, 1.0, 0.28) },
      { id: "unveil_applause", t: CUES.CLOTH_DROP_END - 0.15, fn: (s, f) => s.playBuffer(f.crowdApplause, 0.62, 0.0, 1.0, 0.35) },
      { id: "unveil_bell", t: CUES.CLOTH_DROP_END - 0.1, fn: (s, f) => s.playBuffer(f.stationBell, 0.24, 0.0, 1.0, 0.42) },
    ];
    return cues;
  }
}
