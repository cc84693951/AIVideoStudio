import {softwareH264Options} from "./h264-software.js";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { TimelineSpec } from "@platform/contracts";
const execute=promisify(execFile);
async function ffmpeg(args:string[],cwd:string){
 await execute(process.env.FFMPEG_BIN??"ffmpeg",["-nostdin","-v","error","-y",...args],{cwd,windowsHide:true,timeout:600000});
}
const encode=()=>["-an",...softwareH264Options(16,"ultrafast"),"-pix_fmt","yuv420p"];
export function transitionHandleFrames(timeline:TimelineSpec){
 if(!timeline.transitionMode||timeline.transitionMode==="cut"||timeline.shots.length<2)return 0;
 const shortest=Math.min(...timeline.shots.map(s=>Math.round((s.startSec+s.durationSec)*timeline.fps)-Math.round(s.startSec*timeline.fps)));
 return Math.max(0,Math.min(Math.round(timeline.fps*.2),shortest-1));
}
// Each outgoing shot has extra frames. The next shot's first frames occupy the
// same transition interval; neither captions nor speech timing is shortened.
export async function joinTransitionPlate(timeline:TimelineSpec,files:string[],lengths:number[],cwd:string){
 const frames=transitionHandleFrames(timeline),fps=timeline.fps;
 const parts:string[]=[],boundaries:{frame:number;durationFrames:number;transition:string}[]=[];
 let cursor=0;
 for(let i=0;i<files.length;i++){
  const body="body-"+i+".mp4",start=i?frames:0;
  await ffmpeg(["-i",files[i],"-vf","trim=start_frame="+start+":end_frame="+lengths[i]+",setpts=PTS-STARTPTS,setsar=1","-frames:v",String(lengths[i]-start),...encode(),body],cwd);
  parts.push(body);cursor+=lengths[i];
  if(i===files.length-1)continue;
  const next=timeline.shots[i+1],previous=timeline.shots[i];
  const transition=timeline.transitionMode==="auto"
   ? previous.preserveOriginalPixels||next.preserveOriginalPixels||next.role==="cta"?"fade":"smoothleft"
   : timeline.transitionMode??"fade";
  const file="transition-"+i+".mp4";
  const normalize=",setpts=PTS-STARTPTS,fps="+fps+",settb=expr=1/"+fps+",setsar=1,format=yuv420p";
  const filter="[0:v]trim=start_frame="+lengths[i]+":end_frame="+(lengths[i]+frames)+normalize+"[a];"+
   "[1:v]trim=start_frame=0:end_frame="+frames+normalize+"[b];"+
   "[a][b]xfade=transition="+transition+":duration="+(frames/fps)+":offset=0,format=yuv420p[v]";
  await ffmpeg(["-i",files[i],"-i",files[i+1],"-filter_complex_threads","1","-filter_complex",filter,"-map","[v]","-frames:v",String(frames),...encode(),file],cwd);
  parts.push(file);boundaries.push({frame:cursor,durationFrames:frames,transition});
 }
 await writeFile(path.join(cwd,"transition-parts.txt"),parts.map(file=>"file '"+file+"'").join("\n"));
 await ffmpeg(["-f","concat","-safe","1","-i","transition-parts.txt","-c","copy","plate.mp4"],cwd);
 await writeFile(path.join(cwd,"transitions.json"),JSON.stringify({mode:timeline.transitionMode,totalFrames:lengths.reduce((a,b)=>a+b,0),boundaries},null,2));
}

