import path from "node:path";
import {compileTranscriptPlan,transcriptCaptions,type TranscriptDocument} from "./transcript-plan.js";
const rational=(seconds:number,rate:number)=>({OTIO_SCHEMA:"RationalTime.1",value:Math.round(seconds*rate),rate});
const timeRange=(start:number,end:number,rate:number)=>({OTIO_SCHEMA:"TimeRange.1",start_time:rational(start,rate),duration:rational(end-start,rate)});
function timecode(seconds:number,rate:number){
 const frames=Math.max(0,Math.round(seconds*rate)),base=Math.round(rate);
 return [Math.floor(frames/(base*3600)),Math.floor(frames/(base*60))%60,Math.floor(frames/base)%60,frames%base].map(n=>String(n).padStart(2,"0")).join(":");
}
export function exportTranscriptTimeline(input:{format:string;title:string;sourceName:string;file:string;document:TranscriptDocument;plan:unknown;fps:number;hasAudio:boolean;revision?:number}){
 if(!["otio","edl","csv"].includes(input.format))throw new Error("时间线格式请选择otio、edl或csv");
 const sourceName=path.basename(input.sourceName.replace(/\\/g,"/"));
 const compiled=compileTranscriptPlan(input.document,input.plan,input.fps),fps=input.fps;
 if(!compiled.keepRanges.length)throw new Error("当前计划没有可导出的片段");
 let cursor=0;
 const clips=compiled.keepRanges.map((range,index)=>{const recordStart=cursor;cursor+=range.end-range.start;const text=input.document.words.filter(word=>word.start>=range.start&&word.end<=range.end).map(word=>word.text).join(" ");return {index:index+1,...range,recordStart,recordEnd:cursor,text};});
 const captions=transcriptCaptions(compiled.words);
 const safeName=input.title.replace(/[<>:"/\\|?*\u0000-\u001f]/g,"_").slice(0,100)||"timeline";
 let content:string,mimeType:string,extension:string;
 if(input.format==="csv"){
  const quote=(value:unknown)=>'"'+String(value).replace(/"/g,'""')+'"';
  content="\ufeff"+[["clip","source_in_sec","source_out_sec","record_in_sec","record_out_sec","text","source"],...clips.map(clip=>[clip.index,clip.start,clip.end,clip.recordStart,clip.recordEnd,clip.text,sourceName])].map(row=>row.map(quote).join(",")).join("\r\n");mimeType="text/csv; charset=utf-8";extension="csv";
 }else if(input.format==="edl"){
  content=["TITLE: "+safeName,"FCM: NON-DROP FRAME","",...clips.flatMap(clip=>[String(clip.index).padStart(3,"0")+"  AX       "+(input.hasAudio?"AA/V":"V")+"     C        "+[clip.start,clip.end,clip.recordStart,clip.recordEnd].map(n=>timecode(n,fps)).join(" "),"* FROM CLIP NAME: "+sourceName,"* "+clip.text.replace(/\r?\n/g," ").slice(0,200),""])].join("\n");mimeType="text/plain; charset=utf-8";extension="edl";
 }else{
  const track=(kind:"Video"|"Audio")=>({OTIO_SCHEMA:"Track.1",name:kind,kind,metadata:{},effects:[],markers:[],source_range:null,children:clips.map(clip=>({
    OTIO_SCHEMA:"Clip.2",name:sourceName,source_range:timeRange(clip.start,clip.end,fps),
    active_media_reference_key:"DEFAULT_MEDIA",media_references:{DEFAULT_MEDIA:{OTIO_SCHEMA:"ExternalReference.1",name:sourceName,target_url:encodeURIComponent(sourceName),available_range:timeRange(0,input.document.duration,fps),metadata:{}}},
    metadata:{source_start:clip.start,source_end:clip.end,transcript:clip.text},effects:[],markers:[]
  }))});
  content=JSON.stringify({OTIO_SCHEMA:"Timeline.1",name:input.title,global_start_time:rational(0,fps),metadata:{revision:input.revision??null,captionCues:captions},
   tracks:{OTIO_SCHEMA:"Stack.1",name:"Tracks",source_range:null,metadata:{},effects:[],markers:[],children:[track("Video"),...(input.hasAudio?[track("Audio")]:[])]}},null,2);mimeType="application/json";extension="otio";
 }
 return {content,mimeType,fileName:safeName+"."+extension,clips:clips.length,frameRate:fps,outputDuration:compiled.summary.outputDuration};
}

