import {FirstRunSetup} from "./FirstRunSetup";
import {useStudioPreferences} from "./studio-preferences";
import { uiText } from "./ui-text";
import { LibraryWorkspace } from "./LibraryWorkspace";
import { useEffect, useState } from "react";
import { App } from "./App";
import { ProjectDashboard } from "./ProjectDashboard";
import { readStudioRoute, navigateStudio } from "./navigation";
import "./project-shell.css";
import { readLocalJson } from "./local-client";
export function StudioShell() {
    const {language}=useStudioPreferences();
    useEffect(()=>{document.documentElement.lang=language==="en"?"en":"zh-Hans";},[language]);
    const [route, setRoute] = useState(readStudioRoute);
    const resolving = route.kind === "workbench" && !!route.projectId && !route.lane;
    useEffect(() => {
        if (!resolving)
            return;
        const controller = new AbortController();
        void readLocalJson<{
            lane: "commerce" | "topic";
        }>("/api/project/" + encodeURIComponent(route.projectId!), controller.signal)
            .then(project => setRoute(current => current.projectId === route.projectId ? { ...current, lane: project.lane } : current))
            .catch(() => { if (!controller.signal.aborted)
            setRoute(current => current.projectId === route.projectId ? { kind: "missing" } : current); });
        return () => controller.abort();
    }, [resolving, route.projectId]);
    useEffect(() => {
        const update = () => setRoute(readStudioRoute());
        addEventListener("popstate", update);
        addEventListener("studio:navigation", update);
        return () => {
            removeEventListener("popstate", update);
            removeEventListener("studio:navigation", update);
        };
    }, []);
    return (<><FirstRunSetup/>
      {resolving && <div className="opening-project" role="status">{uiText("正在打开项目…")}</div>}
      {(route.kind === "presenters" || route.kind === "settings" || route.kind === "products" || route.kind === "showcase") && <LibraryWorkspace key={route.kind + ":" + route.lane} kind={route.kind} lane={route.lane ?? "commerce"}/>}
      <div hidden={route.kind === "workbench" || route.kind === "presenters" || route.kind === "settings" || route.kind === "products" || route.kind === "showcase"}>
        <ProjectDashboard route={route}/>
      </div>
      <div hidden={route.kind !== "workbench" || resolving}>
        <App route={route.kind === "workbench" && !resolving ? route : undefined} onHome={() => navigateStudio("/")}/>
      </div>
    </>);
}
