import {softwareH264Options} from "../../core-renderer/src/h264-software.js";
import {removeIncompleteFile} from "./incomplete-file.js";
import {registerStudioOutput} from "./output-registry.js";
import {studioVideo} from "./delivery-assets.js";
import {withLocalRenderSlot} from "./local-render-gate.js";
import path from "node:path";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {mkdtemp,writeFile,unlink,rename} from "node:fs/promises";
import {z} from "zod";
const run=promisify(execFile);
const framingObject=z.object({mode:z.enum(["blur","fit","crop"]).default("blur"),positionX:z.number().min(0).max(1).default(.5),positionY:z.number().min(0).max(1).default(.5)});
const request=z.object({source:z.string(),ratio:z.enum(["9:16","3:4","1:1","16:9"]),framing:z.union([framingObject,z.enum(["blur","fit","crop","center","start","end"])]).default("blur"),previewTime:z.number().nonnegative().default(0)});
const sizes={"9:16":[1080,1920],"3:4":[1080,1440],"1:1":[1080,1080],"16:9":[1920,1080]};
async function composition(raw:unknown,signal?:AbortSignal){
 const parsed=request.parse(raw),input=await studioVideo(parsed.source),[width,height]=sizes[parsed.ratio];
 const framing=typeof parsed.framing==="string"?framingObject.parse({mode:["center","start","end"].includes(parsed.framing)?"crop":parsed.framing,positionX:parsed.framing==="start"?0:parsed.framing==="end"?1:.5,positionY:parsed.framing==="start"?0:parsed.framing==="end"?1:.5}):parsed.framing;
 const probe=JSON.parse((await run(process.env.FFPROBE_BIN??"ffprobe",["-v","error","-show_entries","format=duration:stream=codec_type,width,height","-of","json",input],{windowsHide:true,signal})).stdout),duration=Number(probe.format.duration);
 if(!Number.isFinite(duration)||duration<=0||!probe.streams.some((stream:any)=>stream.codec_type==="video"))throw new Error("成片没有可导出的画面或有效时长");
 const fit=`scale=${width}:${height}:force_original_aspect_ratio=decrease:force_divisible_by=2`;
 const crop=`scale=${width}:${height}:force_original_aspect_ratio=increase:force_divisible_by=2,crop=${width}:${height}:(iw-ow)*${framing.positionX}:(ih-oh)*${framing.positionY}`;
 const filter=framing.mode==="fit"?`${fit},pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2`:framing.mode==="crop"?crop:`split=2[front][back];[back]scale=${width}:${height}:force_original_aspect_ratio=increase:force_divisible_by=2,crop=${width}:${height},boxblur=24:2[blur];[front]${fit}[small];[blur][small]overlay=(W-w)/2:(H-h)/2`;
 return {input,ratio:parsed.ratio,framing,width,height,filter,duration,previewTime:Math.min(parsed.previewTime,Math.max(0,duration-.04))};
}
export async function previewPlatformCopy(raw:unknown,signal?:AbortSignal){
 return withLocalRenderSlot(async()=>{
  const source=await composition(raw,signal),frame=await run(process.env.FFMPEG_BIN??"ffmpeg",["-v","error","-nostdin","-ss",String(source.previewTime),"-i",source.input,"-frames:v","1","-vf",source.filter+",setsar=1,scale=360:-2","-f","image2pipe","-c:v","mjpeg","pipe:1"],{encoding:"buffer",windowsHide:true,maxBuffer:2097152,signal});
  const image="data:image/jpeg;base64,"+frame.stdout.toString("base64");return {image,preview:image,previewTime:source.previewTime,duration:source.duration,size:{width:source.width,height:source.height},framing:source.framing};
 },signal);
}
export async function exportPlatformCopy(raw:unknown,signal?:AbortSignal){
 return withLocalRenderSlot(async()=>{
  const source=await composition(raw,signal),output=await mkdtemp(path.join(path.dirname(source.input),"platform-")),temporary=path.join(output,"video.partial.mp4"),file=path.join(output,"video.mp4");
  try{
   await run(process.env.FFMPEG_BIN??"ffmpeg",["-v","error","-nostdin","-i",source.input,"-map","0:v:0","-map","0:a?","-map_metadata","0","-vf",source.filter+",setsar=1",...softwareH264Options(20,"veryfast"),"-maxrate","8M","-bufsize","16M","-pix_fmt","yuv420p","-c:a","aac","-b:a","160k","-movflags","+faststart",temporary],{windowsHide:true,signal});
   const metadata=JSON.parse((await run(process.env.FFPROBE_BIN??"ffprobe",["-v","error","-show_entries","format=duration,bit_rate:stream=codec_type,width,height","-of","json",temporary],{windowsHide:true,signal})).stdout);
   const video=metadata.streams.find((stream:any)=>stream.codec_type==="video");if(video?.width!==source.width||video?.height!==source.height||Math.abs(Number(metadata.format.duration)-source.duration)>.2)throw new Error("导出尺寸或时长校验未通过");
   signal?.throwIfAborted();await rename(temporary,file);
   const report={...metadata,withinCap:Number(metadata.format.bit_rate)<=8.3e6,bitrate:Number(metadata.format.bit_rate),budgetBps:8e6};await writeFile(path.join(output,"report.json"),JSON.stringify({ratio:source.ratio,framing:source.framing,...report},null,2));registerStudioOutput(file);
   return {file,url:"/api/output/"+encodeURIComponent(file),bitrate:report.bitrate,ratio:source.ratio,framing:source.framing,size:{width:source.width,height:source.height},duration:source.duration,report};
  }catch(error){await removeIncompleteFile(temporary);await removeIncompleteFile(file);throw error;}
 },signal);
}
