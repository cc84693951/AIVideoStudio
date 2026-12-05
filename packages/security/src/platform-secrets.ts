import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import {execFile,execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const require=createRequire(import.meta.url);
function dpapiCode(decrypt:boolean){return 'Add-Type -AssemblyName System.Security\n$bytes=[Convert]::FromBase64String([Console]::In.ReadToEnd())\n$result=[System.Security.Cryptography.ProtectedData]::'+(decrypt?'Unprotect':'Protect')+'($bytes,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser)\n[Console]::Out.Write([Convert]::ToBase64String($result))';}
let macKey:Buffer|undefined;
function keychainKey(create:boolean){
 if(macKey)return macKey;
 const {Entry}=require('@napi-rs/keyring') as typeof import('@napi-rs/keyring');
 const entry=new Entry('com.studioplatform.videostudio','local-data-encryption-v1');
 let value=entry.getPassword();
 if(!value&&create){
  const directory=path.join(os.homedir(),'Library','Application Support','com.studioplatform.videostudio');fs.mkdirSync(directory,{recursive:true,mode:0o700});
  const file=path.join(directory,'.vault-initialization.lock');let acquired=false;
  for(let attempt=0;attempt<200;attempt++){
   try{fs.writeFileSync(file,String(process.pid),{flag:'wx',mode:0o600});acquired=true;break;}catch(error){if((error as NodeJS.ErrnoException).code!=='EEXIST')throw error;}
   try{const owner=Number(fs.readFileSync(file,'utf8'));if(Number.isSafeInteger(owner)&&owner>0){try{process.kill(owner,0);}catch(error){if((error as NodeJS.ErrnoException).code==='ESRCH'&&fs.readFileSync(file,'utf8')===String(owner))fs.unlinkSync(file);}}}catch{}
   Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,25);
  }
  if(!acquired)throw new Error('系统保险库正在初始化，请重试');
  try{value=entry.getPassword();if(!value){value=randomBytes(32).toString('base64');entry.setPassword(value);}}finally{fs.unlinkSync(file);}
 }
 if(!value||!/^[-A-Za-z0-9+/]{43}=$/.test(value))throw new Error('当前macOS账户缺少原加密钥匙串，请重新配置密钥');
 const key=Buffer.from(value,'base64');if(key.length!==32)throw new Error('macOS加密钥匙串记录无效');macKey=key;return key;
}
export function protectWithKey(value:string,key:Buffer,decrypt=false){
 if(key.length!==32)throw new Error('加密密钥长度无效');
 if(decrypt){
  if(!value.startsWith('MAC1:'))throw new Error('该凭据不属于当前系统，请重新配置');
  const encoded=value.slice(5);if(!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))throw new Error('加密记录无效');const bytes=Buffer.from(encoded,'base64');if(bytes.length<28)throw new Error('加密记录不完整');
  const cipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));cipher.setAuthTag(bytes.subarray(12,28));return Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]).toString('utf8');
 }
 const nonce=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,nonce),encrypted=Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);return 'MAC1:'+Buffer.concat([nonce,cipher.getAuthTag(),encrypted]).toString('base64');
}
export function platformProtectSync(value:string,decrypt=false):string{
 if(process.platform==='darwin'){try{return protectWithKey(value,keychainKey(!decrypt),decrypt);}catch{throw new Error('macOS钥匙串加解密失败，请在原系统账户内恢复或重新配置密钥');}}
 if(process.platform!=='win32')throw new Error('当前系统尚未提供凭据保险库');
 try{const output=execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(dpapiCode(decrypt),'utf16le').toString('base64')],{input:decrypt?value:Buffer.from(value,'utf8').toString('base64'),windowsHide:true,timeout:15000,maxBuffer:1024*1024,encoding:'utf8',stdio:['pipe','pipe','pipe']}).trim();return decrypt?Buffer.from(output,'base64').toString('utf8'):output;}catch{throw new Error('Windows密钥加解密失败，请在原Windows账户内恢复');}
}
export function platformProtect(value:string,decrypt=false):Promise<string>{
 if(process.platform!=='win32')return Promise.resolve().then(()=>platformProtectSync(value,decrypt));
 return new Promise((resolve,reject)=>{const child=execFile('powershell.exe',['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(dpapiCode(decrypt),'utf16le').toString('base64')],{windowsHide:true,timeout:15000,maxBuffer:1024*1024},(error,stdout)=>{if(error){reject(new Error('Windows密钥加密失败，请在原Windows账户内重试'));return;}const result=String(stdout).trim();resolve(decrypt?Buffer.from(result,'base64').toString('utf8'):result);});child.stdin?.end(decrypt?value:Buffer.from(value,'utf8').toString('base64'));});
}
