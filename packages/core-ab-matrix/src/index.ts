import {
  type BgmMood,
  type CaptionPresetId,
  type ShotSpec,
  type TimelineSpec,
  snapSecondsToFrame,
} from "@platform/contracts";

/**
 * Clean-Room Zero-Cost A/B Variant Matrix Engine
 *
 * Strictly ordered by real-world short-video conversion impact:
 *   Priority 1: Opening Hook (0-3s hook headline & framing angle)
 *   Priority 2: Selling-Point Sequence (re-ordering core value propositions while keeping hook first & CTA last)
 *   Priority 3: Caption Visual Style (karaoke word-highlight vs punchcard vs promo pop)
 *   Priority 4: BGM Mood / Original-Audio Pacing (includes periodic no-BGM native pacing)
 *
 * Deliberately avoids random B-roll shot shuffling within a single claim so narrative logic stays intact.
 */
export interface HookCandidate {
  id: string;
  angleLabel: string;
  headline: string;
  narration: string;
}

export interface VariantMatrixInput {
  baseTimeline: TimelineSpec;
  variantCount: number;
  hookCandidates: HookCandidate[];
  captionPresets?: CaptionPresetId[];
  bgmMoods?: BgmMood[];
  seed?: number;
}

export interface GeneratedVariant {
  variantIndex: number;
  variantCode: string;
  summaryLabel: string;
  hookId: string;
  sellingPointOrder: string[];
  captionPreset: CaptionPresetId;
  bgmMood: BgmMood;
  timeline: TimelineSpec;
}

const DEFAULT_CAPTIONS: CaptionPresetId[] = [
  "karaoke_highlight",
  "promo_price_pop",
  "bold_punchcard",
  "clean_editorial",
];

const DEFAULT_MOODS: BgmMood[] = ["tech_pulse", "upbeat", "warm_lifestyle", "none"];

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

function pickCoprimeStride(length: number, preferred: number): number {
  if (length <= 1) return 1;
  for (let candidate = preferred; candidate < length * 2; candidate++) {
    const step = (candidate % length) || 1;
    if (gcd(step, length) === 1) return step;
  }
  return 1;
}

/** Generate distinct permutations of middle selling-point shots without touching Hook (first) or CTA (last) */
function buildSellingPointPermutations(middleShots: ShotSpec[]): ShotSpec[][] {
  if (middleShots.length <= 1) return [middleShots];
  const results: ShotSpec[][] = [];
  // Cyclic rotations + reverse give high-contrast lead selling points without factorial explosion
  for (let offset = 0; offset < middleShots.length; offset++) {
    const rotated = [
      ...middleShots.slice(offset),
      ...middleShots.slice(0, offset),
    ];
    results.push(rotated);
  }
  if (middleShots.length >= 3) {
    results.push([...middleShots].reverse());
  }
  return results;
}

function recalculateShotStartTimes(shots: ShotSpec[], fps: number): { shots: ShotSpec[]; totalDurationSec: number } {
  let cursor = 0;
  const retimed = shots.map((shot) => {
    const startSec = snapSecondsToFrame(cursor, fps);
    const durationSec = snapSecondsToFrame(shot.durationSec, fps);
    cursor = snapSecondsToFrame(startSec + durationSec, fps);
    return { ...shot, startSec, durationSec };
  });
  return { shots: retimed, totalDurationSec: cursor };
}

export function generateAbVariantMatrix(input: VariantMatrixInput): GeneratedVariant[] {
  const { baseTimeline, variantCount } = input;
  if (variantCount <= 0) return [];
  if (input.hookCandidates.length === 0) {
    throw new Error("At least one opening hook candidate is required for A/B variant generation.");
  }

  const hooks = input.hookCandidates;
  const captions = input.captionPresets?.length ? input.captionPresets : DEFAULT_CAPTIONS;
  const moods = input.bgmMoods?.length ? input.bgmMoods : DEFAULT_MOODS;
  const seedOffset = Math.abs(Math.trunc(input.seed ?? 7));

  const hookShots = baseTimeline.shots.filter((s) => s.role === "hook");
  const ctaShots = baseTimeline.shots.filter((s) => s.role === "cta");
  const middleShots = baseTimeline.shots.filter((s) => s.role !== "hook" && s.role !== "cta");
  const spPermutations = buildSellingPointPermutations(middleShots);

  const hookStride = pickCoprimeStride(hooks.length, 1);
  const spStride = pickCoprimeStride(spPermutations.length, 2);
  const capStride = pickCoprimeStride(captions.length, 3);
  const moodStride = pickCoprimeStride(moods.length, 5);

  const variants: GeneratedVariant[] = [];

  for (let i = 0; i < variantCount; i++) {
    const hook = hooks[(seedOffset + i * hookStride) % hooks.length];
    const spSeq = spPermutations[(seedOffset + i * spStride) % spPermutations.length];
    const captionPreset = captions[(seedOffset + i * capStride) % captions.length];
    const bgmMood = moods[(seedOffset + i * moodStride) % moods.length];

    const updatedHookShots = hookShots.map((s, idx) =>
      idx === 0
        ? {
            ...s,
            headline: hook.headline,
            narration: hook.narration,
          }
        : s
    );

    const assembledShots = [...updatedHookShots, ...spSeq, ...ctaShots];
    const { shots: retimedShots, totalDurationSec } = recalculateShotStartTimes(
      assembledShots,
      baseTimeline.fps
    );

    const rebuiltCaptions = retimedShots.map((shot, idx) => ({
      id: `cap_${idx + 1}`,
      text: shot.narration,
      startSec: shot.startSec,
      endSec: snapSecondsToFrame(shot.startSec + shot.durationSec, baseTimeline.fps),
      words: [],
    }));

    const variantCode = `V${String(i + 1).padStart(2, "0")}`;
    const sellingPointOrder = spSeq.map((s) => s.sellingPointKey ?? s.shotId);
    const summaryLabel = [
      `钩子:${hook.angleLabel}`,
      `卖点序:[${sellingPointOrder.join("→")}]`,
      `字幕:${captionPreset}`,
      `配乐:${bgmMood}`,
    ].join(" | ");

    variants.push({
      variantIndex: i,
      variantCode,
      summaryLabel,
      hookId: hook.id,
      sellingPointOrder,
      captionPreset,
      bgmMood,
      timeline: {
        ...baseTimeline,
        variantId: variantCode,
        title: `${baseTimeline.title}_${variantCode}`,
        captionPreset,
        bgmMood,
        bgmVolume: bgmMood === "none" ? 0 : baseTimeline.bgmVolume,
        totalDurationSec,
        shots: retimedShots,
        captions: rebuiltCaptions,
      },
    });
  }

  return variants;
}
