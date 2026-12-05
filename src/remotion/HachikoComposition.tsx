import React, { useEffect, useLayoutEffect, useRef } from "react";
import {
  AbsoluteFill,
  Audio,
  continueRender,
  delayRender,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import narrationAudio from "../../trimmed_Generated Audio December 05, 2026 - 10_53AM.mp3";
import { HachikoWorld } from "../render/world";

export const HachikoComposition: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const mountRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<HachikoWorld | null>(null);

  // Initialize Three.js HachikoWorld once at fixed composition resolution
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const handle = delayRender("Initializing Hachiko 3D scene");
    const world = new HachikoWorld(container, { width, height });
    worldRef.current = world;
    world.renderAt(0, 1 / fps, false);

    const raf = requestAnimationFrame(() => {
      continueRender(handle);
    });

    return () => {
      cancelAnimationFrame(raf);
      world.dispose();
      worldRef.current = null;
    };
  }, [fps, height, width]);

  // Deterministically pose & flush WebGL frame whenever Remotion advances frame
  useLayoutEffect(() => {
    const world = worldRef.current;
    if (!world) return;

    const handle = delayRender(`Rendering frame ${frame}`);
    const t = frame / fps;
    world.renderAt(t, 1 / fps, false);

    if (world.isSoftwareGl) {
      const gl = world.renderer.getContext();
      gl.finish();
    }

    const raf = requestAnimationFrame(() => {
      continueRender(handle);
    });

    return () => {
      cancelAnimationFrame(raf);
      continueRender(handle);
    };
  }, [frame, fps]);

  return (
    <AbsoluteFill style={{ backgroundColor: "#16111a" }}>
      <div
        ref={mountRef}
        style={{
          width: `${width}px`,
          height: `${height}px`,
          position: "relative",
          overflow: "hidden",
        }}
      />
      <Audio src={narrationAudio} />
    </AbsoluteFill>
  );
};
