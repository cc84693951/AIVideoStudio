import fs from "node:fs/promises";
import path from "node:path";
import {createHmac,randomBytes,randomUUID,timingSafeEqual} from "node:crypto";
import {windowsProtect} from "./media-provider-settings.js";
import {studioStateRoot} from "./studio-paths.js";
const file=()=>path.join(studioStateRoot(),"native-connection.json");
export function sameCapability(actual:unknown,expected:string){if(typeof actual!=="string"||!expected)return false;const a=Buffer.from(actual),b=Buffer.from(expected);return a.length===b.length&&timingSafeEqual(a,b);}
export function connectionProof(capability:string,challenge:string){return createHmac("sha256",capability).update(challenge).digest("hex");}
type Connection={sidecarUrl:string;capability:string;pid:number;instanceId:string};
export async function publishNativeConnection(sidecarUrl:string,capability:string,instanceId:string){
 const value:Connection={sidecarUrl,capability,pid:process.pid,instanceId},target=file(),temporary=target+"."+randomUUID()+".tmp";await fs.mkdir(path.dirname(target),{recursive:true});
 try{await fs.writeFile(temporary,JSON.stringify({version:1,protectedConnection:await windowsProtect(JSON.stringify(value))}),{encoding:"utf8",mode:0o600});await fs.rename(temporary,target);}finally{await fs.unlink(temporary).catch(()=>{});}
 return async()=>{try{const current=JSON.parse(await windowsProtect(JSON.parse(await fs.readFile(target,"utf8")).protectedConnection,true)) as Connection;if(current.capability===capability&&current.instanceId===instanceId&&current.pid===process.pid)await fs.unlink(target);}catch{}};
}
export async function discoverNativeConnection():Promise<Connection|undefined>{
 let saved:any;try{saved=JSON.parse(await fs.readFile(file(),"utf8"));}catch(error){if((error as any).code==="ENOENT")return undefined;throw new Error("本机连接记录无法读取");}
 let value:Connection;try{if(saved.version!==1||typeof saved.protectedConnection!=="string")throw new Error();value=JSON.parse(await windowsProtect(saved.protectedConnection,true));if(!/^http:\/\/127\.0\.0\.1:[0-9]+$/.test(value.sidecarUrl)||!Number.isSafeInteger(value.pid)||value.pid<1||!/^[-a-zA-Z0-9_]{16,200}$/.test(value.instanceId)||!/^[-a-zA-Z0-9_]{32,256}$/.test(value.capability))throw new Error();}catch{throw new Error("本机连接无法解密，请在启动工作台的系统账户内使用CLI/MCP");}
 try{process.kill(value.pid,0);}catch{return undefined;}
 const challenge=randomBytes(32).toString("hex");let response:any;try{const result=await fetch(value.sidecarUrl+"/health?challenge="+challenge,{signal:AbortSignal.timeout(5000)});if(!result.ok)throw new Error();response=await result.json();}catch{throw new Error("原生工作台连接已失效，请重新启动工作台");}
 if(response.pid!==value.pid||response.instanceId!==value.instanceId||!sameCapability(response.connectionProof,connectionProof(value.capability,challenge)))throw new Error("原生工作台连接校验失败，未发送连接凭据");return value;
}
