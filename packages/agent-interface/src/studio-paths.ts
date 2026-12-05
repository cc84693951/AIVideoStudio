import os from "node:os";
import path from "node:path";

export function studioStateRoot() {
  if (process.env.STUDIO_STATE_ROOT)
    return path.resolve(process.env.STUDIO_STATE_ROOT);
  const data =
    process.platform === "win32"
      ? (process.env.LOCALAPPDATA ??
        path.join(os.homedir(), "AppData", "Local"))
      : process.platform==='darwin'?path.join(os.homedir(),'Library','Application Support'):(process.env.XDG_DATA_HOME ??
        path.join(os.homedir(), ".local", "share"));
  return path.join(data, "com.studioplatform.videostudio", ".studio-state");
}
export function studioExportRoot() {
  if (process.env.STUDIO_EXPORT_ROOT)
    return path.resolve(process.env.STUDIO_EXPORT_ROOT);
  return path.join(path.dirname(studioStateRoot()), ".out_drafts");
}
