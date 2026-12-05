import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {execFileSync} from "node:child_process";
import {TimelineSpecSchema} from "@platform/contracts";
import {renderTimelineMp4} from "../packages/core-renderer/src/timeline-mp4.js";
import {exportLocalVideo} from "../packages/agent-interface/src/render-local.js";
const root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"transitions-"));
function ff(args:string[]){return execFileSync("ffmpeg",["-nostdin","-v","error","-y",...args],{windowsHide:true});}
const assets=["red","blue","lime"].map(color=>{const file=path.join(directory,color+".png");ff(["-f","lavfi","-i","color=c="+color+":s=400x400:r=1","-frames:v","1",file]);return file;});
const base=TimelineSpecSchema.parse({projectId:"transition-frames",title:"转场帧数验收",scenario:"topic",aspectRatio:"1:1",fps:30,totalDurationSec:3,bgmMood:"none",bgmVolume:0,voiceStemPath:path.join(root,"fixture-voice.wav"),shots:assets.map((file,i)=>({shotId:"s"+i,role:"scene",narration:"给定旁白",headline:"",startSec:i,durationSec:1,motionPreset:"static_locked",visualAssetPath:file,preserveOriginalPixels:false}))});
function sample(file:string,frame:number){return [...ff(["-i",file,"-vf","select=eq(n\\,"+frame+"),crop=2:2:(iw-2)/2:(ih-2)/2,scale=1:1","-frames:v","1","-f","rawvideo","-pix_fmt","rgb24","pipe:1"])];}
const reports:any[]=[];
for(const mode of ["cut","fade","smoothleft","auto"] as const){
 const work=path.join(directory,mode);await fs.mkdir(work);
 const result=await renderTimelineMp4({...base,transitionMode:mode},work,path.join(work,"final.mp4"),{});
 const stream=JSON.parse(execFileSync("ffprobe",["-v","error","-count_frames","-select_streams","v:0","-show_entries","stream=nb_read_frames","-of","json",path.join(work,"final.mp4")],{encoding:"utf8"})).streams[0];
 assert.equal(stream.nb_read_frames,"90",mode+" must preserve all 90 frames");
 assert.equal(result.timeline.totalDurationSec,3);
 const pixels=[29,30,33,36,59,60,63,66].map(frame=>({frame,rgb:sample(path.join(work,"plate.mp4"),frame)}));
 assert(pixels[0].rgb[0]>230&&pixels[0].rgb[2]<20);
 if(mode==="cut")assert(pixels[1].rgb[2]>230&&pixels[1].rgb[0]<20);
 if(mode==="fade"){assert(pixels[2].rgb[0]>70&&pixels[2].rgb[2]>70,"boundary must contain both scenes");assert(pixels[3].rgb[2]>230&&pixels[3].rgb[0]<20);}
 reports.push({mode,frames:90,pixels,file:path.join(work,"final.mp4")});
}
const delivered=await exportLocalVideo({timeline:{...base,transitionMode:"auto"},outputRootDir:directory});
assert((await fs.stat(delivered.zipArchivePath!)).size>0);
const short=path.join(directory,"one-frame");await fs.mkdir(short);
const shortVoice=path.join(short,"voice.wav");ff(["-f","lavfi","-i","anullsrc=r=48000:cl=mono","-t",String(1/30),shortVoice]);
await renderTimelineMp4({...base,totalDurationSec:1/30,voiceStemPath:shortVoice,shots:[{...base.shots[0],durationSec:1/30,narration:" "}],transitionMode:"auto"},short,path.join(short,"final.mp4"),{}).catch(error=>{throw error;});
const shortProbe=JSON.parse(execFileSync("ffprobe",["-v","error","-count_frames","-select_streams","v:0","-show_entries","stream=nb_read_frames","-of","json",path.join(short,"final.mp4")],{encoding:"utf8"}));assert.equal(shortProbe.streams[0].nb_read_frames,"1");
await fs.writeFile(path.join(root,"智能转场验收.json"),JSON.stringify({passed:true,reports,delivery:delivered,scope:"actual frame counts, boundary pixels, MP4 and editable draft"},null,2));
console.log("PASS exact 90 frames and actual transition pixels in four modes, editable draft",directory);

