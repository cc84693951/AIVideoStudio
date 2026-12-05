import type { ScriptDirection } from "./index.js";

const categories: Record<string, string> = {
  美妆护肤:
    "围绕使用场景、质地和真实提供的成分展开。功效只能引用已核实资料，避免医疗承诺和无依据的前后效果。",
  食品零食:
    "围绕风味、口感、食用场景、真实包装规格展开。未经资料支持不得添加产地、配料、热量、保质期或健康功效。",
  家居日用:
    "以具体家务痛点、使用步骤、材料和收纳场景展示价值。不得编造承重、容量或耐用次数。",
  服饰鞋包:
    "突出搭配、面料触感、版型和使用场景。尺码、材质比例和功能参数只能使用已提供事实。",
  "数码 3C":
    "通过真实使用任务解释规格，区分常规录制、慢动作、实验室条件与实际体验。所有容量、帧率和充电数字必须对应事实资料。",
};
const styles: Record<string, string> = {
  知识科普:
    "从具体疑问出发，按现象、解释、应用组织内容，用可见例子解释概念，只引用已提供事实。",
  情感故事:
    "围绕一个人的处境、选择和变化展开，使用细节与行动传达情绪，避免空泛说教。",
  生活方式: "围绕一个连贯日常场景展开，展示具体步骤、体验和实用建议。",
  励志金句:
    "用简短有力的句子推进，从困境到行动再到回望，不杜撰名人语录或真实经历。",
  旅行风光:
    "按空间或行程组织画面，突出环境、景物与体验，不捏造地点史实、价格或交通数据。",

  情景短剧: "用一个明确冲突串联角色对话与产品解决过程，按说话人拆镜。",
  反转剧场: "先建立可理解的预期，再用真实功能制造反转，结尾回扣开场。",
  街头采访:
    "采用采访者提问和受访者回答，区分角色和音色，不捏造真实采访或用户评价。",
  剧情故事: "用起因、行动和结果组织情节，每镜推进一个动作。",
  开箱测评:
    "按包装、外观细节、核心功能、使用感受组织，避免编造未经验证的测量结果。",
  物品拟人: "由物品以第一人称介绍真实功能，拟人表达不改变商品事实。",
  对比测评: "只比较事实资料中存在的对象和指标，缺少竞品数据时用使用场景对比。",
  达人口播: "以自然口语解释功能，交替使用观点、细节和行动建议。",
  痛点种草: "从目标受众的具体问题开始，用已核实卖点解决问题并给出行动引导。",
  场景安利: "在一个连贯生活或工作场景中展示功能与使用步骤。",
};
const hooks: Record<string, string> = {
  视觉冲击: "首镜安排一个能用画面呈现的强动作或细节，标题直指该画面。",
  悬念提问: "开场提出具体问题，在后续镜头明确回答。",
  反差对比: "对比问题发生前后或两种操作方式，使用事实支持反差。",
  利益承诺: "先说受众能解决的具体问题，承诺范围须与事实资料一致。",
  情感共鸣: "以受众熟悉的日常困扰或愿望开场。",
};
const modes: Record<string, string> = {
  product: "以产品特写为主，原图主体完整保真，突出细节与参数，全程不出现AI人脸或主播。",
  mixed: "图文混剪，短句卡、实拍素材和重点标注交替出现。",
  scenario: "在连续使用场景中展示商品或主题，明确环境、动作与因果关系；以手部、背影或局部动作演示，避免生成可识别人脸。",
  presenter:
    "由固定人物出镜讲解，人物描述贯穿各镜，保持自然肤质、真实纹理与轻微面部不对称。",
};
export function visualModeGuidance(direction?:ScriptDirection){
 const mode=direction?.videoMode;
 return mode==='product'?'Product close-up mode: no human faces, no AI presenters. Preserve the exact supplied product photo, proportions, logo and verified details.':
 mode==='mixed'?'Graphic montage mode: alternate supplied product close-ups, short visual beats and clean negative space for locally composed text cards. Do not bake text or captions into generated media.':
 mode==='scenario'?'Scenario demonstration mode: show a coherent environment and practical actions using hands, back views or cropped body details. Do not generate identifiable faces. Preserve the exact product design.':
 mode==='presenter'?'Presenter mode: use the same referenced person throughout, preserving facial identity, clothing and body proportions. Natural skin pores, subtle asymmetry; no plastic doll face. Uploaded human footage remains unchanged.':'';
}
export function scriptGuidance(direction?: ScriptDirection) {
  if (!direction) return "";
  return [
    direction.locale==="en"?"Write all on-screen titles, speech and instructions in natural English.":"",
    direction.requirements?"补充创作要求："+direction.requirements:"",
    categories[direction.category ?? ""],
    styles[direction.style ?? ""],
    hooks[direction.hook ?? ""],
    modes[direction.videoMode ?? ""],
    direction.presenter&&(!direction.videoMode||direction.videoMode==='presenter')
      ? "固定人物：" +
        direction.presenter.name +
        "。外貌：" +
        direction.presenter.appearance +
        "。默认音色：" +
        direction.presenter.voice
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}
