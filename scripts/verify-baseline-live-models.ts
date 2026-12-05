import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {MediaProviderClient} from '../packages/agent-interface/src/media-provider.js';
import {configureNetworkProxy} from '../packages/agent-interface/src/network-proxy.js';
configureNetworkProxy();
assert.notEqual(process.env.NODE_TLS_REJECT_UNAUTHORIZED,'0','Public metadata checks require TLS certificate verification');
const original=globalThis.fetch,reads:string[]=[];
globalThis.fetch=(async(input:any,init?:RequestInit)=>{assert.equal(init?.method??'GET','GET','This verification must never submit generation');reads.push(String(input));return original(input,init);}) as typeof fetch;
try{
 const client=new MediaProviderClient({provider:'atlas-cloud',apiKey:'',baseUrl:'https://api.atlascloud.ai'}),catalog=await client.models();
 const available=catalog.models.filter((model:any)=>model.extra?.display_console!==false);
 const specs=[
  {name:'GPT Image 2',kind:'image' as const,pattern:/gpt-image-2\/text-to-image$/i},
  {name:'GPT Image 2.6 Flare',kind:'image' as const,pattern:/gpt-image-2[.]6-flare\/text-to-image$/i},
  {name:'Seedance 2.5',kind:'video' as const,pattern:/^bytedance\/seedance-2[.]5\/text-to-video$/i},
  {name:'MiniMax H3',kind:'video' as const,pattern:/^minimax\/h3\/text-to-video$/i},
 ];
 const results=[];
 for(const spec of specs){
  const model=available.find((entry:any)=>spec.pattern.test(entry.id));
  assert(model,spec.name+' not found in the current public Atlas catalog; related IDs: '+available.filter((entry:any)=>new RegExp(spec.name==='MiniMax H3'?'minimax|hailuo':spec.name.startsWith('GPT')?'gpt-image':'seedance','i').test(entry.id)).slice(0,30).map((entry:any)=>entry.id).join(', '));
  const plan=await client.prepare({model:model.id,prompt:'Read-only protocol verification. No generation submission.',...(spec.kind==='video'?{mode:'image-to-video',imageUrl:'https://media.example/first.png',options:{duration:5,resolution:spec.name==='MiniMax H3'?'768P':'720p'}}:{})},spec.kind);
  assert.equal(plan.kind,spec.kind);assert(plan.schema);if(spec.kind==='video')assert(plan.model.includes('image-to-video'));
  results.push({name:spec.name,requestedModel:model.id,resolvedModel:plan.model,kind:plan.kind,inputKeys:Object.keys(plan.input),warnings:plan.warnings});
 }
 await fs.writeFile(path.resolve('实片验收/功能对齐验收/基准图像视频模型真实目录与只读预检验收.json'),JSON.stringify({passed:true,checkedAt:new Date().toISOString(),readOnly:true,noGenerationSubmitted:true,catalogCount:catalog.models.length,results,metadataReads:reads.length,source:'https://api.atlascloud.ai/api/v1/models',scope:'actual public model IDs and Input schema only; no paid task or model-quality claim'},null,2));
 console.log('PASS current public baseline models and valid read-only plans',results.map(result=>result.resolvedModel));
}finally{globalThis.fetch=original;}
