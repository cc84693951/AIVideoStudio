import {randomUUID} from "node:crypto";
import {stat} from "node:fs/promises";
import {z} from "zod";
import {SkuFactContractSchema,type ScenarioType} from "@platform/contracts";
import type {StudioRecordStore} from "./project-store.js";
import {uploadedPicture} from "./media-ingest.js";
import {persistAssetCandidate} from "./asset-candidates.js";
const prefix="commerce/library/products/";
const fields=z.object({name:z.string().trim().min(1).max(120),category:z.enum(["beauty","food","home","fashion","tech","other"]).default("other"),description:z.string().max(10000).default(""),brandName:z.string().max(120).default(""),images:z.array(z.string().min(1)).max(5).default([]),price:z.string().max(200).default(""),targetAudience:z.string().max(1000).default("")});
export function productRows(records:StudioRecordStore){
 return records.list({lane:"commerce",prefix}).filter(row=>!row.deleted).map(row=>{
  const value=row.value.value,sku=SkuFactContractSchema.parse(value.sku);
  return {id:row.value.id,name:sku.productName,category:value.category??"other",description:sku.factsText??"",brandName:sku.brandName,images:value.images??(sku.images?.length?sku.images.map((image:any)=>"/api/files/"+encodeURIComponent(image.file)):value.picture?[value.picture.url]:[]),price:sku.officialPriceText,targetAudience:value.targetAudience??"",videoCount:records.list({lane:"commerce",prefix:"commerce/library/project-"}).filter(record=>record.key.endsWith("/metadata/latest")&&record.value.value.productId===row.value.id).length,createdAt:value.createdAt??("updatedAt" in row?row.updatedAt:undefined),updatedAt:("updatedAt" in row?row.updatedAt:undefined),version:row.version,sku};
 });
}
export function storedProduct(records:StudioRecordStore,id:string){const item=records.get({lane:"commerce",key:prefix+id});if(!item||item.deleted)throw Object.assign(new Error("商品不存在"),{statusCode:404});return item;}
export async function productsApi(route:string,method:string|undefined,raw:any,lane:ScenarioType,records:StudioRecordStore){
 if(lane!=="commerce")throw new Error("商品库只属于商品视频管线");
 const match=/^\/api\/products(?:\/([^/]+))?$/.exec(route);if(!match)throw new Error("商品接口不存在");
 const id=match[1]?decodeURIComponent(match[1]):undefined,existing=id?storedProduct(records,id):undefined;
 if(method==="GET"){const rows=productRows(records);return id?rows.find(row=>row.id===id):{products:rows};}
 if(method==="DELETE"){
  if(!existing)throw new Error("请选择要删除的商品");
  if(raw.expectedVersion!==existing.version)throw Object.assign(new Error("商品已更新，请刷新后再删除"),{statusCode:409});
  records.remove({lane,key:prefix+id});return {success:true};
 }
 if(method!=="POST"&&method!=="PATCH")throw new Error("商品请求方法无效");
 if(method==="PATCH"&&!existing)throw new Error("请选择要修改的商品");
 const previous=existing?productRows(records).find(row=>row.id===id):undefined;
 const value=fields.parse({...previous,...raw});
 const productId=id??(raw.id?z.string().uuid().parse(raw.id):randomUUID()),images:string[]=[],imageFiles:{name:string;file:string}[]=[];
 for(const source of [...new Set(value.images)]){
  const oldFile=previous?.images.includes(source)&&previous.sku.images?.find(image=>"/api/files/"+encodeURIComponent(image.file)===source);
  if(oldFile){images.push(source);imageFiles.push(oldFile);continue;}
  const asset=await persistAssetCandidate(source,"commerce");
  if(!/\.(png|jpe?g|webp)$/i.test(asset.file)||(await stat(asset.file)).size>8*1024*1024)throw new Error("每张商品图需为8MB以内PNG、JPEG或WebP");
  images.push(asset.url);imageFiles.push({name:"商品图 "+(imageFiles.length+1),file:asset.file});
 }
 const oldSku=raw.sku?SkuFactContractSchema.parse(raw.sku):previous?.sku;
 const sku=SkuFactContractSchema.parse({...oldSku,skuId:productId,productName:value.name,brandName:value.brandName.trim()||"未填写品牌",factsText:value.description,officialPriceText:value.price.trim()||"价格以详情页为准",images:imageFiles,heroAlphaPngPath:imageFiles[0]?.file,verifiedNumbers:[...new Set((value.name+" "+value.description+" "+value.price).match(/[0-9]+(?:[.][0-9]+)?/g)??[])],golden3sHook:oldSku?.golden3sHook??{headline:value.name,narration:"请填写开场口播"},sellingPoints:oldSku?.sellingPoints??[{key:"point0",headline:"请填写真实卖点",specBadge:"请核对商品资料",narration:"请填写经过核实的卖点内容"}],closingCta:oldSku?.closingCta??{headline:"查看详情",narration:"查看详情再做选择。"}});
 const now=new Date().toISOString(),picture=imageFiles[0]?await uploadedPicture(imageFiles[0].file):undefined;
 const saved=records.write({records:[{lane,key:prefix+productId,expectedVersion:raw.expectedVersion??existing?.version??0,value:{id:productId,name:value.name,value:{sku,picture:picture?{...picture,name:value.name}:undefined,images,category:value.category,targetAudience:value.targetAudience,createdAt:previous?.createdAt??now}}}]});
 return {...productRows(records).find(row=>row.id===productId),version:saved[0].version};
}
