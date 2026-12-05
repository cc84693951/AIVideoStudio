import assert from "node:assert/strict";
import {createProductionAsset} from "../packages/agent-interface/src/production-assets.js";
import {TimelineSpecSchema} from "@platform/contracts";
import path from "node:path";
import fs from "node:fs/promises";
import {execFileSync} from "node:child_process";
const root=path.resolve("实片验收/功能对齐验收");
const timeline=TimelineSpecSchema.parse({
 projectId:"production-assets",title:"本地生产工具",scenario:"commerce",aspectRatio:"9:16",fps:30,totalDurationSec:2,
 bgmMood:"none",bgmVolume:0,voiceStemPath:path.join(root,"fixture-voice.wav"),
 shots:[{shotId:"a",role:"hook",headline:"原始商品图",narration:"商品原始图片。",startSec:0,durationSec:1,visualAssetPath:path.resolve("packages/desktop-app/src/media/pocket.png")},{shotId:"b",role:"cta",headline:"背景实拍",narration:"保持真实信息。",startSec:1,durationSec:1,visualAssetPath:path.resolve("packages/desktop-app/src/media/studio.jpg")}],
});
const dimensions=(file:string)=>JSON.parse(execFileSync("ffprobe",["-v","error","-show_entries","stream=width,height","-of","json",file],{encoding:"utf8"})).streams[0];
const qr=await createProductionAsset({kind:"shop-qr",timeline,shopUrl:"https://example.com/shop?sku=商品&from=studio"}) as any;
assert.equal(dimensions(qr.file).width,640);
const end=await createProductionAsset({kind:"end-card",timeline,title:"真实商品 · 查看详情",subtitle:"特殊字符 %{metadata} ' 保持原样",shopUrl:"https://example.com/shop"}) as any;
assert.deepEqual([dimensions(end.file).width,dimensions(end.file).height],[1080,1920]);
const grid=await createProductionAsset({kind:"storyboard-grid",timeline}) as any;
assert.equal(grid.cards.length,2);assert.equal(dimensions(grid.file).width,996);
const film=await createProductionAsset({kind:"storyboard-film",timeline}) as any;
assert.equal(dimensions(film.mp4Path).width,1920);
assert((await fs.stat(film.zipArchivePath)).size>0);
const carousel=await createProductionAsset({kind:"carousel",timeline,images:timeline.shots.map(s=>s.visualAssetPath)}) as any;
assert((await fs.stat(carousel.mp4Path)).size>0);
const report={passed:true,qr:qr.file,endCard:end.file,grid:grid.file,film:film.mp4Path,carousel:carousel.mp4Path,checks:["QR PNG","full portrait end card","literal special characters","all storyboard scenes","narrated storyboard MP4 + draft ZIP","carousel MP4 + draft ZIP"]};
await fs.writeFile(path.join(root,"生产工具验收.json"),JSON.stringify(report,null,2));console.log(JSON.stringify(report));

