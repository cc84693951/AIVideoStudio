import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {once} from "node:events";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {TimelineSpecSchema, narrationInput, invalidateStaleNarration} from "@platform/contracts";
import {savedTimeline,shotEditKey} from "../packages/agent-interface/src/project-timeline.js";
import {createSidecarHttpServer} from "../packages/agent-interface/src/sidecar-server.js";
import {transcribeLocalMedia} from "../packages/agent-interface/src/transcribe-local.js";
import {applyBundledRuntime} from "../packages/agent-interface/src/bundled-runtime.js";

const execute=promisify(execFile),root=path.resolve('实片验收/功能对齐验收');
const directory=await fs.mkdtemp(path.join(root,'narration-binding-'));
process.env.STUDIO_STATE_ROOT=path.join(directory,'state');
process.env.STUDIO_EXPORT_ROOT=path.join(directory,'outputs');
process.env.STUDIO_BUNDLED_RUNTIME=path.resolve('packages/desktop-app/src-tauri/resources/sidecar/runtime');
process.env.STUDIO_FORCE_SOFTWARE_ENCODING='1';
applyBundledRuntime();
const fixture=JSON.parse(await fs.readFile(path.join(root,'便携运行口播夹具.json'),'utf8'));
const words=JSON.parse(await fs.readFile(fixture.wordFile,'utf8'));
const server=createSidecarHttpServer({neowowCliMjsPath:null,gatewayStarter:async()=>{},scriptReviewer:async snapshot=>snapshot});
server.listen(0,'127.0.0.1');await once(server,'listening');
const base='http://127.0.0.1:'+(server.address() as any).port;
async function api(route:string,body?:any,method=body?'POST':'GET'){
 const response=await fetch(base+route,{method,headers:body?{'Content-Type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined});
 const result=await response.json() as any;assert(response.ok,JSON.stringify(result));return result;
}
try{
 const project=await api('/api/project',{productName:'配音来源验证'});
 await api('/api/project/'+project.id+'/import-script',{script:fixture.text,title:'配音来源验证'});
 const snapshot=(await api('/api/project/'+project.id)).snapshot;
 const duration=4;
 const original=TimelineSpecSchema.parse({...snapshot.timelineOverride,totalDurationSec:duration,voice:'zh-CN-XiaoxiaoNeural',voiceRate:1,
  shots:[{...snapshot.timelineOverride.shots[0],narration:fixture.text,startSec:0,durationSec:duration}],
  voiceStemPath:fixture.voiceFile,captions:[{id:'bound',text:fixture.text,startSec:0,endSec:duration,words}],overlays:[]});
 original.voiceBinding={file:fixture.voiceFile,input:narrationInput(original)};
 snapshot.timelineOverride=original;snapshot.variant=-1;snapshot.edits={};snapshot.captions=original.captions;
 snapshot.stems={voiceStemPath:fixture.voiceFile,voiceBinding:original.voiceBinding};
 snapshot.style={...snapshot.style,voice:original.voice,voiceRate:1,bgmMood:'none',quality:'fast'};snapshot.volume=0;
 assert.equal(savedTimeline(snapshot,'commerce').voiceStemPath,fixture.voiceFile);
 const cases=[
  {...original,shots:[{...original.shots[0],narration:'另一段内容。'}]},
  {...original,shots:[{...original.shots[0],durationSec:5}],totalDurationSec:5},
  {...original,voice:'zh-CN-YunxiNeural'},
  {...original,voiceRate:1.25},
  {...original,shots:[{...original.shots[0],voice:'zh-CN-YunyangNeural'}]},
  {...original,shots:[{...original.shots[0],voiceRate:1.4}]},
  {...original,fps:24},
 ];
 for(const candidate of cases){const result=invalidateStaleNarration(candidate);assert(!result.voiceStemPath);assert(!result.voiceBinding);assert(result.captions.every(cue=>!cue.words.length));}
 const visualOnly={...original,shots:[{...original.shots[0],headline:'只改画面标题',visualAssetPath:'C:/independent.png'}]};
 assert.equal(invalidateStaleNarration(visualOnly).voiceStemPath,fixture.voiceFile);
 const imported=path.join(directory,'manual.wav');await fs.copyFile(fixture.voiceFile,imported);
 assert.equal(invalidateStaleNarration({...original,voiceStemPath:imported}).voiceStemPath,imported);
 assert.equal(invalidateStaleNarration({...original,voiceBinding:undefined,voice:'zh-CN-YunxiNeural'}).voiceStemPath,fixture.voiceFile);
 // Effective per-shot overrides take precedence over the global voice and rate.
 const overridden={...original,shots:[{...original.shots[0],voice:'zh-CN-XiaoxiaoNeural',voiceRate:1}]};
 assert.equal(invalidateStaleNarration({...overridden,voice:'zh-CN-YunxiNeural',voiceRate:1.5}).voiceStemPath,fixture.voiceFile);
 await api('/api/project/'+project.id,{snapshot},'PATCH');
 const ui=await execute('python',['-X','utf8','scripts/verify-narration-binding.py'],{windowsHide:true,timeout:120000,encoding:'utf8',env:{...process.env,PYTHONUTF8:'1',STUDIO_FIXTURE_BASE:base,STUDIO_FIXTURE_PROJECT:project.id}});
 process.stdout.write(ui.stdout);process.stderr.write(ui.stderr);
 const changed=(await api('/api/project/'+project.id)).snapshot;
 const current=savedTimeline(changed,'commerce');assert(!current.voiceStemPath);assert.equal(current.captions[0].text,'欢迎体验全新的语音内容。');
 const result=await api('/api/project/'+project.id+'/compose',{stockBgm:false});
 const timeline=JSON.parse(await fs.readFile(result.timelinePath,'utf8'));
 assert.equal(timeline.captions[0].text,'欢迎体验全新的语音内容。');
 assert(timeline.captions[0].words.length>3);assert(timeline.captions[0].words.every((word:any)=>word.endSec<=timeline.totalDurationSec));
 const recognized=await transcribeLocalMedia({file:result.mp4Path});
 assert(recognized.text.includes('欢迎')&&recognized.text.includes('内容'),recognized.text);
 assert(!recognized.text.includes('商品'),recognized.text);
 const draft=JSON.parse(await fs.readFile(path.join(result.draftDir,'draft_content.json'),'utf8'));
 assert(JSON.stringify(draft).includes('欢迎体验全新的语音内容'));assert(!JSON.stringify(draft).includes(fixture.text));
 await fs.writeFile(path.join(root,'修改台词后真实重配音与字幕同步验收.json'),JSON.stringify({passed:true,directory,projectId:project.id,result,recognized:recognized.text,
  checks:['narration, timing, global and per-shot voice/rate, FPS invalidate only bound synthesized audio','visual-only edits preserve audio','explicit per-shot voice/rate overrides are respected','manual tracks including legacy imports remain independent','real editor edit, notice, save and reload','actual free Edge TTS replaces the previous audio in rendered MP4','bundled FireRed ASR recognizes the new narration rather than the previous script','new measured word boundaries and editable draft captions match the new script'],
  fixtures:'previous free TTS WAV plus actual new free Edge speech, actual MP4/ASR/draft; no paid generation'},null,2));
 console.log('PASS real changed narration:',recognized.text);
}catch(error){process.stderr.write((error as any).stderr??(error as Error).stack??String(error));process.exitCode=1;}
finally{server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}
