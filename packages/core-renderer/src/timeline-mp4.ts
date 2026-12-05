import {studioFontFile,studioFontFamily} from "./fonts.js";
import {softwareH264Options,softwareH264Encoder} from "./h264-software.js";
import {createSourceAudioStem} from "./source-audio.js";
import { transitionHandleFrames, joinTransitionPlate } from "./transition-plate.js";
import { captionEvents, subtitleEvent } from "./caption-events.js";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile, writeFile, copyFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import {
  resolveCanvasSize,
  invalidateStaleNarration,
  narrationInput,
  type CaptionCue,
  type ShotMotionPreset,
  type TimelineSpec,
} from "@platform/contracts";
import { detectPreferredH264Encoder } from "./index.js";

const exec = promisify(execFile);
const edgeTimedSpeech = `import asyncio
import json
import sys
from pathlib import Path
from edge_tts import Communicate

async def build():
    text = Path(sys.argv[1]).read_text(encoding="utf-8")
    words = []
    with open(sys.argv[3], "wb") as audio:
        async for chunk in Communicate(text, sys.argv[2], rate=sys.argv[5], boundary="WordBoundary").stream():
            if chunk["type"] == "audio":
                audio.write(chunk["data"])
            elif chunk["type"] == "WordBoundary":
                start = chunk["offset"] / 10_000_000
                words.append({"word": chunk["text"], "startSec": start, "endSec": start + chunk["duration"] / 10_000_000})
    Path(sys.argv[4]).write_text(json.dumps(words), encoding="utf-8")

asyncio.run(build())`;
const ffmpeg = (args: string[], cwd: string) =>
  exec(
    process.env.FFMPEG_BIN ?? "ffmpeg",
    ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", ...args],
    {
      cwd,
      timeout: 10 * 60_000,
      windowsHide: true,
    },
  );

async function audioDuration(file: string, cwd: string): Promise<number> {
  const { stdout } = await exec(
    process.env.FFPROBE_BIN ?? "ffprobe",
    [
      "-v",
      "error",
      "-select_streams",
      "a:0",
      "-show_entries",
      "stream=duration",
      "-of",
      "csv=p=0",
      file,
    ],
    { cwd, windowsHide: true },
  );
  const duration = Number(stdout.trim());
  if (!Number.isFinite(duration) || duration <= 0)
    throw new Error("无法读取音轨时长：" + file);
  return duration;
}

export async function createNarration(
  timeline: TimelineSpec,
  cwd: string,
): Promise<TimelineSpec> {
  timeline = invalidateStaleNarration(timeline);
  if (timeline.voiceStemPath) {
    const spoken = await audioDuration(timeline.voiceStemPath, cwd);
    const duration = Math.max(
      timeline.totalDurationSec,
      Math.ceil(spoken * timeline.fps) / timeline.fps,
    );
    if (duration === timeline.totalDurationSec) return timeline;
    const extension = duration - timeline.totalDurationSec;
    return {
      ...timeline,
      totalDurationSec: duration,
      shots: timeline.shots.map((shot, index) =>
        index === timeline.shots.length - 1
          ? { ...shot, durationSec: shot.durationSec + extension }
          : shot,
      ),
      overlays: timeline.overlays.map((overlay) =>
        Math.abs(overlay.endSec - timeline.totalDurationSec) < 0.001
          ? { ...overlay, endSec: duration }
          : overlay,
      ),
      captions: timeline.captions.map((cue) =>
        !cue.words.length &&
        Math.abs(cue.endSec - timeline.totalDurationSec) < 0.001
          ? { ...cue, endSec: duration }
          : cue,
      ),
    };
  }
  const localEdge = path.resolve(
    ".local-tts",
    process.platform === "win32" ? "Scripts/edge-tts.exe" : "bin/edge-tts",
  );
  const localPython = path.resolve(
    ".local-tts",
    process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
  );
  const speechPython =
    process.env.STUDIO_TTS_PYTHON ??
    (existsSync(localPython) ? localPython : "python");
  const edge =
    process.env.EDGE_TTS_BIN ??
    (existsSync(localEdge) ? localEdge : "edge-tts");
  const shots: TimelineSpec["shots"] = [];
  const captions: CaptionCue[] = [];
  const audioFiles = [];
  const moveTime = (time: number, isEnd = false) => {
    let index = timeline.shots.findIndex(
      (shot) => time < shot.startSec + shot.durationSec,
    );
    if (index < 0) index = timeline.shots.length - 1;
    const old = timeline.shots[index];
    const updated = shots[index];
    const fraction = Math.max(
      0,
      Math.min(1, (time - old.startSec) / old.durationSec),
    );
    return (
      updated.startSec +
      (isEnd && time >= timeline.totalDurationSec ? 1 : fraction) *
        updated.durationSec
    );
  };
  let cursorFrames = 0;
  for (const [i, shot] of timeline.shots.entries()) {
    const media = "tts-" + i + ".mp3";
    const audio = "voice-" + i + ".wav";
    if(shot.referenceCut&&!shot.narration.trim()){
      const frames=Math.max(1,Math.round(shot.durationSec*timeline.fps)),durationSec=frames/timeline.fps;
      shots.push({...shot,startSec:cursorFrames/timeline.fps,durationSec});
      await ffmpeg(["-f","lavfi","-i","anullsrc=r=48000:cl=mono","-t",String(durationSec),audio],cwd);
      audioFiles.push(audio);cursorFrames+=frames;continue;
    }
    let words: CaptionCue["words"] = [];
    try {
      const voice =
        shot.voice ??
        timeline.voice ??
        process.env.EDGE_TTS_VOICE ??
        "zh-CN-XiaoxiaoNeural";
      const percent=Math.round(((shot.voiceRate??timeline.voiceRate??1)-1)*100),rate=(percent>=0?"+":"")+percent+"%";
      const options = { cwd, timeout: 90_000, windowsHide: true };
      if (speechPython) {
        const scriptFile = "tts-input-" + i + ".txt";
        const metadata = "tts-words-" + i + ".json";
        await writeFile(path.join(cwd, scriptFile), shot.narration, "utf8");
        await exec(
          speechPython,
          ["-X","utf8","-c", edgeTimedSpeech, scriptFile, voice, media, metadata,rate],
          options,
        );
        words = JSON.parse(await readFile(path.join(cwd, metadata), "utf8"));
      } else {
        await exec(
          edge,
          [
            "--voice",
            voice,
            "--text=" + shot.narration,
            "--rate="+rate,
            "--write-media",
            media,
          ],
          options,
        );
      }
    } catch (error) {
      throw new Error(
        "Edge-TTS 合成失败。可检查免费语音服务连接，或提供现有口播音轨。",
        { cause: error },
      );
    }
    const spoken = await audioDuration(media, cwd);
    const frames = Math.max(
      Math.round(shot.durationSec * timeline.fps),
      Math.ceil(spoken * timeline.fps),
    );
    const startSec = cursorFrames / timeline.fps;
    const durationSec = frames / timeline.fps;
    shots.push({ ...shot, startSec, durationSec });
    const timedWords = words
      .filter((word) => word.word && word.startSec < spoken)
      .map((word) => ({
        word: word.word,
        startSec: startSec + word.startSec,
        endSec: startSec + Math.min(spoken, word.endSec),
      }));
    captions.push({
      id: shot.shotId,
      text: shot.narration,
      words: timedWords,
      startSec: timedWords.at(0)?.startSec ?? startSec,
      endSec: timedWords.at(-1)?.endSec ?? startSec + spoken,
    });
    await ffmpeg(
      [
        "-i",
        media,
        "-af",
        "apad",
        "-t",
        String(durationSec),
        "-ac",
        "1",
        "-ar",
        "48000",
        audio,
      ],
      cwd,
    );
    audioFiles.push(audio);
    cursorFrames += frames;
  }
  await concat(audioFiles, "voice.wav", cwd);
  const narrated = {
    ...timeline,
    shots,
    captions,
    totalDurationSec: cursorFrames / timeline.fps,
    voiceStemPath: path.join(cwd, "voice.wav"),
    overlays: timeline.overlays.map((overlay) => ({
      ...overlay,
      startSec: moveTime(overlay.startSec),
      endSec: moveTime(overlay.endSec, true),
    })),
  };
  return {
    ...narrated,
    voiceBinding: { file: narrated.voiceStemPath, input: narrationInput(narrated) },
  };
}

async function concat(files: string[], output: string, cwd: string) {
  const manifest = output + ".txt";
  await writeFile(
    path.join(cwd, manifest),
    files.map((name) => "file '" + name + "'").join("\n"),
  );
  await ffmpeg(
    ["-f", "concat", "-safe", "1", "-i", manifest, "-c", "copy", output],
    cwd,
  );
}

function visualMotion(preset: ShotMotionPreset, duration: number) {
  const t = "min(t/" + duration + ",1)";
  switch (preset) {
    case "parallax_push_in":
      return { scale: "1+0.12*" + t, x: "0", y: "0" };
    case "parallax_pull_out":
      return { scale: "1.12-0.12*" + t, x: "0", y: "0" };
    case "detail_pan_right":
      return { scale: "1.10", x: "W*0.07*(2*" + t + "-1)", y: "0" };
    case "hero_float":
      return { scale: "1.04", x: "0", y: "H*0.018*sin(2*PI*" + t + ")" };
    default:
      return { scale: "1", x: "0", y: "0" };
  }
}

async function renderPlate(
  timeline: TimelineSpec,
  cwd: string,
  foreground?: string,
  background?: string,
) {
  const { width, height } = resolveCanvasSize(timeline.aspectRatio);
  const fps = timeline.fps;
  const parts: string[] = [];
  const lengths: number[] = [];
  const handleFrames = transitionHandleFrames(timeline);
  for (const [i, shot] of timeline.shots.entries()) {
    const start = Math.round(shot.startSec * fps);
    const end = Math.round((shot.startSec + shot.durationSec) * fps);
    const expectedStart = i
      ? Math.round(
          (timeline.shots[i - 1].startSec + timeline.shots[i - 1].durationSec) *
            fps,
        )
      : 0;
    if (start !== expectedStart || end <= start)
      throw new Error("分镜必须从第 0 帧开始并连续覆盖时间轴");
    if (
      i === timeline.shots.length - 1 &&
      end !== Math.round(timeline.totalDurationSec * fps)
    ) {
      throw new Error("分镜末帧与项目总时长不一致");
    }
    lengths.push(end-start);
    const renderedFrames = end-start+(i<timeline.shots.length-1?handleFrames:0);
    const duration = (end - start) / fps;
    const file = "shot-" + i + ".mp4";
    const input = [
      "-f",
      "lavfi",
      "-i",
      "color=c=0x182638:s=" + width + "x" + height + ":r=" + fps,
    ];
    const layers = ["[0:v]setsar=1[base]"];
    let base = "[base]";
    if (background) {
      input.push("-loop", "1", "-framerate", String(fps), "-i", background);
      layers.push(
        "[1:v]fps=" +
          fps +
          ",scale=" +
          width +
          ":" +
          height +
          ":force_original_aspect_ratio=increase,crop=" +
          width +
          ":" +
          height +
          ",setsar=1[bg]",
        base + "[bg]overlay[backdrop]",
      );
      base = "[backdrop]";
    }
    const asset = shot.visualAssetPath ?? foreground;
    if (asset) {
      const inputIndex = background ? 2 : 1;
      const mediaInput = /\.(png|jpe?g|webp)$/i.test(asset)
        ? ["-loop", "1", "-framerate", String(fps), "-i", asset]
        : ["-stream_loop", "-1",...(shot.referenceCut?.segment?.path===asset?["-ss",String(shot.referenceCut.segment.offset)]:[]), "-i", asset];
      input.push(...mediaInput);
      const motion = visualMotion(shot.motionPreset, duration);
      if(shot.visualFit==="cover"){
        layers.push("["+inputIndex+":v]fps="+fps+",scale="+width+":"+height+":force_original_aspect_ratio=increase,crop="+width+":"+height+",setsar=1[fg]",base+"[fg]overlay=0:0[composite]");
      }else layers.push(
        "[" +
          inputIndex +
          ":v]fps=" +
          fps +
          ",format=rgba,scale=" +
          Math.round(width * 0.76) +
          ":" +
          Math.round(height * 0.57) +
          ":force_original_aspect_ratio=decrease,setsar=1," +
          "scale=w='max(2,trunc(iw*(" +
          motion.scale +
          ")/2)*2)':h='max(2,trunc(ih*(" +
          motion.scale +
          ")/2)*2)':eval=frame:flags=lanczos[fg]",
        base +
          "[fg]overlay=x='(W-w)/2+(" +
          motion.x +
          ")':y='(H-h)/2+(" +
          motion.y +
          ")':eval=frame[composite]",
      );
      base = "[composite]";
    }
    await ffmpeg(
      [
        ...input,
        "-filter_complex_threads",
        "1",
        "-filter_complex",
        layers.join(";"),
        "-map",
        base,
        "-frames:v",
        String(renderedFrames),
        ...softwareH264Options(16,"ultrafast"),
        "-pix_fmt",
        "yuv420p",
        "-an",
        file,
      ],
      cwd,
    );
    parts.push(file);
  }
  if (handleFrames) await joinTransitionPlate(timeline,parts,lengths,cwd);
  else await concat(parts, "plate.mp4", cwd);
}

function formatCaptionLines(value: string) {
  const max = /\p{Script=Han}/u.test(value) ? 16 : 42;
  return value
    .split(/\r?\n/)
    .map((line) => {
      const chars = Array.from(line.trim());
      const lines: string[] = [];
      while (chars.length > max) {
        const nearby = chars.slice(Math.floor(max / 2), max);
        let i = nearby.length - 1;
        while (i >= 0 && !/[\s，。！？、；,.!?;]/u.test(nearby[i])) i--;
        const split = i < 0 ? max : Math.floor(max / 2) + i + 1;
        lines.push(chars.splice(0, split).join("").trim());
      }
      if (chars.length) lines.push(chars.join("").trim());
      return lines.join("\n");
    })
    .join("\n");
}

async function writeSubtitles(timeline: TimelineSpec, cwd: string) {
  const { width, height } = resolveCanvasSize(timeline.aspectRatio);
  const event = subtitleEvent;
  const preset = timeline.captionPreset;
  const size =
    preset === "bold_punchcard" ? 64 : preset === "clean_editorial" ? 40 : 48;
  const border = preset === "promo_price_pop" ? 3 : 1;
  const outline =
    preset === "bold_punchcard" ? 5 : preset === "clean_editorial" ? 1 : 3;
  const primary = preset === "karaoke_highlight" ? "&H0055EFFF" : "&H00FFFFFF";
  await writeFile(
    path.join(cwd, "captions.ass"),
    [
      "[Script Info]",
      "ScriptType: v4.00+",
      "WrapStyle: 0",
      "PlayResX: " + width,
      "PlayResY: " + height,
      "[V4+ Styles]",
      "Format: Name,Fontname,Fontsize,PrimaryColour,SecondaryColour,OutlineColour,BackColour,Bold,Italic,Underline,StrikeOut,ScaleX,ScaleY,Spacing,Angle,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV,Encoding",
      "Style: Caption,"+studioFontFamily()+"," +
        size +
        "," +
        primary +
        ",&H00FFFFFF,&H00101620,&H80000000,-1,0,0,0,100,100,0,0," +
        border +
        "," +
        outline +
        ",1,2,65,65," +
        Math.round(height * 0.09) +
        ",1",
      "Style: Headline,"+studioFontFamily()+",64,&H00A8F4FF,&H00FFFFFF,&H00101620,&H80000000,-1,0,0,0,100,100,0,0,1,3,1,8,65,65," +
        Math.round(height * 0.1) +
        ",1",
      "[Events]",
      "Format: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text",
      ...timeline.shots
        .filter((shot) => shot.headline.trim())
        .map((shot) =>
          event(
            shot.startSec,
            shot.startSec + shot.durationSec,
            "Headline",
            shot.headline,
            timeline.motionGraphics
              ? "{\\fad(120,120)\\fscx85\\fscy85\\t(0,200,\\fscx100\\fscy100)}"
              : "",
          ),
        ),
      ...captionEvents(timeline),
      ...timeline.overlays
        .filter(
          (o) =>
            !timeline.shots.some(
              (s) =>
                s.headline === o.text &&
                Math.abs(s.startSec - o.startSec) < 0.001 &&
                Math.abs(s.durationSec - (o.endSec - o.startSec)) < 0.001,
            ),
        )
        .map((o) => {
          const posX = Math.round((width * (1 + o.normX)) / 2);
          const posY = Math.round((height * (1 - o.normY)) / 2);
          const color = [...o.colorRgb]
            .reverse()
            .map((c) =>
              Math.round(Math.max(0, Math.min(1, c)) * 255)
                .toString(16)
                .padStart(2, "0"),
            )
            .join("");
          return event(
            o.startSec,
            o.endSec,
            "Caption",
            o.text,
            "{\\an5\\pos(" +
              posX +
              "," +
              posY +
              ")\\fs" +
              Math.round(o.fontSize * 5.5) +
              "\\b" +
              Number(o.bold) +
              "\\1c&H" +
              color +
              "&}",
          );
        }),
    ].join("\n"),
    "utf8",
  );
}

async function fitAudioTrack(
  input: string,
  output: string,
  duration: number,
  cwd: string,
  loop = false,
) {
  const args = [
    ...(loop ? ["-stream_loop", "-1"] : []),
    "-i",
    input,
    "-vn",
    "-af",
    "apad",
    "-ar",
    "48000",
    "-c:a",
    "pcm_s16le",
    "-t",
    String(duration),
    output,
  ];
  await ffmpeg(args, cwd);
  return path.join(cwd, output);
}

async function fallbackMusic(timeline: TimelineSpec, cwd: string) {
  if (timeline.bgmMood === "none" || timeline.bgmVolume === 0) return undefined;
  if (timeline.bgmFilePath) return timeline.bgmFilePath;
  const notes = {
    upbeat: [261.63, 329.63, 392],
    tech_pulse: [220, 261.63, 329.63],
    warm_lifestyle: [196, 246.94, 293.66],
    cinematic_focus: [146.83, 174.61, 220],
  }[timeline.bgmMood];
  const inputs = notes.flatMap((frequency) => [
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=" +
      frequency +
      ":sample_rate=48000:duration=" +
      timeline.totalDurationSec,
  ]);
  const tempo = timeline.bgmMood === "upbeat" ? 2 : 1.5;
  await ffmpeg(
    [
      ...inputs,
      "-filter_complex",
      "[0:a][1:a][2:a]amix=inputs=3:normalize=1,tremolo=f=" +
        tempo +
        ":d=0.65,afade=t=in:d=0.3,afade=t=out:st=" +
        Math.max(0, timeline.totalDurationSec - 0.6) +
        ":d=0.6",
      "-c:a",
      "pcm_s16le",
      "original-music.wav",
    ],
    cwd,
  );
  return path.join(cwd, "original-music.wav");
}

export async function renderTimelineMp4(
  input: TimelineSpec,
  cwd: string,
  output: string,
  assets: { foreground?: string; background?: string } = {},
) {
  input = invalidateStaleNarration(input);
  const prepared = input.captions.length
    ? input
    : {
        ...input,
        captions: input.shots.map((shot) => ({
          id: shot.shotId,
          text: shot.narration,
          startSec: shot.startSec,
          endSec: shot.startSec + shot.durationSec,
          words: [],
        })),
      };
  const narrated = await createNarration(prepared, cwd);
  const duration = narrated.totalDurationSec;
  const music = await fallbackMusic(narrated, cwd);
  const sourceAudio = await createSourceAudioStem(narrated, cwd);
  const timeline = {
    ...narrated,
    sourceAudioStemPath: sourceAudio,
    captions: narrated.captions.map((cue) => ({
      ...cue,
      text:
        narrated.captionMode === "rapid" ||
        narrated.captionMode === "karaoke" ||
        narrated.captionPreset === "karaoke_highlight"
          ? cue.text
          : formatCaptionLines(cue.text),
    })),
    voiceStemPath: input.voiceStemPath
      ? await fitAudioTrack(
          input.voiceStemPath,
          "draft-voice.wav",
          duration,
          cwd,
        )
      : narrated.voiceStemPath,
    bgmFilePath:
      music && narrated.bgmVolume > 0
        ? await fitAudioTrack(music, "draft-bgm.wav", duration, cwd, true)
        : undefined,
    sfxStemPath: narrated.sfxStemPath
      ? await fitAudioTrack(
          narrated.sfxStemPath,
          "draft-sfx.wav",
          duration,
          cwd,
        )
      : undefined,
  };
  if (input.plateVideoPath) {
    const { width, height } = resolveCanvasSize(timeline.aspectRatio);
    await ffmpeg(
      [
        "-stream_loop",
        "-1",
        "-i",
        input.plateVideoPath,
        "-vf",
        "scale=" +
          width +
          ":" +
          height +
          ":force_original_aspect_ratio=decrease,pad=" +
          width +
          ":" +
          height +
          ":(ow-iw)/2:(oh-ih)/2,setsar=1",
        "-t",
        String(timeline.totalDurationSec),
        "-r",
        String(timeline.fps),
        "-an",
        ...softwareH264Options(undefined,"ultrafast"),
        "-pix_fmt",
        "yuv420p",
        "plate.mp4",
      ],
      cwd,
    );
  } else {
    await renderPlate(timeline, cwd, assets.foreground, assets.background);
  }
  let plateFile = "plate.mp4";
  if (timeline.brand?.logoPath) {
    plateFile = "branded-plate.mp4";
    await ffmpeg(
      [
        "-i",
        "plate.mp4",
        "-loop",
        "1",
        "-i",
        timeline.brand.logoPath,
        "-filter_complex",
        "[1:v]scale=120:120:force_original_aspect_ratio=decrease,format=rgba,colorchannelmixer=aa=0.85[logo];[0:v][logo]overlay=W-w-36:36[v]",
        "-map",
        "[v]",
        "-t",
        String(duration),
        "-an",
        ...softwareH264Options(undefined,"ultrafast"),
        "-pix_fmt",
        "yuv420p",
        plateFile,
      ],
      cwd,
    );
  }
  const {width,height}=resolveCanvasSize(timeline.aspectRatio);
  const card=timeline.productCard;
  if(card){
    await writeFile(path.join(cwd,"product-name.txt"),card.name,"utf8");await writeFile(path.join(cwd,"product-price.txt"),card.price,"utf8");
    const cardWidth=Math.round(width*.72),cardHeight=Math.round(height*.13),thumb=Math.max(2,Math.floor(cardHeight*.78/2)*2),left=Math.round(width*.04),bottom=Math.round(height*.14),textX=left+thumb+28;
    const cardPlate="product-card-plate.mp4";
    if(card.imagePath||assets.foreground){
    await ffmpeg(["-i",plateFile,"-loop","1","-i",card.imagePath??assets.foreground!,"-filter_complex",`[0:v]drawbox=x=${left}:y=ih-${bottom+cardHeight}:w=${cardWidth}:h=${cardHeight}:color=black@0.78:t=fill[base];[1:v]scale=${thumb}:${thumb}:force_original_aspect_ratio=decrease,pad=${thumb}:${thumb}:(ow-iw)/2:(oh-ih)/2:color=white@0[thumb];[base][thumb]overlay=${left+10}:H-${bottom+cardHeight}+10,drawtext=fontfile='${(studioFontFile()).replace(/\\/g,'/').replace(/:/g,'\\:')}':textfile=product-name.txt:expansion=none:fontcolor=white:fontsize=${Math.round(width*.025)}:x=${textX}:y=h-${bottom+cardHeight}+14,drawtext=fontfile='${(studioFontFile()).replace(/\\/g,'/').replace(/:/g,'\\:')}':textfile=product-price.txt:expansion=none:fontcolor=yellow:fontsize=${Math.round(width*.032)}:x=${textX}:y=h-${bottom+cardHeight}+${Math.round(cardHeight*.48)}[v]`,"-map","[v]","-t",String(duration),"-an",...softwareH264Options(undefined,"ultrafast"),"-pix_fmt","yuv420p",cardPlate],cwd);
    }else{
      const font=(studioFontFile()).replace(/\\/g,'/').replace(/:/g,'\\:');
      const filter=`drawbox=x=${left}:y=ih-${bottom+cardHeight}:w=${cardWidth}:h=${cardHeight}:color=black@0.78:t=fill,drawtext=fontfile='${font}':textfile=product-name.txt:expansion=none:fontcolor=white:fontsize=${Math.round(width*.025)}:x=${left+18}:y=h-${bottom+cardHeight}+14,drawtext=fontfile='${font}':textfile=product-price.txt:expansion=none:fontcolor=yellow:fontsize=${Math.round(width*.032)}:x=${left+18}:y=h-${bottom+cardHeight}+${Math.round(cardHeight*.48)}`;
      await ffmpeg(['-i',plateFile,'-vf',filter,'-t',String(duration),'-an',...softwareH264Options(undefined,'ultrafast'),'-pix_fmt','yuv420p',cardPlate],cwd);
    }
    plateFile=cardPlate;
  }
  await writeSubtitles(timeline, cwd);
  const args = ["-i", plateFile, "-i", timeline.voiceStemPath!];
  if(process.platform==='darwin')await copyFile(studioFontFile(),path.join(cwd,'subtitle-font.otf'));
  const filters = ["[0:v]subtitles=captions.ass"+(process.platform==='darwin'?":fontsdir=.":"")+"[finalv]"];
  const tracks = [];
  if (timeline.bgmFilePath && timeline.bgmVolume > 0) {
    args.push("-i", timeline.bgmFilePath);
    if (timeline.ducking !== false) {
      filters.push(
        "[1:a]aresample=48000,asplit[voice][trigger]",
        "[2:a]volume=" + timeline.bgmVolume + "[music]",
        "[music][trigger]sidechaincompress=threshold=0.02:ratio=8:attack=15:release=250[ducked]",
      );
      tracks.push("[voice]", "[ducked]");
    } else {
      filters.push("[2:a]volume=" + timeline.bgmVolume + "[music]");
      tracks.push("[1:a]", "[music]");
    }
  } else {
    tracks.push("[1:a]");
  }
  if (timeline.sfxStemPath) {
    tracks.push(
      timeline.bgmFilePath && timeline.bgmVolume > 0 ? "[3:a]" : "[2:a]",
    );
    args.push("-i", timeline.sfxStemPath);
  }
  if (timeline.sourceAudioStemPath) {
    const index=args.length/2;
    args.push("-i",timeline.sourceAudioStemPath);
    filters.push("["+index+":a]volume="+timeline.sourceAudioVolume+"[sourceAudio]");
    tracks.push("[sourceAudio]");
  }
  const mix =
    tracks.length > 1
      ? "amix=inputs=" + tracks.length + ":duration=first:normalize=0,"
      : "";
  filters.push(
    tracks.join("") +
      mix +
      "apad,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000,atrim=duration=" +
      timeline.totalDurationSec +
      "[finala]",
  );
  const encoder = detectPreferredH264Encoder(process.env.FFMPEG_BIN);
  const encode = (codec: string) =>
    ffmpeg(
      [
        ...args,
        "-filter_complex_threads",
        "1",
        "-filter_complex",
        filters.join(";"),
        "-map",
        "[finalv]",
        "-map",
        "[finala]",
        "-t",
        String(timeline.totalDurationSec),
        "-c:v",
        codec,
        "-b:v",
        timeline.quality === "fast" ? "2M" : timeline.quality === "standard" ? "5M" : "8M",
        "-profile:v",
        "high",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "256k",
        "-movflags",
        "+faststart",
        output,
      ],
      cwd,
    );
  let encoderUsed: string = encoder;
  try {
    await encode(encoder);
  } catch (error) {
    if (
      encoder === softwareH264Encoder() ||
      !/encoder|nvenc|qsv|amf|h264_mf|videotoolbox|device/i.test(String(error))
    )
      throw error;
    encoderUsed = softwareH264Encoder();
    await encode(encoderUsed);
  }
  return {
    timeline: { ...timeline, voiceBinding: timeline.voiceBinding ? {file: timeline.voiceStemPath!, input: narrationInput(timeline)} : undefined, plateVideoPath: path.join(cwd, plateFile) },
    encoderUsed,
  };
}
