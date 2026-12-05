import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import {once} from 'node:events';
import {execFile,execFileSync} from 'node:child_process';
import {promisify} from 'node:util';
import {MediaProviderClient} from '../packages/agent-interface/src/media-provider.js';
import {createSidecarHttpServer} from '../packages/agent-interface/src/sidecar-server.js';
import {applyBundledRuntime} from '../packages/agent-interface/src/bundled-runtime.js';
import {softwareH264Options} from '../packages/core-renderer/src/h264-software.js';
const root=path.resolve('实片验收/功能对齐验收'),directory=await fs.mkdtemp(path.join(root,'ark-input-'));
process.env.STUDIO_STATE_ROOT=path.join(directory,'state');process.env.STUDIO_EXPORT_ROOT=path.join(directory,'outputs');process.env.STUDIO_BUNDLED_RUNTIME=path.resolve('packages/desktop-app/src-tauri/resources/sidecar/runtime');applyBundledRuntime();
const clip=path.join(directory,'fixture.mp4');execFileSync(process.env.FFMPEG_BIN!,['-v','error','-nostdin','-y','-f','lavfi','-i','color=c=blue:s=180x320:r=15:d=0.4',...softwareH264Options(),'-pix_fmt','yuv420p',clip],{windowsHide:true});
let posts=0,upstreamBase='';let payload:any;
const upstream=http.createServer(async(req,res)=>{let raw='';for await(const chunk of req)raw+=chunk;if(req.url==='/fixture.mp4'){res.setHeader('Content-Type','video/mp4');res.end(await fs.readFile(clip));return;}res.setHeader('Content-Type','application/json');if(req.method==='POST'){posts++;payload=JSON.parse(raw);res.end(JSON.stringify({id:'original-ark-audio',status:'queued'}));}else res.end(JSON.stringify({id:'original-ark-audio',status:'succeeded',content:{video_url:upstreamBase+'/fixture.mp4'}}));});
upstream.listen(0,'127.0.0.1');await once(upstream,'listening');upstreamBase='http://127.0.0.1:'+(upstream.address() as any).port;
const connection={provider:'volcengine' as const,baseUrl:upstreamBase+'/api/v3',apiKey:'controlled-fixture'},client=new MediaProviderClient(connection),raw={...connection,model:'doubao-seedance-2-5-fixture',prompt:'保持连续环境画面，不生成人声。'};
const server=createSidecarHttpServer({neowowCliMjsPath:null,gatewayStarter:async()=>{},mediaPollIntervalMs:0});server.listen(0,'127.0.0.1');await once(server,'listening');const base='http://127.0.0.1:'+(server.address() as any).port;
async function api(route:string,body?:any,method=body?'POST':'GET'){const response=await fetch(base+route,{method,headers:body?{'Content-Type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined});const value=await response.json() as any;assert(response.ok,JSON.stringify(value));return value;}
const image='https://fixture.invalid/reference.png',video='https://fixture.invalid/reference.mp4',audio='https://fixture.invalid/reference.wav';
try{
 const first=await client.prepare({...raw,imageUrl:image,lastImageUrl:image,options:{resolution:'720P',duration:5}},'video');assert.equal(first.input.ratio,'adaptive');assert.equal(first.input.resolution,'720p');assert.deepEqual(first.input.content.slice(1).map((item:any)=>item.role),['first_frame','last_frame']);
 const onlyAudio=await client.prepare({...raw,referenceAudioUrls:[audio]},'video');assert.equal(onlyAudio.mode,'audio-to-video');assert.equal(onlyAudio.input.content[1].role,'reference_audio');
 const edit=await client.prepare({...raw,referenceVideoUrls:[video],options:{input:{omni_reference_task_type:'edit'}}},'video');assert.equal(edit.input.ratio,'adaptive');assert.equal(edit.input.duration,-1);
 const maximum=await client.prepare({...raw,referenceImageUrls:Array(30).fill(image),referenceVideoUrls:Array(10).fill(video),referenceAudioUrls:Array(10).fill(audio),options:{duration:30,resolution:'4K',ratio:'9:16'}},'video');assert.equal(maximum.input.resolution,'4k');assert.equal(maximum.input.content.length,51);
 const v20={...raw,model:'doubao-seedance-2-0-260128'};
 const invalid=[{...raw,imageUrl:image,options:{ratio:'9:16'}},{...raw,imageUrl:image,referenceVideoUrls:[video]},
  {...raw,referenceAudioUrls:[audio],options:{duration:31}},{...raw,options:{duration:3}},{...raw,options:{duration:4.5}},
  {...raw,model:'doubao-seedance-2-5-flash-fixture',referenceImageUrls:Array(11).fill(image)},
  {...raw,model:'doubao-seedance-2-5-flash-fixture',referenceVideoUrls:Array(6).fill(video)},
  {...raw,model:'doubao-seedance-2-5-flash-fixture',options:{resolution:'1080p'}},
  {...v20,referenceAudioUrls:[audio]},{...v20,referenceImageUrls:Array(10).fill(image)},
  {...v20,referenceVideoUrls:Array(4).fill(video)},{...v20,options:{duration:16}},
  {...v20,model:'doubao-seedance-2-0-mini-260615',options:{resolution:'4k'}},
  {...raw,options:{generate_audio:'true'}},{...raw,options:{input:{watermark:'false'}}},
  {...raw,options:{resolution:'2k'}},{...raw,options:{ratio:'2:1'}},
  {...raw,options:{input:{omni_reference_task_type:'edit'}}},
  {...raw,referenceVideoUrls:[video],options:{duration:5,input:{omni_reference_task_type:'edit'}}},
  {...raw,referenceVideoUrls:[video],options:{ratio:'1:1',input:{omni_reference_task_type:'extend'}}},
  {...v20,referenceVideoUrls:[video],options:{input:{omni_reference_task_type:'edit'}}},
 ];
 for(const request of invalid){const response=await fetch(base+'/api/ai/video',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(request)});assert(!response.ok,JSON.stringify(request));}
 assert.equal(posts,0);const tasks=await api('/api/ai/tasks');assert.equal(tasks.tasks?.length??tasks.length,0);
 const project=await api('/api/project',{productName:'方舟参考模式'}),saved=await api('/api/ai/settings',{...connection,name:'隔离方舟配置'});
 const ui=await promisify(execFile)('python',['-X','utf8','scripts/verify-ark-video-ui.py'],{windowsHide:true,encoding:'utf8',timeout:150000,env:{...process.env,PYTHONUTF8:'1',STUDIO_FIXTURE_BASE:base,STUDIO_FIXTURE_PROJECT:project.id,STUDIO_FIXTURE_CONNECTION:saved.id,STUDIO_FIXTURE_DIRECTORY:directory}});process.stdout.write(ui.stdout);process.stderr.write(ui.stderr);assert.equal(posts,0);
 const request={...raw,referenceAudioUrls:[audio],requestId:'ark-audio-only',projectId:project.id,shotId:1};const accepted=await api('/api/ai/video',request);assert.equal(posts,1);const completed=await api('/api/ai/status',{...request,rowId:accepted.id});assert.equal(completed.status,'completed');assert((await fs.stat(completed.files[0].file)).size>1000);assert.equal(payload.content[1].role,'reference_audio');
 await api('/api/ai/video',request);assert.equal(posts,1);
 await fs.writeFile(path.join(root,'方舟2.0与2.5参数及音频参考验收.json'),JSON.stringify({passed:true,directory,invalidCases:invalid.length,upstreamPosts:posts,checks:['native Seedance 2.0/2.5/flash/fast/mini reference counts and resolution/duration families','first/last and omni modes reject illegal mixtures','2.5 audio-only references accepted while 2.0 audio-only is rejected','2.5 first/last and edit/extend preserve source ratio with adaptive','edit retains original duration through -1 and rejects explicit incompatible values','21 illegal cases create zero tasks and zero upstream POST','actual UI audio-only and single-image plus audio use correct roles and normalize casing','English input choice and reference fields retained','one controlled asynchronous request completes into a decoded real local MP4 and operation replay does not resubmit'],sources:['https://docs.volcengine.com/docs/ark/create-video-generation-task-api?lang=zh','https://docs.byteplus.com/en/docs/modelark/seedance-2-5'],fixtures:'controlled native model family IDs and HTTP service with local FFmpeg fixture; no real video generation or paid request'},null,2));
 console.log('PASS Ark model-family limits, audio-only/mixed references, real UI and single controlled async task');
}catch(error){process.stderr.write((error as any).stderr??(error as Error).stack??String(error));process.exitCode=1;}
finally{server.closeAllConnections();upstream.closeAllConnections();await Promise.all([new Promise<void>(resolve=>server.close(()=>resolve())),new Promise<void>(resolve=>upstream.close(()=>resolve()))]);}
