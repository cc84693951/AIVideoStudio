import path from "node:path";
import {fileURLToPath} from "node:url";
import {access,readFile} from "node:fs/promises";
import type {ProjectSnapshot,ScenarioType} from "@platform/contracts";
import {persistPictureSource,uploadedPicture} from "./media-ingest.js";
import {importScript} from "./script-import.js";
export const SHOWCASE_EXAMPLES = [
 {id:"camera-detail",lane:"commerce",title:"便携拍摄设备 · 外观细节",category:"数码产品",style:"product",aspect:"9:16",image:"camera-detail.png",description:"从镜头、屏幕到握持部位，用近景介绍可见外观。",script:"先看清外观，再做选择。\n镜头与屏幕的布局，适合在近景中逐一展示。\n拍摄时留意握持与构图，展示真实使用方式。\n购买前核对适配型号和商品详情。",facts:"演示图片可见镜头、屏幕及握持部位。具体型号、性能、配件及售价均需核对商品详情。"},
 {id:"camera-square",lane:"commerce",title:"便携拍摄设备 · 商品展示",category:"数码产品",style:"mixed",aspect:"1:1",image:"camera-square.png",description:"方形画幅中的主体展示与购买提示。",script:"把注意力留给商品本身。\n先展示完整外观，再切到镜头和机身细节。\n结合商品详情，核对自己需要的配置。\n确认适配型号后，再决定是否购买。",facts:"演示图片为便携拍摄设备外观参考。仅介绍可见部位，不提供未经核实的性能与价格承诺。"},
 {id:"studio-notes",lane:"topic",title:"开始拍摄前的准备",category:"知识分享",style:"scenario",aspect:"9:16",image:"studio-notes.jpg",description:"用清晰步骤讲解拍摄准备，示范主题口播分镜。",script:"开始拍摄前，先把准备工作做好。\n摆好设备，检查构图与背景。\n试录一段声音，回听是否清楚。\n确认画面与声音后，再开始正式录制。",facts:"拍摄准备可包括设备摆放、构图与背景检查、声音试录。此示例是流程演示。"},
 {id:"studio-guide",lane:"topic",title:"让工作空间进入拍摄状态",category:"知识分享",style:"mixed",aspect:"16:9",image:"studio-guide.jpg",description:"横屏主题示例，组织环境、设备与检查清单。",script:"整洁的拍摄准备，从工作空间开始。\n整理背景，把需要展示的物品放在画面内。\n调整设备位置，观察画面中的光线。\n完成试录检查，把注意力放回内容表达。",facts:"整理背景、调整设备位置、观察光线及试录检查均是拍摄准备步骤。此示例不承诺设备性能或拍摄结果。"},
] as const;
export function showcaseExample(id:string){const found=SHOWCASE_EXAMPLES.find(item=>item.id===id);if(!found)throw new Error("示例不存在");return found;}
export function showcaseCatalog(){return {examples:SHOWCASE_EXAMPLES.map(item=>({...item,thumbnailUrl:"/api/examples/"+item.id+"/thumbnail",previewUrl:"/api/examples/"+item.id+"/preview",previewDurationSec:3,previewLabel:"运镜预览",shotCount:item.script.split("\n").length})),notice:"演示素材与文案可编辑。使用示例会创建独立工程。"};}
export async function showcaseFile(id:string,kind:"thumbnail"|"preview"){
 const item=showcaseExample(id),name=kind==="preview"?id+".mp4":item.image;
 // Source checkout and the packaged sidecar each carry our own fixed demo assets.
 for(const base of [new URL("./examples/",import.meta.url),new URL("../resources/examples/",import.meta.url)]){const file=path.join(fileURLToPath(base),name);try{await access(file);return file;}catch{}}
 throw new Error("示例素材缺失，请修复安装包");
}
export async function showcaseSnapshot(id:string,seed:ProjectSnapshot):Promise<ProjectSnapshot>{
 const item=showcaseExample(id),lane=item.lane as ScenarioType;
 if((!!seed.sku)!==(lane==="commerce"))throw new Error("示例与工程管线不一致");
 const bytes=await readFile(await showcaseFile(id,"thumbnail")),mime=item.image.endsWith("png")?"png":"jpeg";
 const file=await persistPictureSource("data:image/"+mime+";base64,"+bytes.toString("base64"),lane);
 const base={...seed,aspect:item.aspect,topic:seed.topic?{...seed.topic,aspectRatio:item.aspect}:undefined} as ProjectSnapshot;
 const snapshot=importScript(base,lane,item.script,item.title);
 snapshot.timelineOverride={...snapshot.timelineOverride!,shots:snapshot.timelineOverride!.shots.map((shot,index)=>({...shot,visualAssetPath:file,description:item.description,motionPreset:index%2?"detail_pan_right":"parallax_push_in"}))};
 snapshot.direction={...snapshot.direction,videoMode:item.style};
 if(snapshot.sku){snapshot.sku={...snapshot.sku,images:[{name:item.title,file}],heroAlphaPngPath:file};snapshot.foreground=await uploadedPicture(file);}else snapshot.background=await uploadedPicture(file);
 return snapshot;
}
