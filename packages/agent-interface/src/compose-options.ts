import {z} from "zod";
import {RenderStyleSchema,STYLE_RECIPES,resolveCanvasSize,type ProjectSnapshot,type ScenarioType,type TimelineSpec} from "@platform/contracts";
import {savedTimeline} from "./project-timeline.js";
export const compositionOptionsSchema=z.object({voice:z.string().optional(),aspectRatio:z.enum(["9:16","16:9","1:1","3:4"]).optional(),quality:z.enum(["fast","standard","hd"]).optional(),bgm:z.boolean().optional(),karaoke:z.boolean().optional(),captionPreset:z.enum(["standard","bold","minimal","karaoke"]).optional(),bgmMood:z.enum(["upbeat","chill","energetic","emotional"]).optional(),bgmDuck:z.boolean().optional(),bgmVolume:z.number().min(.05).max(.4).optional(),audioStems:z.boolean().optional(),aiDisclosure:z.boolean().optional(),productCard:z.boolean().optional(),ctaText:z.string().max(160).optional()});
export function compositionTimeline(snapshot:ProjectSnapshot,lane:ScenarioType,raw:any):TimelineSpec{
 const selected=compositionOptionsSchema.parse(raw),copy=structuredClone(snapshot),style={...(copy.style??STYLE_RECIPES[3].style)};
 if(selected.voice)style.voice=selected.voice;
 if(selected.captionPreset){style.captionPreset=({standard:"promo_price_pop",bold:"bold_punchcard",minimal:"clean_editorial",karaoke:"karaoke_highlight"} as const)[selected.captionPreset];style.captionMode=selected.captionPreset==="karaoke"?"karaoke":"sentence";}
 if(selected.karaoke!==undefined)style.captionMode=selected.karaoke?"karaoke":"sentence";
 if(selected.quality)style.quality=selected.quality==="hd"?"high":selected.quality;
 if(selected.bgmMood)style.bgmMood=({upbeat:"upbeat",chill:"warm_lifestyle",energetic:"tech_pulse",emotional:"cinematic_focus"} as const)[selected.bgmMood];
 if(selected.bgm===false)style.bgmMood="none";else if(selected.bgm===true&&style.bgmMood==="none")style.bgmMood="upbeat";
 if(selected.bgmDuck!==undefined)style.ducking=selected.bgmDuck;
 if(selected.bgmVolume!==undefined){style.bgmVolume=selected.bgmVolume;copy.volume=selected.bgmVolume;}
 copy.style=RenderStyleSchema.parse(style);
 if(selected.ctaText!==undefined)copy.brand={name:copy.brand?.name??"",color:copy.brand?.color??"#FFFFFF",...copy.brand,outroText:selected.ctaText};
 if(selected.aspectRatio){if(lane==="commerce"&&selected.aspectRatio==="16:9")throw new Error("商品管线支持1:1、3:4和9:16；16:9属于主题管线");copy.aspect=selected.aspectRatio;if(copy.topic)copy.topic.aspectRatio=selected.aspectRatio;}
 let timeline=savedTimeline(copy,lane);
 if(selected.aspectRatio)timeline={...timeline,aspectRatio:selected.aspectRatio,...resolveCanvasSize(selected.aspectRatio)};
 if(selected.aiDisclosure!==undefined){timeline.overlays=timeline.overlays.filter(item=>!item.id.includes("aigc"));if(selected.aiDisclosure)timeline.overlays.push({id:"agent-aigc-disclosure",trackName:"AI标识",text:"画面含AI辅助生成",startSec:0,endSec:Math.min(timeline.totalDurationSec,2.5),normX:-.72,normY:.84,fontSize:3.2,colorRgb:[.8,.82,.85],bold:false});}
 if(selected.productCard&&lane==="commerce"&&copy.sku){const imagePath=copy.sku.images?.[0]?.file??copy.sku.heroAlphaPngPath;if(imagePath||copy.foreground)timeline.productCard={imagePath,name:copy.sku.productName,price:copy.sku.officialPriceText};}
 timeline.exportAudioStems=selected.audioStems??false;return timeline;
}
