export const MODEL_SERVICE_PRESETS=[
 {name:"本机模型网关",url:"http://127.0.0.1:3000/v1"},
 {name:"Atlas Cloud",url:"https://api.atlascloud.ai/v1"},
 {name:"OpenRouter",url:"https://openrouter.ai/api/v1"},
 {name:"DeepSeek",url:"https://api.deepseek.com"},
 {name:"Kimi",url:"https://api.moonshot.cn/v1"},
 {name:"智谱 GLM",url:"https://open.bigmodel.cn/api/paas/v4"},
 {name:"MiniMax",url:"https://api.minimax.chat/v1"},
 {name:"豆包（火山方舟）",url:"https://ark.cn-beijing.volces.com/api/v3"},
 {name:"OpenAI",url:"https://api.openai.com/v1"},
 {name:"Ollama 本地",url:"http://127.0.0.1:11434/v1"},
 {name:"Pollinations",url:"https://gen.pollinations.ai/v1"},
] as const;
export function normalizeModelBaseUrl(value:string){
 const url=new URL(value.trim());if(!["http:","https:"].includes(url.protocol)||url.username||url.password||url.search||url.hash)throw new Error("模型地址需为HTTP或HTTPS，密钥请单独填写，不要放进地址");
 if(url.hostname==="text.pollinations.ai")return "https://gen.pollinations.ai/v1";
 url.pathname=url.pathname.replace(/\/chat\/completions\/?$/,"").replace(/\/+$/,"");
 if(["api.atlascloud.ai","gen.pollinations.ai","api.openai.com"].includes(url.hostname)&&["","/","/api/v1"].includes(url.pathname))url.pathname="/v1";
 if(url.hostname==="openrouter.ai"&&["","/"].includes(url.pathname))url.pathname="/api/v1";
 if(url.port==="11434"&&["","/","/api"].includes(url.pathname))url.pathname="/v1";
 return url.href.replace(/\/+$/,"");
}
export function assertScriptModel(baseUrl:string,model:string,apiKey:string){
 const url=new URL(normalizeModelBaseUrl(baseUrl));
 if(url.hostname==="gen.pollinations.ai"&&!apiKey)throw new Error("Pollinations脚本服务需要API Key，请填写在密钥栏");
 if(url.hostname==="gen.pollinations.ai"&&apiKey.startsWith("pk_"))throw new Error("Pollinations生成请使用sk_密钥，pk_仅用于应用授权");
 if(url.port==="11434"){
  if(!model.includes(":"))throw new Error("Ollama请使用完整模型名及标签，例如qwen2.5:7b-instruct");
  const size=model.match(/(?:^|[-_:])(\d+(?:\.\d+)?)b(?=$|[-_:])/i);if(size&&Number(size[1])<7)throw new Error("此Ollama模型小于7B，请选择7B及以上的instruct模型生成结构化脚本");
 }
}
