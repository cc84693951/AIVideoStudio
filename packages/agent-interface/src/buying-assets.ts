import {studioFontFile,studioFontFamily} from "../../core-renderer/src/fonts.js";
import {softwareH264Options} from "../../core-renderer/src/h264-software.js";
import {removeIncompleteFile} from "./incomplete-file.js";
import {z} from "zod";
import QRCode from "qrcode";
import path from "node:path";
import {mkdir,mkdtemp,readFile,writeFile,copyFile,rename,unlink} from "node:fs/promises";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {studioStateRoot} from "./studio-paths.js";
import {studioVideo} from "./delivery-assets.js";
import {registerStudioAsset,registerStudioOutput} from "./output-registry.js";
import {withLocalRenderSlot} from "./local-render-gate.js";
const run=promisify(execFile);
const input=z.object({projectId:z.string().min(1),lane:z.enum(["commerce","topic"]),url:z.string().url().max(3000),platform:z.string().trim().max(80).optional(),size:z.number().int().min(128).max(2048).default(512)});
export function shopDestination(raw:unknown){const request=input.parse(raw),url=new URL(request.url);if(!["https:","http:"].includes(url.protocol)||url.username||url.password)throw new Error("商品链接必须为HTTP或HTTPS地址");if(request.platform)url.searchParams.set("utm_source",request.platform);else if(!url.searchParams.has("utm_source"))url.searchParams.set("utm_source","studio");if(!url.searchParams.has("utm_medium"))url.searchParams.set("utm_medium","video");if(!url.searchParams.has("utm_campaign"))url.searchParams.set("utm_campaign",request.projectId);return {...request,shopLink:url.href};}
export async function createShopQr(raw:unknown){
 const request=shopDestination(raw),parent=path.join(studioStateRoot(),"buying",request.lane,encodeURIComponent(request.projectId));await mkdir(parent,{recursive:true});const directory=await mkdtemp(path.join(parent,"qr-")),file=path.join(directory,"shop-qr.png");
 await QRCode.toFile(file,request.shopLink,{width:request.size,margin:4,errorCorrectionLevel:"M"});registerStudioAsset(file);
 return {file,url:"/api/files/"+encodeURIComponent(file),shopLink:request.shopLink,size:request.size,platform:request.platform,image:"data:image/png;base64,"+(await readFile(file)).toString("base64")};
}
export async function applyBuyingEnding(raw:any,signal?:AbortSignal){
 const request=shopDestination(raw),source=await studioVideo(z.string().parse(raw.source)),seconds=z.number().min(.5).max(10).parse(raw.seconds??3),ctaText=z.string().max(160).parse(raw.ctaText??"");
 if(request.platform==="douyin"&&raw.force!==true)throw Object.assign(new Error("此工具默认不向抖音成片烧入购买二维码；明确确认后可开启该处理"),{statusCode:409,code:"PLATFORM_QR_CONFIRMATION_REQUIRED"});
 const warning=request.platform==="douyin"?"已按明确确认开启抖音二维码片尾；请自行核对分发场景":request.platform&&["tiktok","reels","shorts"].includes(request.platform)?undefined:"工具提醒：请核对目标平台对视频二维码的要求";
 return withLocalRenderSlot(async()=>{
  const probe=JSON.parse((await run(process.env.FFPROBE_BIN??"ffprobe",["-v","error","-show_streams","-show_format","-of","json",source],{windowsHide:true,signal})).stdout),video=probe.streams.find((item:any)=>item.codec_type==="video"),duration=Number(probe.format.duration);
  if(!video||!Number.isFinite(duration)||duration<=0)throw new Error("成片画面或时长无效");
  const qr=await createShopQr({...request,size:512}),directory=await mkdtemp(path.join(path.dirname(source),"buying-ending-")),file=path.join(directory,"video.mp4"),temporary=path.join(directory,"video.partial.mp4");
  await copyFile(qr.file,path.join(directory,"qr.png"));
  const shortSide=Math.min(video.width,video.height),qrSize=Math.max(48,Math.min(360,Math.floor(shortSide*.38/2)*2)),margin=Math.max(8,Math.round(shortSide*.025)),from=Math.max(0,duration-seconds);
  const filters=[`[1:v]scale=${qrSize}:${qrSize}:flags=neighbor[qr];[0:v][qr]overlay=x=W-w-${margin}:y=H-h-${margin}:enable='gte(t,${from})'[base]`];let final="[base]";
  if(ctaText.trim()){
   await copyFile(studioFontFile(),path.join(directory,"font.ttc"));await writeFile(path.join(directory,"cta.txt"),ctaText,"utf8");
   filters.push(`[base]drawtext=fontfile=font.ttc:textfile=cta.txt:expansion=none:fontcolor=white:box=1:boxcolor=black@0.7:fontsize=${Math.max(10,Math.round(qrSize*.075))}:x=w-${qrSize+margin}:y=h-${qrSize+margin+Math.round(qrSize*.12)}:enable='gte(t,${from})'[final]`);final="[final]";
  }
  try{
   await run(process.env.FFMPEG_BIN??"ffmpeg",["-v","error","-nostdin","-y","-i",source,"-loop","1","-i","qr.png","-filter_complex",filters.join(";"),"-map",final,"-map","0:a?","-map_metadata","0","-t",String(duration),...softwareH264Options(18,"veryfast"),"-pix_fmt","yuv420p","-c:a","copy","-movflags","+faststart",temporary],{cwd:directory,windowsHide:true,timeout:600000,signal});
   const result=JSON.parse((await run(process.env.FFPROBE_BIN??"ffprobe",["-v","error","-show_entries","format=duration:stream=codec_type,width,height","-of","json",temporary],{windowsHide:true,signal})).stdout);
   const outputVideo=result.streams.find((item:any)=>item.codec_type==="video");if(outputVideo?.width!==video.width||outputVideo?.height!==video.height||Math.abs(Number(result.format.duration)-duration)>.15)throw new Error("片尾处理的尺寸或时长检查未通过");
   signal?.throwIfAborted();await rename(temporary,file);registerStudioOutput(file);
   return {file,mp4Path:file,url:"/api/output/"+encodeURIComponent(file),shopLink:qr.shopLink,warning,seconds:Math.min(seconds,duration),fromSec:from,duration,ctaText,platform:request.platform};
  }catch(error){await removeIncompleteFile(temporary);await removeIncompleteFile(file);throw error;}
 },signal);
}
