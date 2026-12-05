import path from "node:path";
export function applyBundledRuntime(){
 const root=process.env.STUDIO_BUNDLED_RUNTIME;if(!root)return;
 const windows=process.platform==='win32',python=windows?path.join(root,'python','python.exe'):path.join(root,'python','bin','python3');
 const defaults={FFMPEG_BIN:path.join(root,"ffmpeg","bin",windows?"ffmpeg.exe":"ffmpeg"),FFPROBE_BIN:path.join(root,"ffmpeg","bin",windows?"ffprobe.exe":"ffprobe"),STUDIO_TTS_PYTHON:python,STUDIO_ASR_PYTHON:python,STUDIO_MEDIA_PYTHON:python,STUDIO_ASR_MODEL:path.join(root,"asr","model.int8.onnx"),STUDIO_ASR_TOKENS:path.join(root,"asr","tokens.txt"),...(process.platform==='darwin'?{STUDIO_FONT_FILE:path.join(root,'fonts','NotoSansCJKsc-Regular.otf')}:{})};
 for(const [key,value] of Object.entries(defaults))if(!process.env[key])process.env[key]=value;
}
