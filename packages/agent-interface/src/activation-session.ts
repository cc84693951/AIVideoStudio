import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import {createHash,randomUUID} from "node:crypto";
import {z} from "zod";
import {windowsProtect} from "./media-provider-settings.js";
import {studioStateRoot} from "./studio-paths.js";
export const ActivationSessionSchema=z.object({accountId:z.string().min(1).max(200),deviceFingerprint:z.string().min(6).max(512),token:z.string().min(30).max(8192)});
export type ActivationSession=z.infer<typeof ActivationSessionSchema>;
export class ActivationSessionStore{
 private serial:Promise<unknown>=Promise.resolve();private reading=new Map<string,Promise<ActivationSession|null>>();
 constructor(private directory=studioStateRoot(),private now:()=>number=Date.now){}
 private file(device:string){
  const user=createHash("sha256").update((process.env.USERDOMAIN??"")+"\\"+os.userInfo().username).digest("hex"),id=createHash("sha256").update(z.string().min(6).max(512).parse(device)).digest("hex");
  return path.join(this.directory,"auth-sessions",user,id+".json");
 }
 validate(raw:unknown){
  const session=ActivationSessionSchema.parse(raw),parts=session.token.split(".");if(parts.length!==3||parts.some(part=>!/^[-A-Za-z0-9_]+$/.test(part)))throw new Error("设备会话令牌格式无效");
  const header=JSON.parse(Buffer.from(parts[0],"base64url").toString("utf8")),claims=z.object({sub:z.string(),device:z.string(),aud:z.literal("studio-gateway"),exp:z.number().int()}).parse(JSON.parse(Buffer.from(parts[1],"base64url").toString("utf8")));
  if(header.alg!=="HS256"||header.typ!=="JWT"||claims.sub!==session.accountId||claims.device!==session.deviceFingerprint||claims.exp*1000<=this.now())throw new Error("设备会话已过期或与当前账户设备不匹配");
  return session;
 }
 private mutate<T>(operation:()=>Promise<T>):Promise<T>{const result=this.serial.then(operation,operation);this.serial=result.catch(()=>{});return result;}
 save(raw:unknown){return this.mutate(async()=>{
  const session=this.validate(raw),file=this.file(session.deviceFingerprint);await fs.mkdir(path.dirname(file),{recursive:true});const temporary=file+"."+randomUUID()+".tmp";
  try{const protectedSession=await windowsProtect(JSON.stringify(session));await fs.writeFile(temporary,JSON.stringify({version:1,protectedSession,updatedAt:new Date(this.now()).toISOString()}),{encoding:"utf8",mode:0o600});await fs.rename(temporary,file);}finally{await fs.unlink(temporary).catch(()=>{});}
  return {saved:true};
 });}
 read(device:string){const file=this.file(device),prior=this.reading.get(file);if(prior)return prior;
  const operation=(async()=>{await this.serial;try{const row=JSON.parse(await fs.readFile(file,"utf8"));if(row.version!==1||typeof row.protectedSession!=="string")return null;const session=this.validate(JSON.parse(await windowsProtect(row.protectedSession,true)));return session.deviceFingerprint===device?session:null;}catch(error){if((error as any).code==="ENOENT")return null;return null;}})().finally(()=>this.reading.delete(file));this.reading.set(file,operation);return operation;
 }
 remove(device:string){return this.mutate(async()=>{try{await fs.unlink(this.file(device));return {removed:true};}catch(error){if((error as any).code==="ENOENT")return {removed:false};throw error;}});}
}
