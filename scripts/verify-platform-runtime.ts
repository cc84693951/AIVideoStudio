import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {platformProtectSync,protectWithKey} from '../packages/security/src/platform-secrets.js';
import {applyBundledRuntime} from '../packages/agent-interface/src/bundled-runtime.js';
import {studioFontFile} from '../packages/core-renderer/src/fonts.js';
import {exportEditableJianyingDraft} from '../packages/core-jianying/src/index.js';
import {TimelineSpecSchema} from '../packages/contracts/src/index.js';

const temporary=await mkdtemp(path.join(os.tmpdir(),'studio-platform-'));
if(process.env.STUDIO_BUNDLED_RUNTIME)applyBundledRuntime();
const key=randomBytes(32),message='platform-fixture-'+randomBytes(16).toString('hex');
const cipher=protectWithKey(message,key);
assert.equal(protectWithKey(cipher,key,true),message);
assert.throws(()=>protectWithKey(cipher,randomBytes(32),true));
const bytes=Buffer.from(cipher.slice(5),'base64');bytes[15]^=1;
assert.throws(()=>protectWithKey('MAC1:'+bytes.toString('base64'),key,true));
// macOS tests its real vault from the final signed Node executable in the app.
// Creating the entry from a different executable here would change Keychain ACLs.
if(process.platform==='win32'){
 const protectedValue=platformProtectSync(message);
 assert.equal(platformProtectSync(protectedValue,true),message);
 assert(!protectedValue.includes(message));
}
const python=process.env.STUDIO_MEDIA_PYTHON??(process.platform==='win32'?'python':'python3');
process.env.STUDIO_STATE_ROOT=path.join(temporary,'state');
execFileSync(python,['-X','utf8','-c','import sys;sys.path.insert(0,sys.argv[1]);import edge_tts,sherpa_onnx,numpy,yt_dlp; print("Portable modules ready")',process.env.STUDIO_MEDIA_MODULES??path.resolve('.local-media')],{stdio:'inherit'});
const ffmpeg=process.env.FFMPEG_BIN??'ffmpeg',ffprobe=process.env.FFPROBE_BIN??'ffprobe';
await writeFile(path.join(temporary,'caption.txt'),'中文字体与视频合成验收');
// Keep the font filename relative so apostrophes and drive letters cannot enter filters.
const {copyFile}=await import('node:fs/promises');await copyFile(studioFontFile(),path.join(temporary,'font.otf'));
const clip=path.join(temporary,'clip.mp4');
execFileSync(ffmpeg,['-hide_banner','-y','-f','lavfi','-i','color=c=blue:s=320x240:r=25','-vf',"drawtext=fontfile=font.otf:textfile=caption.txt:fontcolor=white:fontsize=18:x=8:y=30",'-t','0.4','-c:v','libopenh264','-b:v','500k','-pix_fmt','yuv420p',clip],{cwd:temporary,stdio:['ignore','ignore','pipe']});
const probe=JSON.parse(execFileSync(ffprobe,['-v','error','-show_streams','-of','json',clip],{encoding:'utf8'}));
assert.equal(probe.streams[0].codec_name,'h264');
let asrInference=false;
if(process.platform==='darwin'){
 const voice=path.join(temporary,'silence.wav');
 execFileSync(ffmpeg,['-hide_banner','-y','-f','lavfi','-i','anullsrc=r=16000:cl=mono','-t','0.4','-c:a','pcm_s16le',voice],{stdio:['ignore','ignore','pipe']});
 const {transcribeLocalMedia}=await import('../packages/agent-interface/src/transcribe-local.js');
 const transcript=await transcribeLocalMedia({file:voice});assert(transcript);asrInference=true;
}
const timeline=TimelineSpecSchema.parse({projectId:'platform-smoke',variantId:'main',title:'平台验收',scenario:'commerce',aspectRatio:'9:16',fps:25,totalDurationSec:0.4,bgmMood:'none',bgmVolume:0,plateVideoPath:clip,shots:[{shotId:'one',role:'scene',headline:'中文标题',narration:'测试',startSec:0,durationSec:0.4,motionPreset:'hero_float',visualAssetPath:clip}]});
const draft=exportEditableJianyingDraft({timeline,outputRootDir:temporary,createZipArchive:true});
assert(draft.zipArchivePath);
execFileSync(python,['-c',"import zipfile,sys,json; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; assert any(n.endswith('draft_content.json') for n in z.namelist());print('Editable draft ZIP ready')",draft.zipArchivePath],{stdio:'inherit'});
const result={passed:true,platform:process.platform,arch:process.arch,encryption:true,systemVault:process.platform==='win32'?'passed':'verified-by-packaged-app',tamperRejected:true,pythonModules:true,realH264:true,chineseFont:true,editableDraftZip:true,asrInference,temporary};
const output=process.env.STUDIO_PLATFORM_REPORT;
if(output)await writeFile(output,JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify(result));
