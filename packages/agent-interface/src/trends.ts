import {readPublicViaWindowsProxy} from "./windows-proxy-get.js";
type Topic={title:string;traffic?:string;context?:string;rank?:number;hotValue?:number;source:"douyin"|"toutiao"|"google"};
const urls={douyin:"https://www.douyin.com/aweme/v1/web/hot/search/list/",toutiao:"https://www.toutiao.com/hot-event/hot-board/?origin=toutiao_pc",google:"https://trends.google.com/trending/rss?geo="};
type Transport=(url:string)=>Promise<string>;
async function download(url:string){let response:Response;try{response=await fetch(url,{headers:{"User-Agent":"Mozilla/5.0","Accept":"application/json, application/rss+xml, text/xml"},signal:AbortSignal.timeout(8000)});}catch{return readPublicViaWindowsProxy(url);}if(!response.ok)throw new Error("选题源返回HTTP "+response.status);const chunks:Uint8Array[]=[];let size=0;for await(const chunk of response.body??[]){size+=chunk.length;if(size>2*1024*1024)throw new Error("选题响应过大");chunks.push(chunk);}return Buffer.concat(chunks).toString("utf8");}
function plain(text:string){return text.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,"$1").replace(/<[^>]+>/g,"").replace(/&#(x[0-9a-f]+|[0-9]+);/gi,(all,digits)=>{const value=digits[0].toLowerCase()==="x"?parseInt(digits.slice(1),16):Number(digits);return value>0&&value<=0x10ffff?String.fromCodePoint(value):all;}).replace(/&(?:amp|lt|gt|quot|apos);/g,token=>({"&amp;":"&","&lt;":"<","&gt;":">","&quot;":'"',"&apos;":"'"} as Record<string,string>)[token]).trim();}
export function parseGoogleTrends(xml:string):Topic[]{
 return Array.from(xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)).slice(0,50).flatMap(match=>{
  const tag=(name:string)=>{const found=new RegExp("<"+name+"(?:\\s[^>]*)?>([\\s\\S]*?)</"+name+">","i").exec(match[1]);return found?plain(found[1]):"";};
  const title=tag("title");return title?[{title,traffic:tag("ht:approx_traffic")||undefined,context:tag("ht:news_item_title")||undefined,source:"google" as const}]:[];
 });
}
export function parseDomesticTrends(text:string,source:"douyin"|"toutiao"):Topic[]{
 const json=JSON.parse(text),values=source==="douyin"?json.data?.word_list??json.word_list:json.data;
 if(!Array.isArray(values))return [];
 return values.slice(0,50).flatMap((row:any,index:number)=>{const title=source==="douyin"?row.word:row.Title,heat=Number(source==="douyin"?row.hot_value:row.HotValue);if(typeof title!=="string"||!title.trim())return [];return [{title:title.trim().slice(0,300),rank:index+1,source,...(Number.isFinite(heat)?{hotValue:heat,traffic:heat>=10000?(heat/10000).toFixed(1)+"万":String(heat)}:{})}];});
}
export class TrendsService{
 private cache=new Map<string,{expires:number;value:any}>();private pending=new Map<string,Promise<any>>();
 constructor(private transport:Transport=download,private now=Date.now){}
 async get(query:URLSearchParams){
  const source=query.get("source"),geoValue=query.get("geo"),domestic=source==="cn"||!source&&!geoValue,geo=geoValue?.toUpperCase().match(/^[A-Z]{2}$/)?geoValue.toUpperCase():"US",key=domestic?"cn":"geo:"+geo;
  const parsed=Number(query.get("limit")),limit=Number.isFinite(parsed)&&parsed>0?Math.min(50,Math.floor(parsed)):20;
  const cached=this.cache.get(key);let value=cached&&cached.expires>this.now()?cached.value:undefined;
  if(!value){let pending=this.pending.get(key);if(!pending){pending=this.load(domestic,geo).then(value=>{this.cache.set(key,{expires:this.now()+600000,value});return value;}).finally(()=>this.pending.delete(key));this.pending.set(key,pending);}value=await pending;}
  const topics=value.topics.slice(0,limit);return {...value,topics,count:topics.length};
 }
 private async load(domestic:boolean,geo:string){
  const updatedAt=new Date(this.now()).toISOString(),warnings:string[]=[];
  if(domestic){for(const source of ["douyin","toutiao"] as const){try{const topics=parseDomesticTrends(await this.transport(urls[source]),source);if(topics.length)return {source,topics,updatedAt,warnings};warnings.push(source+"未返回可用榜单");}catch(error){warnings.push(source+"暂时不可用");}}
   return {source:"toutiao",topics:[],updatedAt,warnings};
  }
  try{return {source:"google",geo,topics:parseGoogleTrends(await this.transport(urls.google+geo)),updatedAt,warnings};}catch{return {source:"google",geo,topics:[],updatedAt,warnings:["Google Trends暂时不可用"]};}
 }
}
