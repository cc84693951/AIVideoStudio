import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { access } from "node:fs/promises";
import path from "node:path";
import fs from "node:fs";
const run = promisify(execFile);

export async function runtimeStatus() {
  const localPython = path.resolve(
    ".local-tts",
    process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
  );
  const ttsPython =
    process.env.STUDIO_TTS_PYTHON ??
    (fs.existsSync(localPython) ? localPython : "python");
  const checks = [
    {
      id: "ffmpeg",
      name: "视频合成 FFmpeg",
      command: process.env.FFMPEG_BIN ?? "ffmpeg",
      args: ["-version"],
    },
    {
      id: "ffprobe",
      name: "媒体检测 FFprobe",
      command: process.env.FFPROBE_BIN ?? "ffprobe",
      args: ["-version"],
    },
    {
      id: "tts",
      name: "免费 Edge-TTS",
      command: ttsPython,
      args: ["-X","utf8","-c", "import edge_tts;print(edge_tts.__version__)"],
    },
    {
      id: "asr",
      name: "本机语音识别",
      command: process.env.STUDIO_ASR_PYTHON ?? "python",
      args: ["-X","utf8","-c", "import sherpa_onnx;print(sherpa_onnx.__version__)"],
    },
  ];
  const tools = await Promise.all(
    checks.map(async (check) => {
      try {
        const result = await run(check.command, check.args, {
          windowsHide: true,
          timeout: 60000,
        });
        return {
          id: check.id,
          name: check.name,
          ready: true,
          detail: (result.stdout || result.stderr)
            .split(/\r?\n/)[0]
            .slice(0, 200),
        };
      } catch (error) {
        const failure=error as {code?:string;killed?:boolean;stderr?:string};
        return {
          id: check.id,
          name: check.name,
          ready: false,
          detail: failure.killed?"组件检测超时":("组件检测失败 "+(failure.code??"")+" "+(failure.stderr??"").split(/\r?\n/).filter(Boolean).slice(-1)[0]).slice(0,200),
        };
      }
    }),
  );
  const model =
    process.env.STUDIO_ASR_MODEL ?? "C:/voice/models/firered/model.int8.onnx";
  const tokens =
    process.env.STUDIO_ASR_TOKENS ??
    path.join(path.dirname(model), "tokens.txt");
  let modelReady = false;
  try {
    await access(model);
    await access(tokens);
    modelReady = true;
  } catch {
    /* Report missing local resources. */
  }
  tools.push({
    id: "asr-model",
    name: "语音识别模型",
    ready: modelReady,
    detail: modelReady ? model : "尚未配置本机识别模型",
  });
  return { node: process.version, platform: process.platform, tools };
}
