import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {once} from "node:events";
import {TrendsService,parseGoogleTrends,parseDomesticTrends} from "../packages/agent-interface/src/trends.js";
import {createSidecarHttpServer} from "../packages/agent-interface/src/sidecar-server.js";
import {invokeAgentCompatibility} from "../packages/agent-interface/src/agent-compat.js";
const root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"trends-"));process.env.STUDIO_STATE_ROOT=path.join(directory,"state");
let requests=0;
const transport=async(url:string)=>{requests++;if(url.includes("douyin"))return "";if(url.includes("toutiao"))return JSON.stringify({data:[{Title:"国内样例选题",HotValue:"123456"},{Title:"另一个样例",HotValue:4567}]});const geo=new URL(url).searchParams.get("geo");return `<rss><channel><item><title><![CDATA[Fixture &amp; ${geo}]]></title><ht:approx_traffic>2000+</ht:approx_traffic><ht:news_item><ht:news_item_title>Source headline &#x4e2d;</ht:news_item_title></ht:news_item></item></channel></rss>`;};
let now=Date.now();const service=new TrendsService(transport,()=>now);
const concurrent=await Promise.all([service.get(new URLSearchParams()),service.get(new URLSearchParams("limit=1"))]);assert.equal(requests,2);assert.equal(concurrent[0].source,"toutiao");assert.equal(concurrent[1].count,1);assert.equal(concurrent[0].topics[0].traffic,"12.3万");await service.get(new URLSearchParams());assert.equal(requests,2);now+=600001;await service.get(new URLSearchParams());assert.equal(requests,4);
assert.equal(parseDomesticTrends(JSON.stringify({data:{word_list:[{word:"抖音样例",hot_value:10000}]}}),"douyin")[0].source,"douyin");assert.equal(parseGoogleTrends(await transport("https://fixture.test/rss?geo=US"))[0].context,"Source headline 中");
const failed=new TrendsService(async()=>{throw new Error("offline");});assert.equal((await failed.get(new URLSearchParams())).count,0);
const server=createSidecarHttpServer({mediaPollIntervalMs:0,trendsTransport:transport});server.listen(0,"127.0.0.1");await once(server,"listening");const base="http://127.0.0.1:"+(server.address() as any).port;process.env.STUDIO_SIDECAR_URL=base;
try{
 const domestic=await (await fetch(base+"/api/trends")).json() as any;assert.equal(domestic.source,"toutiao");const international=await invokeAgentCompatibility("clipforge_trends");assert.equal(international.geo,"US");assert.equal(international.topics[0].title,"Fixture & US");
 const cli=await promisify(execFile)(process.execPath,["--import","tsx","packages/agent-interface/src/cli.ts","trends"],{windowsHide:true,encoding:"utf8",timeout:20000});assert.equal(JSON.parse(cli.stdout).source,"toutiao");
 const ui=await promisify(execFile)("python",["scripts/verify-trends-ui.py"],{windowsHide:true,encoding:"utf8",timeout:90000,env:{...process.env,PYTHONUTF8:"1",STUDIO_FIXTURE_BASE:base}});process.stdout.write(ui.stdout);process.stderr.write(ui.stderr);
 const live=new TrendsService(),[cn,us]=await Promise.all([live.get(new URLSearchParams("source=cn&limit=3")),live.get(new URLSearchParams("geo=US&limit=3"))]);assert(cn.count>0,"Actual domestic endpoint unavailable");assert(us.count>0,"Actual Google RSS unavailable");
 await fs.writeFile(path.join(root,"实时选题与主题入口验收.json"),JSON.stringify({passed:true,directory,live:{domestic:{source:cn.source,count:cn.count,fetchedAt:cn.updatedAt},google:{source:us.source,geo:us.geo,count:us.count,fetchedAt:us.updatedAt}},checks:["concurrent source reads deduplicated","10-minute cache and expiry","domestic Douyin failure falls back to actual Toutiao source","RSS CDATA entities and news context","upstream failure returns empty list without fabricated trends","MCP default US and CLI domestic default","GUI source and country controls populate editable topic and facts","selected trend creates isolated topic project without generation","real read-only Toutiao and Google RSS live checks"]},null,2));console.log("PASS trends fallback/cache, actual official sources, CLI/MCP defaults and topic UI");
}catch(error){process.stderr.write((error as any).stderr??(error as Error).stack??String(error));process.exitCode=1;}
finally{server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}
