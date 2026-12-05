import http from "node:http";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {once} from "node:events";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {createSidecarHttpServer} from "../packages/agent-interface/src/sidecar-server.js";
import {StudioRecordStore} from "../packages/agent-interface/src/project-store.js";
const root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"products-ui-"));
process.env.STUDIO_STATE_ROOT=path.join(directory,"state");process.env.STUDIO_EXPORT_ROOT=path.join(directory,"outputs");
const shop=http.createServer((_req,res)=>res.writeHead(200,{"Content-Type":"text/html; charset=utf-8"}).end('<html><script type="application/ld+json">'+JSON.stringify({"@context":"https://schema.org","@type":"Product",name:"导入链接产品",description:"网页真实参数128GB",brand:{name:"网页品牌"},offers:{price:"199",priceCurrency:"CNY"}})+'</script></html>'));shop.listen(0,"127.0.0.1");await once(shop,"listening");const shopUrl="http://127.0.0.1:"+(shop.address() as any).port;
const server=createSidecarHttpServer();server.listen(0,"127.0.0.1");await once(server,"listening");const base="http://127.0.0.1:"+(server.address() as any).port;
async function req(route:string,method="GET",body?:any){const response=await fetch(base+route,{method,headers:body?{"Content-Type":"application/json"}:undefined,body:body?JSON.stringify(body):undefined});return {response,data:await response.json() as any};}
try{
 const picture="data:image/png;base64,"+(await fs.readFile("packages/desktop-app/src/media/pocket.png")).toString("base64");
 const a=await req("/api/products","POST",{name:"事实锁商品",description:"容量128GB，接口USB-C",price:"¥199",brandName:"测试品牌",category:"tech",images:[picture,picture],targetAudience:"办公用户"});assert(a.response.ok,JSON.stringify(a.data));assert.equal(a.data.images.length,1);assert.deepEqual(a.data.sku.verifiedNumbers,["128","199"]);
 const record=new StudioRecordStore();const stored=record.get({lane:"commerce",key:"commerce/library/products/"+a.data.id})!;assert.equal(stored.value.value.category,"tech");assert(stored.value.value.picture.url.startsWith("data:image/png;base64,"));
 const legacyId="legacy-product";record.write({records:[{lane:"commerce",key:"commerce/library/products/"+legacyId,value:{id:legacyId,name:"旧商品",value:{sku:{...a.data.sku,skuId:legacyId,productName:"旧商品"},picture:stored.value.value.picture}}}]});
 const old=(await req("/api/products/"+legacyId)).data;assert.equal(old.name,"旧商品");assert.equal(old.images.length,1);assert.equal(old.category,"other");
 const fresh=(await req("/api/products/"+a.data.id,"PATCH",{name:"新商品名",expectedVersion:a.data.version})).data;
 const stale=await req("/api/products/"+a.data.id,"PATCH",{price:"stale",expectedVersion:a.data.version});assert.equal(stale.response.status,409);
 assert.equal((await req("/api/products?lane=topic")).response.status,400);
 assert.equal((await req("/api/project","POST",{productId:a.data.id,lane:"topic"})).response.status,400);
 assert.equal((await req("/api/products/"+a.data.id,"DELETE",{expectedVersion:a.data.version})).response.status,409);
 assert((await req("/api/products/"+a.data.id,"DELETE",{expectedVersion:fresh.version})).response.ok);assert((await req("/api/products/"+legacyId,"DELETE",{expectedVersion:old.version})).response.ok);record.close();
 const result=await promisify(execFile)("python",["scripts/verify-products-ui.py"],{windowsHide:true,timeout:180000,encoding:"utf8",env:{...process.env,PYTHONUTF8:"1",STUDIO_FIXTURE_BASE:base,STUDIO_SHOP_FIXTURE:shopUrl}});process.stdout.write(result.stdout);process.stderr.write(result.stderr);
}catch(error){process.stderr.write((error as any).stderr??(error as Error).stack??String(error));process.exitCode=1;}
finally{shop.closeAllConnections();await new Promise<void>(resolve=>shop.close(()=>resolve()));server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}
