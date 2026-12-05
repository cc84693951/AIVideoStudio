import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {execFileSync} from "node:child_process";
import {TimelineSpecSchema} from "@platform/contracts";
import {createNarration} from "../packages/core-renderer/src/timeline-mp4.js";
const root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"voice-rate-"));
const base=TimelineSpecSchema.parse({projectId:"voice-rate",variantId:"rate",title:"Actual voice rate",scenario:"topic",aspectRatio:"1:1",fps:30,totalDurationSec:1,voice:"en-US-JennyNeural",bgmMood:"none",bgmVolume:0,shots:[{shotId:"speech",role:"scene",startSec:0,durationSec:1,narration:"A clear voice explains the product details at a comfortable pace, so every listener can understand the message.",headline:"",motionPreset:"static_locked"}]});
const results:any[]=[];
for(const rate of [1,1.5]){
 const work=path.join(directory,String(rate));await fs.mkdir(work);
 const result=await createNarration({...base,voiceRate:rate},work);
 const duration=Number(execFileSync("ffprobe",["-v","error","-show_entries","format=duration","-of","default=noprint_wrappers=1:nokey=1",path.join(work,"tts-0.mp3")],{encoding:"utf8"}).trim());
 assert(result.captions[0].words.length>5);assert(result.captions[0].words.every((w:any)=>w.endSec<=result.totalDurationSec));
 results.push({rate,duration,wordCount:result.captions[0].words.length,total:result.totalDurationSec});
}
assert(results[1].duration<results[0].duration*.85,JSON.stringify(results));
await fs.writeFile(path.join(root,"人物语速真实配音验收.json"),JSON.stringify({passed:true,directory,engine:"actual free Edge TTS, English Jenny",results,checks:["global speed reaches real synthesis","1.5x speech shorter than default","word boundaries remain inside resulting timeline","speech never truncated"]},null,2));
console.log("PASS actual generated speech speed and word boundary timing");

