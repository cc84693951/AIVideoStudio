import { z } from "zod";

export const CAMERA_PRESETS = [
  {
    id: "push",
    name: "急速推近",
    group: "zoom",
    prompt: "Dolly in smoothly toward the subject.",
  },
  {
    id: "pull",
    name: "缓慢拉远",
    group: "zoom",
    prompt: "Dolly out smoothly revealing the environment.",
  },
  {
    id: "orbit",
    name: "环绕展示",
    group: "orbit",
    prompt: "Orbit around the subject with a stable continuous camera arc.",
  },
  {
    id: "turntable",
    name: "转台展示",
    group: "orbit",
    prompt:
      "Locked camera, rotate the display turntable gently, preserving product geometry.",
  },
  {
    id: "macro",
    name: "微距滑移",
    group: "pan",
    prompt:
      "Macro lateral slide across the product surface and material details.",
  },
  {
    id: "whip",
    name: "甩镜切换",
    group: "pan",
    prompt: "A controlled whip pan landing on the subject, no internal cuts.",
  },
  {
    id: "dolly-zoom",
    name: "希区柯克变焦",
    group: "zoom",
    prompt:
      "Dolly zoom with the subject size held stable and perspective changing gently.",
  },
  {
    id: "pan-left",
    name: "向左横移",
    group: "pan",
    prompt: "Track left with steady framing.",
  },
  {
    id: "pan-right",
    name: "向右横移",
    group: "pan",
    prompt: "Track right with steady framing.",
  },
  {
    id: "rise",
    name: "向上升镜",
    group: "vertical",
    prompt: "Crane up gently, keeping the subject centered.",
  },
  {
    id: "descend",
    name: "向下降镜",
    group: "vertical",
    prompt: "Crane down gently, keeping the subject centered.",
  },
  {
    id: "topdown",
    name: "俯拍推进",
    group: "zoom",
    prompt: "Top-down view with a slow push toward the subject.",
  },
  {
    id: "low-angle",
    name: "低机位仰拍",
    group: "vertical",
    prompt: "Low-angle view with a gentle upward tilt.",
  },
  {
    id: "rack-focus",
    name: "焦点切换",
    group: "focus",
    prompt: "Rack focus from the foreground detail to the subject.",
  },
  {
    id: "handheld",
    name: "轻微手持",
    group: "stability",
    prompt: "Subtle natural handheld motion with stable subject tracking.",
  },
  {
    id: "locked",
    name: "固定机位",
    group: "stability",
    prompt: "Locked-off camera, stable composition, no camera movement.",
  },
  {
    id: "arc-push",
    name: "弧线推进",
    group: "orbit",
    prompt: "A shallow arc combined with a gradual push toward the subject.",
  },
  {
    id: "reveal",
    name: "遮挡揭示",
    group: "pan",
    prompt:
      "Slow lateral reveal from behind a foreground element, ending with the subject fully visible.",
  },
] as const;
export const CameraSettingsSchema = z
  .object({
    presets: z
      .array(
        z.enum(
          CAMERA_PRESETS.map((preset) => preset.id) as [
            (typeof CAMERA_PRESETS)[number]["id"],
            ...(typeof CAMERA_PRESETS)[number]["id"][],
          ],
        ),
      )
      .min(1)
      .max(2),
    strength: z.enum(["light", "medium", "strong"]).default("light"),
  })
  .superRefine((settings, ctx) => {
    const selected = settings.presets.map((id) =>
      CAMERA_PRESETS.find((preset) => preset.id === id)!,
    );
    if (
      new Set(settings.presets).size !== settings.presets.length ||
      (selected.length === 2 &&
        (selected.some((preset) => preset.id === "locked") ||
          selected[0].group === selected[1].group))
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "所选运镜存在冲突，请换一种组合",
      });
    }
  });
export type CameraSettings = z.infer<typeof CameraSettingsSchema>;
export const LOOKS = [
  {
    id: "daylight",
    name: "清透日光",
    prompt: "Clean natural daylight, neutral white balance, soft open shadows.",
  },
  {
    id: "warm",
    name: "暖调生活",
    prompt:
      "Warm domestic lighting, natural warm highlights and gentle shadows.",
  },
  {
    id: "studio",
    name: "影棚质感",
    prompt:
      "Controlled studio softboxes, clean product highlights and soft background falloff.",
  },
  {
    id: "food",
    name: "食欲暖光",
    prompt: "Warm side lighting emphasizing food texture and freshness.",
  },
  {
    id: "cool",
    name: "冷调科技",
    prompt: "Cool neutral technical lighting, precise specular details.",
  },
  {
    id: "soft",
    name: "柔和美妆",
    prompt:
      "Soft diffuse beauty lighting with realistic skin and material texture.",
  },
  {
    id: "cinema",
    name: "电影对比",
    prompt:
      "Cinematic directional key light, restrained contrast and natural highlight rolloff.",
  },
  {
    id: "documentary",
    name: "纪实自然",
    prompt: "Available natural light, authentic detail and restrained grading.",
  },
] as const;
export const LookSchema = z.enum(
  LOOKS.map((look) => look.id) as [
    (typeof LOOKS)[number]["id"],
    ...(typeof LOOKS)[number]["id"][],
  ],
);
export function visualPrompt(
  base: string,
  camera?: CameraSettings,
  look?: z.infer<typeof LookSchema>,
  commerce = false,
) {
  const settings = camera ? CameraSettingsSchema.parse(camera) : undefined;
  const movement = settings?.presets
    .map((id) => CAMERA_PRESETS.find((preset) => preset.id === id)!.prompt)
    .join(" ");
  const strength = {
    light: "Subtle restrained movement.",
    medium: "Moderate smooth movement.",
    strong: "Bold controlled movement.",
  }[settings?.strength ?? "light"];
  const lighting = LOOKS.find((item) => item.id === look)?.prompt;
  return [
    base,
    settings?.presets.length ? "Explicit camera directions below override conflicting motion directions in the scene description." : "",
    movement,
    strength,
    lighting,
    "One continuous shot. No internal cuts. No generated text or watermark. No spoken dialogue.",
    "Audio: environmental sound effects only. No human voices, narration, singing, or background music. Voiceover is added in post-production.",
    commerce
      ? "Keep product shape, labels, proportions and colors faithful to the reference. Keep the entire product inside the frame. No additional hands."
      : "",
    lighting ? "Keep lighting and color consistent throughout the shot." : "",
  ]
    .filter(Boolean)
    .join("\n");
}
