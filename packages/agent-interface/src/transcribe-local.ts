import { studioStateRoot } from "./studio-paths.js";
import path from "node:path";
import { realpath, mkdir, readFile, stat, rename, unlink } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { z } from "zod";
import {createHash,randomUUID} from "node:crypto";
import {createReadStream,existsSync} from "node:fs";
import { subtitleSrt } from "./delivery-assets.js";

const run = promisify(execFile);
const script = String.raw`
import json,sys,wave,os,math,uuid
import numpy as np
import sherpa_onnx
voice,model,tokens,folder=sys.argv[1:5]
chunk_seconds=30
context=1
recognizer=None
words=[]
resumed=0
decoded=0
def atomic(name,value):
 target=os.path.join(folder,name);temporary=target+'.'+uuid.uuid4().hex+'.tmp'
 with open(temporary,'w',encoding='utf-8') as f:json.dump(value,f,ensure_ascii=False)
 os.replace(temporary,target)
with wave.open(voice,'rb') as audio:
 if audio.getframerate()!=16000 or audio.getnchannels()!=1 or audio.getsampwidth()!=2:raise ValueError('Expected 16k mono PCM')
 duration=audio.getnframes()/16000
 count=math.ceil(duration/chunk_seconds)
 for index in range(count):
  start=index*chunk_seconds;end=min(duration,start+chunk_seconds)
  cache=os.path.join(folder,'chunk-%04d.json'%index)
  part=None
  try:
   with open(cache,encoding='utf-8') as f:part=json.load(f)
   if part['index']!=index or part['start']!=start or part['end']!=end or not isinstance(part['words'],list):part=None
  except (OSError,ValueError,KeyError,TypeError):pass
  if part is not None:resumed+=1
  else:
   if recognizer is None:recognizer=sherpa_onnx.OfflineRecognizer.from_fire_red_asr_ctc(model=model,tokens=tokens,num_threads=4)
   left=max(0,start-context);right=min(duration,end+context)
   audio.setpos(round(left*16000))
   samples=np.frombuffer(audio.readframes(round((right-left)*16000)),dtype=np.int16).astype(np.float32)/32768
   stream=recognizer.create_stream();stream.accept_waveform(16000,samples);recognizer.decode_stream(stream)
   result=stream.result;ts=list(result.timestamps);text_tokens=list(result.tokens);recognized=[]
   for i,token in enumerate(text_tokens):
    begin=left+(float(ts[i]) if i<len(ts) else 0)
    finish=left+(float(ts[i+1]) if i+1<len(ts) else min(right-left,begin-left+0.3))
    text=token.replace('▁',' ').strip()
    if text and finish>begin and start<=(begin+finish)/2<end:recognized.append({'word':text,'startSec':max(0,begin),'endSec':min(duration,finish)})
   part={'index':index,'start':start,'end':end,'words':recognized}
   atomic('chunk-%04d.json'%index,part);decoded+=1
   del samples,stream
  words.extend(part['words'])
  atomic('progress.json',{'completedChunks':index+1,'totalChunks':count,'chunkSeconds':chunk_seconds,'maxWindowFrames':(chunk_seconds+2*context)*16000})
words.sort(key=lambda w:w['startSec'])
for i in range(len(words)-1):words[i]['endSec']=min(words[i]['endSec'],words[i+1]['startSec'])
words=[w for w in words if w['endSec']>w['startSec']]
print(json.dumps({'text':''.join(w['word'] for w in words),'words':words,'duration':duration,'chunks':{'count':count,'resumed':resumed,'decoded':decoded,'seconds':chunk_seconds,'maxWindowFrames':(chunk_seconds+2*context)*16000}},ensure_ascii=False))
`;

export async function transcribeLocalMedia(raw: unknown, signal?:AbortSignal) {
  const { file } = z.object({ file: z.string().min(1) }).parse(raw);
  if (!path.isAbsolute(file) || /^[/\\]{2}/.test(file))
    throw new Error("请选择本机音视频文件");
  const source = await realpath(file);
  const model =
    process.env.STUDIO_ASR_MODEL ?? "C:/voice/models/firered/model.int8.onnx";
  const tokens =
    process.env.STUDIO_ASR_TOKENS ??
    path.join(path.dirname(model), "tokens.txt");
  try {
    await realpath(model);
    await realpath(tokens);
  } catch {
    throw new Error(
      "本机缺少语音识别模型，请配置 STUDIO_ASR_MODEL 和 STUDIO_ASR_TOKENS",
    );
  }
  const root = path.resolve(studioStateRoot(), "transcripts");
  await mkdir(root, { recursive: true });
  signal?.throwIfAborted();
  const sourceHash=createHash('sha256');
  for await(const chunk of createReadStream(source)){signal?.throwIfAborted();sourceHash.update(chunk);}
  const modelStat=await stat(model),tokenStat=await stat(tokens);
  const fingerprint=createHash('sha256').update(JSON.stringify({version:3,source:sourceHash.digest('hex'),model,size:modelStat.size,mtime:modelStat.mtimeMs,tokens,tokenSize:tokenStat.size,tokenMtime:tokenStat.mtimeMs})).digest('hex');
  const output = path.join(root,'media-'+fingerprint);
  await mkdir(output,{recursive:true});
  const voiceFile = path.join(output, "voice.wav");
  const probe = await run(
    process.env.FFPROBE_BIN ?? "ffprobe",
    ["-v", "error", "-show_entries", "format=duration", "-of", "json", source],
    { windowsHide: true, signal },
  );
  const duration = Number(JSON.parse(probe.stdout).format.duration);
  if (!Number.isFinite(duration) || duration <= 0 || duration > 7200)
    throw new Error("转写支持两小时以内的音视频");
  if(!existsSync(voiceFile)){
    const temporaryVoice=path.join(output,'voice-'+randomUUID()+'.wav');
    try{
  await run(
    process.env.FFMPEG_BIN ?? "ffmpeg",
    [
      "-v",
      "error",
      "-nostdin",
      "-i",
      source,
      "-vn",
      "-ac",
      "1",
      "-ar",
      "16000",
      "-c:a",
      "pcm_s16le",
      "-af",
      "aresample=async=1:first_pts=0,apad",
      "-t",
      String(duration),
      temporaryVoice,
    ],
    { windowsHide: true, timeout: 600000,
      signal },
  );
      await rename(temporaryVoice,voiceFile);
    }finally{await unlink(temporaryVoice).catch(()=>{});}
  }
  let result;
  try {
    const response = await run(
      process.env.STUDIO_ASR_PYTHON ?? "python",
      ["-X","utf8","-c", script, voiceFile, model, tokens, output],
      {
        windowsHide: true,
        timeout: 3600000,
        signal,
        maxBuffer: 32 * 1024 * 1024,
        env: { ...process.env, PYTHONUTF8: "1" },
      },
    );
    result = JSON.parse(response.stdout) as {
      text: string;
      duration: number;
      words: { word: string; startSec: number; endSec: number }[];
      chunks:{count:number;resumed:number;decoded:number;seconds:number;maxWindowFrames:number};
    };
  } catch {
    signal?.throwIfAborted();
    throw new Error("本机语音转写失败，请检查 Python、sherpa-onnx 和识别模型");
  }
  const silence = await run(process.env.FFMPEG_BIN ?? "ffmpeg",["-v","info","-nostdin","-i",voiceFile,"-af","silencedetect=noise=-35dB:d=0.25","-f","null","-"],{windowsHide:true,signal,timeout:600000,maxBuffer:16*1024*1024});
  const silenceRanges:{start:number;end:number}[]=[];
  let silenceStart:number|undefined;
  for(const line of silence.stderr.split(/\r?\n/)){
    const start=/silence_start: ([0-9.]+)/.exec(line),end=/silence_end: ([0-9.]+)/.exec(line);
    if(start)silenceStart=Number(start[1]);
    if(end&&silenceStart!==undefined){silenceRanges.push({start:silenceStart,end:Math.min(duration,Number(end[1]))});silenceStart=undefined;}
  }
  if(silenceStart!==undefined)silenceRanges.push({start:silenceStart,end:duration});
  const captions: {
    id: string;
    text: string;
    startSec: number;
    endSec: number;
    words: typeof result.words;
  }[] = [];
  let group: typeof result.words = [];
  function flush() {
    if (!group.length) return;
    captions.push({
      id: "asr-" + captions.length,
      text: group.map((word) => word.word).join(""),
      startSec: group[0].startSec,
      endSec: group[group.length - 1].endSec,
      words: group,
    });
    group = [];
  }
  for (const word of result.words) {
    if (
      group.length &&
      (word.startSec - group[group.length - 1].endSec > 0.5 ||
        group.map((item) => item.word).join("").length >= 16)
    )
      flush();
    group.push(word);
  }
  flush();
  const { writeFile } = await import("node:fs/promises");
  await writeFile(
    path.join(output, "transcript.json"),
    JSON.stringify({ ...result, captions, voiceFile }, null, 2),
  );
  const subtitleFile = path.join(output, "subtitles.srt");
  await writeFile(subtitleFile, subtitleSrt(captions), "utf8");
  return { ...result, captions, voiceFile, subtitleFile, silenceRanges, model:"sherpa-onnx/firered-ctc", device:"cpu", language:"zh" };
}
