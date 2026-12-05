import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {DatabaseSync} from "node:sqlite";
import {randomUUID} from "node:crypto";
import {ScheduleRunner} from "../packages/agent-interface/src/schedule-runner.js";
import {StudioRecordStore} from "../packages/agent-interface/src/project-store.js";
const root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"schedules-"));
const project=JSON.parse(await fs.readFile(path.join(root,"商品工程备份.studio.json"),"utf8")).project;
const store=new StudioRecordStore(directory);store.saveProject({lane:"commerce",value:project});store.close();
const queued=new Map<string,unknown>();let generations=0,judgements=0,failOnce=true;
const enqueue=(request:any)=>{
 queued.set(request.requestId,request);if(failOnce){failOnce=false;throw new Error("fixture: response lost after durable enqueue");}
 return [{id:"job-"+request.requestId,batchId:request.requestId}];
};
const generate=async(_project:any,_lane:any,token:string)=>{assert.equal(token,"fixture-secret");generations++;return {goldenHook:{headline:"原图呈现",narration:"这里展示真实商品。"},shots:[{key:"s",headline:"设计细节",badgeText:"原图",narration:"清晰查看商品设计细节。",durationSec:2}],closingCta:{headline:"查看详情",narration:"查看详情再做选择。"}};};
const review=async(project:any)=>{judgements++;return project;};
const runner=new ScheduleRunner(enqueue,directory,generate,review);
const id=randomUUID(),config={id,lane:"commerce",name:"每日验收",projectKey:"commerce/"+encodeURIComponent(project.sku.skuId),time:"09:00",timezone:"America/Los_Angeles",enabled:true,regenerate:true,stock:false,gatewayToken:"fixture-secret"};
runner.save(config);
assert(!JSON.stringify(runner.list()).includes("fixture-secret"));
await runner.due(new Date("2026-12-02T16:59:00Z"));assert.equal(runner.list().runs.length,0);
await runner.due(new Date("2026-12-02T17:01:00Z"));assert.equal(runner.list().runs.length,1);
assert.equal(runner.list().runs[0].status,"failed");assert.equal(generations,1);
const failed=runner.list().runs[0];await runner.action({id:failed.id,action:"retry"});
for(let i=0;i<100&&runner.list().runs[0].status==="running";i++)await new Promise(r=>setTimeout(r,10));
assert.equal(runner.list().runs[0].status,"queued");assert.equal(generations,1,"Retry must use persisted completed script");
assert.equal(judgements,1,"Resuming after queue failure must not repeat completed review");
assert.equal(queued.size,1,"A lost response must reuse the same queue id");
await runner.due(new Date("2026-12-02T23:00:00Z"));assert.equal(runner.list().runs.length,1);
await runner.due(new Date("2026-12-03T17:01:00Z"));assert.equal(runner.list().runs.length,2);assert.equal(generations,2);
runner.save({...config,enabled:false});
const dstId=randomUUID();runner.save({...config,id:dstId,time:"01:00",regenerate:false,enabled:true});
await runner.due(new Date("2026-11-01T08:30:00Z"));
await runner.due(new Date("2026-11-01T09:30:00Z"));
assert.equal(runner.list().runs.filter(x=>x.scheduleId===dstId).length,1,"DST repeated hour must not generate twice");
runner.close();
for(const file of ["schedules.sqlite","schedules.sqlite-wal"]){const bytes=await fs.readFile(path.join(directory,file)).catch(()=>Buffer.alloc(0));assert(!bytes.includes(Buffer.from("fixture-secret")),"Background credentials must not be stored as plaintext");}
const db=new DatabaseSync(path.join(directory,"schedules.sqlite"));db.prepare("UPDATE schedule_runs SET status='running',owner=999999,stage='queue' WHERE id=?").run(failed.id);db.close();
const restarted=new ScheduleRunner(enqueue,directory,generate,review);
assert.equal(restarted.list().runs.find(x=>x.id===failed.id)?.status,"interrupted");
await restarted.action({id:failed.id,action:"retry"});
for(let i=0;i<100&&restarted.list().runs.find(x=>x.id===failed.id)?.status==="running";i++)await new Promise(r=>setTimeout(r,10));
assert.equal(restarted.list().runs.find(x=>x.id===failed.id)?.status,"queued");assert.equal(generations,2);
restarted.close();
await fs.writeFile(path.join(directory,"report.json"),JSON.stringify({passed:true,checks:["timezone due time","one run per local date","DST duplicate-hour suppression","credential redaction","durable stages","lost enqueue response replay","restart recovery"],fixture:true},null,2));console.log("PASS schedule persistence, DST, stage resume, idempotent queue",directory);

