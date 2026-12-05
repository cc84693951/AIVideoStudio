import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { TimelineSpecSchema } from "@platform/contracts";
import { createSidecarHttpServer } from "../packages/agent-interface/src/sidecar-server.js";
import { exportLocalVideo } from "../packages/agent-interface/src/render-local.js";

const root=path.resolve("实片验收/功能对齐验收");
process.env.STUDIO_EXPORT_ROOT=path.join(root,"stream-outputs");
const timeline=TimelineSpecSchema.parse({
  projectId:"stream-check",title:"播放器验收",scenario:"topic",aspectRatio:"1:1",fps:30,
  totalDurationSec:1,bgmMood:"none",bgmVolume:0,voiceStemPath:path.join(root,"fixture-voice.wav"),
  shots:[{shotId:"s1",role:"hook",headline:"完整音轨",narration:"测试音轨",startSec:0,durationSec:1}],
});
const result=await exportLocalVideo({timeline});
assert.equal(result.totalDurationSec,2,"Existing narration must not be truncated");
const source=await fs.readFile(result.mp4Path);
const server=createSidecarHttpServer();
await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve));
const address=server.address() as {port:number};
const url="http://127.0.0.1:"+address.port+"/v1/delivery/video?source="+encodeURIComponent(result.mp4Path);
try{
  let response=await fetch(url,{headers:{range:"bytes=0-127"}});
  assert.equal(response.status,206);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()),source.subarray(0,128));
  response=await fetch(url,{headers:{range:"bytes=-128"}});
  assert.deepEqual(Buffer.from(await response.arrayBuffer()),source.subarray(-128));
  response=await fetch(url,{method:"HEAD"});
  assert.equal(Number(response.headers.get("content-length")),source.length);
  response=await fetch(url,{headers:{range:"bytes=99999999999-"}});
  assert.equal(response.status,416);
  response=await fetch(url);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()),source);
  const subtitle=await fs.readFile(result.subtitlePath,"utf8");
  assert.ok(subtitle.includes("-->"));
  await fs.writeFile(path.join(root,"成片播放与音轨完整性验收.json"),JSON.stringify({passed:true,result},null,2));
  console.log("PASS full and partial playback, suffix byte ranges, HEAD, invalid ranges, SRT output and narration preservation");
}finally{
  await new Promise<void>(resolve=>server.close(()=>resolve()));
}

