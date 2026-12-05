import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {randomUUID} from "node:crypto";
import {execFileSync} from "node:child_process";
import {StudioRecordStore} from "../packages/agent-interface/src/project-store.js";
import {ProjectSnapshotSchema} from "@platform/contracts";

const root=path.resolve("实片验收/功能对齐验收");
const directory=await fs.mkdtemp(path.join(root,"project-store-"));
const backup=JSON.parse(await fs.readFile(path.join(root,"商品工程备份.studio.json"),"utf8"));
const project=ProjectSnapshotSchema.parse(backup.project);
project.sku!.skuId="library/复杂%商品";
project.sku!.productName="持久化工程验收";
const key="commerce/"+encodeURIComponent(project.sku!.skuId);
const store=new StudioRecordStore(directory);
const second=new StudioRecordStore(directory);
const request={lane:"commerce",value:project,requestId:randomUUID(),expectedWorkspaceVersion:0,expectedProjectVersion:0};
const initial=store.saveProject(request);
assert.equal(initial[0].version,1);
const changed={...project,sku:{...project.sku!,productName:"第二窗口版本"}};
second.saveProject({...request,value:changed,requestId:randomUUID(),expectedWorkspaceVersion:1,expectedProjectVersion:1});
assert.throws(()=>store.saveProject({...request,requestId:randomUUID(),expectedWorkspaceVersion:1,expectedProjectVersion:1}));
assert.equal(store.get({lane:"commerce",key})!.value.sku.productName,"第二窗口版本");
store.saveProject(request);
assert.equal(store.get({lane:"commerce",key})!.version,2,"A replay must not overwrite a newer save");
assert.throws(()=>store.saveProject({...request,value:changed}));
assert.throws(()=>store.get({lane:"topic",key}));
store.remove({lane:"commerce",key});
assert.equal(store.get({lane:"commerce",key})!.deleted,true);
assert.equal(store.get({lane:"commerce",key:"commerce"})!.deleted,true);
assert.equal(store.get({lane:"commerce",key})!.version,3);
store.saveProject({...request,value:changed,requestId:randomUUID(),expectedWorkspaceVersion:3,expectedProjectVersion:3});
assert.equal(store.get({lane:"commerce",key})!.version,4);
assert.throws(()=>second.saveProject({...request,requestId:randomUUID(),expectedWorkspaceVersion:1,expectedProjectVersion:1}));
const headers=store.projectHeaders({lane:"commerce"});
assert.equal(headers.length,1);
assert.equal(headers[0].name,"第二窗口版本");
assert.equal(headers[0].value,null);
store.close();second.close();

const input=path.join(directory,"location.json");
await fs.writeFile(input,JSON.stringify({lane:"commerce",key}));
const env={...process.env,STUDIO_STATE_ROOT:directory};
const cli=JSON.parse(execFileSync(process.execPath,["--import","tsx","packages/agent-interface/src/cli.ts","project:get","--input",input],{
  encoding:"utf8",windowsHide:true,env,
}));
assert.equal(cli.value.sku.productName,"第二窗口版本");
const messages=[
  {jsonrpc:"2.0",id:1,method:"initialize",params:{}},
  {jsonrpc:"2.0",id:2,method:"tools/call",params:{name:"platform_project_get",arguments:{lane:"commerce",key}}},
].map(item=>JSON.stringify(item)).join("\n")+"\n";
const mcp=execFileSync(process.execPath,["--import","tsx","packages/agent-interface/src/mcp-server.ts"],{
  encoding:"utf8",windowsHide:true,env,input:messages,
}).trim().split(/\r?\n/).map(line=>JSON.parse(line));
const reply=mcp.find(message=>message.id===2);
assert.equal(JSON.parse(reply.result.content[0].text).value.sku.productName,"第二窗口版本");
await fs.writeFile(path.join(root,"工程存储验收.json"),JSON.stringify({
  passed:true,atomicSave:true,optimisticConcurrency:true,idempotentRequests:true,
  deletedRecordVersions:true,laneIsolation:true,encodedIdentifiers:true,sharedCliMcp:true,
},null,2));
console.log("PASS atomic project save, concurrent edits, idempotent retry, monotonic delete/restore, encoded ids and shared CLI/MCP storage");

