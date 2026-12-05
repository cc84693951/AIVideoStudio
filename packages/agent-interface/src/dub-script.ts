import {z} from "zod";
import {SPEECH_VOICES,VoiceIdSchema,TimelineSpecSchema,STYLE_RECIPES,type ProjectSnapshot,type ScenarioType} from "@platform/contracts";
import {llmConnection} from "./llm-api.js";
import {savedTimeline,assertProjectCopy} from "./project-timeline.js";
export async function createDubbedSnapshot(snapshot:ProjectSnapshot,lane:ScenarioType,body:any){
 const targetLang=z.string().trim().min(2).max(40).parse(body.targetLang);
 const voice=body.voice??SPEECH_VOICES.find(v=>v.language===targetLang.split("-")[0])?.id;
 if(!voice)throw new Error("该语言请同时指定支持的Edge音色ID");
 const recommendedVoice=VoiceIdSchema.parse(voice),timeline=savedTimeline(snapshot,lane),{provider,config}=llmConnection(body);
 const completion=await provider.completeJson("将每个镜头的口播翻译为指定语言。保留所有品牌、型号、参数和意义，阿拉伯数字逐字符保留且不添加千位逗号；不要改写画面描述、素材检索词、镜头编号或时长。仅返回JSON：shots数组，每项shotId（原数字编号）、voiceover（翻译后的口播）。不得遗漏、合并或新增镜头。",
  JSON.stringify({targetLang,shots:timeline.shots.map((shot,index)=>({shotId:index+1,voiceover:shot.narration}))}),config.localFastScriptModel);
 const translated=z.object({shots:z.array(z.object({shotId:z.number().int().positive(),voiceover:z.string().trim().min(1).max(4000)})).min(1).max(100)}).parse(completion.value);
 if(translated.shots.length!==timeline.shots.length||new Set(translated.shots.map(shot=>shot.shotId)).size!==timeline.shots.length)throw new Error("翻译结果遗漏或重复分镜");
 const numbers=(text:string)=>(text.match(/[0-9]+(?:[.][0-9]+)?/g)??[]).sort().join("|");
 const shots=timeline.shots.map((shot,index)=>{
  const result=translated.shots.find(value=>value.shotId===index+1);if(!result)throw new Error("翻译结果缺少分镜");
  if(numbers(shot.narration)!==numbers(result.voiceover))throw new Error("翻译改变了参数数字，请重新检查");
  return {...shot,narration:result.voiceover,voice:recommendedVoice};
 });
 const next:ProjectSnapshot={...snapshot,variant:-1,edits:{},captions:undefined,stems:{...snapshot.stems,voiceStemPath:undefined},
  style:{...(snapshot.style??STYLE_RECIPES[3].style),voice:recommendedVoice},timelineOverride:TimelineSpecSchema.parse({...timeline,voice:recommendedVoice,voiceStemPath:undefined,shots,captions:shots.map(shot=>({id:"dub-"+shot.shotId,text:shot.narration,startSec:shot.startSec,endSec:shot.startSec+shot.durationSec,words:[]}))})};
 assertProjectCopy(next,savedTimeline(next,lane));
 return {snapshot:next,recommendedVoice,targetLang,shots:shots.length,modelUsed:completion.modelUsed};
}

