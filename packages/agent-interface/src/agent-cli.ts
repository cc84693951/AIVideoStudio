import {callStudioApi} from "./api-call.js";
import fs from "node:fs/promises";
import {AGENT_COMPAT_TOOLS,invokeAgentCompatibility} from "./agent-compat.js";
const commands:Record<string,string>={create:"create_video",product:"product_script",import:"import_script",dub:"dub",compose:"compose",trends:"trends",list:"list_projects",voices:"list_voices",cover:"cover",qr:"shop_qr",endcard:"end_card",export:"export_platform",qc:"qc",master:"master",gate:"gate",credits:"credits",native:"native_feel",preview:"preview_gif",sheet:"contact_sheet",carousel:"carousel",transcript:"transcript_inspect",clips:"find_clips","transcript-edit":"transcript_edit",timeline:"timeline_export",get:"get_video"};
export const COMPATIBILITY_CLI_HELP="兼容命令："+Object.keys(commands).join(", ")+"\n使用 <命令> --help 查看参数；所有操作连接本机工作台服务。\n";
const aliases:Record<string,string>={project:"projectId",media:"mediaId",composition:"compositionId",topic:"topic",style:"narrationStyle",duration:"durationSec",voice:"voice",aspect:"aspectRatio",quality:"quality",footage:"footage",caption:"captionPreset",cta:"ctaText",lang:"targetLang",url:"url",platform:"platform",size:"size",title:"title",position:"position",strength:"strength",seed:"seed",start:"startSec",width:"width",frames:"frames",mode:"mode",theme:"theme",offset:"offset",limit:"limit",query:"query",seconds:"targetSeconds",operation:"operationId",format:"format",revision:"baseRevision",time:"previewTime",category:"category"};
export async function runCompatibilityCli(argv:string[]){
 const command=argv[0],suffix=commands[command];if(!suffix)return false;
 const definition=AGENT_COMPAT_TOOLS.find(item=>item.name==="clipforge_"+suffix)!;
 if(argv.includes("--help")||argv.includes("-h")){process.stdout.write(command+" "+Object.keys(definition.inputSchema.properties).map(key=>"--"+key.replace(/[A-Z]/g,m=>"-"+m.toLowerCase())).join(" ")+"\n");return true;}
 const composeDefinition=AGENT_COMPAT_TOOLS.find(item=>item.name==="clipforge_compose")!;
 const allowed=command==="product"&&argv.includes("--compose")?{...composeDefinition.inputSchema.properties,...definition.inputSchema.properties}:definition.inputSchema.properties;
 const raw:Record<string,any>={},special:Record<string,string|boolean>={};
 for(let index=1;index<argv.length;index++){
  const flag=argv[index];if(!flag.startsWith("--"))throw new Error("参数需以 -- 开头："+flag);
  const negative=flag.startsWith("--no-"),key=flag.slice(negative?5:2);
  if(key==="json"){special.json=true;continue;}
  if(key==="file"||key==="text"||key==="plan"||key==="out"){if((["file","text"].includes(key)&&command!=="import")||(key==="plan"&&!["transcript-edit","timeline"].includes(command))||(key==="out"&&command!=="timeline"))throw new Error("当前命令不支持参数："+flag);const value=argv[++index];if(value===undefined)throw new Error(flag+" 缺少值");special[key]=value;continue;}
  if(key==="compose"&&command==="product"){special.compose=true;continue;}
  if(key==="fill"){if(command!=="compose"&&!(command==="product"&&argv.includes("--compose")))throw new Error("当前命令不支持参数："+flag);raw.autoFillStock=!negative;continue;}
  let name=aliases[key]??key.replace(/-([a-z])/g,(_all,letter)=>letter.toUpperCase());
  if(command==="product"&&key==="style")name="styleType";
  if(command==="timeline"&&key==="revision")name="revision";
  if(command==="endcard"&&key==="seconds")name="seconds";
  if(command==="export"&&["position-x","position-y"].includes(key)){special[key]=argv[++index];continue;}
  if(command==="export"&&key==="framing"){special.framing=argv[++index];continue;}
  if(command==="credits"&&["format","lang"].includes(key)){special[key]=argv[++index];continue;}
  const property=(allowed as Record<string,any>)[name];if(!property)throw new Error("当前命令不支持参数："+flag);
  if(property.type==="boolean"){raw[name]=!negative;continue;}
  if(negative)throw new Error(flag+" 只适用于布尔参数");
  const value=argv[++index];if(value===undefined||value.startsWith("--"))throw new Error(flag+" 缺少值");
  raw[name]=property.type==="number"?Number(value):value;
  if(property.type==="number"&&!Number.isFinite(raw[name]))throw new Error(flag+" 需为有效数字");
  if(key==="bgm-volume")raw[name]/=100;
 }
 if(command==="import"&&(!special.file&&!special.text||special.file&&special.text))throw new Error("请在 --file 和 --text 中选择一项");
 if(command==="import")raw.script=typeof special.file==="string"?await fs.readFile(special.file,"utf8"):special.text;
 if(typeof special.plan==="string")raw.plan=JSON.parse((await fs.readFile(special.plan,"utf8")).replace(/^\uFEFF/,""));
 if(command==="export"&&(special.framing||special["position-x"]||special["position-y"]))raw.framing={mode:special.framing??"fit",...(special["position-x"]!==undefined?{positionX:Number(special["position-x"])}:{}),...(special["position-y"]!==undefined?{positionY:Number(special["position-y"])}:{})};
 const initial=command==="product"?Object.fromEntries(Object.entries(raw).filter(([key])=>key in definition.inputSchema.properties)):raw;
 if(command==="credits"&&special.format&&!['md','json'].includes(String(special.format)))throw new Error("授权清单格式请选择md或json");
 if(command==="credits"&&special.lang&&!['zh','en'].includes(String(special.lang)))throw new Error("授权清单语言请选择zh或en");
 let result=command==="credits"?await callStudioApi({path:"/api/project/"+encodeURIComponent(raw.projectId??"")+"/credits?format="+(special.format??"json")+"&lang="+(special.lang??"zh")}):command==="trends"&&!raw.geo?await callStudioApi({path:"/api/trends"}):await invokeAgentCompatibility(definition.name,initial);
 if(command==="product"&&special.compose)result=await invokeAgentCompatibility("clipforge_compose",{...Object.fromEntries(Object.entries(raw).filter(([key])=>key in composeDefinition.inputSchema.properties)),projectId:result.projectId});
 if(command==="credits"&&special.format==="md")result=result.text;
 if(typeof special.out==="string"){const content=typeof result==="string"?result:result.content??result.text;if(typeof content!=="string")throw new Error("该结果没有可导出的文本");await fs.writeFile(special.out,content,"utf8");}
 process.stdout.write(typeof result==="string"?result+"\n":JSON.stringify(result)+"\n");
 if(command==="gate"&&(result.status==="fail"||raw.strict&&result.status==="warn"||!result.status&&result.passed===false))process.exitCode=2;
 return true;
}
