import type { IncomingMessage, ServerResponse } from "node:http";
import { stat } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { studioVideo } from "./delivery-assets.js";
import path from "node:path";

export async function streamDeliveryVideo(
  request: IncomingMessage,
  response: ServerResponse,
) {
  const url = new URL(request.url ?? "/", "http://127.0.0.1");
  const file = await studioVideo(url.searchParams.get("source") ?? "");
  return streamLocalFile(request,response,file,"video/mp4");
}
export async function streamLocalFile(request:IncomingMessage,response:ServerResponse,file:string,contentType:string){
  const metadata = await stat(file);
  let start = 0;
  let end = metadata.size - 1;
  if (request.headers.range) {
    const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range);
    if (!range || (!range[1] && !range[2])) {
      response
        .writeHead(416, { "Content-Range": "bytes */" + metadata.size })
        .end();
      return;
    }
    if (!range[1]) start = Math.max(0, metadata.size - Number(range[2]));
    else {
      start = Number(range[1]);
      if (range[2]) end = Math.min(end, Number(range[2]));
    }
    if (
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      start < 0 ||
      end < start ||
      start >= metadata.size
    ) {
      response
        .writeHead(416, { "Content-Range": "bytes */" + metadata.size })
        .end();
      return;
    }
    response.setHeader(
      "Content-Range",
      "bytes " + start + "-" + end + "/" + metadata.size,
    );
  }
  if(new URL(request.url??"/","http://127.0.0.1").searchParams.get("download")==="1"){
    const filename=encodeURIComponent(path.basename(file)).replace(/[!'()*]/g,character=>"%"+character.charCodeAt(0).toString(16).toUpperCase());
    response.setHeader("Content-Disposition","attachment; filename*=UTF-8''"+filename);
  }
  response.writeHead(request.headers.range ? 206 : 200, {
    "Content-Type": contentType,
    "Content-Length": end - start + 1,
    "Accept-Ranges": "bytes",
  });
  if (request.method === "HEAD") {
    response.end();
    return;
  }
  const stream = createReadStream(file, { start, end });
  stream.on("error", () => response.destroy());
  response.on("close", () => stream.destroy());
  stream.pipe(response);
}
