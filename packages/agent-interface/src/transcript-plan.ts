import {z} from "zod";
export type TimeSpan={start:number;end:number};
export type TranscriptWord=TimeSpan&{id:string;text:string;confidence?:number};
export type TranscriptDocument={version:1;text:string;duration:number;language:string;model:string;device:string;words:TranscriptWord[];segments:(TimeSpan&{id:string;text:string})[];silenceRanges:TimeSpan[];createdAt:string};
const span=z.object({start:z.number().nonnegative(),end:z.number().positive()}).refine(s=>s.end>s.start,"区间终点必须晚于起点");
export const TranscriptPlanSchema=z.object({
 version:z.literal(1).default(1),removedWordIds:z.array(z.string()).max(100000).default([]),removeSilence:z.boolean().default(false),
 removedSilenceRanges:z.array(span).max(10000).optional(),silencePaddingMs:z.number().int().min(0).max(1000).default(120),
 wordPaddingMs:z.number().int().min(0).max(250).default(25),burnSubtitles:z.boolean().default(true),sourceRange:span.optional(),
 captionReplacements:z.array(z.object({wordIds:z.array(z.string()).min(1).max(100),text:z.string().trim().min(1).max(240)})).max(200).default([])
});
export type TranscriptPlan=z.infer<typeof TranscriptPlanSchema>;
const clean=(n:number)=>Math.round(n*1000000)/1000000;
export function compileTranscriptPlan(document:TranscriptDocument,raw:unknown,fps?:number){
 const plan=TranscriptPlanSchema.parse(raw??{}),positions=new Map(document.words.map((w,i)=>[w.id,i]));
 const crop=plan.sourceRange??{start:0,end:document.duration};
 if(crop.end>document.duration+.00001)throw new Error("保留区间超出原片时长");
 const removed=new Set(plan.removedWordIds);
 if([...removed].some(id=>!positions.has(id)))throw new Error("移除词语包含不存在的标识");
 const corrected=new Set<string>();
 for(const replacement of plan.captionReplacements){
  let previous=-2;
  for(const [index,id] of replacement.wordIds.entries()){
   const position=positions.get(id);
   if(position===undefined||corrected.has(id)||(index&&position!==previous+1))throw new Error("字幕校对必须使用连续且不重复的词语");
   if(removed.has(id))throw new Error("已移除的词语不能同时校对");
   corrected.add(id);previous=position;
  }
 }
 const cuts:TimeSpan[]=[];
 for(let i=0;i<document.words.length;i++){
  if(!removed.has(document.words[i].id))continue;
  const start=i;while(i+1<document.words.length&&removed.has(document.words[i+1].id))i++;
  const first=document.words[start],last=document.words[i],pad=plan.wordPaddingMs/1000;
  cuts.push({start:Math.max(first.start-pad,document.words[start-1]?.end??0),end:Math.min(last.end+pad,document.words[i+1]?.start??document.duration)});
 }
 if(plan.removeSilence){
  const silence=plan.removedSilenceRanges??document.silenceRanges;
  for(const range of silence){if(range.end>document.duration+.00001)throw new Error("静音区间超出原片时长");const pad=plan.silencePaddingMs/1000;if(range.end-range.start>2*pad)cuts.push({start:range.start+pad,end:range.end-pad});}
 }
 const bounded=cuts.map(s=>({start:Math.max(crop.start,s.start),end:Math.min(crop.end,s.end)})).filter(s=>s.end>s.start).sort((a,b)=>a.start-b.start);
 const merged:TimeSpan[]=[];
 for(const range of bounded){const tail=merged.at(-1);if(tail&&range.start<=tail.end+.000001)tail.end=Math.max(tail.end,range.end);else merged.push({...range});}
 const keepRanges:TimeSpan[]=[];let cursor=crop.start;
 for(const range of merged){if(range.start>cursor+.000001)keepRanges.push({start:clean(cursor),end:clean(range.start)});cursor=Math.max(cursor,range.end);}
 if(cursor<crop.end-.000001)keepRanges.push({start:clean(cursor),end:clean(crop.end)});
 if(fps){for(const range of keepRanges){range.start=Math.round(range.start*fps)/fps;range.end=Math.round(range.end*fps)/fps;}for(let i=keepRanges.length-1;i>=0;i--)if(keepRanges[i].end<=keepRanges[i].start)keepRanges.splice(i,1);}
 const outputDuration=clean(keepRanges.reduce((sum,r)=>sum+r.end-r.start,0));
 const mapTime=(time:number,end=false)=>{
  let at=0;
  for(const range of keepRanges){if(time>=range.start-.000001&&time<=range.end+.000001)return clean(at+Math.max(0,Math.min(time,range.end)-range.start));at+=range.end-range.start;}
  return null;
 };
 const words=document.words.flatMap(word=>{
  if(removed.has(word.id))return [];
  const range=keepRanges.find(r=>(word.start+word.end)/2>=r.start&&(word.start+word.end)/2<=r.end);
  if(!range)return [];
  const start=mapTime(Math.max(word.start,range.start)),end=mapTime(Math.min(word.end,range.end),true);
  return start===null||end===null||end<=start?[]:[{...word,start,end}];
 });
 const correctedWords:TranscriptWord[]=[];
 const replacements=new Map(plan.captionReplacements.map(item=>[item.wordIds[0],item]));
 const replaced=new Set(plan.captionReplacements.flatMap(item=>item.wordIds.slice(1)));
 for(const word of words){
  if(replaced.has(word.id))continue;
  const replacement=replacements.get(word.id);
  if(replacement){
   const last=words.find(item=>item.id===replacement.wordIds.at(-1));
   if(!last)throw new Error("校对词语超出保留区间");
   correctedWords.push({...word,text:replacement.text,end:last.end});
  }else correctedWords.push(word);
 }
 return {plan,keepRanges,removedRanges:merged,words:correctedWords,summary:{sourceDuration:document.duration,outputDuration,removedDuration:clean(document.duration-outputDuration),removedWords:removed.size,clips:keepRanges.length,keptWords:words.length}};
}
export function transcriptCaptions(words:TranscriptWord[]){
 const captions:{id:string;text:string;startSec:number;endSec:number;words:{word:string;startSec:number;endSec:number}[]}[]=[];
 let group:TranscriptWord[]=[];
 const flush=()=>{if(!group.length)return;const cjk=group.some(w=>/[\u3400-\u9fff]/.test(w.text));captions.push({id:"caption-"+captions.length,text:group.map(w=>w.text).join(cjk?"":" "),startSec:group[0].start,endSec:group.at(-1)!.end,words:group.map(w=>({word:w.text,startSec:w.start,endSec:w.end}))});group=[];};
 for(const word of words){if(group.length&&(word.start-group.at(-1)!.end>.5||group.map(w=>w.text).join("").length>=18))flush();group.push(word);if(/[。！？.!?]$/.test(word.text))flush();}flush();
 return captions;
}

