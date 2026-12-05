import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {BillingQuoteRequestSchema} from "@platform/contracts";
import {NeowowCliProvider,AUTHORIZED_PAID_DISPATCH_SYMBOL} from "../packages/cloud-gateway/src/providers/neowow-cli-provider.js";
import {loadGatewayConfig} from "../packages/cloud-gateway/src/config.js";
const root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"neowow-cli-protocol-"));
const entry=path.join(directory,"fixture-cli.mjs"),control=path.join(directory,"control.json"),log=path.join(directory,"calls.jsonl");
const before=process.env.STUDIO_CLI_FIXTURE_CONTROL;process.env.STUDIO_CLI_FIXTURE_CONTROL=control;
await fs.writeFile(control,JSON.stringify({source:"server",points:750,log}));
await fs.writeFile(entry,String.raw`import fs from "node:fs";
const args=process.argv.slice(2),control=JSON.parse(fs.readFileSync(process.env.STUDIO_CLI_FIXTURE_CONTROL,"utf8"));
fs.appendFileSync(control.log,JSON.stringify(args)+"\n");
let data={};
if(args[0]==="whoami")data={points:100000,userId:"fixture-account",nickname:"fixture"};
if(args[0]==="project"&&args[1]==="list")data={projects:[{sessionId:"fixture-session",name:"fixture"}]};
if(args[0]==="node"&&args[1]==="create")data={nodeKey:"fixture-"+args[args.indexOf("-t")+1]};
if(args[0]==="gen"){
 if(!args.includes("--dry-run"))throw new Error("Real generation prohibited in fixture");
 data={estimate:{points:control.points,source:control.source},model:{displayName:"Fixture live model"}};
}
console.log(JSON.stringify(data));
`);
const provider=new NeowowCliProvider(loadGatewayConfig({stateDir:directory,neowowCliMjsPath:entry,neowowAllowPaidDispatch:false}));
const request=BillingQuoteRequestSchema.parse({accountId:"fixture",deviceFingerprint:"fixture-device",provider:"neowow",kind:"video_i2v",modelId:"neo-video-2-0",prompt:"fixture scene",resolution:"720p",durationSec:5,canvasSessionId:"fixture-session",referenceImageUrls:["https://media.example/ref.png"],referenceVideoUrls:["https://media.example/ref.mp4"],referenceAudioUrls:["https://media.example/ref.mp3"],referenceDurationSec:4});
const calls=async()=>((await fs.readFile(log,"utf8")).trim().split("\n").map(line=>JSON.parse(line)));
try{
 const quote=await provider.quoteViaLiveDryRun(request);assert.equal(quote.points,750);assert.equal(quote.stagingSessionId,"fixture-session");
 let rows=await calls(),generation=rows.filter(args=>args[0]==="gen");assert.equal(generation.length,1);
 const args=generation[0];for(const flag of ["--universal","--refs-only","--ref-video","--ref-audio","--total-duration","--dry-run"])assert(args.includes(flag));assert.equal(args[args.indexOf("--total-duration")+1],"4");
 assert(!rows.some(args=>args[0]==="project"&&args[1]==="create"));
 await fs.writeFile(control,JSON.stringify({source:"local",points:750,log}));await assert.rejects(()=>provider.quoteViaLiveDryRun(request),/不是后端实扣/);
 await fs.writeFile(control,JSON.stringify({source:"server",points:null,log}));await assert.rejects(()=>provider.quoteViaLiveDryRun(request),/有效预估积分/);
 await fs.writeFile(control,JSON.stringify({source:"server",points:750,log}));
 await assert.rejects(()=>provider.quoteViaLiveDryRun({...request,durationSec:5.5}),/整数秒/);
 await assert.rejects(()=>provider.quoteViaLiveDryRun({...request,resolution:"2K"}),/视频分辨率/);
 await assert.rejects(()=>provider.quoteViaLiveDryRun({...request,referenceDurationSec:undefined}),/总秒数/);
 await provider.quoteViaLiveDryRun({...request,videoMode:"extend"});rows=await calls();const extended=rows.filter(args=>args[0]==="gen"&&args[1]==="video").at(-1);assert(extended.includes("--extend"));assert(!extended.includes("--universal"));assert(extended.includes("--ref-video"));assert(extended.includes("--total-duration"));
 const editRequest={...request,videoMode:"edit" as const,referenceImageUrls:[],referenceAudioUrls:[],referenceDurationSec:5};await provider.quoteViaLiveDryRun(editRequest);rows=await calls();const edited=rows.filter(args=>args[0]==="gen"&&args[1]==="video").at(-1);assert(edited.includes("--edit"));assert(edited.includes("--edit-video"));assert(!edited.includes("--ref-video"));assert(!edited.includes("--total-duration"));assert(!edited.includes("--universal"));
 await assert.rejects(()=>provider.quoteViaLiveDryRun({...editRequest,referenceDurationSec:4}),/实际秒数/);await assert.rejects(()=>provider.quoteViaLiveDryRun({...request,videoMode:"extend",referenceVideoUrls:[]}),/参考视频/);
 await provider.listPublic("video","zh_CN","extend");await provider.listPublic("video","zh_CN","edit");rows=await calls();assert(rows.some(args=>args[0]==="models"&&args.includes("--extend")));assert(rows.some(args=>args[0]==="models"&&args.includes("--edit")));
 const mini=BillingQuoteRequestSchema.parse({...request,kind:"tts_clone",modelId:"fixture-voice",audioEngine:"minimax",referenceImageUrls:[],referenceAudioUrls:[],referenceVideoUrls:[]});
 await provider.quoteViaLiveDryRun(mini);rows=await calls();const audio=rows.filter(args=>args[0]==="gen"&&args[1]==="audio").at(-1);assert(audio.includes("--sound"));assert(!audio.includes("--engine"));
 const seed=BillingQuoteRequestSchema.parse({...mini,audioEngine:"seed",referenceImageUrls:["https://media.example/ref.png"]});await provider.quoteViaLiveDryRun(seed);rows=await calls();assert(rows.filter(args=>args[0]==="gen"&&args[1]==="audio").at(-1).includes("--ref-image"));
 const image=BillingQuoteRequestSchema.parse({...request,kind:"image",modelId:"gpt-image-2.6-flare",resolution:"1K",imageOutputFormat:"gif",imageCount:3,referenceAudioUrls:[],referenceVideoUrls:[]});
 await provider.quoteViaLiveDryRun(image);rows=await calls();let imageArgs=rows.filter(args=>args[0]==="gen"&&args[1]==="image").at(-1);assert.equal(imageArgs[imageArgs.indexOf("--numImages")+1],"3");assert.equal(imageArgs[imageArgs.indexOf("--output-format")+1],"gif");
 await provider.quoteViaLiveDryRun({...image,resolution:"2K",imageOutputFormat:undefined,imageCount:1});rows=await calls();imageArgs=rows.filter(args=>args[0]==="gen"&&args[1]==="image").at(-1);assert.equal(imageArgs[imageArgs.indexOf("--output-format")+1],"jpeg");
 await assert.rejects(()=>provider.quoteViaLiveDryRun({...image,resolution:"2K"}),/1K/);
 await assert.rejects(()=>provider.quoteViaLiveDryRun({...request,prompt:"--dry-run"}),/CLI选项/);
 await assert.rejects(()=>provider.quoteViaLiveDryRun({...request,modelId:"--dry-run"}),/CLI选项/);
 await assert.rejects(()=>provider.quoteViaLiveDryRun({...request,referenceImageUrls:["--dry-run"]}),/CLI选项/);
 await assert.rejects(()=>provider.submitConfirmedJob(request,AUTHORIZED_PAID_DISPATCH_SYMBOL),/PAID_NEOWOW_CALL_BLOCKED/);rows=await calls();assert(rows.filter(args=>args[0]==="gen").every(args=>args.includes("--dry-run")));
 await fs.writeFile(path.join(root,"NeoWoW官方CLI参数适配验收.json"),JSON.stringify({passed:true,directory,cli:"own executable protocol fixture; no official paid calls",checks:["selected canvas reused","universal image/video/audio references","reference total seconds exact","explicit video extension and editing CLI modes, correct per-mode reference flags and catalogs","editing duration must equal actual reference duration","server quote source required","null points rejected","no duration rounding","no resolution fallback","MiniMax sound ID","SeedAudio reference image","paid capability alone cannot bypass disabled switch","all generation invocations dry-run"]},null,2));
 console.log("PASS NeoWoW CLI parameter protocol, live-source validation and paid firewall");
}finally{if(before===undefined)delete process.env.STUDIO_CLI_FIXTURE_CONTROL;else process.env.STUDIO_CLI_FIXTURE_CONTROL=before;}

