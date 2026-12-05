import type { TimelineSpec } from "./core-contracts.js";

// Compare the complete input rather than a lossy hash. This also runs in the UI.
export function narrationInput(timeline: TimelineSpec): string {
  return JSON.stringify({
    fps: timeline.fps,
    shots: timeline.shots.map(shot => ({
      id: shot.shotId,
      text: shot.narration,
      voice: shot.voice ?? timeline.voice ?? "zh-CN-XiaoxiaoNeural",
      rate: shot.voiceRate ?? timeline.voiceRate ?? 1,
      frames: Math.round(shot.durationSec * timeline.fps),
    })),
  });
}

export function invalidateStaleNarration(timeline: TimelineSpec): TimelineSpec {
  const binding = timeline.voiceBinding;
  if (!binding) return timeline;
  // A different user-selected file is an independent, manually supplied track.
  if (binding.file !== timeline.voiceStemPath)
    return { ...timeline, voiceBinding: undefined };
  if (binding.input === narrationInput(timeline)) return timeline;
  return {
    ...timeline,
    voiceStemPath: undefined,
    voiceBinding: undefined,
    captions: timeline.shots.map(shot => ({
      id: shot.shotId,
      text: shot.narration,
      startSec: shot.startSec,
      endSec: shot.startSec + shot.durationSec,
      words: [],
    })),
  };
}
