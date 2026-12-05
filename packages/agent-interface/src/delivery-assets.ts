import {studioFontFile,studioFontFamily} from "../../core-renderer/src/fonts.js";
import {softwareH264Options} from "../../core-renderer/src/h264-software.js";
import {withLocalRenderSlot} from "./local-render-gate.js";
import {registerStudioAsset,registerStudioOutput, registeredStudioOutput } from "./output-registry.js";
import { studioExportRoot } from "./studio-paths.js";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  copyFile,
  mkdtemp,
  readFile,
  realpath,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

const run = promisify(execFile);
export async function studioVideo(source: string) {
  const file = await realpath(source);
  if (registeredStudioOutput(file)) return file;
  const root = await realpath(path.resolve(studioExportRoot()));
  const relative = path.relative(root, file).split(path.sep);
  if (
    relative.length !== 2 ||
    !/^(commerce|topic)-[\w-]+$/.test(relative[0]) ||
    !/^video-(9x16|3x4|1x1|16x9)\.mp4$/.test(relative[1])
  ) {
    throw new Error("请选择本机工作台导出记录中的成片");
  }
  return file;
}

const assetRequest=z.object({source:z.string(),kind:z.enum(["cover","contact-sheet","gif"]),title:z.string().max(120).default(""),time:z.number().nonnegative().default(0),position:z.enum(["center","lower","upper"]).default("center"),frames:z.number().int().min(4).max(12).default(8),thumbWidth:z.number().int().min(120).max(320).default(180),mode:z.enum(["smart","even"]).default("smart"),proxy:z.boolean().default(false),startSec:z.number().nonnegative().default(0),durationSec:z.number().min(1).max(10).default(4),width:z.number().int().min(96).max(1280).default(360)});
export async function createDeliveryAsset(raw:unknown,signal?:AbortSignal){return withLocalRenderSlot(()=>deliveryAsset(raw,signal),signal);}
async function deliveryAsset(raw:unknown,signal?:AbortSignal){
 const request=assetRequest.parse(raw),source=await studioVideo(request.source);
 const metadata=JSON.parse((await run(process.env.FFPROBE_BIN??"ffprobe",["-v","error","-show_entries","format=duration:stream=codec_type,width,height","-of","json",source],{windowsHide:true,signal})).stdout),duration=Number(metadata.format.duration),stream=metadata.streams.find((item:any)=>item.codec_type==="video");
 if(!stream||!Number.isFinite(duration)||duration<=0)throw new Error("视频时长或画面无效");
 const output=await mkdtemp(path.join(path.dirname(source),"assets-"));
 const options={cwd:output,windowsHide:true,timeout:180000,maxBuffer:4*1024*1024,signal};
 const ffmpeg=(args:string[])=>run(process.env.FFMPEG_BIN??"ffmpeg",["-nostdin","-hide_banner","-y",...args],options);
 const font=studioFontFile();
 const time=Math.min(request.time,Math.max(0,duration-.04));let file:string,proxyFile:string|undefined,frameTimes:number[]=[],actualDuration:number|undefined;
 if(request.kind==="cover"){
  file="cover.jpg";const filters=["scale=720:-2"];
  if(request.title.trim()){
   await copyFile(font,path.join(output,"font.ttc"));const lines=request.title.match(/.{1,22}/gu)??[request.title];await writeFile(path.join(output,"title.txt"),lines.join("\n"),"utf8");
   const height=Math.round(720*stream.height/stream.width),boxHeight=Math.max(52,Math.round(height*.26)),boxY=Math.round(height*({upper:.06,center:.37,lower:.7}[request.position])),fontSize=Math.max(8,Math.min(36,Math.floor((boxHeight-12)/(lines.length+1))));
   filters.push(`drawbox=x=0:y=${boxY}:w=iw:h=${boxHeight}:color=black@0.6:t=fill`,`drawtext=fontfile=font.ttc:textfile=title.txt:expansion=none:fontcolor=white:fontsize=${fontSize}:line_spacing=4:x=(w-text_w)/2:y=${boxY+8}`);
  }
  await ffmpeg(["-v","error","-ss",String(time),"-i",source,"-frames:v","1","-vf",filters.join(","),file]);
 }else if(request.kind==="contact-sheet"){
  file="contact-sheet.jpg";await copyFile(font,path.join(output,"font.ttc"));
  if(request.mode==="smart"){
   const scene=await ffmpeg(["-v","info","-i",source,"-an","-vf","scale=160:-2,select='gt(scene,0.22)',showinfo","-f","null","-"]);
   const starts=[0,...new Set(Array.from(scene.stderr.matchAll(/pts_time:([0-9.]+)/g),match=>Number(match[1])).filter(value=>value>0&&value<duration))].sort((a,b)=>a-b);
   const centers=starts.map((start,index)=>(start+(starts[index+1]??duration))/2);
   frameTimes=centers.length>request.frames?Array.from({length:request.frames},(_v,index)=>centers[Math.floor(index*centers.length/request.frames)]):centers;
  }
  const even=Array.from({length:request.frames},(_v,index)=>(index+.5)*duration/request.frames);
  if(request.mode==="even")frameTimes=even;
  else for(const value of even){if(frameTimes.length>=request.frames)break;if(!frameTimes.some(time=>Math.abs(time-value)<.001))frameTimes.push(value);}
  while(frameTimes.length<request.frames)frameTimes.push(duration/2);
  frameTimes=frameTimes.slice(0,request.frames).map(value=>Math.max(0,Math.min(value,duration-.04))).sort((a,b)=>a-b);
  const width=request.thumbWidth,height=Math.max(2,Math.round(width*stream.height/stream.width/2)*2),cellHeight=height+26;
  for(const [index,sample] of frameTimes.entries()){
   const label=(index+1).toString().padStart(2,"0")+"  "+Math.floor(sample/60).toString().padStart(2,"0")+":"+(sample%60).toFixed(2).padStart(5,"0");await writeFile(path.join(output,"label-"+index+".txt"),label,"utf8");
   await ffmpeg(["-v","error","-ss",String(sample),"-i",source,"-frames:v","1","-vf",`scale=${width}:${height},pad=${width}:${cellHeight}:0:0:color=0x15191f,drawtext=fontfile=font.ttc:textfile=label-${index}.txt:expansion=none:fontcolor=white:fontsize=13:x=6:y=h-20`,"thumb-"+index+".jpg"]);
  }
  const columns=4,inputs=frameTimes.flatMap((_value,index)=>["-i","thumb-"+index+".jpg"]),layout=frameTimes.map((_value,index)=>(index%columns)*width+"_"+Math.floor(index/columns)*cellHeight).join("|");
  await ffmpeg(["-v","error",...inputs,"-filter_complex",`xstack=inputs=${frameTimes.length}:layout=${layout}:fill=0x15191f`,"-frames:v","1",file]);
  if(request.proxy){proxyFile=path.join(output,"review-720p.mp4");await ffmpeg(["-v","error","-i",source,"-map","0:v:0","-map","0:a?","-map_metadata","0","-vf","scale=w='if(gte(iw,ih),min(iw,1280),min(iw,720))':h='if(gte(iw,ih),min(ih,720),min(ih,1280))':force_original_aspect_ratio=decrease:force_divisible_by=2,drawbox=x=0:y=ih-36:w=200:h=36:color=black@0.65:t=fill,drawtext=fontfile=font.ttc:text='%{pts\\:hms}':fontcolor=white:fontsize=18:x=8:y=h-27",...softwareH264Options(25,"veryfast"),"-c:a","aac","-b:a","96k","-movflags","+faststart",proxyFile]);registerStudioOutput(proxyFile);}
 }else{
  file="preview.gif";const start=Math.min(request.startSec,Math.max(0,duration-.04));actualDuration=Math.min(request.durationSec,duration-start);
  await ffmpeg(["-v","error","-ss",String(start),"-i",source,"-t",String(actualDuration),"-filter_complex",`[0:v]fps=10,scale=${request.width}:-2,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer`,"-loop","0",file]);
 }
 const result=path.join(output,file),bytes=await readFile(result);registerStudioAsset(result);
 return {file:result,url:"/api/files/"+encodeURIComponent(result),image:"data:image/"+(request.kind==="gif"?"gif":"jpeg")+";base64,"+bytes.toString("base64"),time,position:request.position,frameTimes:request.kind==="contact-sheet"?frameTimes:undefined,mode:request.kind==="contact-sheet"?request.mode:undefined,frames:frameTimes.length||undefined,duration:actualDuration,proxyFile,proxyUrl:proxyFile?"/api/output/"+encodeURIComponent(proxyFile):undefined};
}

export function subtitleSrt(
  captions: { text: string; startSec: number; endSec: number }[],
) {
  const time = (seconds: number) => {
    const milliseconds = Math.max(0, Math.round(seconds * 1000));
    const pad = (n: number, width = 2) => String(n).padStart(width, "0");
    return (
      pad(Math.floor(milliseconds / 3600000)) +
      ":" +
      pad(Math.floor(milliseconds / 60000) % 60) +
      ":" +
      pad(Math.floor(milliseconds / 1000) % 60) +
      "," +
      pad(milliseconds % 1000, 3)
    );
  };
  return captions
    .map(
      (caption, index) =>
        index +
        1 +
        "\n" +
        time(caption.startSec) +
        " --> " +
        time(caption.endSec) +
        "\n" +
        caption.text +
        "\n",
    )
    .join("\n");
}
