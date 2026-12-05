import {softwareH264Options} from "../../core-renderer/src/h264-software.js";
import {removeIncompleteFile} from "./incomplete-file.js";
import {z} from "zod";
import path from "node:path";
import {mkdtemp,rename,unlink,writeFile} from "node:fs/promises";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {studioVideo} from "./delivery-assets.js";
import {withLocalRenderSlot} from "./local-render-gate.js";
import {registerStudioOutput,registerStudioAttachment} from "./output-registry.js";
const run=promisify(execFile),schema=z.object({source:z.string(),apply:z.boolean().default(false),normalizeAudio:z.boolean().default(false),deflicker:z.boolean().default(false),label:z.string().trim().max(80).default("母版")});
const execute=(args:string[],signal?:AbortSignal)=>run(process.env.FFMPEG_BIN??"ffmpeg",["-nostdin","-hide_banner",...args],{windowsHide:true,timeout:600000,maxBuffer:8*1024*1024,signal});
const metadata=async(file:string,signal?:AbortSignal)=>JSON.parse((await run(process.env.FFPROBE_BIN??"ffprobe",["-v","error","-show_streams","-show_format","-of","json",file],{windowsHide:true,signal})).stdout);
async function inspect(file:string,signal?:AbortSignal){
 const probe=await metadata(file,signal),duration=Number(probe.format.duration),hasAudio=probe.streams.some((stream:any)=>stream.codec_type==="audio");
 const [scene,levels,audio]=await Promise.all([
  execute(["-v","info","-i",file,"-an","-vf","scale=160:-2,select='gt(scene,0.12)',showinfo","-f","null","-"],signal),
  execute(["-v","info","-i",file,"-an","-vf","scale=160:-2,signalstats,metadata=mode=print:key=lavfi.signalstats.YAVG","-f","null","-"],signal),
  hasAudio?execute(["-v","info","-i",file,"-vn","-af","loudnorm=I=-14:TP=-1:LRA=11:print_format=json","-f","null","-"],signal):undefined,
 ]);
 const cuts=Array.from(scene.stderr.matchAll(/pts_time:([0-9.]+)/g),match=>Number(match[1])).filter((time,index,all)=>time>0&&(index===0||Math.abs(time-all[index-1])>.001));
 const averages=Array.from(levels.stderr.matchAll(/lavfi.signalstats.YAVG=([0-9.]+)/g),match=>Number(match[1]));
 const differences=averages.slice(1).map((value,index)=>Math.abs(value-averages[index]));
 let loudness:any=null;if(audio){const start=audio.stderr.lastIndexOf("{"),end=audio.stderr.lastIndexOf("}");if(start>=0&&end>start)loudness=JSON.parse(audio.stderr.slice(start,end+1));}
 return {duration,hasAudio,size:{width:probe.streams.find((stream:any)=>stream.codec_type==="video")?.width,height:probe.streams.find((stream:any)=>stream.codec_type==="video")?.height},loudness,
  continuity:{cutTimes:cuts,frameSamples:averages.length,meanAdjacentLumaDelta:differences.length?differences.reduce((a,b)=>a+b,0)/differences.length:0,maxAdjacentLumaDelta:differences.length?Math.max(...differences):0,note:"切点和亮度变化来自实际解码；明显变化也可能是创作选择，需结合画面判断。"}};
}
export async function masterVideo(raw:unknown,signal?:AbortSignal){
 const request=schema.parse(raw),source=await studioVideo(request.source);
 if(request.apply&&!request.normalizeAudio&&!request.deflicker)throw new Error("请明确选择响度归一或去闪烁后应用");
 return withLocalRenderSlot(async()=>{
  const analysis=await inspect(source,signal);if(!request.apply)return {applied:false,analysis};
  if(request.normalizeAudio&&!analysis.hasAudio)throw new Error("源片没有音轨，不能应用响度归一");
  const output=await mkdtemp(path.join(path.dirname(source),"master-")),temporary=path.join(output,"master.partial.mp4"),file=path.join(output,"master.mp4");
  const filters:string[]=[],warnings:string[]=[];
  if(request.normalizeAudio){
   const measured=analysis.loudness,values=[measured?.input_i,measured?.input_tp,measured?.input_lra,measured?.input_thresh,measured?.target_offset].map(Number);
   if(values.every(Number.isFinite))filters.push(`loudnorm=I=-14:TP=-1:LRA=11:measured_I=${values[0]}:measured_TP=${values[1]}:measured_LRA=${values[2]}:measured_thresh=${values[3]}:offset=${values[4]}:linear=true:print_format=json,aresample=48000`);
   else{filters.push("alimiter=limit=0.89125094,aresample=48000");warnings.push("源片静音或响度不可测，保留静音并仅限制峰值，未声称达到目标响度");}
  }
  try{
   await execute(["-v","info","-y","-i",source,"-map","0:v:0","-map","0:a?","-map_metadata","0",...(request.deflicker?["-vf","deflicker=size=5:mode=am",...softwareH264Options(18,"veryfast"),"-pix_fmt","yuv420p"]:["-c:v","copy"]),...(request.normalizeAudio?["-af",filters.join(","),"-c:a","aac","-b:a","256k"]:["-c:a","copy"]),"-movflags","+faststart",temporary],signal);
   const after=await inspect(temporary,signal);if(Math.abs(after.duration-analysis.duration)>.2||after.size.width!==analysis.size.width||after.size.height!==analysis.size.height)throw new Error("母版尺寸或时长检查未通过");
   signal?.throwIfAborted();await rename(temporary,file);registerStudioOutput(file);
   const report={applied:true,label:request.label,operations:{normalizeAudio:request.normalizeAudio,deflicker:request.deflicker},analysis,after,warnings};
   const reportFile=path.join(output,"report.json");await writeFile(reportFile,JSON.stringify(report,null,2));registerStudioAttachment(reportFile,output);
   return {...report,file,mp4Path:file,url:"/api/output/"+encodeURIComponent(file),reportFile,reportUrl:"/api/output/"+encodeURIComponent(reportFile)};
  }catch(error){await removeIncompleteFile(temporary);await removeIncompleteFile(file);throw error;}
 },signal);
}
