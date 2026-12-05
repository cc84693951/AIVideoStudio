import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {execFileSync} from "node:child_process";
import {TimelineSpecSchema} from "@platform/contracts";
import {exportLocalVideo} from "../packages/agent-interface/src/render-local.js";

const root=path.resolve("实片验收/功能对齐验收");
const timeline=TimelineSpecSchema.parse({
  projectId:"static-images",title:"静态商品图合成验收",scenario:"commerce",aspectRatio:"9:16",fps:30,
  totalDurationSec:2,bgmMood:"none",bgmVolume:0,
  voiceStemPath:path.join(root,"fixture-voice.wav"),
  shots:[{shotId:"hero",role:"hook",headline:"商品图与背景",narration:"原始图片合成",startSec:0,durationSec:2,motionPreset:"hero_float"}],
});
const foreground="data:image/png;base64,"+(await fs.readFile("packages/desktop-app/src/media/pocket.png")).toString("base64");
const background="data:image/jpeg;base64,"+(await fs.readFile("packages/desktop-app/src/media/studio.jpg")).toString("base64");
const started=Date.now();
const result=await exportLocalVideo({timeline,foreground,background,outputRootDir:root});
const metadata=JSON.parse(execFileSync("ffprobe",["-v","error","-count_frames","-select_streams","v:0","-show_entries","stream=nb_read_frames,width,height","-of","json",result.mp4Path],{encoding:"utf8"}));
assert.equal(metadata.streams[0].nb_read_frames,"60");
assert.equal(metadata.streams[0].width,1080);
assert.ok(Date.now()-started<60000,"Short static-image composition must finish within one minute");
await fs.writeFile(path.join(root,"静态商品图渲染验收.json"),JSON.stringify({passed:true,milliseconds:Date.now()-started,result},null,2));
console.log("PASS foreground PNG + background JPEG, finite 60-frame output",Date.now()-started,result.mp4Path);

