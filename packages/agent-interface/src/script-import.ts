import {
  TimelineSpecSchema,
  RenderStyleSchema,
  type TimelineSpec,
  type ShotSpec,
  type ProjectSnapshot,
  type ScenarioType,
} from "@platform/contracts";

export function retimeShots(
  timeline: TimelineSpec,
  shots: ShotSpec[],
): TimelineSpec {
  let frame = 0;
  const updated = shots.map((shot) => {
    const duration = Math.max(1, Math.round(shot.durationSec * timeline.fps));
    const next = {
      ...shot,
      startSec: frame / timeline.fps,
      durationSec: duration / timeline.fps,
    };
    frame += duration;
    return next;
  });
  function remap(time: number, end: boolean) {
    if (end && Math.abs(time - timeline.totalDurationSec) < 1 / timeline.fps)
      return frame / timeline.fps;
    const original = timeline.shots.find(
      (shot) =>
        time >= shot.startSec &&
        time < shot.startSec + shot.durationSec + (end ? 1e-6 : 0),
    );
    const target = updated.find((shot) => shot.shotId === original?.shotId);
    if (!original || !target) return;
    return (
      target.startSec +
      Math.min(
        1,
        Math.max(0, (time - original.startSec) / original.durationSec),
      ) *
        target.durationSec
    );
  }
  return {
    ...timeline,
    shots: updated,
    totalDurationSec: frame / timeline.fps,
    captions: updated.map((shot) => ({
      id: shot.shotId,
      text: shot.narration,
      startSec: shot.startSec,
      endSec: shot.startSec + shot.durationSec,
      words: [],
    })),
    overlays: timeline.overlays.flatMap((overlay) => {
      if (
        overlay.startSec === 0 &&
        Math.abs(overlay.endSec - timeline.totalDurationSec) < 1 / timeline.fps
      )
        return [{ ...overlay, endSec: frame / timeline.fps }];
      const start = remap(overlay.startSec, false);
      const end = remap(overlay.endSec, true);
      return start !== undefined && end !== undefined && end > start
        ? [{ ...overlay, startSec: start, endSec: end }]
        : [];
    }),
  };
}
function copyShots(text: string): string[] {
  const units =
    text.match(
      /\p{Script=Han}|[A-Za-z0-9]+(?:['’.-][A-Za-z0-9]+)*|\s+|[^\p{Script=Han}A-Za-z0-9\s]/gu,
    ) ?? [];
  const chunks: string[] = [];
  let current = "";
  for (const unit of units) {
    current += unit;
    if (
      /^[。！？.!?]$/.test(unit) ||
      (current.length >= 100 &&
        (/\s/.test(unit) || /\p{Script=Han}/u.test(unit)))
    ) {
      if (current.trim()) chunks.push(current.trim());
      current = "";
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}
export function importScript(
  project: ProjectSnapshot,
  lane: ScenarioType,
  text: string,
  title: string,
): ProjectSnapshot {
  const identity = project.sku?.skuId ?? project.topic?.projectId;
  if (!identity) throw new Error("请先填写项目资料");
  let timeline: TimelineSpec;
  if (text.trim().startsWith("{")) {
    const value = JSON.parse(text);
    if (typeof value.script === "string")
      return importScript(project, lane, value.script, value.title ?? title);
    timeline = TimelineSpecSchema.parse(value.timeline ?? value);
    if (timeline.scenario !== lane)
      throw new Error("时间轴属于另一种工作台，请先切换工作台");
    const ids = new Set(timeline.shots.map((shot) => shot.shotId));
    if (ids.size !== timeline.shots.length)
      throw new Error("分镜标识重复，请给每个分镜设置独立标识");
    let frame = 0;
    for (const shot of timeline.shots) {
      if (Math.round(shot.startSec * timeline.fps) !== frame)
        throw new Error("时间轴分镜需要从零开始连续排列");
      frame += Math.max(1, Math.round(shot.durationSec * timeline.fps));
    }
    if (frame !== Math.round(timeline.totalDurationSec * timeline.fps))
      throw new Error("分镜总时长与时间轴总时长不一致");
    timeline = { ...timeline, projectId: identity };
  } else {
    const chunks = copyShots(text);
    if (!chunks.length) throw new Error("请填写脚本文案");
    const fps = 30;
    let cursor = 0;
    const shots = chunks.map((narration, index): ShotSpec => {
      const length = Array.from(narration).length;
      const duration = Math.ceil(Math.max(1.5, length / 4.5) * fps) / fps;
      const shot: ShotSpec = {
        shotId: "import-" + index,
        role:
          index === 0 ? "hook" : index === chunks.length - 1 ? "cta" : "scene",
        headline: index === 0 ? title : "",
        narration,
        startSec: cursor,
        durationSec: duration,
        motionPreset: "parallax_push_in",
        preserveOriginalPixels: lane === "commerce",
      };
      cursor += duration;
      return shot;
    });
    timeline = TimelineSpecSchema.parse({
      projectId: identity,
      variantId: "manual",
      title,
      scenario: lane,
      aspectRatio:
        lane === "commerce"
          ? project.aspect
          : (project.topic?.aspectRatio ?? "16:9"),
      fps,
      totalDurationSec: cursor,
      shots,
      captionPreset: project.style?.captionPreset ?? "clean_editorial",
      bgmMood: project.style?.bgmMood ?? "cinematic_focus",
      bgmVolume: project.volume,
    });
  }
  const style = RenderStyleSchema.parse({
    captionPreset: timeline.captionPreset,
    captionMode:
      timeline.captionMode ??
      (timeline.captionPreset === "karaoke_highlight" ? "karaoke" : "sentence"),
    bgmMood: timeline.bgmMood,
    bgmVolume: timeline.bgmVolume,
    ducking: timeline.ducking,
    voice: timeline.voice,
    quality: timeline.quality,
    look: timeline.look,
    motionGraphics: timeline.motionGraphics,
  });
  return {
    ...project,
    timelineOverride: timeline,
    variant: -1,
    edits: {},
    pipeline: undefined,
    captions: timeline.captions.length ? timeline.captions : undefined,
    style,
    volume: timeline.bgmVolume,
    stems: {
      voiceStemPath: timeline.voiceStemPath,
      bgmFilePath: timeline.bgmFilePath,
      sfxStemPath: timeline.sfxStemPath,
      plateVideoPath: timeline.plateVideoPath,
    },
  };
}
