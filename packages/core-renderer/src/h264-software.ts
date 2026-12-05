import {execFileSync} from "node:child_process";
type SoftwareEncoder="libx264"|"libopenh264"|"h264_mf";
const cache=new Map<string,SoftwareEncoder>();
export function softwareH264Encoder(binary=process.env.FFMPEG_BIN??"ffmpeg"):SoftwareEncoder{
 const saved=cache.get(binary);if(saved)return saved;
 const output=execFileSync(binary,["-hide_banner","-encoders"],{encoding:"utf8",windowsHide:true,timeout:60000,stdio:["ignore","pipe","ignore"]});
 for(const codec of ["libx264","libopenh264","h264_mf"] as const)if(new RegExp("\\b"+codec+"\\b").test(output)){cache.set(binary,codec);return codec;}
 throw new Error("当前FFmpeg缺少可用的H.264软件编码器，请检查运行组件");
}
export function softwareH264Options(crf?:number,preset?:string):string[]{
 const codec=softwareH264Encoder();
 if(codec==="libx264")return ["-c:v",codec,...(preset?["-preset",preset]:[]),...(crf!==undefined?["-crf",String(crf)]:[])];
 const bitrate=crf===undefined?"5M":crf<=18?"8M":crf<=23?"5M":"2M";
 return ["-c:v",codec,"-b:v",bitrate,...(codec==="libopenh264"?["-allow_skip_frames","0"]:[])];
}
