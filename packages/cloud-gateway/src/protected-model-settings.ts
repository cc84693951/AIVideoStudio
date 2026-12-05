import fs from "node:fs";import path from "node:path";import {randomUUID} from "node:crypto";import {normalizeModelBaseUrl} from "@platform/contracts";
import {platformProtectSync as protect} from '../../security/src/platform-secrets.js';
export function writeProtectedModelSettings(file:string,value:Record<string,unknown>){
 const stored={...value},secret=stored.localOpenAiApiKey;delete stored.protectedLocalOpenAiApiKey;
 if(typeof secret==="string"&&secret){stored.protectedLocalOpenAiApiKey=protect(secret);delete stored.localOpenAiApiKey;}
 fs.mkdirSync(path.dirname(file),{recursive:true});const temporary=file+"."+randomUUID()+".tmp";
 try{fs.writeFileSync(temporary,JSON.stringify(stored,null,2),{encoding:"utf8",mode:0o600});fs.renameSync(temporary,file);}finally{if(fs.existsSync(temporary))fs.unlinkSync(temporary);}
}
export function readProtectedModelSettings(file:string):Record<string,string>{
 if(!fs.existsSync(file))return {};
 let saved:Record<string,string>;try{saved=JSON.parse(fs.readFileSync(file,"utf8"));if(!saved||typeof saved!=="object"||Array.isArray(saved))throw new Error();}catch{throw new Error("模型设置文件损坏，请恢复model-settings.json");}
 const legacy=typeof saved.localOpenAiApiKey==="string"&&!!saved.localOpenAiApiKey;
 const secret=saved.protectedLocalOpenAiApiKey!==undefined?(typeof saved.protectedLocalOpenAiApiKey==="string"?protect(saved.protectedLocalOpenAiApiKey,true):(()=>{throw new Error("脚本密钥加密记录损坏，原设置已保留");})()):saved.localOpenAiApiKey;
 const normalized=saved.localOpenAiBaseUrl?normalizeModelBaseUrl(saved.localOpenAiBaseUrl):undefined,result={...saved,...(normalized?{localOpenAiBaseUrl:normalized}:{}),...(secret!==undefined?{localOpenAiApiKey:secret}:{})};
 if(legacy||normalized!==saved.localOpenAiBaseUrl)writeProtectedModelSettings(file,result);return result;
}
