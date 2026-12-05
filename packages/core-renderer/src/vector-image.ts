import {DOMParser,XMLSerializer} from "@xmldom/xmldom";
import {readFile,writeFile} from "node:fs/promises";
export function validateSvg(bytes:Buffer){
 if(bytes.length>8*1024*1024)throw new Error("SVG 文件不得超过8MB");
 const text=bytes.toString("utf8");
 if(/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(text)||text.includes("\0"))throw new Error("SVG 包含不支持的外部声明");
 const document=new DOMParser({onError:(_level,message)=>{throw new Error("SVG XML格式无效："+message.slice(0,120));}}).parseFromString(text,"image/svg+xml");
 const root=document.documentElement;if(!root||root.localName!=="svg"||root.namespaceURI!=="http://www.w3.org/2000/svg")throw new Error("不是有效的SVG矢量图");
 const elements=document.getElementsByTagName("*");if(elements.length>50000)throw new Error("SVG 元素过多");
 for(let index=0;index<elements.length;index++){
  const element=elements.item(index)!;
  if(element.namespaceURI!=="http://www.w3.org/2000/svg"||/^(script|foreignObject|iframe|object|embed|audio|video|animate|animateMotion|animateTransform|set)$/i.test(element.localName??""))throw new Error("SVG 包含不支持的动态内容");
  for(let attributeIndex=0;attributeIndex<element.attributes.length;attributeIndex++){
   const attribute=element.attributes.item(attributeIndex)!,name=attribute.localName??attribute.name,value=attribute.value;
   if(name==="base"||name==="style"&&value.includes("\\"))throw new Error("SVG 不支持外部基址或转义样式");
   if(/^on/i.test(name))throw new Error("SVG 不接受事件脚本");
   if(name==="href"&&value&&!/^#[A-Za-z_][\w:.-]*$/.test(value)&&!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value))throw new Error("SVG 外部引用不能用于本机渲染");
   if(/@import|expression\s*\(|javascript:|file:/i.test(value))throw new Error("SVG 包含外部样式或脚本引用");
   for(const match of value.matchAll(/url\s*\(([^)]*)\)/gi)){if(!/^['"]?#[A-Za-z_][\w:.-]*['"]?$/.test(match[1].trim()))throw new Error("SVG 仅接受图内样式引用");}
  }
  if(element.localName==="style"){
   const css=element.textContent??"";
   if(/@import|\\|expression\s*\(|javascript:|file:/i.test(css))throw new Error("SVG 样式包含外部引用");
   for(const match of css.matchAll(/url\s*\(([^)]*)\)/gi)){if(!/^['"]?#[A-Za-z_][\w:.-]*['"]?$/.test(match[1].trim()))throw new Error("SVG 样式仅接受图内引用");}
  }
 }
 const box=(root.getAttribute("viewBox")??"").trim().split(/[ ,]+/).map(Number);
 const dimension=(name:string,fallback:number)=>{const raw=root.getAttribute(name);if(!raw)return fallback;const match=/^([0-9]+(?:[.][0-9]+)?)(?:px)?$/.exec(raw);return match?Number(match[1]):fallback;};
 const width=Math.round(dimension("width",box.length===4?box[2]:1024)),height=Math.round(dimension("height",box.length===4?box[3]:1024));
 if(!Number.isFinite(width)||!Number.isFinite(height)||width<1||height<1||width>8192||height>8192||width*height>16*1024*1024)throw new Error("SVG 画布尺寸超出本机渲染范围");
 root.setAttribute("width",String(width));root.setAttribute("height",String(height));
 return {width,height,normalized:new XMLSerializer().serializeToString(document)};
}
export async function rasterizeSvg(file:string,output:string){const svg=validateSvg(await readFile(file));const {createCanvas,loadImage}=await import("@napi-rs/canvas");const image=await loadImage(Buffer.from(svg.normalized));const canvas=createCanvas(svg.width,svg.height);canvas.getContext("2d").drawImage(image,0,0,svg.width,svg.height);await writeFile(output,await canvas.encode("png"));return {width:svg.width,height:svg.height};}
