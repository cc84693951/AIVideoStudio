import {z} from "zod";
import {CAMERA_PRESETS,LOOKS} from "./visual-direction.js";
import {RenderStyleSchema,type TimelineSpec} from "./core-contracts.js";
import {createIndustryAdRecipes} from "./ad-recipe-catalog.js";
const translated=z.object({zh:z.string().trim().min(1).max(120),en:z.string().max(200).default("")});
const styleValues=["pain-point","scenario","comparison","story","drama","reversal","interview","unboxing","product_pov","talking_head"] as const;
export const AdRecipeSchema=z.object({
 id:z.string().max(100).optional(),emoji:z.string().max(12).default(""),name:translated,tagline:translated,
 group:z.enum(["product_show","presenter","story","lifestyle","promo","creative"]).default("product_show"),
 goodFor:z.array(z.enum(["beauty","food","home","fashion","digital"])).max(5).optional(),
 keywords:z.array(z.string().trim().min(1).max(80)).max(30).optional(),
 styleType:z.enum(styleValues).default("pain-point"),
 videoMode:z.enum(["product_closeup","graphic_montage","scene_demo","live_presenter"]).default("product_closeup"),
 look:z.string().max(100).default("studio"),cameraPlan:z.record(z.string().max(100)).default({}),
 compose:z.object({captionPreset:z.enum(["standard","bold","minimal","karaoke"]).default("standard"),bgm:z.enum(["none","upbeat","chill","energetic","emotional"]).default("upbeat"),bgmDuck:z.boolean().default(true),quality:z.enum(["fast","standard","hd"]).default("standard"),productCard:z.boolean().default(true),bgmVolume:z.number().min(0).max(1).optional()}).default({}),
 scriptHint:z.object({zh:z.string().max(2000),en:z.string().max(3000).optional()})
});
export type AdRecipe=z.infer<typeof AdRecipeSchema>;
export function validateAdRecipe(raw:unknown){
 const template=AdRecipeSchema.parse(raw),warnings:string[]=[];
 if(!LOOKS.some(look=>look.id===template.look)){template.look="studio";warnings.push("已将未知画面风格替换为影棚质感");}
 for(const [role,preset] of Object.entries(template.cameraPlan)){
  if(!["hook","pain_point","product_reveal","demo","social_proof","cta"].includes(role)||!CAMERA_PRESETS.some(camera=>camera.id===preset)){delete template.cameraPlan[role];warnings.push("已忽略未知运镜配置："+role);}
 }
 return {template,warnings};
}
export function adRecipeToEditingTemplate(recipe:AdRecipe,timeline:TimelineSpec){
 const styles:Record<string,string>={"pain-point":"痛点种草",scenario:"场景安利",comparison:"对比测评",story:"剧情故事",drama:"情景短剧",reversal:"反转剧场",interview:"街头采访",unboxing:"开箱测评",product_pov:"物品拟人",talking_head:"达人口播"};
 const roles:Record<string,string>={hook:"hook",selling_point:"demo",evidence:"social_proof",scene:"demo",cta:"cta"};
 return {version:1 as const,name:recipe.name.zh,direction:{style:styles[recipe.styleType],videoMode:({product_closeup:"product",graphic_montage:"mixed",scene_demo:"scenario",live_presenter:"presenter"} as const)[recipe.videoMode],requirements:recipe.scriptHint.zh},
  style:RenderStyleSchema.parse({captionPreset:({standard:"promo_price_pop",bold:"bold_punchcard",minimal:"clean_editorial",karaoke:"karaoke_highlight"} as const)[recipe.compose.captionPreset],captionMode:recipe.compose.captionPreset==="karaoke"?"karaoke":"sentence",bgmMood:({none:"none",upbeat:"upbeat",chill:"warm_lifestyle",energetic:"tech_pulse",emotional:"cinematic_focus"} as const)[recipe.compose.bgm],bgmVolume:recipe.compose.bgmVolume??.18,ducking:recipe.compose.bgmDuck,quality:recipe.compose.quality==="hd"?"high":recipe.compose.quality,showProductCard:recipe.compose.productCard,look:recipe.look}),
  shots:timeline.shots.map(shot=>({role:shot.role,durationSec:shot.durationSec,motionPreset:shot.motionPreset,voice:shot.voice,speaker:shot.speaker,camera:recipe.cameraPlan[roles[shot.role]]?{presets:[recipe.cameraPlan[roles[shot.role]]] as any,strength:"light" as const}:shot.camera}))};
}
export const BUILTIN_AD_RECIPES:AdRecipe[]=[
 ["细节讲解","Detail tour","用实物细节解释真实功能","product_show","product_closeup","unboxing","studio","macro"],
 ["日常场景","Everyday use","围绕一个使用场景讲清用途","lifestyle","scene_demo","scenario","warm","pan-right"],
 ["实物开箱","Practical unboxing","从包装到外观，逐步展开","product_show","product_closeup","unboxing","daylight","push"],
 ["步骤拆解","Explain the steps","清楚演示操作与注意事项","presenter","live_presenter","talking_head","documentary","locked"],
 ["对比视角","Compare the details","根据已提供资料做客观对比","creative","graphic_montage","comparison","cool","macro"],
 ["活动信息核对","Offer facts","讲清已提供的价格、套装和适用条件","promo","graphic_montage","pain-point","studio","push"]
].map(([zh,en,tagline,group,videoMode,styleType,look,camera],index)=>AdRecipeSchema.parse({id:"builtin-"+index,name:{zh,en},tagline:{zh:tagline,en:"Build a video using verified product information."},group,videoMode,styleType,look,cameraPlan:{hook:"push",demo:camera,cta:"pull"},compose:{},scriptHint:{zh:tagline}}));
BUILTIN_AD_RECIPES.push(...createIndustryAdRecipes(value=>AdRecipeSchema.parse(value)));

export function filterAdRecipes(recipes:AdRecipe[],query:string,group='all'){
 const terms=query.trim().toLowerCase().split(/\s+/).filter(Boolean);
 return recipes.filter(recipe=>(group==='all'||recipe.group===group)&&terms.every(term=>JSON.stringify([recipe.name,recipe.tagline,recipe.keywords,recipe.goodFor,recipe.scriptHint]).toLowerCase().includes(term)));
}
export function recommendAdRecipes(recipes:AdRecipe[],context:{productName:string;category?:string;sellingPoints?:string},limit=6){
 const text=[context.productName,context.category,context.sellingPoints].join(' ').toLowerCase();
 const categories:Record<string,RegExp>={digital:/数码|电子|3c|digital/,beauty:/美妆|护肤|彩妆|beauty/,food:/食品|餐饮|饮品|food/,fashion:/服饰|时尚|穿搭|fashion/,home:/家居|厨房|住宿|home/};
 return recipes.map((recipe,index)=>({recipe,index,score:(recipe.goodFor?.some(category=>categories[category].test(text))?20:0)+(recipe.keywords??[]).reduce((score,word)=>score+(text.includes(word.toLowerCase())?word.length+10:0),0)}))
  .sort((a,b)=>b.score-a.score||a.index-b.index).slice(0,limit).map(item=>item.recipe);
}

