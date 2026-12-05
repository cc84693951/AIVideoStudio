import {studioFontFile,studioFontFamily} from "../../core-renderer/src/fonts.js";
import {softwareH264Options} from "../../core-renderer/src/h264-software.js";
import {writeFile,copyFile} from "node:fs/promises";
import path from "node:path";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {compileTranscriptPlan,transcriptCaptions,type TranscriptDocument} from "./transcript-plan.js";
import {editLocalMedia} from "./media-edit.js";
import {subtitleSrt} from "./delivery-assets.js";
import {registerStudioAsset,registerStudioOutput} from "./output-registry.js";
const execute=promisify(execFile);
export async function renderTranscriptEdit(input:{file:string;document:TranscriptDocument;plan:unknown;fps?:number},signal?:AbortSignal){
 const compiled=compileTranscriptPlan(input.document,input.plan,input.fps);
 if(compiled.summary.outputDuration<.5)throw new Error("保留内容不足0.5秒");
 const edited=await editLocalMedia({file:input.file,clips:compiled.keepRanges,speed:1,volume:1,muted:false,fps:input.fps},signal);
 const directory=path.dirname(edited.file),subtitleFile=path.join(directory,"subtitles.srt");
 await writeFile(subtitleFile,subtitleSrt(transcriptCaptions(compiled.words)));
 let file=edited.file;
 if(compiled.plan.burnSubtitles&&compiled.words.length){
  await copyFile(studioFontFile(),path.join(directory,"font.ttc"));
  file=path.join(directory,"subtitled.mp4");
  await execute(process.env.FFMPEG_BIN??"ffmpeg",["-v","error","-nostdin","-y","-i",edited.file,"-vf","subtitles=subtitles.srt:fontsdir=.:force_style='Fontname="+studioFontFamily()+",Fontsize=24,Outline=2,Alignment=2,MarginV=24'",...softwareH264Options(undefined,"veryfast"),"-pix_fmt","yuv420p","-c:a","copy","-movflags","+faststart",file],{cwd:directory,windowsHide:true,signal,timeout:3600000});
 }
 registerStudioOutput(file);registerStudioAsset(file);
 await writeFile(path.join(directory,"transcript-edit.json"),JSON.stringify(compiled,null,2));
 return {file,filePath:file,videoUrl:"/api/output/"+encodeURIComponent(file),duration:edited.duration,subtitleFile,summary:compiled.summary,plan:compiled.plan};
}

