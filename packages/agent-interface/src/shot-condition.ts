import {createHash,randomUUID} from "node:crypto";
import {createReadStream} from "node:fs";
import {mkdir,stat,access,rename,unlink} from "node:fs/promises";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import path from "node:path";
import {visualModeGuidance,visualPrompt,type ProjectSnapshot,type ScenarioType,type TimelineSpec} from "@platform/contracts";
import {savedTimeline} from "./project-timeline.js";
import {studioStateRoot} from "./studio-paths.js";
import {registeredStudioAsset,registeredStudioOutput,registerStudioAsset} from "./output-registry.js";
const execute=promisify(execFile),tailOperations=new Map<string,Promise<string>>();
export type ShotCondition={id:string;projectId:string;lane:ScenarioType;scriptId:string;shotId:string;previousShotId?:string;mode:"pin"|"continue"|"reference"|"off";keyframe:string;firstFrame:string;lastFrame?:string;referenceImages?:string[];visualModeDigest?:string;previousVideo?:string;previousTail?:string;keyframeHash:string;previousVideoHash?:string;timelineDigest:string;anchorCount:number;audioMode:"post-tts";prompt:string;createdAt:string};
const video=(file:string)=>/[.](mp4|webm|mov|m4v)$/i.test(file);
function local(source:string){if(/^\/api\/(?:files|output)\//.test(source))source=decodeURIComponent(source.replace(/^\/api\/(?:files|output)\//,""));if(!path.isAbsolute(source)||(!registeredStudioAsset(source)&&!registeredStudioOutput(source)))throw new Error("请先导入并登记关键帧与前镜素材");return source;}
async function sha(file:string){const hash=createHash("sha256");for await(const chunk of createReadStream(file))hash.update(chunk);return hash.digest("hex");}
function digest(timeline:TimelineSpec,index:number){return createHash("sha256").update(JSON.stringify({projectId:timeline.projectId,scenario:timeline.scenario,aspect:timeline.aspectRatio,look:timeline.look,voice:timeline.voice,previous:index>0?timeline.shots[index-1]:undefined,current:timeline.shots[index]})).digest("hex");}
async function tailFrame(source:string,lane:ScenarioType,hash:string,at?:number){
 if(at!==undefined)hash+="-at-"+at.toFixed(6).replace(".","-");
 const key=lane+"/"+hash,prior=tailOperations.get(key);if(prior)return prior;
 const operation=(async()=>{const directory=path.join(studioStateRoot(),"shot-tail-cache",lane,hash),file=path.join(directory,"last-frame.png");try{await access(file);registerStudioAsset(file);return file;}catch{}
 await mkdir(directory,{recursive:true});const temporary=path.join(directory,randomUUID()+".png");
 try{await execute(process.env.FFMPEG_BIN??"ffmpeg",["-v","error","-nostdin","-y",...(at===undefined?["-sseof","-1"]:["-ss",at.toFixed(6)]),"-i",source,"-an",...(at===undefined?["-fps_mode","passthrough"]:["-frames:v","1"]),"-update","1",temporary],{windowsHide:true,timeout:120000});if((await stat(temporary)).size<16)throw new Error("未能提取上一镜真实尾帧");await rename(temporary,file);registerStudioAsset(file);return file;}finally{await unlink(temporary).catch(()=>{});}
 })();tailOperations.set(key,operation);try{return await operation;}finally{tailOperations.delete(key);}
}
export async function buildShotCondition(snapshot:ProjectSnapshot,lane:ScenarioType,scriptId:string,raw:any,candidates:any[]):Promise<ShotCondition>{
 const timeline=savedTimeline(snapshot,lane),index=timeline.shots.findIndex(item=>item.shotId===String(raw.shotId)),shot=timeline.shots[index];if(!shot)throw new Error("分镜不存在");if(shot.referenceCut?.locked)throw new Error("当前参考镜头已锁定，请先解锁");
 const mode=raw.mode??"pin";if(!["pin","continue","reference","off"].includes(mode))throw new Error("接缝模式无效");
 const active=candidates.find(item=>item.timelineShotId===shot.shotId&&item.scriptId===scriptId&&item.localFile===shot.visualAssetPath);
 const keyframe=local(String(raw.keyframe??active?.generationPlan?.condition?.keyframe??shot.visualAssetPath??""));
 if(!/[.](png|jpe?g|webp)$/i.test(keyframe))throw new Error("请保留或选择该镜头的原始关键帧，再重跑动态");
 const previous=mode!=="off"&&index>0?timeline.shots[index-1]:undefined;
 let previousVideo:string|undefined,previousVideoHash:string|undefined,previousTail:string|undefined;
 if(previous){previousVideo=local(previous.visualAssetPath??"");if(!video(previousVideo))throw new Error("请先完成上一镜动态，再编译真实尾帧接缝");previousVideoHash=await sha(previousVideo);const segment=previous.referenceCut?.segment;previousTail=await tailFrame(previousVideo,lane,previousVideoHash,segment?.path===previousVideo?Math.max(0,segment.offset+previous.durationSec-1/timeline.fps):undefined);}
 const firstFrame=previousTail??keyframe,lastFrame=mode==="pin"&&previousTail?keyframe:undefined;
 const referenceImages=mode==="reference"?[...(previousTail?[previousTail]:[]),keyframe]:undefined;
 return {referenceImages,visualModeDigest:JSON.stringify(snapshot.direction??{}),id:randomUUID(),projectId:timeline.projectId,lane,scriptId,shotId:shot.shotId,previousShotId:previous?.shotId,mode,keyframe,firstFrame,lastFrame,previousVideo,previousTail,keyframeHash:await sha(keyframe),previousVideoHash,timelineDigest:digest(timeline,index),anchorCount:referenceImages?.length??(lastFrame?2:1),audioMode:"post-tts",prompt:visualPrompt([visualModeGuidance(snapshot.direction),shot.description||shot.headline,mode==="pin"&&previousTail?"从首帧精确起镜，以所提供尾帧收镜，平滑过渡，保留首尾两端的构图。":mode==="reference"?"参考图1为前镜真实尾帧，最后一张为本镜目标关键帧；在两种构图之间自然过渡，保持主体、光线与空间方向。":mode==="continue"&&previousTail?"从上一镜真实尾帧继续拍摄，保持主体、光线与空间方向连续。":"从当前关键帧开始动作，保持主体形态与构图。","口播通过后期TTS制作，画面不生成字幕与额外文字。"].filter(Boolean).join("\n"),shot.camera,timeline.look,lane==="commerce"),createdAt:new Date().toISOString()};
}
export async function assertShotCondition(condition:ShotCondition,snapshot:ProjectSnapshot,lane:ScenarioType,scriptId:string,shotId:string){
 const timeline=savedTimeline(snapshot,lane),index=timeline.shots.findIndex(item=>item.shotId===shotId);
 if(condition.projectId!==timeline.projectId||condition.lane!==lane||condition.scriptId!==scriptId||condition.shotId!==shotId||index<0)throw new Error("链式条件属于其他工程、脚本或镜头");
 if(condition.visualModeDigest!==JSON.stringify(snapshot.direction??{})||condition.timelineDigest!==digest(timeline,index)||condition.keyframeHash!==await sha(condition.keyframe)||condition.previousVideo&&condition.previousVideoHash!==await sha(condition.previousVideo))throw Object.assign(new Error("分镜、关键帧或前镜已变化，请重新编译接缝后确认"),{statusCode:409});
 for(const file of [condition.firstFrame,condition.lastFrame,...(condition.referenceImages??[])].filter(Boolean) as string[]){local(file);await access(file);}
}
