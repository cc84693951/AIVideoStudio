let tail:Promise<void>=Promise.resolve();
export async function withLocalRenderSlot<T>(operation:()=>Promise<T>,signal?:AbortSignal):Promise<T>{
 let release!:()=>void;const owned=new Promise<void>(resolve=>release=resolve),previous=tail;tail=previous.catch(()=>{}).then(()=>owned);
 try{await previous.catch(()=>{});signal?.throwIfAborted();return await operation();}finally{release();}
}
