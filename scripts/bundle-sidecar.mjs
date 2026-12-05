import {createRequire} from "node:module";
import path from "node:path";
import {fileURLToPath} from "node:url";
const require=createRequire(import.meta.url),{build}=createRequire(require.resolve("vite/package.json"))("esbuild");
export async function buildStudioSidecar(root,output){
return build({
  metafile: true,
  banner: {
    js: 'import { createRequire as nodeCreateRequire } from "node:module"; const require=nodeCreateRequire(import.meta.url);',
  },
  absWorkingDir: root,
  entryPoints: {sidecar:"packages/agent-interface/src/sidecar-server.ts",cli:"packages/agent-interface/src/cli.ts",mcp:"packages/agent-interface/src/mcp-server.ts"},
  outdir: output,
  outExtension:{".js":".mjs"},
  bundle: true,
  platform: "node",
  external:["@napi-rs/canvas","@napi-rs/keyring"],
  format: "esm",
  target: "node24",
  tsconfig: "tsconfig.json",
});
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const root=fileURLToPath(new URL("../",import.meta.url));await buildStudioSidecar(root,path.join(root,"packages/desktop-app/src-tauri/resources/sidecar"));
}
