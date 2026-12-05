import React, { useLayoutEffect, useRef } from "react";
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

  // Initialize Three.js world synchronously with preserveDrawingBuffer: true
  useLayoutEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const world = new HachikoWorld(container, {
      width,
      height,
      preserveDrawingBuffer: true,
    });
    worldRef.current = world;

    return () => {
      world.dispose();
      worldRef.current = null;
    };
  }, [height, width]);

  // Wrap every frame in delayRender/continueRender, synchronously render composer, and finish GPU queue
  useLayoutEffect(() => {
    const world = worldRef.current;
    if (!world) return;

    let active = true;
    let continued = false;
    const handle = delayRender(`Rendering frame ${frame}`);
    const finishHandle = () => {
      if (!continued) {
        continued = true;
        continueRender(handle);
      }
    };

    const t = frame / fps;
    world.renderAt(t, 1 / fps, false);
    world.finishGpu();

    const raf = requestAnimationFrame(() => {
      if (active) finishHandle();
    });

    return () => {
      active = false;
      cancelAnimationFrame(raf);
      finishHandle();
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
