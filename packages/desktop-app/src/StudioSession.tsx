import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE,GATEWAY_BASE} from "./runtime-endpoints";
import {createContext,useContext,useEffect,useRef,useState,type ReactNode} from "react";
import {invoke} from "@tauri-apps/api/core";
import {uiText} from "./ui-text";
const sidecar=SIDECAR_BASE,gatewayBase=GATEWAY_BASE;
type Activation={accountId:string;token:string};
type Session={activation?:Activation;deviceFingerprint:string;activationRequired:boolean;gateway:boolean;ready:boolean;notice:string;localGateway:{available:boolean;authenticationEnabled:boolean};activate:(license:string)=>Promise<void>;activateLocal:(confirmed:boolean)=>Promise<void>;logout:()=>Promise<void>;request:(route:string,options?:RequestInit)=>Promise<Response>};
const Context=createContext<Session|undefined>(undefined);
export function useStudioSession(){const value=useContext(Context);if(!value)throw new Error("Studio session provider is required");return value;}
export function StudioSessionProvider({children}:{children:ReactNode}){
 const [activation,setActivation]=useState<Activation>(),[deviceFingerprint,setDeviceFingerprint]=useState(""),[activationRequired,setActivationRequired]=useState(false),[gateway,setGateway]=useState(false),[ready,setReady]=useState(false),[notice,setNotice]=useState("");
 const [localGateway,setLocalGateway]=useState({available:false,authenticationEnabled:false});
 const current=useRef({activation,deviceFingerprint}),revision=useRef(0);current.current={activation,deviceFingerprint};
 useEffect(()=>{
  let live=true,checking=false;const controller=new AbortController();
  async function initialize(){
   let fingerprint:string;try{fingerprint=(await invoke<{device_fingerprint:string}>("get_runtime_context")).device_fingerprint;}catch{const key="studio-browser-device";fingerprint=localStorage.getItem(key)??"web_"+crypto.randomUUID();localStorage.setItem(key,fingerprint);}
   if(!live)return;setDeviceFingerprint(fingerprint);
   try{await fetch(sidecar+"/v1/runtime/gateway",{method:"POST",signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])});}catch{}
   if(!live)return;await check(fingerprint);if(live)setReady(true);
  }
  async function check(fingerprint:string){if(checking||!fingerprint)return;checking=true;const version=revision.current;try{
   const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(10000)]),results=await Promise.allSettled([fetch(gatewayBase+"/health",{signal}).then(async response=>{if(!response.ok)throw new Error();return response.json();}),fetch(sidecar+"/v1/auth/session?deviceFingerprint="+encodeURIComponent(fingerprint),{signal}).then(async response=>{if(!response.ok)throw new Error();return response.json();}),fetch(sidecar+"/v1/auth/local",{signal}).then(async response=>{if(!response.ok)throw new Error();return response.json();})]);if(!live)return;
   const health=results[0];setGateway(health.status==="fulfilled");if(health.status==="fulfilled"&&version===revision.current)setActivationRequired(health.value.activationRequired===true);
   const cached=results[1];if(cached.status==="fulfilled"&&version===revision.current)setActivation(cached.value.session?{accountId:cached.value.session.accountId,token:cached.value.session.token}:undefined);
   const local=results[2];if(local.status==="fulfilled"&&version===revision.current)setLocalGateway({available:local.value.available===true,authenticationEnabled:local.value.authenticationEnabled===true});
  }finally{checking=false;}}
  void initialize();const timer=setInterval(()=>{void check(current.current.deviceFingerprint);},15000);return()=>{live=false;controller.abort();clearInterval(timer);};
 },[]);
 async function logout(){const fingerprint=current.current.deviceFingerprint;const response=await fetch(sidecar+"/v1/auth/session",{method:"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify({deviceFingerprint:fingerprint})});if(!response.ok)throw new Error("本机会话未能清除，请重试");revision.current++;setActivation(undefined);setNotice("本机会话已退出");}
 async function activate(license:string){
  if(!current.current.deviceFingerprint)throw new Error("正在读取设备信息，请稍后重试");
  const response=await fetch(gatewayBase+"/v1/auth/activate",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({licenseKey:license.trim(),deviceFingerprint:current.current.deviceFingerprint,osPlatform:"windows",appVersion:"0.3.0"})}),data=await response.json();if(!response.ok)throw new Error(data.error??"设备激活失败");
  const session={accountId:data.accountId,token:data.token??""};revision.current++;
  if(data.token){const saved=await fetch(sidecar+"/v1/auth/session",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...session,deviceFingerprint:current.current.deviceFingerprint})});if(!saved.ok){setActivation(session);setNotice("设备已激活，本机会话暂未保存；关闭后需要重新激活");return;}}
  setActivation(session);setNotice("设备已激活，可用积分 "+data.availablePoints);
 }
 async function activateLocal(confirmed:boolean){
  const fingerprint=current.current.deviceFingerprint;if(!fingerprint)throw new Error("正在读取设备信息，请稍后重试");
  const response=await fetch(sidecar+"/v1/auth/local",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({deviceFingerprint:fingerprint,confirmed})}),data=await response.json();if(!response.ok)throw new Error(data.error??"本机设备鉴权未能启用");
  if(data.session?.deviceFingerprint!==fingerprint||!data.session.token)throw new Error("本机设备会话与当前设备不匹配");revision.current++;setActivation({accountId:data.session.accountId,token:data.session.token});setActivationRequired(true);setGateway(true);setLocalGateway({available:true,authenticationEnabled:true});setNotice("本机设备鉴权已就绪；正式扣费设置保持独立确认");
 }
 async function request(route:string,options:RequestInit={}){const snapshot=current.current,headers=new Headers(options.headers);if(snapshot.activation?.token)headers.set("Authorization","Bearer "+snapshot.activation.token);const response=await fetch(gatewayBase+route,{...options,headers});if(response.status===401&&current.current.activation?.token===snapshot.activation?.token){revision.current++;setActivationRequired(true);setActivation(undefined);setNotice("请激活设备或重新登录");await fetch(sidecar+"/v1/auth/session",{method:"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify({deviceFingerprint:snapshot.deviceFingerprint})}).catch(()=>{});}return response;}
 return <Context.Provider value={{activation,deviceFingerprint,activationRequired,gateway,ready,notice,localGateway,activate,activateLocal,logout,request}}>{children}</Context.Provider>;
}
export function StudioSessionPanel(){
 const session=useStudioSession(),[license,setLicense]=useState(""),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 async function run(operation:()=>Promise<void>){setBusy(true);setNotice("");try{await operation();setLicense("");}catch(error){setNotice((error as Error).message);}finally{setBusy(false);}}
 return <section className="fields studio-session-panel" aria-label={uiText("设备登录会话")}><h2>{uiText("设备登录会话")}</h2>{!session.ready?<p>{uiText("正在恢复本机登录…")}</p>:session.activation?<><p>{uiText("当前账户：")}{session.activation.accountId}</p><button disabled={busy} onClick={()=>void run(session.logout)}>{uiText("退出本机会话")}</button></>:session.activationRequired&&session.localGateway.available?<><p>{uiText("本机身份已加密保存，可恢复此设备的登录会话。")}</p><button disabled={busy} onClick={()=>void run(()=>session.activateLocal(false))}>{uiText("恢复本机设备登录")}</button></>:session.activationRequired?<form className="fields flush" onSubmit={event=>{event.preventDefault();const value=license;setLicense("");void run(()=>session.activate(value));}}><label>{uiText("设备激活码")}<input type="password" autoComplete="off" value={license} onChange={event=>setLicense(event.target.value)} disabled={busy}/></label><button disabled={busy||!license.trim()}>{uiText(busy?"正在激活…":"激活设备")}</button></form>:<><p>{uiText("当前本机服务无需设备激活")}</p>{session.localGateway.available&&<><p className="hint">{uiText("启用后会保护网关请求并保存加密身份；此操作不会开启扣费或生成任务。")}</p><button disabled={busy} onClick={()=>void run(()=>session.activateLocal(true))}>{uiText("启用本机设备鉴权")}</button></>}</>}<output role="status">{uiText(notice||session.notice)}</output></section>;
}
