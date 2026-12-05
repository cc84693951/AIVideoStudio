import {
  TopicBriefSchema,
  type TopicBrief,
  type ShotSpec,
  type TimelineSpec,
  snapSecondsToFrame,
} from "@platform/contracts";
import { generateAbVariantMatrix, type GeneratedVariant, type HookCandidate } from "@platform/core-ab-matrix";

/**
 * Engine A: AI Topic / Explainer Video Pipeline (`@platform/engine-topic`)
 *
 * Physically isolated from `@platform/engine-commerce`.
 * Owns topic hook structuring, verified fact grounding, MG chapter header overlays,
 * SFX cue anchoring, and explainer timeline compilation.
 */

export { TopicChapterSchema, TopicBriefSchema } from "@platform/contracts";
export type { TopicChapter, TopicBrief } from "@platform/contracts";

/** Extract numeric tokens (e.g. 2026, 4.5x, 720p, 98%) to guard against unverified hallucinated stats */
export function auditTopicNumericClaims(brief: TopicBrief): {
  passed: boolean;
  unverifiedNumbers: string[];
} {
  if (brief.verifiedFactsCorpus.length === 0) {
    return { passed: true, unverifiedNumbers: [] };
  }
  const corpusJoined = brief.verifiedFactsCorpus.join(" ");
  const fullNarration = [
    brief.openingHook.narration,
    ...brief.chapters.map((c) => c.narration),
    brief.closingCta.narration,
  ].join(" ");

  const numberMatches = fullNarration.match(/\d+(?:\.\d+)?%?/g) ?? [];
  const unverified = Array.from(new Set(numberMatches)).filter(
    (token) => !corpusJoined.includes(token)
  );
  return { passed: unverified.length === 0, unverifiedNumbers: unverified };
}

export function compileTopicTimeline(briefInput: TopicBrief): TimelineSpec {
  const brief = TopicBriefSchema.parse(briefInput);
  const fps = brief.fps;
  const shots: ShotSpec[] = [];
  let cursor = 0;

  // 1. Opening Hook (0-3.5s)
  const hookDur = snapSecondsToFrame(brief.openingHook.durationSec, fps);
  shots.push({
    shotId: "S01_hook",
    role: "hook",
    headline: brief.openingHook.headline, description:brief.openingHook.description,
    narration: brief.openingHook.narration,
    startSec: cursor,
    durationSec: hookDur,
    motionPreset: "hero_float",
    preserveOriginalPixels: false,
    sfxCue: "whoosh_intro",
  });
  cursor = snapSecondsToFrame(cursor + hookDur, fps);

  // 2. Chapter Claims & Evidence Cards
  brief.chapters.forEach((ch, idx) => {
    const dur = snapSecondsToFrame(ch.durationSec, fps);
    shots.push({
      shotId: `S${String(idx + 2).padStart(2, "0")}_${ch.chapterKey}`,
      role: "evidence",
      sellingPointKey: ch.chapterKey,
      headline: ch.chapterTitle, description:ch.description,
      badgeText: ch.evidenceBadge,
      stockQuery: ch.stockQuery,
      narration: ch.narration, voice:ch.voice,speaker:ch.speaker,
      startSec: cursor,
      durationSec: dur,
      motionPreset: idx % 2 === 0 ? "parallax_push_in" : "detail_pan_right",
      visualAssetPath: ch.visualAssetPath,
      preserveOriginalPixels: true,
      sfxCue: "select_tick",
    });
    cursor = snapSecondsToFrame(cursor + dur, fps);
  });

  // 3. Closing Summary / CTA
  const ctaDur = snapSecondsToFrame(brief.closingCta.durationSec, fps);
  shots.push({
    shotId: `S${String(shots.length + 1).padStart(2, "0")}_cta`,
    role: "cta",
    headline: brief.closingCta.headline, description:brief.closingCta.description,
    narration: brief.closingCta.narration,
    startSec: cursor,
    durationSec: ctaDur,
    motionPreset: "parallax_pull_out",
    preserveOriginalPixels: false,
    sfxCue: "route_lock",
  });
  cursor = snapSecondsToFrame(cursor + ctaDur, fps);

  const captions = shots.map((s, i) => ({
    id: `topic_cap_${i + 1}`,
    text: s.narration,
    startSec: s.startSec,
    endSec: snapSecondsToFrame(s.startSec + s.durationSec, fps),
    words: [],
  }));

  const overlays = shots
    .filter((s) => Boolean(s.badgeText))
    .map((s, idx) => ({
      id: `topic_badge_${idx + 1}`,
      trackName: "章节证据角标",
      text: s.badgeText!,
      startSec: s.startSec,
      endSec: snapSecondsToFrame(s.startSec + s.durationSec, fps),
      normX: -0.68,
      normY: 0.86,
      fontSize: 5.2,
      colorRgb: [0.38, 0.85, 1.0] as [number, number, number],
      bold: true,
    }));

  return {
    projectId: brief.projectId,
    variantId: "base",
    title: brief.topicTitle,
    scenario: "topic",
    aspectRatio: brief.aspectRatio,
    fps,
    totalDurationSec: cursor,
    captionPreset: "clean_editorial",
    bgmMood: "cinematic_focus",
    bgmVolume: 0.18,
    shots,
    captions,
    overlays,
  };
}

export function buildTopicVariants(
  brief: TopicBrief,
  hookCandidates: HookCandidate[],
  variantCount = 3
): GeneratedVariant[] {
  const baseTimeline = compileTopicTimeline(brief);
  return generateAbVariantMatrix({
    baseTimeline,
    hookCandidates,
    variantCount,
  });
}
