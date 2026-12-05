import {existsSync} from 'node:fs';
export function studioFontFile(){
 if(process.env.STUDIO_FONT_FILE)return process.env.STUDIO_FONT_FILE;
 const candidates=process.platform==='darwin'?['/System/Library/Fonts/PingFang.ttc','/System/Library/Fonts/STHeiti Medium.ttc','/Library/Fonts/Arial Unicode.ttf']:['C:/Windows/Fonts/msyh.ttc','/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'];
 const file=candidates.find(existsSync);if(!file)throw new Error('未找到中文字体，请在运行设置中配置STUDIO_FONT_FILE');return file;
}
export function studioFontFamily(){return process.platform==='darwin'?(process.env.STUDIO_BUNDLED_RUNTIME?'Noto Sans CJK SC':'PingFang SC'):'Microsoft YaHei';}
