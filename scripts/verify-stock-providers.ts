import assert from "node:assert/strict";
import {mkdtemp,writeFile,mkdir} from "node:fs/promises";
import path from "node:path";
import {StockSettingsStore} from "../packages/agent-interface/src/stock-settings.js";
import {searchKeyedStock} from "../packages/agent-interface/src/stock-providers.js";
import {StockMediaService} from "../packages/agent-interface/src/stock-media.js";
const root=path.resolve("实片验收/功能对齐验收");await mkdir(root,{recursive:true});
const directory=await mkdtemp(path.join(root,"stock-contracts-"));
const store=new StockSettingsStore(directory);
for(const provider of ["pixabay","pexels","coverr","jamendo","freesound"])store.save({provider,key:"fixture-"+provider});
assert(!JSON.stringify(store.status()).includes("fixture-"));
let calls:string[]=[];
const response={
 pixabay:{hits:[{pageURL:"https://pixabay.com/videos/test",tags:"coffee",user:"Author",videos:{medium:{url:"https://media.example/a.mp4",thumbnail:"https://media.example/a.jpg"}}}]},
 pexels:{videos:[{url:"https://pexels.com/video/1",user:{name:"Author"},video_files:[{file_type:"video/mp4",width:640,height:360,link:"https://media.example/sd.mp4"},{file_type:"video/mp4",width:1920,height:1080,link:"https://media.example/hd.mp4"},{file_type:"video/mp4",width:null,height:null,link:"https://media.example/stream.m3u8"}]}]},
 coverr:{hits:[{id:"free",title:"Free",urls:{mp4:"https://media.example/free.mp4"}},{id:"premium",is_premium:true,urls:{mp4:"https://media.example/premium.mp4"}}]},
 jamendo:{results:[{audiodownload_allowed:true,audiodownload:"https://media.example/a.mp3",license_ccurl:"https://creativecommons.org/licenses/by/4.0/",shareurl:"https://jamendo.com/track/1"},{audiodownload_allowed:true,audiodownload:"https://media.example/b.mp3",license_ccurl:"https://creativecommons.org/licenses/by-nc/4.0/"},{audiodownload_allowed:false,audiodownload:"https://media.example/c.mp3",license_ccurl:"https://creativecommons.org/licenses/by/4.0/"}]},
 freesound:{results:[{name:"Rain",username:"Author",license:"https://creativecommons.org/publicdomain/zero/1.0/",url:"https://freesound.org/1",previews:{"preview-hq-mp3":"https://media.example/rain.mp3"}},{license:"https://creativecommons.org/licenses/by-nc/4.0/",previews:{"preview-hq-mp3":"https://media.example/nc.mp3"}}]},
};
for(const provider of ["pixabay","pexels","coverr","jamendo","freesound"] as const){
 const type=provider==="jamendo"||provider==="freesound"?"audio":"video";
 const result=await searchKeyedStock({query:"coffee",provider,type},store.key(provider),(async(input,init)=>{
  const url=new URL(String(input));calls.push(url.origin+url.pathname);
  if(provider==="pexels")assert.equal(new Headers(init?.headers).get("Authorization"),"fixture-pexels");
  if(provider==="coverr")assert.equal(new Headers(init?.headers).get("x-api-key"),"fixture-coverr");
  if(provider==="jamendo")assert.equal(url.searchParams.get("ccnc"),"false");
  return Response.json(response[provider]);
 }) as typeof fetch);
 assert.equal(result.length,1,provider+" must reject premium/ineligible results");
 if(provider==="pexels")assert.match(result[0].url,/hd.mp4$/);
 store.remember(result);assert.deepEqual(store.result(result[0].id),JSON.parse(JSON.stringify(result[0])));
 store.cache(provider,result,10000);assert.deepEqual(store.cached(provider),JSON.parse(JSON.stringify(result)));
}
store.close();const reopened=new StockSettingsStore(directory);assert(reopened.status().find(s=>s.id==="pixabay")?.configured);reopened.close();
const summary={passed:true,calls,checks:["credential masking","official request protocols","license filtering","premium exclusion","HD rendition","cache and result persistence"]};
await writeFile(path.join(directory,"report.json"),JSON.stringify(summary,null,2));
console.log(JSON.stringify({...summary,directory}));
if(process.argv.includes("--live")){
 const service=new StockMediaService();
 try{
  const results=await service.search({query:"coffee cup",provider:"wikimedia",type:"image"});
  assert(results.length);
  const selected=results.find(x=>/\.(jpe?g|png)(?:$|\?)/i.test(x.url))??results[0];
  service.close();
  const next=new StockMediaService();
  try{const asset=await next.download({id:selected.id});assert(asset.file.endsWith(".png"));console.log(JSON.stringify({live:true,asset:asset.file,credit:asset.sourceUrl}));}
  finally{next.close();}
 }finally{ /* Store was explicitly closed before restart verification. */ }
}

