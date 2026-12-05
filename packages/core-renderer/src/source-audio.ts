import {execFile} from "node:child_process";
import {writeFile} from "node:fs/promises";
import path from "node:path";
import {promisify} from "node:util";
import type {TimelineSpec} from "@platform/contracts";

const execute=promisify(execFile);
export async function createSourceAudioStem(timeline:TimelineSpec,cwd:string):Promise<string|undefined>{
  if(!(timeline.sourceAudioVolume && timeline.sourceAudioVolume>0))return undefined;
  const segments=timeline.plateVideoPath
    ? [{file:timeline.plateVideoPath,offset:0,duration:timeline.totalDurationSec}]
    : timeline.shots.map(shot=>({file:shot.visualAssetPath,offset:shot.referenceCut?.segment?.path===shot.visualAssetPath?shot.referenceCut!.segment!.offset:0,duration:shot.durationSec}));
  const files:string[]=[];let hasAudio=false;
  const ffmpeg=(args:string[])=>execute(process.env.FFMPEG_BIN??"ffmpeg",["-nostdin","-v","error","-y",...args],{cwd,windowsHide:true,timeout:600000});
  for(const [index,segment] of segments.entries()){
    let audio=false;
    if(segment.file){
      const probe=await execute(process.env.FFPROBE_BIN??"ffprobe",["-v","error","-select_streams","a:0","-show_entries","stream=codec_type","-of","json",segment.file],{cwd,windowsHide:true,timeout:30000});
      audio=JSON.parse(probe.stdout).streams?.some((stream:any)=>stream.codec_type==="audio");
    }
    const output="source-audio-"+index+".wav",duration=segment.duration;
    if(audio){
      hasAudio=true;const fade=Math.min(.02,duration/2);
      await ffmpeg(["-stream_loop","-1",...(segment.offset?["-ss",String(segment.offset)]:[]),"-i",segment.file!,"-vn","-af",`asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo,apad,atrim=duration=${duration},afade=t=in:d=${fade},afade=t=out:st=${duration-fade}:d=${fade}`,"-t",String(duration),"-ac","2","-ar","48000","-c:a","pcm_s16le",output]);
    }else{
      await ffmpeg(["-f","lavfi","-i","anullsrc=r=48000:cl=stereo","-t",String(duration),"-c:a","pcm_s16le",output]);
    }
    files.push(output);
  }
  if(!hasAudio)return undefined;
  await writeFile(path.join(cwd,"source-audio-parts.txt"),files.map(file=>"file '"+file+"'").join("\n"));
  const output="source-audio.wav";
  await ffmpeg(["-f","concat","-safe","1","-i","source-audio-parts.txt","-t",String(timeline.totalDurationSec),"-c:a","pcm_s16le",output]);
  return path.join(cwd,output);
}
