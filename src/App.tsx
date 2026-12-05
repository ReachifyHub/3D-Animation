import { useCallback, useEffect, useRef, useState } from "react";
import {
  Bell,
  Camera,
  Captions,
  ChevronDown,
  ChevronUp,
  Download,
  Monitor,
  Music,
  Orbit,
  Pause,
  Play,
  RectangleVertical,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import audioUrl from "../trimmed_Generated Audio December 05, 2026 - 10_53AM.mp3";
import { StorySfxEngine } from "./audio/sfx";
import { HachikoWorld } from "./render/world";
import { activeSentenceAt, AUDIO_DURATION, CHAPTERS } from "./story/timestamps";

function formatClock(sec: number): string {
  const s = Math.max(0, Math.min(AUDIO_DURATION, sec));
  const mins = Math.floor(s / 60);
  const rem = Math.floor(s % 60);
  return `${mins}:${rem.toString().padStart(2, "0")}`;
}

interface RecorderCandidate {
  mimeType: string;
  ext: string;
}

interface ReadyDownload {
  url: string;
  filename: string;
  sizeMb: string;
  ext: string;
}

function getRecorderCandidates(): RecorderCandidate[] {
  const raw: RecorderCandidate[] = [
    { mimeType: "video/webm;codecs=vp9,opus", ext: "webm" },
    { mimeType: "video/webm;codecs=vp8,opus", ext: "webm" },
    { mimeType: "video/webm", ext: "webm" },
    { mimeType: "video/mp4;codecs=avc1,mp4a.40.2", ext: "mp4" },
    { mimeType: "video/mp4", ext: "mp4" },
    { mimeType: "", ext: "webm" },
  ];
  if (typeof MediaRecorder === "undefined") return [];
  return raw.filter((c) => !c.mimeType || MediaRecorder.isTypeSupported(c.mimeType));
}

function createBestRecorder(
  combined: MediaStream,
  videoOnly: MediaStream,
): { recorder: MediaRecorder; ext: string; mimeType: string; hasAudio: boolean } | null {
  const candidates = getRecorderCandidates();
  for (const streamAttempt of [
    { stream: combined, hasAudio: combined.getAudioTracks().length > 0 },
    { stream: videoOnly, hasAudio: false },
  ]) {
    for (const c of candidates) {
      try {
        const opts: MediaRecorderOptions = c.mimeType
          ? { mimeType: c.mimeType, videoBitsPerSecond: 8_000_000 }
          : { videoBitsPerSecond: 8_000_000 };
        const recorder = new MediaRecorder(streamAttempt.stream, opts);
        return {
          recorder,
          ext: c.ext,
          mimeType: c.mimeType || recorder.mimeType || "video/webm",
          hasAudio: streamAttempt.hasAudio,
        };
      } catch {
        // Try next MIME/stream combination
      }
    }
  }
  return null;
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<HachikoWorld | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const sfxRef = useRef<StorySfxEngine | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const exportAbortRef = useRef(false);

  const timeRef = useRef(0);
  const playingRef = useRef(false);
  const inspectRef = useRef(false);
  const exportingRef = useRef(false);
  const lastTickRef = useRef<number>(performance.now());
  const lastUiSyncRef = useRef<number>(0);

  const [hasStarted, setHasStarted] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [muted, setMuted] = useState(false);
  const [musicEnabled, setMusicEnabled] = useState(true);
  const [sfxEnabled, setSfxEnabled] = useState(true);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [inspectOrbit, setInspectOrbit] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [showCaptions, setShowCaptions] = useState(false);
  const [shortsMode, setShortsMode] = useState(true);
  const [isPreparingExport, setIsPreparingExport] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [readyDownload, setReadyDownload] = useState<ReadyDownload | null>(null);

  playingRef.current = isPlaying;
  inspectRef.current = inspectOrbit;
  exportingRef.current = isExporting;

  const ensureSfx = useCallback(() => {
    if (!sfxRef.current && audioRef.current) {
      sfxRef.current = new StorySfxEngine(audioRef.current);
    }
    return sfxRef.current;
  }, []);

  // Mount Three.js World & Single Render Loop
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const world = new HachikoWorld(container);
    worldRef.current = world;
    let alive = true;

    const tick = () => {
      if (!alive) return;
      const now = performance.now();
      const dt = Math.min(0.1, Math.max(0.001, (now - lastTickRef.current) / 1000));
      lastTickRef.current = now;

      const audio = audioRef.current;
      if (playingRef.current) {
        if (audio && !audio.paused && !audio.ended) {
          timeRef.current = audio.currentTime;
        } else if (audio && audio.ended) {
          timeRef.current = AUDIO_DURATION;
          playingRef.current = false;
          setIsPlaying(false);
        } else {
          const rate = audio?.playbackRate ?? 1;
          timeRef.current = Math.min(AUDIO_DURATION, timeRef.current + dt * rate);
          if (timeRef.current >= AUDIO_DURATION) {
            playingRef.current = false;
            setIsPlaying(false);
            const rec = recorderRef.current;
            if (rec && rec.state !== "inactive") {
              setTimeout(() => {
                if (rec.state !== "inactive") rec.stop();
              }, 220);
            }
          }
        }
      }

      sfxRef.current?.update(timeRef.current, playingRef.current);
      world.renderAt(timeRef.current, dt, inspectRef.current);

      if (now - lastUiSyncRef.current > 66) {
        lastUiSyncRef.current = now;
        setCurrentTime(timeRef.current);
      }

      world.afterDraw(tick);
    };

    lastTickRef.current = performance.now();
    world.renderAt(0, 0.016, false);
    world.afterDraw(tick);

    return () => {
      alive = false;
      world.dispose();
      worldRef.current = null;
    };
  }, []);

  const syncPlay = useCallback(
    (fromStart = false) => {
      const audio = audioRef.current;
      if (!audio) return;
      const sfx = ensureSfx();
      sfx?.unlock();

      if (fromStart || timeRef.current >= AUDIO_DURATION - 0.15) {
        timeRef.current = 0;
        audio.currentTime = 0;
        setCurrentTime(0);
        sfx?.resetAt(0);
      } else {
        audio.currentTime = timeRef.current;
        sfx?.resetAt(timeRef.current);
      }
      audio.playbackRate = playbackRate;
      sfx?.setPlaybackRate(playbackRate);
      setHasStarted(true);
      setIsPlaying(true);
      void audio.play().catch(() => {
        // Visual timeline continues smoothly even if browser blocks <audio> autoplay
      });
    },
    [ensureSfx, playbackRate],
  );

  const togglePlay = useCallback(() => {
    if (exportingRef.current) return;
    const audio = audioRef.current;
    if (playingRef.current) {
      audio?.pause();
      setIsPlaying(false);
    } else {
      void syncPlay(false);
    }
  }, [syncPlay]);

  const seekTo = useCallback(
    (sec: number) => {
      if (exportingRef.current) return;
      const clamped = Math.max(0, Math.min(AUDIO_DURATION, sec));
      timeRef.current = clamped;
      setCurrentTime(clamped);
      setHasStarted(true);
      if (audioRef.current) {
        audioRef.current.currentTime = clamped;
      }
      sfxRef.current?.resetAt(clamped);
    },
    [],
  );

  const toggleMute = useCallback(() => {
    const sfx = ensureSfx();
    setMuted((m) => {
      const next = !m;
      if (audioRef.current) audioRef.current.muted = next;
      sfx?.setMuted(next);
      return next;
    });
  }, [ensureSfx]);

  const toggleSfx = useCallback(() => {
    const sfx = ensureSfx();
    setSfxEnabled((prev) => {
      const next = !prev;
      sfx?.setSfxEnabled(next);
      return next;
    });
  }, [ensureSfx]);

  const toggleMusic = useCallback(() => {
    const sfx = ensureSfx();
    setMusicEnabled((prev) => {
      const next = !prev;
      sfx?.setMusicEnabled(next);
      return next;
    });
  }, [ensureSfx]);

  const cycleRate = useCallback(() => {
    if (exportingRef.current) return;
    const rates = [0.75, 1, 1.25];
    setPlaybackRate((prev) => {
      const next = rates[(rates.indexOf(prev) + 1) % rates.length];
      if (audioRef.current) audioRef.current.playbackRate = next;
      sfxRef.current?.setPlaybackRate(next);
      return next;
    });
  }, []);

  const clearReadyDownload = useCallback(() => {
    setReadyDownload((prev) => {
      if (prev) URL.revokeObjectURL(prev.url);
      return null;
    });
  }, []);

  const cancelExport = useCallback(() => {
    exportAbortRef.current = true;
    setIsPreparingExport(false);
    const rec = recorderRef.current;
    if (rec && rec.state !== "inactive") {
      try {
        rec.stop();
      } catch {
        // Ignore stop errors
      }
    }
    audioRef.current?.pause();
    setIsPlaying(false);
    setIsExporting(false);
  }, []);

  const startVideoExport = useCallback(async () => {
    const world = worldRef.current;
    const audio = audioRef.current;
    if (!world || !audio || exportingRef.current || isPreparingExport) return;

    if (typeof MediaRecorder === "undefined" || typeof world.canvas.captureStream !== "function") {
      setExportNotice("Video recording is not supported in this browser. Try desktop Chrome/Edge or render via Remotion.");
      return;
    }

    clearReadyDownload();
    setExportNotice(null);
    setIsPreparingExport(true);
    exportAbortRef.current = false;

    try {
      const sfx = ensureSfx();
      if (!sfx) {
        setExportNotice("Audio engine could not initialize for recording.");
        setIsPreparingExport(false);
        return;
      }

      // Resume AudioContext and finish preparing score + foley before starting capture
      await Promise.race([
        sfx.unlockAsync(),
        new Promise<void>((resolve) => setTimeout(resolve, 2500)),
      ]);

      // Ensure audio & SFX are active for the exported video track
      setMuted(false);
      audio.muted = false;
      sfx.setMuted(false);

      // Force 1x cinematic playback cleanly from 0:00 for exact frame/audio parity
      setInspectOrbit(false);
      setPlaybackRate(1);
      audio.playbackRate = 1;
      sfx.setPlaybackRate(1);
      audio.pause();
      timeRef.current = 0;
      audio.currentTime = 0;
      setCurrentTime(0);
      sfx.resetAt(0);
      setHasStarted(true);

      const videoStream = world.canvas.captureStream(30);
      const audioStream = sfx.getCaptureAudioStream();
      const combined = new MediaStream([
        ...videoStream.getVideoTracks(),
        ...audioStream.getAudioTracks(),
      ]);

      const picked = createBestRecorder(combined, videoStream);
      if (!picked) {
        setExportNotice("Your browser refused WebM/MP4 MediaRecorder creation.");
        setIsPreparingExport(false);
        return;
      }

      const { recorder: rec, ext, mimeType } = picked;
      const chunks: BlobPart[] = [];
      recorderRef.current = rec;

      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };
      rec.onerror = () => {
        recorderRef.current = null;
        setIsExporting(false);
        setIsPreparingExport(false);
        setExportNotice("Browser recorder encountered an encoding error.");
      };
      rec.onstop = () => {
        recorderRef.current = null;
        setIsExporting(false);
        setIsPreparingExport(false);
        if (exportAbortRef.current) return;

        const blob = new Blob(chunks, { type: mimeType || "video/webm" });
        if (blob.size < 1024) {
          setExportNotice("Recorded video was empty. Keep this browser tab visible while exporting.");
          return;
        }
        const filename = `hachiko-every-afternoon-at-three.${ext}`;
        const url = URL.createObjectURL(blob);
        const sizeMb = (blob.size / (1024 * 1024)).toFixed(1);
        setReadyDownload({ url, filename, sizeMb, ext });

        // Try immediate download; if blocked by iframe/async policy, user still has the direct Save button
        try {
          const a = document.createElement("a");
          a.href = url;
          a.download = filename;
          document.body.appendChild(a);
          a.click();
          a.remove();
        } catch {
          // Direct Save button remains visible in the banner
        }
      };

      rec.start(250);
      setIsPreparingExport(false);
      setIsExporting(true);

      try {
        await audio.play();
      } catch {
        // Fallback dt clock in tick() still advances and stops recorder at AUDIO_DURATION
      }
      setIsPlaying(true);
    } catch (err) {
      recorderRef.current = null;
      setIsPreparingExport(false);
      setIsExporting(false);
      setExportNotice(err instanceof Error ? `Video export failed: ${err.message}` : "Video export failed.");
    }
  }, [clearReadyDownload, ensureSfx, isPreparingExport]);

  // Stop active video export smoothly right when narration finishes at 82.486s
  const handleAudioEnded = useCallback(() => {
    timeRef.current = AUDIO_DURATION;
    setCurrentTime(AUDIO_DURATION);
    setIsPlaying(false);
    const rec = recorderRef.current;
    if (rec && rec.state !== "inactive") {
      setTimeout(() => {
        if (rec.state !== "inactive") rec.stop();
      }, 220);
    }
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLButtonElement) return;
      if (e.code === "Space") {
        e.preventDefault();
        togglePlay();
      } else if (e.code === "ArrowRight") {
        e.preventDefault();
        seekTo(timeRef.current + 2);
      } else if (e.code === "ArrowLeft") {
        e.preventDefault();
        seekTo(timeRef.current - 2);
      } else if (e.key === "m" || e.key === "M") {
        toggleMute();
      } else if (e.key === "h" || e.key === "H") {
        setDockCollapsed((v) => !v);
      } else if (e.key === "c" || e.key === "C") {
        setShowCaptions((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [seekTo, toggleMute, togglePlay]);

  const activeChapter =
    CHAPTERS.reduce((acc, ch) => (currentTime >= ch.time - 0.05 ? ch : acc), CHAPTERS[0]);
  const exportPct = Math.min(100, Math.round((currentTime / AUDIO_DURATION) * 100));

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0e0a12] flex items-center justify-center">
      {/* Dedicated WebGL Mount (9:16 Portrait Shorts by default, toggleable to full wide) */}
      <div
        ref={mountRef}
        onClick={() => {
          if (!inspectOrbit && !isExporting && hasStarted) {
            togglePlay();
          }
        }}
        className={`relative overflow-hidden ${
          shortsMode
            ? "aspect-[9/16] h-[min(100vh,177.78vw)] w-auto max-w-full border-x border-[#d6b174]/20 shadow-2xl"
            : "fixed inset-0 w-screen h-screen"
        } ${!inspectOrbit && !isExporting && hasStarted ? "cursor-pointer" : ""}`}
      />

      {/* Master Narration Audio Track */}
      <audio
        ref={audioRef}
        src={audioUrl}
        preload="auto"
        onEnded={handleAudioEnded}
      />

      {/* Subtle Top-Left Title Stamp */}
      <div className="pointer-events-none fixed top-4 left-5 z-20 flex items-center gap-3">
        <div
          className="px-3.5 py-1.5 rounded-md border border-[#d6b174]/30 text-[#f6efe2] shadow-lg"
          style={{ backgroundColor: "rgba(24, 18, 30, 0.84)" }}
        >
          <span className="text-sm font-bold tracking-wide text-[#f4cb86]">HACHIKO</span>
          <span className="mx-2 text-[#f6efe2]/35">|</span>
          <span className="text-xs tracking-wider text-[#e9dec9]/90 uppercase">
            Shibuya · {activeChapter.label}
          </span>
        </div>
      </div>

      {/* Initial Start Story CTA (clears immediately on play) */}
      {!hasStarted && (
        <div className="fixed inset-0 z-30 flex items-center justify-center pb-20 px-4 pointer-events-none">
          <div
            className="pointer-events-auto flex flex-col items-center gap-3 px-7 py-6 rounded-xl border border-[#e3ba76]/40 shadow-2xl text-center max-w-md mx-4"
            style={{ backgroundColor: "rgba(22, 16, 28, 0.92)" }}
          >
            <p className="text-xs tracking-[0.22em] uppercase text-[#e4b972]">
              Shibuya Station · 1924–1935
            </p>
            <h1 className="text-2xl font-bold text-[#faf2e4] tracking-wide">
              Every Afternoon at Three
            </h1>
            <p className="text-sm text-[#e0d4c0]/85 leading-relaxed">
              Audio-synchronized 3D animated short with original score, layered foley &amp; downloadable video export.
            </p>
            <div className="mt-1 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => void syncPlay(true)}
                className="inline-flex items-center gap-2.5 px-6 py-2.5 rounded-lg bg-[#e8b25d] hover:bg-[#f2bf6d] active:scale-[0.98] text-[#1d1421] font-sans font-semibold text-sm transition cursor-pointer shadow-md"
              >
                <Play className="w-4 h-4 fill-current" />
                Play Short Film
              </button>
              <button
                type="button"
                disabled={isPreparingExport || isExporting}
                onClick={() => void startVideoExport()}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[#e8b25d]/50 hover:bg-[#e8b25d]/15 disabled:opacity-60 text-[#f6efe2] font-sans font-medium text-sm transition cursor-pointer"
              >
                <Download className="w-4 h-4 text-[#ebb665]" />
                {isPreparingExport ? "Preparing Recorder…" : "Download Video"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Optional Toggleable Narration Captions (OFF by default) */}
      {showCaptions && (
        <div className="pointer-events-none fixed bottom-24 left-1/2 -translate-x-1/2 z-20 max-w-2xl px-4 text-center">
          <div
            className="px-4 py-2 rounded-md border border-[#e6c385]/25 text-sm md:text-base text-[#faf3e6] shadow-lg"
            style={{ backgroundColor: "rgba(22, 16, 28, 0.9)" }}
          >
            {activeSentenceAt(currentTime)}
          </div>
        </div>
      )}

      {/* Compact Collapsible Bottom Dock */}
      <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-20 w-[min(95vw,900px)]">
        {isExporting && (
          <div
            className="mb-2 px-3 py-1.5 rounded-md border border-[#e8b25d]/45 text-xs font-sans text-[#f8d79b] text-center"
            style={{ backgroundColor: "rgba(24, 18, 30, 0.94)" }}
          >
            Recording live video &amp; audio ({exportPct}% · {formatClock(currentTime)} / {formatClock(AUDIO_DURATION)}) — keep this tab open until complete.
          </div>
        )}
        {readyDownload && !isExporting && (
          <div
            className="mb-2 px-3.5 py-2 rounded-lg border border-[#6bd69b]/55 flex flex-wrap items-center justify-between gap-2 text-xs font-sans text-[#eafbf1] shadow-lg"
            style={{ backgroundColor: "rgba(18, 32, 26, 0.95)" }}
          >
            <span>
              Video recorded ({readyDownload.sizeMb} MB · .{readyDownload.ext}). Click Save if it did not download automatically:
            </span>
            <div className="flex items-center gap-2">
              <a
                href={readyDownload.url}
                download={readyDownload.filename}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-[#6bd69b] hover:bg-[#82e2ac] text-[#112018] font-semibold"
              >
                <Download className="w-3.5 h-3.5" />
                Save Video (.{readyDownload.ext})
              </a>
              <button
                type="button"
                onClick={clearReadyDownload}
                className="p-1 rounded hover:bg-white/10 text-[#eafbf1]/75 cursor-pointer"
                aria-label="Dismiss saved video notice"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
        {exportNotice && (
          <div
            className="mb-2 px-3 py-1.5 rounded-md border border-[#e8b25d]/40 text-xs font-sans text-[#f8d79b] text-center"
            style={{ backgroundColor: "rgba(24, 18, 30, 0.94)" }}
          >
            {exportNotice}
          </div>
        )}
        {dockCollapsed ? (
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => setDockCollapsed(false)}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-md border border-[#d6b174]/30 text-xs font-sans text-[#f6efe2] cursor-pointer shadow-lg hover:border-[#e8b25d]/60"
              style={{ backgroundColor: "rgba(24, 18, 30, 0.9)" }}
            >
              <ChevronUp className="w-3.5 h-3.5 text-[#ebb665]" />
              {isExporting
                ? `Recording Video ${exportPct}%`
                : `Controls (${formatClock(currentTime)} / ${formatClock(AUDIO_DURATION)})`}
            </button>
          </div>
        ) : (
          <div
            className="px-3.5 py-2.5 rounded-xl border border-[#d6b174]/30 shadow-2xl font-sans"
            style={{ backgroundColor: "rgba(24, 18, 30, 0.92)" }}
          >
            {/* Chapter ticks + scrubber */}
            <div className="relative flex items-center gap-3 mb-2">
              <span className="text-[11px] tabular-nums text-[#e6d9c5]/85 w-9 text-right">
                {formatClock(currentTime)}
              </span>
              <div className="relative flex-1 flex items-center">
                {CHAPTERS.map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    title={ch.label}
                    disabled={isExporting}
                    onClick={() => seekTo(ch.time)}
                    className="absolute top-1/2 -translate-y-1/2 w-1.5 h-2.5 rounded-xs bg-[#f3d194]/50 hover:bg-[#f3d194] z-10 cursor-pointer disabled:cursor-not-allowed"
                    style={{ left: `${(ch.time / AUDIO_DURATION) * 100}%` }}
                  />
                ))}
                <input
                  type="range"
                  min={0}
                  max={AUDIO_DURATION}
                  step={0.05}
                  value={currentTime}
                  disabled={isExporting}
                  onChange={(e) => seekTo(parseFloat(e.target.value))}
                  className="hachi-scrubber w-full relative z-20 disabled:opacity-60"
                  aria-label="Timeline scrubber"
                />
              </div>
              <span className="text-[11px] tabular-nums text-[#e6d9c5]/65 w-9">
                {formatClock(AUDIO_DURATION)}
              </span>
            </div>

            {/* Primary Transport, Audio & Video Export Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={togglePlay}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#e8b25d] hover:bg-[#f3c06f] disabled:opacity-60 text-[#1c1320] font-semibold cursor-pointer"
                >
                  {isPlaying ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                  {isPlaying ? "Pause" : currentTime >= AUDIO_DURATION - 0.1 ? "Replay" : "Play"}
                </button>
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() => void syncPlay(true)}
                  title="Restart from 0:00"
                  className="p-1.5 rounded-md border border-[#f6efe2]/15 text-[#f6efe2]/85 hover:bg-[#f6efe2]/10 disabled:opacity-45 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={toggleMute}
                  title="Mute / Unmute All Audio (M)"
                  className="p-1.5 rounded-md border border-[#f6efe2]/15 text-[#f6efe2]/85 hover:bg-[#f6efe2]/10 cursor-pointer"
                >
                  {muted ? <VolumeX className="w-3.5 h-3.5 text-[#f09080]" /> : <Volume2 className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={toggleMusic}
                  title="Toggle Original Background Score"
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border cursor-pointer ${
                    musicEnabled
                      ? "border-[#e8b25d]/50 bg-[#e8b25d]/15 text-[#f5d08a]"
                      : "border-[#f6efe2]/15 text-[#f6efe2]/55 hover:bg-[#f6efe2]/10"
                  }`}
                >
                  <Music className="w-3 h-3" />
                  Music
                </button>
                <button
                  type="button"
                  onClick={toggleSfx}
                  title="Toggle Story Sound Effects & Ambience"
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border cursor-pointer ${
                    sfxEnabled
                      ? "border-[#e8b25d]/50 bg-[#e8b25d]/15 text-[#f5d08a]"
                      : "border-[#f6efe2]/15 text-[#f6efe2]/55 hover:bg-[#f6efe2]/10"
                  }`}
                >
                  <Bell className="w-3 h-3" />
                  SFX
                </button>
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={cycleRate}
                  title="Playback speed"
                  className="px-2 py-1 rounded-md border border-[#f6efe2]/15 text-[#f6efe2]/85 hover:bg-[#f6efe2]/10 tabular-nums disabled:opacity-45 cursor-pointer"
                >
                  {playbackRate}x
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                {isExporting ? (
                  <button
                    type="button"
                    onClick={cancelExport}
                    title="Cancel video recording"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#e07a68] bg-[#e07a68]/20 text-[#ffd3c9] font-medium cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    Exporting {exportPct}% · Cancel
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isPreparingExport}
                    onClick={() => void startVideoExport()}
                    title="Record & download video with narration + sound effects"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#e8b25d]/45 text-[#f5d08a] hover:bg-[#e8b25d]/15 disabled:opacity-60 font-medium cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {isPreparingExport ? "Preparing…" : "Download Video"}
                  </button>
                )}
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() => setInspectOrbit((v) => !v)}
                  title="Toggle Cinematic Camera vs Orbit Inspect"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border cursor-pointer disabled:opacity-45 ${
                    inspectOrbit
                      ? "border-[#e8b25d] bg-[#e8b25d]/20 text-[#f5d08a]"
                      : "border-[#f6efe2]/15 text-[#f6efe2]/85 hover:bg-[#f6efe2]/10"
                  }`}
                >
                  {inspectOrbit ? <Orbit className="w-3.5 h-3.5" /> : <Camera className="w-3.5 h-3.5" />}
                  {inspectOrbit ? "Orbit" : "Cinematic"}
                </button>
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() => setShortsMode((v) => !v)}
                  title="Toggle 9:16 Shorts Portrait vs Fullscreen Wide"
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border cursor-pointer disabled:opacity-45 ${
                    shortsMode
                      ? "border-[#e8b25d] bg-[#e8b25d]/20 text-[#f5d08a]"
                      : "border-[#f6efe2]/15 text-[#f6efe2]/85 hover:bg-[#f6efe2]/10"
                  }`}
                >
                  {shortsMode ? (
                    <RectangleVertical className="w-3.5 h-3.5" />
                  ) : (
                    <Monitor className="w-3.5 h-3.5" />
                  )}
                  {shortsMode ? "9:16" : "Wide"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowCaptions((v) => !v)}
                  title="Toggle Captions (C)"
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border cursor-pointer ${
                    showCaptions
                      ? "border-[#e8b25d] bg-[#e8b25d]/20 text-[#f5d08a]"
                      : "border-[#f6efe2]/15 text-[#f6efe2]/85 hover:bg-[#f6efe2]/10"
                  }`}
                >
                  <Captions className="w-3.5 h-3.5" />
                  CC
                </button>
                <button
                  type="button"
                  onClick={() => setDockCollapsed(true)}
                  title="Collapse Controls (H)"
                  className="p-1.5 rounded-md border border-[#f6efe2]/15 text-[#f6efe2]/75 hover:bg-[#f6efe2]/10 cursor-pointer"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
