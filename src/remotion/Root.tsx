import React from "react";
import { Composition } from "remotion";
import { AUDIO_DURATION } from "../story/timestamps";
import { HachikoComposition } from "./HachikoComposition";

export const HACHIKO_FPS = 30;
export const HACHIKO_FRAMES = Math.ceil(AUDIO_DURATION * HACHIKO_FPS);

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="HachikoShort"
      component={HachikoComposition}
      durationInFrames={HACHIKO_FRAMES}
      fps={HACHIKO_FPS}
      width={1920}
      height={1080}
    />
  );
};
