import type {AdRecipe} from "./ad-recipes.js";

// Independently authored production briefs. No third-party template/code import.
// Each industry contributes its own demonstration and evidence requirements.
const industries:[string,string,NonNullable<AdRecipe['goodFor']>[number],string,string,string[]][]=[
 ['无线耳机','Wireless earbuds','digital','展示佩戴、收纳和实际操作','核对连接方式与已提供的续航资料',['耳机','蓝牙','earbuds']],
 ['便携充电','Portable charging','digital','展示接口、携带和连接过程','只引用已核实的容量、功率和兼容信息',['充电','电源','power bank']],
 ['手机支架','Phone stands','digital','展示摆放、调节和收纳过程','核对适配尺寸与固定方式',['支架','手机架','phone stand']],
 ['键盘鼠标','Keyboards and mice','digital','展示按键、握持和桌面操作','核对连接、布局和已验证功能',['键盘','鼠标','keyboard','mouse']],
 ['桌面音箱','Desktop speakers','digital','展示外观、接口和桌面摆放','声音表现仅使用真实录音或明确示意',['音箱','音响','speaker']],
 ['智能穿戴','Smart wearables','digital','展示佩戴、屏幕和已提供功能','不把健康提示写成诊断或治疗效果',['手表','手环','wearable']],
 ['家用投影','Home projectors','digital','展示摆位、接口和真实播放场景','核对光照条件与已核实显示参数',['投影','projector']],
 ['日常洁面','Daily cleansing','beauty','展示包装、取用和使用步骤','只用已提供的成分、用途和注意事项',['洁面','洗面','cleanser']],
 ['唇部彩妆','Lip makeup','beauty','展示包装、质地和真实试色','说明试色光线，不推断适合所有肤色',['口红','唇釉','lipstick']],
 ['底妆工具','Makeup tools','beauty','展示工具结构、取粉和清洗','不编造遮盖、持妆或功效数据',['粉扑','化妆刷','makeup']],
 ['头发护理','Hair care','beauty','展示取用、梳理和已提供步骤','只陈述已核实用途，不承诺生发效果',['洗发','护发','hair']],
 ['日常香氛','Everyday fragrance','beauty','展示瓶身、喷头和使用场景','香调以商品资料为准，感受标为个人体验',['香水','香氛','fragrance']],
 ['防晒护理','Sun care','beauty','展示包装、取量和涂抹步骤','防护参数及适用条件必须来自商品资料',['防晒','sunscreen']],
 ['护肤礼盒','Skin-care gift sets','beauty','逐件展示礼盒内容和取用顺序','核对实际套装清单，不添加未包含的赠品',['礼盒','护肤','skin care']],
 ['保温杯具','Drinkware','home','展示杯盖、握持、清洗和收纳','只引用已验证的容量、材料与测试条件',['水杯','保温杯','杯子','tumbler']],
 ['厨房锅具','Cookware','home','展示锅体结构、握柄和真实烹饪','材料、涂层和加热限制以商品资料为准',['锅','煎锅','cookware']],
 ['厨房小电','Kitchen appliances','home','展示装配、操作和清洁步骤','不虚构时间、能耗或食物效果',['空气炸锅','料理机','kitchen appliance']],
 ['清扫设备','Cleaning devices','home','展示准备、运行和清理过程','清洁面积与能力只用已提供的真实测试',['扫地','吸尘','vacuum']],
 ['家居清洁','Household cleaning','home','展示用量、操作和清洁前后条件','不编造除菌比例和特殊功效',['清洁','洗涤','cleaning']],
 ['空间收纳','Home storage','home','展示分类、放置和取用路径','核对尺寸、承重和实际容量',['收纳','整理','storage']],
 ['民宿住宿','Stays and rooms','home','按到达、房间和公共空间组织动线','房型、设施、价格与预订条件以当前资料为准',['民宿','酒店','住宿','hotel']],
 ['咖啡茶饮','Coffee and tea','food','展示包装、取用和冲泡步骤','风味标注为个人体验，配料以包装为准',['咖啡','茶','coffee','tea']],
 ['烘焙点心','Bakery treats','food','展示包装、切面和分享场景','核对配料、净含量和过敏原资料',['蛋糕','面包','饼干','bakery']],
 ['坚果零食','Nuts and snacks','food','展示开袋、分量和储存方式','不把普通食品描述成治疗或减重产品',['坚果','零食','snack']],
 ['水果生鲜','Fresh produce','food','展示整件、切面和储存建议','产地、规格与新鲜条件以本批商品信息为准',['水果','生鲜','fruit']],
 ['地方特产','Regional specialties','food','从包装、食用方式讲到产地资料','不编造历史、地理认证和独家来源',['特产','地方','specialty']],
 ['酒水饮品','Beverages','food','展示包装、倒取和搭配场景','饮品成分及适用限制按商品资料说明',['酒','饮料','饮品','beverage']],
 ['到店餐饮','Local dining','food','按到店、点单、上菜组织体验','价格、套餐和预约条件以当前商家资料为准',['餐饮','餐厅','到店','restaurant']],
 ['日常穿搭','Everyday outfits','fashion','展示面料细节、搭配和活动状态','尺码、材质和试穿条件写清楚',['衣服','穿搭','服装','outfit']],
 ['鞋履试穿','Shoes and fit','fashion','展示鞋面、鞋底和真实行走','脚感标为个人体验，尺码依据实际试穿',['鞋','鞋子','shoes']],
 ['通勤箱包','Bags and luggage','fashion','展示开合、分区和装载过程','尺寸、容量与材质只引用已核实资料',['包','箱包','行李','bag']],
 ['日常配饰','Everyday accessories','fashion','展示细节、佩戴和搭配','不推断材质纯度、鉴定或保值能力',['饰品','配饰','项链','accessory']],
 ['运动服饰','Sportswear','fashion','展示剪裁、穿着和实际运动','不虚构性能测试或专业认证',['运动服','瑜伽','sportswear']],
 ['户外装备','Outdoor gear','fashion','展示装配、携带和真实使用条件','核对防护参数及限制，不夸大极端环境性能',['户外','露营','outdoor']],
 ['亲子用品','Family essentials','fashion','展示细节、搭配和实际使用方式','年龄、尺寸和注意事项仅来自已核实资料',['亲子','母婴','儿童','family']],
];

const structures:{id:string;zh:string;en:string;group:AdRecipe['group'];mode:AdRecipe['videoMode'];style:AdRecipe['styleType'];look:string;camera:string;caption:AdRecipe['compose']['captionPreset'];bgm:AdRecipe['compose']['bgm'];brief:string}[]=[
 {id:'detail',zh:'细节特写',en:'Detail tour',group:'product_show',mode:'product_closeup',style:'unboxing',look:'studio',camera:'macro',caption:'minimal',bgm:'chill',brief:'先展示可辨识的实物细节，再解释用途，最后给出查看资料的行动。'},
 {id:'turntable',zh:'转台展示',en:'Turntable showcase',group:'product_show',mode:'product_closeup',style:'comparison',look:'studio',camera:'orbit',caption:'minimal',bgm:'energetic',brief:'以完整主体建立外观，再用两个局部观察角度作客观比较；商品轮廓和材质保持一致。'},
 {id:'scenario',zh:'场景实演',en:'Practical scenario',group:'lifestyle',mode:'scene_demo',style:'scenario',look:'warm',camera:'pan-right',caption:'standard',bgm:'chill',brief:'从具体使用时刻进入，连续展示准备、使用和收尾，不跳过必要操作。'},
 {id:'problem',zh:'痛点解题',en:'Problem and solution',group:'lifestyle',mode:'scene_demo',style:'pain-point',look:'daylight',camera:'push',caption:'bold',bgm:'upbeat',brief:'用一个可观察的不便开场，只针对资料支持的功能给出演示和适用边界。'},
 {id:'interview',zh:'体验采访',en:'Experience interview',group:'presenter',mode:'live_presenter',style:'interview',look:'documentary',camera:'locked',caption:'karaoke',bgm:'chill',brief:'以真实问题、演示和条件说明组织问答；不用虚构顾客、销量或用户评价作证据。'},
 {id:'presenter',zh:'人物讲解',en:'Presenter explanation',group:'presenter',mode:'live_presenter',style:'talking_head',look:'daylight',camera:'push',caption:'karaoke',bgm:'upbeat',brief:'主播先给出选择问题，接实物展示和资料核对，最后说明适合谁；旁白经TTS后制。'},
 {id:'story',zh:'生活故事',en:'Everyday story',group:'story',mode:'scene_demo',style:'story',look:'warm',camera:'pan-left',caption:'standard',bgm:'emotional',brief:'以人物的小目标、使用中的动作和完成目标的结果展开；故事不得代替真实商品证据。'},
 {id:'drama',zh:'情景短剧',en:'Short scene',group:'story',mode:'scene_demo',style:'drama',look:'documentary',camera:'locked',caption:'bold',bgm:'energetic',brief:'用一个场景中的需求分歧推进，依次给出行动、商品细节和双方确认，不伪造测试。'},
 {id:'reversal',zh:'视角反转',en:'Change of perspective',group:'story',mode:'graphic_montage',style:'reversal',look:'cool',camera:'pull',caption:'bold',bgm:'energetic',brief:'开场提出一个可核实的误解，中段展示资料与细节，结尾回收观察角度，不制造虚假承诺。'},
 {id:'promo',zh:'活动核对',en:'Offer explained',group:'promo',mode:'graphic_montage',style:'pain-point',look:'studio',camera:'push',caption:'bold',bgm:'upbeat',brief:'先展示商品和已提供的活动信息，再解释价格、套装、门槛和适用时间；资料缺失则不写促销。'},
 {id:'pov',zh:'物品自述',en:'Product point of view',group:'creative',mode:'graphic_montage',style:'product_pov',look:'cool',camera:'orbit',caption:'karaoke',bgm:'upbeat',brief:'用物品第一视角串联可见结构和日常用途；拟人台词不添加商品未提供的能力。'},
];

export function createIndustryAdRecipes(parse:(raw:unknown)=>AdRecipe):AdRecipe[]{
 return industries.flatMap(([zh,en,category,demo,evidence,keywords],industry)=>structures.map(structure=>parse({
  id:`industry-${industry}-${structure.id}`,name:{zh:zh+' · '+structure.zh,en:en+' · '+structure.en},
  tagline:{zh:demo,en:structure.en+' for '+en.toLowerCase()+'.'},group:structure.group,goodFor:[category],keywords:[zh,...keywords,structure.zh,structure.en],
  styleType:structure.style,videoMode:structure.mode,look:structure.look,
  cameraPlan:{hook:'push',product_reveal:'orbit',demo:structure.camera,social_proof:'macro',cta:'pull'},
  compose:{captionPreset:structure.caption,bgm:structure.bgm,bgmDuck:true,quality:'standard',productCard:true},
  scriptHint:{zh:`${structure.brief}${demo}。${evidence}。仅选择当前资料支持的动作；没有演示依据时只展示外观，不编写参数、折扣或效果。`,en:'Use verified product facts and supplied references. Show the actual demonstration and its conditions; do not invent specifications or claims.'},
 })));
}
