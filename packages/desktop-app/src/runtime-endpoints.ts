import {invoke} from "@tauri-apps/api/core";
export let SIDECAR_BASE="http://127.0.0.1:4320";
export let GATEWAY_BASE="http://127.0.0.1:4310";
let localCapability="";
export type RuntimeEndpoints={sidecar_url:string;gateway_url:string;device_fingerprint:string;local_auth_capability:string};
function localEndpoint(value:string){const url=new URL(value);if(url.protocol!=="http:"||url.hostname!=="127.0.0.1"||!url.port||url.username||url.password||url.pathname!=="/"||url.search||url.hash)throw new Error("原生服务地址无效");return url.origin;}
export async function initializeRuntimeEndpoints(){
 if(!(window as any).__TAURI_INTERNALS__)return;
 const context=await invoke<RuntimeEndpoints>("get_runtime_context");
 const sidecar=localEndpoint(context.sidecar_url),gateway=localEndpoint(context.gateway_url);if(sidecar===gateway)throw new Error("原生服务端口冲突");
 if(!/^[a-f0-9]{64}$/.test(context.local_auth_capability))throw new Error("原生连接凭据无效");
 SIDECAR_BASE=sidecar;GATEWAY_BASE=gateway;localCapability=context.local_auth_capability;
}

export function studioFetch(input:RequestInfo|URL,init?:RequestInit):Promise<Response>{
 const url=new URL(input instanceof Request?input.url:String(input),window.location.href);
 if(localCapability&&url.origin===SIDECAR_BASE){const headers=new Headers(init?.headers??(input instanceof Request?input.headers:undefined));headers.set("X-Studio-Local-Auth",localCapability);return globalThis.fetch(input,{...init,headers});}
 return globalThis.fetch(input,init);
}
