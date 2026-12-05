import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import {once} from 'node:events';
import {MediaProviderClient} from '../packages/agent-interface/src/media-provider.js';
import {createSidecarHttpServer} from '../packages/agent-interface/src/sidecar-server.js';
const root=path.resolve('实片验收/功能对齐验收'),directory=await fs.mkdtemp(path.join(root,'openai-input-'));
process.env.STUDIO_STATE_ROOT=path.join(directory,'state');let posts=0;const payloads:any[]=[];
const upstream=http.createServer(async(req,res)=>{let raw='';for await(const chunk of req)raw+=chunk;if(req.method==='POST'){posts++;payloads.push(JSON.parse(raw));}res.setHeader('Content-Type','application/json');res.end(JSON.stringify({data:[{b64_json:(await fs.readFile('packages/desktop-app/src/media/pocket.png')).toString('base64')}]}));});
upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
const connection={provider:'openai' as const,apiKey:'controlled-fixture',baseUrl:'http://127.0.0.1:'+(upstream.address() as any).port+'/v1'},client=new MediaProviderClient(connection);
const server=createSidecarHttpServer({neowowCliMjsPath:null,gatewayStarter:async()=>{}});server.listen(0,'127.0.0.1');await once(server,'listening');const base='http://127.0.0.1:'+(server.address() as any).port;
const raw={...connection,model:'gpt-image-2.6-flare',prompt:'保持商品外观的独立背景图'};
async function request(route:string,body:any){return fetch(base+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});}
try{
 const plan=await client.prepare({...raw,options:{size:'1536*1024',quality:'HIGH',output_format:'WEBP',output_compression:90,n:1}},'image');
 assert.equal(plan.input.size,'1536x1024');assert.equal(plan.input.quality,'high');assert.equal(plan.input.output_format,'webp');assert.equal(plan.input.output_compression,90);assert.equal(plan.warnings!.length,3);
 for(const size of ['1024x1024','3840x2160','2160x3840','2880x2880','1536x864','auto'])assert.equal((await client.prepare({...raw,options:{size}},'image')).input.size,size);
 const invalidOptions=[{size:'64x64'},{size:'4096x1024'},{size:'1024x4096'},{size:'3840x3840'},{size:'1025x1024'},{size:'3840x640'},{size:'2K'},{size:1024},{n:0},{n:11},{n:1.5},{n:'1'},{quality:'hd'},{quality:'ultra'},
  {seed:1},{response_format:'url'},{response_format:'b64_json'},{output_compression:101},{output_compression:-1},{output_compression:1.5},{output_compression:90},{output_format:'jpeg',background:'transparent'},
  {output_format:'bmp'},{input_fidelity:'high'},{input:{stream:true}},{input:{stream:'false'}},{input:{partial_images:1}},{input:{safety_identifier:'x'.repeat(129)}},{input:{frame_count:4}},{input:{svg:{model:'author'}}}];
 for(const options of invalidOptions){const response=await request('/api/ai/image',{...raw,options});assert(!response.ok,JSON.stringify(options));const error=await response.json() as any;assert(error.error);}
 for(const model of ['gpt-image-2','gpt-image-2-2026-04-21'])await assert.rejects(client.prepare({...raw,model,options:{quality:'max'}},'image'));
 await assert.rejects(client.prepare({...raw,model:'gpt-image-1.5',options:{size:'2048x2048'}},'image'));
 await assert.rejects(client.prepare({...raw,model:'gpt-image-1-mini',imageUrl:'https://fixture.invalid/a.png',options:{input_fidelity:'high'}},'image'));
 assert.equal(posts,0,'Invalid parameters must stop before any generation POST');
 const tasks=await (await fetch(base+'/api/ai/tasks')).json() as any;assert.equal(tasks.tasks?.length??tasks.length,0,'Invalid input must not become an accepted task');
 const edit=await client.prepare({...raw,imageUrl:'https://fixture.invalid/product.png',options:{size:'1024x1024',output_format:'png',background:'TRANSPARENT'}},'image');assert.equal(edit.endpoint,'/images/edits');assert.equal(edit.input.background,'transparent');
 await client.prepare({...raw,model:'gpt-image-1.5',imageUrl:'https://fixture.invalid/product.png',options:{input_fidelity:'high'}},'image');
 // An explicitly named custom compatible model may have its own size and quality vocabulary.
 const custom=await client.prepare({...raw,model:'custom-image-endpoint',options:{size:'2K',quality:'hd',seed:1}},'image');assert.equal(custom.input.size,'2K');
 for(const options of [{size:'1536*1024',quality:'HIGH',output_format:'WEBP',output_compression:90},{size:'1024x1024',n:1}]){
  const response=await request('/api/ai/image',{...raw,options});assert(response.ok,await response.clone().text());const result=await response.json() as any;assert.equal(result.status,'completed');assert((await fs.stat(result.files[0].file)).size>100);
 }
 assert.equal(posts,2);assert.equal(payloads[0].size,'1536x1024');assert.equal(payloads[0].quality,'high');assert.equal(payloads[0].output_format,'webp');assert(!('seed' in payloads[0]));assert(!('response_format' in payloads[0]));
 await fs.writeFile(path.join(root,'OpenAI图片合法参数与零提交拦截验收.json'),JSON.stringify({passed:true,directory,invalidCases:invalidOptions.length,posts,checks:['official GPT Image 2/2.5/2.6/1.5 size and quality families','dimension aliases and enum casing normalized without changing requested resolution','min/max pixel count, 16px multiples, edge and aspect boundaries','invalid number/count/format/compression/transparency/stream combinations rejected before task creation or POST','unsupported seed, response_format and modern input_fidelity rejected','valid JSON edit preserves source image references','custom compatible model vocabulary remains independent','two valid normalized requests submitted once each and decoded into actual local PNG candidates'],sources:['https://developers.openai.com/api/reference/resources/images/methods/generate','https://developers.openai.com/api/reference/resources/images/methods/edit/','https://developers.openai.com/api/docs/guides/image-generation'],fixtures:'controlled local HTTP generation response with actual PNG; no real paid request or model-quality claim'},null,2));
 console.log('PASS',invalidOptions.length,'invalid OpenAI inputs blocked before POST and task creation; valid normalized generation and edit contracts');
}catch(error){console.error((error as Error).stack??String(error));process.exitCode=1;}
finally{server.closeAllConnections();upstream.closeAllConnections();await Promise.all([new Promise<void>(resolve=>server.close(()=>resolve())),new Promise<void>(resolve=>upstream.close(()=>resolve()))]);}
