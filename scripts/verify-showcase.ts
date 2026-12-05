import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {once} from "node:events";
import {execFile,execFileSync} from "node:child_process";
import {promisify} from "node:util";
import {createSidecarHttpServer} from "../packages/agent-interface/src/sidecar-server.js";
const root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"showcase-"));process.env.STUDIO_STATE_ROOT=path.join(directory,"state");process.env.STUDIO_EXPORT_ROOT=path.join(directory,"outputs");
const server=createSidecarHttpServer({mediaPollIntervalMs:0});server.listen(0,"127.0.0.1");await once(server,"listening");const base="http://127.0.0.1:"+(server.address() as any).port;
async function req(route:string,body?:any){const response=await fetch(base+route,{method:body?"POST":"GET",headers:body?{"Content-Type":"application/json"}:undefined,body:body?JSON.stringify(body):undefined});return {response,data:await response.json() as any};}
try{
 const catalog=(await req("/api/examples")).data;assert.equal(catalog.examples.length,4);assert.deepEqual(new Set(catalog.examples.map((e:any)=>e.lane)),new Set(["commerce","topic"]));
 for(const example of catalog.examples){
  const preview=await fetch(base+example.previewUrl,{headers:{range:"bytes=0-4095"}});assert.equal(preview.status,206);assert.equal(preview.headers.get("content-type"),"video/mp4");assert((await preview.arrayBuffer()).byteLength>100);
  const thumbnail=await fetch(base+example.thumbnailUrl);assert(thumbnail.ok);const original=Buffer.from(await thumbnail.arrayBuffer());
  const a=await req("/api/examples/"+example.id+"/create",{lane:example.lane}),b=await req("/api/examples/"+example.id+"/create",{});assert.equal(a.response.status,201,JSON.stringify(a.data));assert.equal(b.response.status,201);assert.notEqual(a.data.id,b.data.id);
  assert.equal(a.data.snapshot.timelineOverride.aspectRatio,example.aspect);assert.equal(a.data.snapshot.timelineOverride.shots.length,4);assert.equal(a.data.snapshot.deliveries.length,0);assert.equal(a.data.sourceType,"example");
  const af=a.data.snapshot.timelineOverride.shots[0].visualAssetPath,bf=b.data.snapshot.timelineOverride.shots[0].visualAssetPath;assert.notEqual(af,bf);assert(af.includes(path.join("uploads",example.lane)));assert.deepEqual(await fs.readFile(af),original);
  const stored=(await req("/api/project/"+a.data.id)).data;assert.equal(stored.snapshot.timelineOverride.shots[0].visualAssetPath,af);assert((await fetch(base+"/api/files/"+encodeURIComponent(af))).ok);
  const mismatch=await req("/api/examples/"+example.id+"/create",{lane:example.lane==="topic"?"commerce":"topic"});assert.equal(mismatch.response.status,400);
 }
 assert.equal((await req("/api/examples/no-such-example/create",{})).response.status,400);
 const ui=await promisify(execFile)("python",["scripts/verify-showcase-ui.py"],{windowsHide:true,timeout:150000,encoding:"utf8",env:{...process.env,PYTHONUTF8:"1",STUDIO_FIXTURE_BASE:base}});process.stdout.write(ui.stdout);process.stderr.write(ui.stderr);
 await fs.writeFile(path.join(root,"示例库预览与独立复制验收.json"),JSON.stringify({passed:true,directory,examples:catalog.examples.map((e:any)=>e.id),checks:["four independently authored demos with editable scripts","real range-streamed MP4 motion previews and thumbnails","category style and search filters","lane-specific isolated copies and original image bytes","new project identity and asset file for every use","original demo and prior clone retained after editing a copied script","dialog preview plays actual video","unknown id and cross-lane copy rejected","no generated or paid task submitted"]},null,2));console.log("PASS own showcase catalog, actual MP4 preview, independent lane copies and editing UI");
}catch(error){process.stderr.write((error as any).stderr??(error as Error).stack??String(error));process.exitCode=1;}finally{server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}
