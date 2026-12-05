import { studioStateRoot } from "./studio-paths.js";
import path from "node:path";
import { mkdir, mkdtemp, readFile } from "node:fs/promises";
import { z } from "zod";
import { TimelineSpecSchema, VoiceIdSchema } from "@platform/contracts";
import { createNarration } from "../../core-renderer/src/timeline-mp4.js";

export async function synthesizeFreeSpeech(raw: unknown) {
  const { text, voice } = z
    .object({ text: z.string().trim().min(1).max(1000), voice: VoiceIdSchema })
    .parse(raw);
  const root = path.resolve(studioStateRoot(), "speech");
  await mkdir(root, { recursive: true });
  const directory = await mkdtemp(path.join(root, "voice-"));
  const input = TimelineSpecSchema.parse({
    projectId: "speech",
    title: "口播",
    scenario: "topic",
    aspectRatio: "1:1",
    totalDurationSec: 0.5,
    bgmMood: "none",
    bgmVolume: 0,
    voice,
    shots: [
      {
        shotId: "voice",
        role: "scene",
        headline: "",
        narration: text,
        startSec: 0,
        durationSec: 0.5,
      },
    ],
  });
  const spoken = await createNarration(input, directory);
  const audio = await readFile(spoken.voiceStemPath!);
  return {
    file: spoken.voiceStemPath,
    duration: spoken.totalDurationSec,
    captions: spoken.captions,
    audio: "data:audio/wav;base64," + audio.toString("base64"),
  };
}
