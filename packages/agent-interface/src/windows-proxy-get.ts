import {execFile} from "node:child_process";
import {promisify} from "node:util";
import path from "node:path";
const execute=promisify(execFile);let configured:Promise<string|undefined>|undefined;
async function readProxy(){
 if(process.platform!=="win32")return undefined;
 try{
  const key="HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings",[enabled,server]=await Promise.all([execute(path.join(process.env.SystemRoot??"C:/Windows","System32","reg.exe"),["query",key,"/v","ProxyEnable"],{windowsHide:true,timeout:5000}),execute(path.join(process.env.SystemRoot??"C:/Windows","System32","reg.exe"),["query",key,"/v","ProxyServer"],{windowsHide:true,timeout:5000})]);
  if(!/ProxyEnable\s+REG_DWORD\s+0x1\b/.test(enabled.stdout))return undefined;
  const setting=/ProxyServer\s+REG_SZ\s+([^\r\n]+)/.exec(server.stdout)?.[1].trim();if(!setting)return undefined;
  const address=setting.includes("=")?(/(?:^|;)https=([^;]+)/.exec(setting)?.[1]??/(?:^|;)http=([^;]+)/.exec(setting)?.[1]):setting;if(!address)return undefined;
  const url=new URL(address.includes("://")?address:"http://"+address);if(!["http:","https:"].includes(url.protocol)||url.username||url.password)return undefined;return url.href;
 }catch{return undefined;}
}
// Only public read-only trend GETs use this fallback; generation transports never call it.
export async function readPublicViaWindowsProxy(url:string){
 const proxy=await (configured??=readProxy());if(!proxy)throw new Error("系统没有可用的公共网络代理");
 const curl=path.join(process.env.SystemRoot??"C:/Windows","System32","curl.exe");
 const result=await execute(curl,["--fail","--silent","--show-error","--location","--max-time","15","--max-filesize","2097152","--proxy",proxy,"--user-agent","Mozilla/5.0","--header","Accept: application/json, application/rss+xml, text/xml","--url",url],{windowsHide:true,timeout:20000,maxBuffer:2*1024*1024});return result.stdout;
}
