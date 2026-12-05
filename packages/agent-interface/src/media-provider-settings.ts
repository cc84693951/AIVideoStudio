import {mkdir,readFile,writeFile,rename,unlink} from "node:fs/promises";
import path from "node:path";
import {randomUUID} from "node:crypto";
import {studioStateRoot} from "./studio-paths.js";
import {mediaConnection,type Connection,MEDIA_PROVIDERS} from "./media-provider.js";
type Saved={id:string;name:string;provider:string;baseUrl:string;protectedKey:string;updatedAt:string};
// Keep the public names for existing Windows callers and persisted records.
export {platformProtect as windowsProtect,platformProtectSync as windowsProtectSync} from '../../security/src/platform-secrets.js';
import {platformProtect as windowsProtect} from '../../security/src/platform-secrets.js';
export class MediaProviderSettings{
 private serial:Promise<unknown>=Promise.resolve();
 constructor(private directory=studioStateRoot()){}
 private file(){return path.join(this.directory,"media-connections.json");}
 private async rows():Promise<Saved[]>{
  try{const data=JSON.parse(await readFile(this.file(),"utf8"));if(!Array.isArray(data))throw new Error();return data;}
  catch(error){if((error as any).code==="ENOENT")return [];throw new Error("媒体平台配置文件无法读取，未覆盖原文件");}
 }
 private public(row:Saved){return {id:row.id,name:row.name,provider:row.provider,baseUrl:row.baseUrl,hasKey:!!row.protectedKey,updatedAt:row.updatedAt};}
 async list(){return {connections:(await this.rows()).map(row=>this.public(row)),providers:MEDIA_PROVIDERS};}
 private mutate<T>(operation:()=>Promise<T>):Promise<T>{
  const result=this.serial.then(operation,operation);this.serial=result.catch(()=>{});return result;
 }
 private async write(rows:Saved[]){
  await mkdir(this.directory,{recursive:true});
  const temporary=this.file()+"."+randomUUID()+".tmp";
  try{await writeFile(temporary,JSON.stringify(rows,null,2),{encoding:"utf8",mode:0o600});await rename(temporary,this.file());}
  finally{await unlink(temporary).catch(()=>{});}
 }
 save(raw:any){return this.mutate(async()=>{
  const rows=await this.rows(),existing=raw.id?rows.find(row=>row.id===raw.id):undefined;
  if(raw.id&&!existing)throw new Error("平台配置不存在，请刷新后再保存");
  const key=typeof raw.apiKey==="string"&&raw.apiKey.trim()?raw.apiKey:existing?.protectedKey?await windowsProtect(existing.protectedKey,true):"";
  const connection=mediaConnection({...raw,apiKey:key});
  if(existing&&!raw.apiKey?.trim()&&(existing.provider!==connection.provider||existing.baseUrl!==connection.baseUrl))throw new Error("变更平台或服务地址时请重新填写密钥，避免将原密钥发送到其他平台");
  const row:Saved={id:existing?.id??randomUUID(),name:String(raw.name??connection.provider).trim().slice(0,80),provider:connection.provider,baseUrl:connection.baseUrl,protectedKey:key?await windowsProtect(key):"",updatedAt:new Date().toISOString()};
  if(!row.name)throw new Error("请填写配置名称");
  await this.write([...rows.filter(item=>item.id!==row.id),row]);return this.public(row);
 });}
 remove(id:string){return this.mutate(async()=>{const rows=await this.rows();await this.write(rows.filter(row=>row.id!==id));return {removed:rows.some(row=>row.id===id)};});}
 async resolve(raw:any){
  if(!raw.connectionId)return raw;
  const row=(await this.rows()).find(item=>item.id===raw.connectionId);if(!row)throw new Error("平台配置不存在，请重新选择");
  if(raw.provider&&mediaConnection({...raw,apiKey:"placeholder",baseUrl:raw.baseUrl??row.baseUrl}).provider!==row.provider)throw new Error("任务与平台配置不匹配");
  if(raw.baseUrl&&mediaConnection({...raw,provider:row.provider,apiKey:"placeholder"}).baseUrl!==row.baseUrl)throw new Error("任务与平台配置地址不匹配");
  const apiKey=row.protectedKey?await windowsProtect(row.protectedKey,true):"";
  return {...raw,provider:row.provider,baseUrl:row.baseUrl,apiKey};
 }
}

