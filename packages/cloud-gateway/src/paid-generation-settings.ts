import fs from "node:fs";
import path from "node:path";
import {randomUUID} from "node:crypto";
import {z} from "zod";
import type {GatewayRuntimeConfig} from "./config.js";
const schema=z.object({version:z.literal(1),revision:z.number().int().nonnegative(),enabled:z.boolean(),maxPointsPerTask:z.number().int().nonnegative().max(100000000).optional()}).strict();
export class PaidGenerationSettings{
 private settings:z.infer<typeof schema>;private error?:string;private file:string;
 constructor(private config:GatewayRuntimeConfig,private authenticated:boolean,private hostLocked=process.env.STUDIO_PAID_HARD_LOCK==="1"){
  this.file=path.join(config.stateDir,"paid-generation-settings.json");this.settings={version:1,revision:0,enabled:config.neowowAllowPaidDispatch};
  try{if(fs.existsSync(this.file))this.settings=schema.parse(JSON.parse(fs.readFileSync(this.file,"utf8")));}catch{this.settings.enabled=false;this.error="正式生成设置损坏，已保持关闭并保留原文件";}
  this.apply();
 }
 private apply(){this.config.neowowAllowPaidDispatch=this.settings.enabled&&this.authenticated&&!this.hostLocked&&!this.error;this.config.neowowMaxPointsPerTask=this.settings.maxPointsPerTask;}
 public(){return {...this.settings,enabled:this.config.neowowAllowPaidDispatch,authenticationReady:this.authenticated,hostLocked:this.hostLocked,error:this.error};}
 save(raw:unknown){
  const request=z.object({enabled:z.boolean(),maxPointsPerTask:z.number().int().nonnegative().max(100000000).optional(),expectedRevision:z.number().int().nonnegative(),confirmed:z.boolean().optional()}).strict().parse(raw);
  if(this.error)throw new Error(this.error);
  if(request.expectedRevision!==this.settings.revision)throw Object.assign(new Error("正式生成设置已更新，请重新读取后保存"),{statusCode:409});
  if(request.enabled){if(this.hostLocked)throw new Error("当前运行环境已锁定正式扣费，不能在界面开启");if(!this.authenticated)throw new Error("当前网关未配置设备鉴权，正式扣费保持关闭");if(request.confirmed!==true)throw new Error("请明确确认启用正式生成；每次仍须单独核对报价");}
  const next=schema.parse({version:1,revision:this.settings.revision+1,enabled:request.enabled,maxPointsPerTask:request.maxPointsPerTask});
  fs.mkdirSync(path.dirname(this.file),{recursive:true});const temporary=this.file+"."+randomUUID()+".tmp";
  try{fs.writeFileSync(temporary,JSON.stringify(next,null,2),{mode:0o600});fs.renameSync(temporary,this.file);}finally{if(fs.existsSync(temporary))fs.unlinkSync(temporary);}
  this.settings=next;this.apply();return this.public();
 }
}
