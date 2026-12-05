import React from "react";
import ReactDOM from "react-dom/client";
import {initializeRuntimeEndpoints} from "./runtime-endpoints";

async function start(){
 await initializeRuntimeEndpoints();
 const [{StudioShell},{StudioSessionProvider}]=await Promise.all([import("./StudioShell"),import("./StudioSession")]);
 ReactDOM.createRoot(document.getElementById("root")!).render(<React.StrictMode><StudioSessionProvider><StudioShell/></StudioSessionProvider></React.StrictMode>);
}
void start().catch(error=>{const root=document.getElementById("root")!;const message=document.createElement("p");message.setAttribute("role","alert");message.textContent="工作台启动失败："+(error as Error).message;const retry=document.createElement("button");retry.textContent="重新连接";retry.onclick=()=>location.reload();root.replaceChildren(message,retry);});
