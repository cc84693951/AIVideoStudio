import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {searchLocalLibrary,localLibraryRoots,removeLocalLibraryRoot} from "../packages/agent-interface/src/local-library.js";
import {StockMediaService} from "../packages/agent-interface/src/stock-media.js";
import {TimelineSpecSchema} from "@platform/contracts";
const root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"local-library-"));
process.env.STUDIO_STATE_ROOT=path.join(directory,"state");
const media=path.join(directory,"我的素材");await fs.mkdir(media);
await fs.copyFile("packages/desktop-app/src/media/pocket.png",path.join(media,"商品细节.png"));await fs.copyFile("packages/desktop-app/src/media/studio.jpg",path.join(media,"棚拍场景.jpg"));
await fs.writeFile(path.join(media,"忽略的文档.txt"),"not media");
const found=await searchLocalLibrary({lane:"commerce",directory:media,type:"image"});assert.equal(found.files.length,2);
assert.equal(localLibraryRoots("commerce").length,1);assert.equal(localLibraryRoots("topic").length,0);
assert.equal((await searchLocalLibrary({lane:"commerce",query:"商品"})).files.length,1);
const timeline=TimelineSpecSchema.parse({projectId:"local-fill",scenario:"commerce",title:"本地自动配图",aspectRatio:"9:16",fps:30,totalDurationSec:3,shots:[
 {shotId:"product",role:"hook",headline:"商品原图",narration:"保留原图",startSec:0,durationSec:1,preserveOriginalPixels:true},
 {shotId:"detail",role:"scene",headline:"商品细节",narration:"查看细节",startSec:1,durationSec:1,preserveOriginalPixels:false},
 {shotId:"scene",role:"cta",headline:"棚拍场景",narration:"查看场景",startSec:2,durationSec:1,preserveOriginalPixels:false},
]});
const stock=new StockMediaService();const result=await stock.fillTimeline({timeline,provider:"openverse",useLocal:true});stock.close();
assert.equal(result.assignments[0].file,undefined);assert.equal(result.assignments[1].file,path.join(media,"商品细节.png"));assert.equal(result.assignments[2].file,path.join(media,"棚拍场景.jpg"));
removeLocalLibraryRoot({lane:"commerce",id:found.roots[0].id});assert.equal(localLibraryRoots("commerce").length,0);assert((await fs.stat(media)).isDirectory());
await fs.writeFile(path.join(directory,"report.json"),JSON.stringify({passed:true,checks:["directory persistence","lane isolation","filename search","own assets first","product original skipped","source files preserved"],assignments:result.assignments},null,2));console.log("PASS local library persistence, isolation and prioritized fill",directory);

