import { StudioRecordStore } from "./project-store.js";
import path from "node:path";
import {studioExportRoot} from "./studio-paths.js";
import { studioStateRoot } from "./studio-paths.js";

let store: StudioRecordStore | undefined;
let directory: string | undefined;
function registry() {
  const root = studioStateRoot();
  if (root !== directory) {
    store?.close();
    store = new StudioRecordStore(root);
    directory = root;
  }
  return store!;
}
export function registerStudioOutput(file: string) {
  registry().registerOutput(file);
}
export function registerStudioAttachment(file:string,exportRoot=studioExportRoot()){
 const relative=path.relative(path.resolve(exportRoot),path.resolve(file));
 if(!relative||relative.startsWith("..")||path.isAbsolute(relative)||!/[.](json|srt|wav|zip)$/i.test(file))throw new Error("导出附件必须位于当前成片目录内");
 registry().registerOutput(file,true);
}
export function registeredStudioOutput(file: string) {
  return registry().hasOutput(file);
}
export function registerStudioAsset(file: string) {
  registry().registerAsset(file);
}
export function registeredStudioAsset(file: string) {
  return registry().hasAsset(file);
}
process.once("exit", () => store?.close());
export function closeOutputRegistry(){store?.close();store=undefined;directory=undefined;}
