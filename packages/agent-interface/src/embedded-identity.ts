import fs from "node:fs/promises";
import path from "node:path";
import {randomBytes,randomUUID} from "node:crypto";
import {z} from "zod";
import {windowsProtect} from "./media-provider-settings.js";
const schema=z.object({secret:z.string().min(64),license:z.string().min(64)}).strict();
export async function embeddedIdentity(directory:string,create=false){
 const file=path.join(directory,"local-device-identity.json");
 try{const saved=JSON.parse(await fs.readFile(file,"utf8"));if(saved.version!==1||typeof saved.protectedIdentity!=="string")throw new Error();return schema.parse(JSON.parse(await windowsProtect(saved.protectedIdentity,true)));}catch(error){if((error as any).code!=="ENOENT")throw new Error("本机设备身份无法解密，请在原Windows账户内恢复；不会降级为匿名服务");}
 if(!create)return undefined;
 const value={secret:randomBytes(48).toString("hex"),license:randomBytes(48).toString("hex")};await fs.mkdir(directory,{recursive:true});const temporary=file+"."+randomUUID()+".tmp";
 try{await fs.writeFile(temporary,JSON.stringify({version:1,protectedIdentity:await windowsProtect(JSON.stringify(value))}),{encoding:"utf8",mode:0o600});await fs.rename(temporary,file);}finally{await fs.unlink(temporary).catch(()=>{});}return value;
}
