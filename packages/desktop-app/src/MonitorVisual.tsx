import {SIDECAR_BASE} from "./runtime-endpoints";
import {useEffect,useRef,type CSSProperties} from "react";
export function MonitorVisual({file,preview,fallback,alt,localTime,segmentOffset,playing,cover,style}:{file?:string;preview?:string;fallback?:string;alt?:string;localTime:number;segmentOffset?:number;playing:boolean;cover:boolean;style:CSSProperties}){
 const video=useRef<HTMLVideoElement>(null),dynamic=!!file&&/[.](mp4|webm|mov|m4v)$/i.test(file);
 const sync=()=>{const player=video.current;if(!player||(!Number.isFinite(player.duration)||player.duration<=0))return;const target=segmentOffset!==undefined?Math.min(Math.max(0,player.duration-.025),segmentOffset+localTime):Math.max(0,localTime)%player.duration;if(Math.abs(player.currentTime-target)>.15)player.currentTime=target;if(playing){if(player.paused)void player.play().catch(()=>{});}else player.pause();};
 useEffect(()=>{sync();},[file,localTime,segmentOffset,playing]);
 useEffect(()=>()=>{video.current?.pause();},[]);
 const frameStyle:CSSProperties=cover?{inset:0,top:0,left:0,width:"100%",height:"100%",maxWidth:"none",maxHeight:"none",objectFit:"cover",transform:"none"}:style;
 if(dynamic&&preview)return <video className="front monitor-video" ref={video} src={SIDECAR_BASE + "/api/files/"+encodeURIComponent(file!)} muted playsInline preload="metadata" onLoadedMetadata={sync} aria-label={alt} style={frameStyle}/>;
 return preview||fallback?<img className="front" src={preview||fallback} alt={alt} style={frameStyle}/>:null;
}
