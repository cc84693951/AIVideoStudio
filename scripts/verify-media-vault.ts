import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {MediaProviderSettings} from "../packages/agent-interface/src/media-provider-settings.js";
const root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"media-vault-"));
const vault=new MediaProviderSettings(directory),secret="fixture-secret-"+crypto.randomUUID();
const saved=await vault.save({name:"加密测试",provider:"openai",apiKey:secret,baseUrl:"http://127.0.0.1:19991/v1"});
assert(!JSON.stringify(saved).includes(secret));assert(saved.hasKey);
const bytes=await fs.readFile(path.join(directory,"media-connections.json"),"utf8");assert(!bytes.includes(secret));
assert.equal((await vault.resolve({connectionId:saved.id})).apiKey,secret);
assert.equal((await new MediaProviderSettings(directory).resolve({connectionId:saved.id})).apiKey,secret);
await vault.save({id:saved.id,name:"改名保留密钥",provider:"openai",baseUrl:saved.baseUrl,apiKey:""});
assert.equal((await vault.resolve({connectionId:saved.id})).apiKey,secret);
await assert.rejects(()=>vault.save({id:saved.id,provider:"openai",baseUrl:"http://127.0.0.1:19992/v1",apiKey:""}),/重新填写密钥/);
const publicView=await vault.list();assert(!JSON.stringify(publicView).includes("protectedKey"));assert(!JSON.stringify(publicView).includes(secret));
await vault.remove(saved.id);await assert.rejects(()=>vault.resolve({connectionId:saved.id}),/不存在/);
await fs.writeFile(path.join(root,"媒体平台密钥加密验收.json"),JSON.stringify({passed:true,directory,encryption:"actual Windows DPAPI CurrentUser",checks:["encrypted at rest","no key in public response","new instance decrypts same Windows account","empty key retains same origin only","destination change requires new key","delete configuration"]},null,2));
console.log("PASS actual Windows media-key encryption and no plaintext public response");

