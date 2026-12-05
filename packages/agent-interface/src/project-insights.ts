import { z } from "zod";
import { ProjectSnapshotSchema } from "@platform/contracts";
import { savedTimeline } from "./project-timeline.js";

const requestSchema = z.object({ lane: z.enum(["commerce", "topic"]) });
export function projectInsights(
  raw: unknown,
  projects: { key: string; value: z.infer<typeof ProjectSnapshotSchema> }[],
) {
  const { lane } = requestSchema.parse(raw);
  const scripts = projects.map((project) => {
    const timeline = savedTimeline(project.value, lane, false);
    const text = timeline.shots
      .map((shot) => shot.narration)
      .join(" ")
      .toLowerCase();
    const characters = Array.from(text.replace(/[^\p{L}\p{N}]/gu, ""));
    const tokens = new Set<string>();
    for (let index = 0; index < characters.length - 2; index++)
      tokens.add(characters.slice(index, index + 3).join(""));
    return {
      key: project.key,
      title:
        project.value.sku?.productName ?? project.value.topic?.topicTitle ?? "",
      tokens,
      style: project.value.direction?.style ?? "未指定",
      captions: timeline.captionPreset,
      bgm: timeline.bgmMood,
    };
  });
  const pairs: {
    left: string;
    right: string;
    leftTitle: string;
    rightTitle: string;
    similarity: number;
  }[] = [];
  for (let left = 0; left < scripts.length; left++) {
    for (let right = left + 1; right < scripts.length; right++) {
      const a = scripts[left];
      const b = scripts[right];
      if (!a.tokens.size || !b.tokens.size) continue;
      let intersection = 0;
      for (const token of a.tokens) if (b.tokens.has(token)) intersection++;
      const similarity =
        intersection / (a.tokens.size + b.tokens.size - intersection);
      if (similarity >= 0.55)
        pairs.push({
          left: a.key,
          right: b.key,
          leftTitle: a.title,
          rightTitle: b.title,
          similarity,
        });
    }
  }
  const styles: Record<string, number> = {};
  const captions: Record<string, number> = {};
  const music: Record<string, number> = {};
  for (const script of scripts) {
    styles[script.style] = (styles[script.style] ?? 0) + 1;
    captions[script.captions] = (captions[script.captions] ?? 0) + 1;
    music[script.bgm] = (music[script.bgm] ?? 0) + 1;
  }
  return {
    projectCount: scripts.length,
    similarityMethod: "字符三元组 Jaccard",
    pairs: pairs.sort((a, b) => b.similarity - a.similarity),
    styles,
    captions,
    music,
  };
}
