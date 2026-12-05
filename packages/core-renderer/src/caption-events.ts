import type { CaptionCue, TimelineSpec } from "@platform/contracts";

export function subtitleTime(seconds: number) {
  const value = Math.max(0, Math.round(seconds * 100));
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    Math.floor(value / 360000) +
    ":" +
    pad(Math.floor(value / 6000) % 60) +
    ":" +
    pad(Math.floor(value / 100) % 60) +
    "." +
    pad(value % 100)
  );
}

function escapeText(text: string) {
  return text
    .replace(/\\/g, "＼")
    .replace(/\{/g, "｛")
    .replace(/\}/g, "｝")
    .replace(/\r?\n/g, "\\N");
}

export function subtitleEvent(
  start: number,
  end: number,
  style: string,
  text: string,
  override = "",
) {
  return (
    "Dialogue: 0," +
    subtitleTime(start) +
    "," +
    subtitleTime(end) +
    "," +
    style +
    ",,0,0,0,," +
    override +
    escapeText(text)
  );
}

function tokens(text: string) {
  return (
    text.match(
      /\p{Script=Han}|[\p{L}\p{N}]+(?:['’.-][\p{L}\p{N}]+)*|[^\p{L}\p{N}]/gu,
    ) ?? []
  );
}

function karaokeText(cue: CaptionCue) {
  // Actual provider boundaries take precedence. Split Chinese words into characters
  // within their measured span and keep Latin words intact.
  const measured = cue.words.length
    ? cue.words
    : [
        {
          word: cue.text,
          startSec: cue.startSec,
          endSec: cue.endSec,
        },
      ];
  let cursor = cue.startSec;
  const parts: string[] = [];
  for (const word of measured) {
    const start = Math.max(cursor, word.startSec);
    const end = Math.min(cue.endSec, word.endSec);
    if (end <= start) continue;
    if (start > cursor + 0.005) {
      parts.push("{\\k" + Math.round((start - cursor) * 100) + "}\u200b");
    }
    const units = tokens(word.word);
    const weights = units.map((unit) =>
      /[\p{L}\p{N}]/u.test(unit) ? 1 : 0.25,
    );
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    let elapsed = 0;
    for (const [index, unit] of units.entries()) {
      const next = elapsed + ((end - start) * weights[index]) / total;
      const duration = Math.max(
        0,
        Math.round((start + next) * 100) - Math.round((start + elapsed) * 100),
      );
      parts.push("{\\kf" + duration + "}" + escapeText(unit));
      elapsed = next;
    }
    cursor = end;
  }
  return parts.join("");
}

export function captionEvents(timeline: TimelineSpec): string[] {
  const mode =
    timeline.captionMode ??
    (timeline.captionPreset === "karaoke_highlight" ? "karaoke" : "sentence");
  return timeline.captions.flatMap((cue) => {
    if (mode === "karaoke") {
      return [
        "Dialogue: 0," +
          subtitleTime(cue.startSec) +
          "," +
          subtitleTime(cue.endSec) +
          ",Caption,,0,0,0,," +
          karaokeText(cue),
      ];
    }
    if (mode !== "rapid")
      return [subtitleEvent(cue.startSec, cue.endSec, "Caption", cue.text)];
    const phrases = cue.text.match(
      /[^，。！？；,.!?;\n]+[，。！？；,.!?;]?/gu,
    ) ?? [cue.text];
    const units = phrases
      .flatMap((phrase) => {
        const clean = phrase.trim();
        if (clean.length <= 20 || /[，。！？；,.!?;]$/u.test(clean))
          return [clean];
        if (/\p{Script=Han}/u.test(clean)) {
          const characters = Array.from(clean);
          const chunks: string[] = [];
          for (let index = 0; index < characters.length; index += 16)
            chunks.push(characters.slice(index, index + 16).join(""));
          return chunks;
        }
        return clean.match(/\S+(?:\s+\S+){0,5}/g) ?? [clean];
      })
      .filter(Boolean);
    const weights = units.map(
      (text) =>
        Array.from(text).length + (/[，。！？；,.!?;]$/u.test(text) ? 2 : 0),
    );
    const total = weights.reduce((sum, value) => sum + value, 0);
    let cursor = cue.startSec;
    return units.map((text, index) => {
      const end =
        index === units.length - 1
          ? cue.endSec
          : cursor + ((cue.endSec - cue.startSec) * weights[index]) / total;
      const event = subtitleEvent(cursor, end, "Caption", text);
      cursor = end;
      return event;
    });
  });
}
