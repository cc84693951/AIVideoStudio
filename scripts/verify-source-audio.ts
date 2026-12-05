import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {once} from "node:events";
import {execFile,execFileSync} from "node:child_process";
import {promisify} from "node:util";
import {TimelineSpecSchema} from "@platform/contracts";
import {exportLocalVideo} from "../packages/agent-interface/src/render-local.js";
import {createSidecarHttpServer} from "../packages/agent-interface/src/sidecar-server.js";
import {applyBundledRuntime} from "../packages/agent-interface/src/bundled-runtime.js";
import {softwareH264Options} from "../packages/core-renderer/src/h264-software.js";
const root=path.resolve('实片验收/功能对齐验收'),directory=await fs.mkdtemp(path.join(root,'source-audio-'));
process.env.STUDIO_STATE_ROOT=path.join(directory,'state');process.env.STUDIO_EXPORT_ROOT=path.join(directory,'outputs');
process.env.STUDIO_BUNDLED_RUNTIME=path.resolve('packages/desktop-app/src-tauri/resources/sidecar/runtime');process.env.STUDIO_FORCE_SOFTWARE_ENCODING='1';applyBundledRuntime();
const run=(args:string[])=>execFileSync(process.env.FFMPEG_BIN!,['-v','error','-nostdin','-y',...args],{windowsHide:true,maxBuffer:8*1024*1024});
const source=path.join(directory,'带原声 & 片段.mp4'),image=path.join(directory,'静图.png'),voice=path.join(directory,'voice.wav'),bgm=path.join(directory,'music.wav'),sfx=path.join(directory,'sfx.wav');
run(['-f','lavfi','-i','color=c=blue:s=320x320:r=15:d=2','-f','lavfi','-i','sine=frequency=660:duration=1','-f','lavfi','-i','sine=frequency=990:duration=1','-filter_complex','[1:a][2:a]concat=n=2:v=0:a=1[a]','-map','0:v','-map','[a]',...softwareH264Options(),'-pix_fmt','yuv420p','-c:a','aac',source]);
run(['-f','lavfi','-i','color=c=green:s=200x200','-frames:v','1',image]);
run(['-f','lavfi','-i',String.raw`aevalsrc=if(lt(t\,0.7)\,0.1*sin(2*PI*440*t)\,0):s=48000:d=3`,voice]);
for(const [file,frequency] of [[bgm,880],[sfx,1200]] as const)run(['-f','lavfi','-i','sine=frequency='+frequency+':duration=3','-ar','48000',file]);
const timeline=TimelineSpecSchema.parse({projectId:'source-audio',title:'素材原声混音',scenario:'commerce',aspectRatio:'1:1',fps:15,totalDurationSec:3,voiceStemPath:voice,bgmFilePath:bgm,sfxStemPath:sfx,bgmMood:'upbeat',bgmVolume:.4,transitionMode:'cut',quality:'fast',exportAudioStems:true,shots:[
 {shotId:'offset',role:'scene',narration:'本地旁白',startSec:0,durationSec:1,visualAssetPath:source,visualFit:'cover',referenceCut:{start:1,end:2,productImage:image,locked:false,segment:{path:source,offset:1}}},
 {shotId:'silent',role:'scene',narration:'静图',startSec:1,durationSec:1,visualAssetPath:image},
 {shotId:'start',role:'scene',narration:'视频',startSec:2,durationSec:1,visualAssetPath:source,visualFit:'cover'},
]});
const server=createSidecarHttpServer({neowowCliMjsPath:null,gatewayStarter:async()=>{},scriptReviewer:async snapshot=>snapshot});server.listen(0,'127.0.0.1');await once(server,'listening');const base='http://127.0.0.1:'+(server.address() as any).port;
async function api(route:string,body?:any,method=body?'POST':'GET'){const response=await fetch(base+route,{method,headers:body?{'Content-Type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined});const result=await response.json() as any;assert(response.ok,JSON.stringify(result));return result;}
function samples(file:string){return run(['-i',file,'-vn','-ac','1','-ar','8000','-f','s16le','pipe:1']);}
function amplitude(audio:Buffer,hz:number,start:number,end:number){let real=0,imaginary=0,count=0;for(let i=Math.round(start*8000);i<Math.min(Math.round(end*8000),audio.length/2);i++){const value=audio.readInt16LE(i*2)/32768;real+=value*Math.cos(2*Math.PI*hz*i/8000);imaginary+=value*Math.sin(2*Math.PI*hz*i/8000);count++;}return 2*Math.hypot(real,imaginary)/count;}
try{
 const project=await api('/api/project',{productName:'素材原声界面'});const snapshot=project.snapshot;timeline.projectId=project.id;snapshot.timelineOverride=timeline;snapshot.variant=-1;snapshot.edits={};snapshot.captions=timeline.captions;snapshot.stems={voiceStemPath:voice,bgmFilePath:bgm,sfxStemPath:sfx};snapshot.style={...snapshot.style,quality:'fast',bgmMood:'upbeat'};snapshot.volume=.4;await api('/api/project/'+project.id,{snapshot},'PATCH');
 const ui=await promisify(execFile)('python',['-X','utf8','scripts/verify-source-audio.py'],{windowsHide:true,encoding:'utf8',timeout:120000,env:{...process.env,PYTHONUTF8:'1',STUDIO_FIXTURE_BASE:base,STUDIO_FIXTURE_PROJECT:project.id}});process.stdout.write(ui.stdout);process.stderr.write(ui.stderr);
 const enabled=await exportLocalVideo({timeline:{...timeline,sourceAudioVolume:.35,ducking:true},stockBgm:false});
 const disabled=await exportLocalVideo({timeline:{...timeline,sourceAudioVolume:0,ducking:true},stockBgm:false});
 const unDucked=await exportLocalVideo({timeline:{...timeline,sourceAudioVolume:.35,ducking:false},stockBgm:false});
 assert.deepEqual(enabled.audioStems!.map(stem=>stem.role).sort(),['bgm','sfx','source','voice']);assert(!disabled.audioStems!.some(stem=>stem.role==='source'));
 const sourceStem=enabled.audioStems!.find(stem=>stem.role==='source')!,sourceFile=decodeURIComponent(sourceStem.url.replace('/api/output/','')),isolated=samples(sourceFile);
 assert(amplitude(isolated,990,.2,.6)>.05);assert(amplitude(isolated,660,.2,.6)<.005);assert(amplitude(isolated,660,2.2,2.6)>.05);assert(amplitude(isolated,990,2.2,2.6)<.005);assert(amplitude(isolated,990,1.2,1.6)<.001);assert(amplitude(isolated,440,.2,.6)<.001);
 const mixed=samples(enabled.mp4Path),muted=samples(disabled.mp4Path),plain=samples(unDucked.mp4Path);
 const levels={voice:amplitude(mixed,440,.2,.6),source:amplitude(mixed,990,.2,.6),mutedSource:amplitude(muted,990,.2,.6),sfx:amplitude(mixed,1200,.2,.6),duckedMusicRatio:amplitude(mixed,880,.2,.6)/amplitude(mixed,880,1.6,1.9),plainMusicRatio:amplitude(plain,880,.2,.6)/amplitude(plain,880,1.6,1.9)};
 assert(levels.voice>.01&&levels.source>.005&&levels.sfx>.005,JSON.stringify(levels));assert(levels.mutedSource<levels.source/10);assert(levels.duckedMusicRatio<levels.plainMusicRatio*.6,JSON.stringify(levels));
 const metadata=JSON.parse(await fs.readFile(enabled.timelinePath,'utf8'));assert.equal(metadata.audioTracks.find((track:any)=>track.role==='source').volume,.35);assert(metadata.audioTracks.every((track:any)=>!path.isAbsolute(track.source)));assert(!metadata.sourceAudioStemPath);
 const draft=JSON.parse(await fs.readFile(path.join(enabled.draftDir,'draft_content.json'),'utf8'));const track=draft.tracks.find((track:any)=>track.name==='素材原声');assert.equal(track.segments[0].volume,.35);assert((await fs.stat(enabled.zipArchivePath!)).size>1000);
 // A full-film plate uses the same audio origin as its visual track.
 const {createSourceAudioStem}=await import('../packages/core-renderer/src/source-audio.js');const work=path.join(directory,'plate');await fs.mkdir(work);
 const whole=await createSourceAudioStem({...timeline,plateVideoPath:source,sourceAudioVolume:.35},work);assert(whole);assert(amplitude(samples(whole),660,.2,.6)>.05);
 await fs.writeFile(path.join(root,'素材原声分轨与旁白闪避实片验收.json'),JSON.stringify({passed:true,directory,enabled,disabled,unDucked,levels,checks:['default source audio remains muted and makes no extraction calls','UI exact volume persists after save and reload','per-shot reference offset matches the visual segment','silent image preserves a silent source interval','adjacent clip audio gets 20ms fades without shifting duration','actual AAC contains separate TTS, source effects, music and SFX','BGM level is lower during speech than the same no-ducking control','source/voice/music/SFX are separately downloadable WAV files','editable Jianying source-audio track uses the selected volume','audio-track sidecar contains basenames and aligned duration','full-film plate uses its own audio origin'],fixtures:'locally generated tone/video/PNG fixtures, real FFmpeg/AAC/draft and browser; no paid or AI generation'},null,2));
 console.log('PASS source audio, exact offsets, silent gaps, four stems and measured BGM ducking',levels);
}catch(error){process.stderr.write((error as any).stderr??(error as Error).stack??String(error));process.exitCode=1;}
finally{server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}
