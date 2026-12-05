import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {MediaProviderClient} from "../packages/agent-interface/src/media-provider.js";
const client=new MediaProviderClient({provider:"atlas-cloud",apiKey:"",baseUrl:"https://api.atlascloud.ai"});
const catalog=await client.models("video");assert(catalog.models.length>100);
const model=catalog.models.find((item:any)=>item.id==="bytedance/seedance-2.5-flash/text-to-video");assert(model);
const plan=await client.prepare({model:model.id,prompt:"Read-only schema validation. No generation request.",mode:"image-to-video",imageUrl:"https://media.example/first.png",lastImageUrl:"https://media.example/last.png",options:{duration:5,resolution:"720p",ratio:"adaptive"}},"video");
assert.equal(plan.model,"bytedance/seedance-2.5-flash/image-to-video");assert.equal(plan.input.model,plan.model);assert.equal(plan.input.last_image,"https://media.example/last.png");assert(plan.warnings?.length);
await fs.writeFile(path.resolve("实片验收/功能对齐验收/Atlas真实目录与参数定义验收.json"),JSON.stringify({passed:true,checkedAt:new Date().toISOString(),readOnly:true,noGenerationSubmitted:true,source:"https://api.atlascloud.ai/api/v1/models",videoCount:catalog.models.length,requestedModel:model.id,resolvedModel:plan.model,inputKeys:Object.keys(plan.input),warnings:plan.warnings,verification:"actual unauthenticated official model catalog and Input schema; reference URLs were not uploaded or submitted"},null,2));
console.log("PASS actual Atlas public catalog, real i2v mapping and required model/last_image schema; zero generation POST");

