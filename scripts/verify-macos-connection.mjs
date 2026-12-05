// Isolated CI fixture: inspect only the packaged app's own encryption entry.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createDecipheriv,createHmac,randomBytes,randomUUID} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
const require=createRequire(import.meta.url),payload=process.argv[2],work=process.argv[3];
const {Entry}=require(path.join(payload,'node_modules/@napi-rs/keyring'));
const key=Buffer.from(new Entry('com.studioplatform.videostudio','local-data-encryption-v1').getPassword(),'base64');
const record=JSON.parse(fs.readFileSync(path.join(process.env.STUDIO_STATE_ROOT,'native-connection.json'),'utf8'));
assert(record.protectedConnection.startsWith('MAC1:'));
const bytes=Buffer.from(record.protectedConnection.slice(5),'base64'),decipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));
decipher.setAuthTag(bytes.subarray(12,28));
const connection=JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString());
assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(connection.sidecarUrl));
const challenge=randomBytes(32).toString('hex'),health=await (await fetch(connection.sidecarUrl+'/health?challenge='+challenge)).json();
assert.equal(health.connectionProof,createHmac('sha256',connection.capability).update(challenge).digest('hex'));
assert.equal(health.pid,connection.pid);assert.equal(health.instanceId,connection.instanceId);
// The native WebKit window must independently reach the setup endpoint. Node
// requests here omit Origin and cannot satisfy this observation.
let nativeWebviewConnected=false;
for(let attempt=0;attempt<600;attempt++){
 const status=await(await fetch(connection.sidecarUrl+'/health')).json();
 if(status.ciWebviewReady===true){nativeWebviewConnected=true;break;}
 await new Promise(resolve=>setTimeout(resolve,100));
}
assert(nativeWebviewConnected,'Native WebKit frontend did not reach its own local setup service');
async function api(route,body){
 const response=await fetch(connection.sidecarUrl+route,{method:body?'POST':'GET',headers:{'Content-Type':'application/json','X-Studio-Local-Auth':connection.capability},...(body?{body:JSON.stringify(body)}:{})});
 const value=await response.json();assert(response.ok,JSON.stringify(value));return value;
}
const setup=await api('/v1/setup/status');assert(setup.coreReady&&setup.runtime.tools.every(tool=>tool.ready));
assert.equal((await api('/api/ad-template/catalog')).templates.length,391);
const motion=await api('/v1/production/element',{kind:'title',text:'中文原生出片验收',aspect:'1:1',duration:0.5});
assert(motion);
const jobs=await api('/v1/batch',{requestId:randomUUID(),items:[{timeline:{projectId:'macos-cleanup-'+randomUUID(),title:'原生退出清理',scenario:'commerce',aspectRatio:'9:16',fps:60,totalDurationSec:300,bgmMood:'none',bgmVolume:0,voiceStemPath:path.join(work,'voice.wav'),shots:[{shotId:'long',role:'scene',headline:'',narration:'退出清理验收',startSec:0,durationSec:300,visualAssetPath:path.join(work,'fixture.png'),motionPreset:'hero_float',preserveOriginalPixels:true}]}}]});
assert(Array.isArray(jobs)&&jobs.length);
console.log(JSON.stringify({coreReady:true,nativeWebviewConnected,pid:connection.pid,sidecarUrl:connection.sidecarUrl,recipeCount:391,motionRendered:true,longJobQueued:true}));
