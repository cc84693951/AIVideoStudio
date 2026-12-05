import {mkdir,readFile,rename} from "node:fs/promises";
import {createWriteStream} from "node:fs";
import path from "node:path";
import {Readable,Transform} from "node:stream";
import {pipeline} from "node:stream/promises";
import {randomUUID} from "node:crypto";
// Persist a successful provider receipt before parsing. A crash after the paid
// response must not force another generation request. Partial receipts remain
// separate and are never treated as a complete result.
export async function captureProviderResponse(response:Response,file:string,secret:string){
 if(!response.body)throw new Error("平台成功响应没有内容");
 await mkdir(path.dirname(file),{recursive:true});
 const partial=file+"."+randomUUID()+".partial",maxBytes=256*1024*1024;
 let bytes=0,carry=Buffer.alloc(0);
 const quoted=secret.length<12;
 const needle=secret?Buffer.from(quoted?JSON.stringify(secret):secret):undefined;
 const replacement=Buffer.from(quoted?JSON.stringify("[REDACTED]"):"[REDACTED]");
 const filter=new Transform({
  transform(chunk:Buffer,_encoding,callback){
   bytes+=chunk.length;if(bytes>maxBytes){callback(new Error("平台回执超过256MB，已保留部分原始回执，未重新生成"));return;}
   if(!needle?.length){this.push(chunk);callback();return;}
   carry=Buffer.concat([carry,chunk]);
   let index:number;
   while((index=carry.indexOf(needle))>=0){this.push(carry.subarray(0,index));this.push(replacement);carry=carry.subarray(index+needle.length);}
   const length=Math.max(0,carry.length-needle.length+1);if(length){this.push(carry.subarray(0,length));carry=carry.subarray(length);}
   callback();
  },
  flush(callback){if(carry.length)this.push(carry);callback();}
 });
 await pipeline(Readable.fromWeb(response.body as any),filter,createWriteStream(partial,{flags:"wx",mode:0o600}));
 await rename(partial,file);
 return readFile(file,"utf8");
}

