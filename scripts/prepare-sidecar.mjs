import {buildStudioSidecar} from "./bundle-sidecar.mjs";
import {
  copyFile,
  cp,
  mkdir,
  readdir,
  readFile,
  writeFile,
  chmod,
} from "node:fs/promises";
import {createReadStream} from "node:fs";
import {createHash} from "node:crypto";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

if (!['win32','darwin'].includes(process.platform)) throw new Error("仅支持 Windows 和 macOS 安装包");
const windows=process.platform==='win32';

const root = fileURLToPath(new URL("../", import.meta.url));
const output = path.join(
  root,
  "packages/desktop-app/src-tauri/resources/sidecar",
);
const require = createRequire(import.meta.url);
await mkdir(output, { recursive: true });
await copyFile(path.join(root,'scripts/studio-data-backup.py'),path.join(output,'studio-data-backup.py'));
await copyFile(path.join(root,'DATA-BACKUP.md'),path.join(output,'DATA-BACKUP.md'));
await writeFile(path.join(output,'studio-data-backup.cmd'),'@echo off\r\nsetlocal\r\n"%~dp0runtime\\python\\python.exe" -X utf8 "%~dp0studio-data-backup.py" %*\r\nexit /b %errorlevel%\r\n');
if(!windows){await writeFile(path.join(output,'studio-data-backup.sh'),'#!/bin/sh\nset -eu\nbase=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)\nexec "$base/runtime/python/bin/python3" -X utf8 "$base/studio-data-backup.py" "$@"\n');await chmod(path.join(output,'studio-data-backup.sh'),0o755);}
const runtimeRoot=path.join(root,".portable-runtime"),runtimeManifestFile=path.join(runtimeRoot,"runtime-manifest.json");
const runtimeManifest=JSON.parse(await readFile(runtimeManifestFile,"utf8").catch(()=>{throw new Error("请先执行 npm run prepare:runtime，准备已校验的便携运行组件");}));
if(runtimeManifest.version!==1||runtimeManifest.platform!==process.platform+'-'+process.arch||!Array.isArray(runtimeManifest.files))throw new Error("便携组件清单无效");
async function digestFile(file){const hash=createHash("sha256");for await(const chunk of createReadStream(file))hash.update(chunk);return hash.digest("hex");}
for(const entry of runtimeManifest.files){
 const source=path.resolve(runtimeRoot,entry.path),target=path.resolve(output,"runtime",entry.path);
 if(!source.startsWith(runtimeRoot+path.sep)||!target.startsWith(path.join(output,"runtime")+path.sep))throw new Error("便携组件路径超出资源目录");
 if(await digestFile(target).catch(()=>"")===entry.sha256)continue;
 if(await digestFile(source)!==entry.sha256)throw new Error("便携组件源文件校验失败："+entry.path);
 await mkdir(path.dirname(target),{recursive:true});await copyFile(source,target);
 if(await digestFile(target)!==entry.sha256)throw new Error("便携组件复制校验失败："+entry.path);
}
await copyFile(runtimeManifestFile,path.join(output,"runtime","runtime-manifest.json"));
await cp(path.join(root,"packages/agent-interface/resources/examples"),path.join(output,"examples"),{recursive:true});
const built=await buildStudioSidecar(root,output);
await copyFile(process.execPath, path.join(output, windows?"node.exe":"node"));
if(!windows)await chmod(path.join(output,'node'),0o755);
for(const entry of ["cli","mcp"])await writeFile(path.join(output,"studio-"+entry+".cmd"),`@echo off
setlocal
set "STUDIO_BUNDLED_RUNTIME=%~dp0runtime"
set "STUDIO_MEDIA_MODULES=%~dp0python"
set "NODE_TLS_REJECT_UNAUTHORIZED=1"
set "NODE_USE_SYSTEM_CA=1"
"%~dp0node.exe" --preserve-symlinks-main "%~dp0${entry}.mjs" %*
exit /b %errorlevel%
`.replace(/\n/g,"\r\n"));
if(!windows)for(const entry of ['cli','mcp']){const file=path.join(output,'studio-'+entry+'.sh');await writeFile(file,`#!/bin/sh
set -eu
base=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
export STUDIO_BUNDLED_RUNTIME="$base/runtime" STUDIO_MEDIA_MODULES="$base/python" NODE_TLS_REJECT_UNAUTHORIZED=1 NODE_USE_SYSTEM_CA=1
exec "$base/node" --preserve-symlinks-main "$base/${entry}.mjs" "$@"
`);await chmod(file,0o755);}
const licenseFile = path.join(output, "NODE-LICENSE.txt");
const versionFile = path.join(output, "node-license-version.txt");
let cachedLicense = false;
try {
  cachedLicense =
    (await readFile(versionFile, "utf8")).trim() === process.version &&
    (await readFile(licenseFile, "utf8")).length > 1000;
} catch {}
if (!cachedLicense) {
  try {
    await copyFile(
      path.join(path.dirname(process.execPath), "LICENSE"),
      licenseFile,
    );
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    const response = await fetch(
      "https://raw.githubusercontent.com/nodejs/node/" +
        process.version +
        "/LICENSE",
    );
    if (!response.ok)
      throw new Error("无法获取 Node " + process.version + " 对应的分发许可证");
    await writeFile(licenseFile, await response.text());
  }
  await writeFile(versionFile, process.version);
}

const mediaModules = path.join(root, ".local-media", "yt_dlp");
if (require("node:fs").existsSync(mediaModules)) {
  const distribution = (await readdir(path.join(root, ".local-media"))).find(
    (name) => name.startsWith("yt_dlp-") && name.endsWith(".dist-info"),
  );
  if (!distribution) throw new Error("缺少 yt-dlp 分发许可证");
  await copyFile(
    path.join(root, ".local-media", distribution, "licenses", "LICENSE"),
    path.join(output, "YTDLP-LICENSE.txt"),
  );
  const mediaVersionFile=path.join(output,"media-module-version.txt");
  let mediaReady=false;
  try{mediaReady=(await readFile(mediaVersionFile,"utf8")).trim()===distribution&&
    (await readFile(path.join(output,"python","yt_dlp","version.py"),"utf8"))===(await readFile(path.join(mediaModules,"version.py"),"utf8"));}catch{}
  if(!mediaReady){
    await cp(mediaModules, path.join(output, "python", "yt_dlp"), {
      recursive: true,
      filter: (source) => !source.includes("__pycache__") && !source.endsWith(".pyc"),
    });
    await writeFile(mediaVersionFile,distribution);
  }
}

// Native Skia stays external to esbuild and is shipped with its own data and notices.
const nativePackages=["@napi-rs/canvas",windows?"@napi-rs/canvas-win32-x64-msvc":"@napi-rs/canvas-darwin-"+process.arch,...(!windows?["@napi-rs/keyring","@napi-rs/keyring-darwin-"+process.arch]:[])];
for(const name of nativePackages){await cp(path.join(root,"node_modules",name),path.join(output,"node_modules",name),{recursive:true});}
const bundledPackages = new Set(nativePackages);
for (const input of Object.keys(built.metafile.inputs)) {
  const parts = input.split(path.sep).join("/").split("/");
  const at = parts.lastIndexOf("node_modules");
  if (at < 0) continue;
  const name = parts[at + 1].startsWith("@")
    ? parts.slice(at + 1, at + 3).join("/")
    : parts[at + 1];
  bundledPackages.add(name);
}
await mkdir(path.join(output, "licenses"), { recursive: true });
for (const name of bundledPackages) {
  const directory = path.join(root, "node_modules", name);
  const candidates = await readdir(directory);
  const license = candidates.find((file) =>
    /^licen[sc]e(?:[.-].*)?$/i.test(file),
  );
  if (license)
    await copyFile(
      path.join(directory, license),
      path.join(output, "licenses", name.replaceAll("/", "_") + "-LICENSE.txt"),
    );
}
