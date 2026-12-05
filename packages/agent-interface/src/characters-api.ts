import {randomUUID} from "node:crypto";
import {stat} from "node:fs/promises";
import {z} from "zod";
import {PresenterSchema,PRESENTERS,type ScenarioType} from "@platform/contracts";
import {StudioRecordStore} from "./project-store.js";
import {ExternalMediaTasks} from "./external-media-tasks.js";
import {MediaProviderSettings} from "./media-provider-settings.js";
import {persistAssetCandidate} from "./asset-candidates.js";
const saving=new Map<string,Promise<any>>();
export function characterSheetPrompt(name:string,appearance:string){
 const realism=/动漫|动画|卡通|插画|二次元|漫画|anime|cartoon|illustration/i.test(appearance)?"Respect the explicitly requested illustrated rendering style.":"Photographic natural adult presenter, realistic skin pores and fine texture, subtle facial asymmetry, ordinary human proportions. No plastic or wax skin, doll face, excessive beauty smoothing or synthetic CGI face. Preserve the same identifiable facial features in every view.";
 return "Create one coherent character reference sheet arranged as a clean 2 by 2 grid. Use the SAME single person in every quadrant: front full body, side full body, back full body, and a close portrait. Keep face, hairstyle, body proportions, clothing, fabric colors and accessories identical. "+realism+" Neutral studio backdrop, even lighting, no decorative text, no extra people. Character label for identification only: "+name+". User-provided appearance and clothing: "+appearance;
}
type Context={lane:ScenarioType;records:StudioRecordStore;ai:()=>ExternalMediaTasks;settings:MediaProviderSettings};
function prefix(lane:string){return lane+"/library/presenters/";}
export function characterRows(c:Pick<Context,"lane"|"records">){
 return c.records.list({lane:c.lane,prefix:prefix(c.lane)}).filter(row=>!row.deleted).map(row=>({...row.value.value,id:row.value.id,version:row.version,createdAt:row.value.value.createdAt??("updatedAt" in row?row.updatedAt:undefined),updatedAt:("updatedAt" in row?row.updatedAt:undefined)}));
}
export async function charactersApi(route:string,method:string|undefined,raw:any,c:Context):Promise<any>{
 if(route==="/api/characters/sheet"&&method==="POST"){
  const body=await c.settings.resolve(raw);
  let task:any,prompt:string;
  if(body.rowId){
   const row=c.ai().get(z.string().parse(body.rowId));
   if(row.lane!==c.lane||row.purpose!=="character-sheet"||row.kind!=="image")throw new Error("设定图任务不属于当前人物库");
   task=await c.ai().poll({...body,taskId:row.taskId});prompt=task.plan.prompt;
  }else{
   const appearance=z.string().trim().min(1).max(2000).parse(body.appearance),name=z.string().trim().max(80).parse(body.name??"未命名人物");
   if(body.characterId&&!characterRows(c).some(row=>row.id===body.characterId))throw new Error("人物不属于当前管线");
   prompt=characterSheetPrompt(name,appearance);
   task=await c.ai().submit({...body,model:body.model??"gpt-image-2.6-flare",prompt,mode:"text-to-image"},"image",{lane:c.lane,purpose:"character-sheet",...(body.characterId?{characterId:body.characterId}:{})});
  }
  if(task.status!=="completed")return {rowId:task.id,taskId:task.taskId,status:task.status,prompt,error:task.error,pending:["pending","processing","submitting","unknown"].includes(task.status)};
  const key=c.lane+"/library/character-sheets/"+task.id,stored=c.records.get({lane:c.lane,key});
  if(stored&&!stored.deleted){try{if((await stat(stored.value.value.file)).size)return stored.value.value;}catch{}}
  const existing=saving.get(key);if(existing)return existing;
  const work=(async()=>{
   const source=task.resultUrls[0];if(!source)throw new Error("设定图任务没有可用图片");
   const media=await persistAssetCandidate(source,c.lane);
   if(!/\.(png|jpg|jpeg|webp)$/i.test(media.file))throw new Error("人物设定图必须是静态图片");
   const result={url:media.url,file:media.file,prompt,rowId:task.id,taskId:task.taskId,status:"completed",createdAt:new Date().toISOString()};
   c.records.write({records:[{lane:c.lane,key,expectedVersion:stored?.version??0,value:{id:task.id,name:"人物设定图",value:result}}]});
   return result;
  })().finally(()=>saving.delete(key));saving.set(key,work);return work;
 }
 if(route==="/api/characters/sheets"&&method==="GET")return {sheets:c.records.list({lane:c.lane,prefix:c.lane+"/library/character-sheets/"}).filter(row=>!row.deleted).map(row=>row.value.value)};
 const match=/^\/api\/characters(?:\/([^/]+))?$/.exec(route);
 if(!match)throw new Error("人物接口不存在");
 const id=match[1]?decodeURIComponent(match[1]):undefined,rows=characterRows(c),existing=id?rows.find(row=>row.id===id):undefined;
 if(method==="GET"){if(id&&!existing)throw Object.assign(new Error("人物不存在"),{statusCode:404});return id?existing:{characters:rows,presets:PRESENTERS};}
 if(method==="DELETE"){
  if(!existing)throw new Error("人物不存在");
  if(raw.expectedVersion!==undefined&&raw.expectedVersion!==existing.version)throw Object.assign(new Error("人物资料已更新，请刷新后再删除"),{statusCode:409});
  c.records.remove({lane:c.lane,key:prefix(c.lane)+id,...(raw.expectedVersion!==undefined?{expectedVersion:raw.expectedVersion}:{})});return {success:true};
 }
 if(!["POST","PATCH"].includes(method??""))throw new Error("人物请求方法无效");
 if(method==="PATCH"&&!existing)throw new Error("人物不存在");
 const combined={...existing,...raw},characterId=id??randomUUID();
 const parsed=PresenterSchema.parse({...combined,id:characterId,voice:combined.voice??"zh-CN-XiaoxiaoNeural"});
 const references:string[]=[];
 for(const input of parsed.referenceImages??[]){
  if(existing?.referenceImages?.includes(input)){references.push(input);continue;}
  const media=await persistAssetCandidate(input,c.lane);if(!/\.(png|jpg|jpeg|webp)$/i.test(media.file))throw new Error("人物参考图仅支持静态图片");references.push(media.url);
 }
 const now=new Date().toISOString(),value={...parsed,referenceImages:[...new Set(references)],isDefault:parsed.isDefault??false,createdAt:existing?.createdAt??now,updatedAt:now};
 const changes:any[]=[{lane:c.lane,key:prefix(c.lane)+characterId,expectedVersion:raw.expectedVersion??existing?.version??0,value:{id:characterId,name:value.name,value}}];
 if(value.isDefault)for(const row of rows)if(row.id!==characterId&&row.isDefault){
  const {version,...other}=row;
  changes.push({lane:c.lane,key:prefix(c.lane)+row.id,expectedVersion:version,value:{id:row.id,name:row.name,value:{...other,isDefault:false,updatedAt:now}}});
 }
 const saved=c.records.write({records:changes});return {...value,version:saved[0].version};
}

