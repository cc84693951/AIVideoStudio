import { writeFile } from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { TimelineSpec } from "@platform/contracts";
import { registerStudioAsset } from "./output-registry.js";
const execute=promisify(execFile);
type CardOptions={timeline:TimelineSpec;directory:string;width:number;height:number;theme:string;title?:string};
function lines(text:string,columns:number){
 return text.split(/\r?\n/).flatMap(line=>{
   const chars=Array.from(line),result:string[]=[];
   while(chars.length)result.push(chars.splice(0,columns).join(""));
   return result.length?result:[""];
 });
}
export async function createCarouselCards({timeline,directory,width,height,theme,title}:CardOptions){
 const colors=theme==="light"?["f6f2e9","172b35","446f6d"]:theme==="coral"?["fff0e9","432c36","b54a4f"]:["14232c","edf6f5","83d8bf"];
 const margin=Math.max(1,Math.round(width*.09)),bodyWidth=Math.max(1,width-2*margin);
 const availableHeight=Math.max(1,Math.round(height*.54));
 const content=[{title:title??timeline.title,text:"",shotId:undefined as string|undefined},
  ...timeline.shots.filter(s=>s.narration.trim()).map(s=>({title:s.headline||timeline.title,text:s.narration,shotId:s.shotId}))];
 if(content.length===1)throw new Error("脚本没有可生成卡片的旁白文案");
 const pages:{title:string;text:string;shotId?:string}[]=[];
 for(const card of content){
   const font=Math.max(1,Math.round(width*.042)),columns=Math.max(1,Math.floor(bodyWidth/font));
   const count=Math.max(1,Math.floor(availableHeight/(font*1.55)));
   const wrapped=lines(card.text,columns);
   for(let start=0;start<wrapped.length;start+=count)pages.push({...card,title:card.title+(start?" · 续":""),text:wrapped.slice(start,start+count).join("\n")});
 }
 const files:string[]=[];
 for(const [index,card] of pages.entries()){
   const font=Math.max(1,Math.round(width*.042)),heading=Math.max(1,Math.round(width*.058));
   const titleLines=lines(card.title,Math.max(1,Math.floor(bodyWidth/heading)));
   const titleFont=Math.min(heading,Math.max(1,Math.floor(height*.22/(Math.max(1,titleLines.length)*1.4))));
   await writeFile(path.join(directory,"carousel-title.txt"),titleLines.join("\n"));
   await writeFile(path.join(directory,"carousel-copy.txt"),card.text);
   await writeFile(path.join(directory,"carousel-page.txt"),String(index+1).padStart(2,"0")+" / "+String(pages.length).padStart(2,"0"));
   const file=path.join(directory,"carousel-"+String(index+1).padStart(3,"0")+".png");
   const filters=[
    "drawbox=x="+margin+":y="+Math.round(height*.055)+":w="+Math.max(1,Math.round(width*.15))+":h="+Math.max(1,Math.round(height*.005))+":color=0x"+colors[2]+":t=fill",
    "drawtext=fontfile=font.ttc:textfile=carousel-title.txt:expansion=none:fontsize="+titleFont+":fontcolor=0x"+colors[1]+":x="+margin+":y="+Math.round(height*.11)+":line_spacing="+Math.round(titleFont*.3),
    "drawtext=fontfile=font.ttc:textfile=carousel-copy.txt:expansion=none:fontsize="+font+":fontcolor=0x"+colors[1]+":x="+margin+":y="+Math.round(height*.35)+":line_spacing="+Math.round(font*.5),
    "drawtext=fontfile=font.ttc:textfile=carousel-page.txt:expansion=none:fontsize="+Math.max(1,Math.round(font*.65))+":fontcolor=0x"+colors[2]+":x="+margin+":y="+Math.round(height*.94)
   ];
   await execute(process.env.FFMPEG_BIN??"ffmpeg",["-v","error","-nostdin","-y","-f","lavfi","-i","color=c=0x"+colors[0]+":s="+width+"x"+height+":r=1,format=rgb24","-vf",filters.join(","),"-frames:v","1",file],{cwd:directory,windowsHide:true,timeout:60000});
   registerStudioAsset(file);files.push(file);
 }
 await writeFile(path.join(directory,"carousel-content.json"),JSON.stringify({width,height,theme,pages},null,2));
 return {count:files.length,cards:files.map(file=>"/api/files/"+encodeURIComponent(file)),files,directory};
}

