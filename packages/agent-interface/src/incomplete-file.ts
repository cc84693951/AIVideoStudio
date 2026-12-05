import {unlink} from "node:fs/promises";
export async function removeIncompleteFile(file:string){
 const waits=[0,25,50,100,200,400,800];
 for(let index=0;index<waits.length;index++){
  if(waits[index])await new Promise(resolve=>setTimeout(resolve,waits[index]));
  try{await unlink(file);return;}catch(error){const code=(error as NodeJS.ErrnoException).code;if(code==="ENOENT")return;if(!["EPERM","EBUSY","EACCES"].includes(code??"")||index===waits.length-1)throw error;}
 }
}
