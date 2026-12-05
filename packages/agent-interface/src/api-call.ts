import {discoverNativeConnection} from "./native-connection.js";
import { z } from "zod";
export async function callStudioApi(raw: unknown) {
  const request = z
    .object({
      path: z
        .string()
        .startsWith("/api/")
        .refine(
          (value) =>
            !value.includes("#") &&
            !value.includes("\r") &&
            !value.includes("\n"),
        ),
      method: z.enum(["GET", "POST", "PATCH", "PUT", "DELETE"]).default("GET"),
      body: z.unknown().optional(),
    })
    .parse(raw);
  const explicitBase=process.env.STUDIO_SIDECAR_URL;
  const connection=process.env.STUDIO_LOCAL_AUTH_CAPABILITY&&explicitBase?undefined:await discoverNativeConnection();
  const base = explicitBase ?? connection?.sidecarUrl ?? "http://127.0.0.1:4320";
  if (!/^http:\/\/(?:127\.0\.0\.1|localhost):[0-9]+$/.test(base))
    throw new Error("请使用本机服务地址");
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  const capability=connection?.sidecarUrl===base?connection.capability:process.env.STUDIO_LOCAL_AUTH_CAPABILITY;
  if(capability)headers["X-Studio-Local-Auth"]=capability;
  if (process.env.STUDIO_ACTIVATION_TOKEN)
    headers.Authorization = "Bearer " + process.env.STUDIO_ACTIVATION_TOKEN;
  const response = await fetch(base + request.path, {
    method: request.method,
    headers,
    body:
      request.method === "GET" ? undefined : JSON.stringify(request.body ?? {}),
    signal: AbortSignal.timeout(15 * 60 * 1000),
  });
  const type = response.headers.get("content-type") ?? "",
    result = type.includes("json")
      ? await response.json()
      : { contentType: type, text: await response.text() };
  if (!response.ok)
    throw Object.assign(new Error("HTTP " + response.status + ": " + JSON.stringify(result)),{statusCode:response.status,result});
  return result;
}
