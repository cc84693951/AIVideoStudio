import { applyBundledRuntime } from "../packages/agent-interface/src/bundled-runtime.js";
import { renderMotionElement, motionElementArgs, MOTION_ELEMENT_USAGE } from "../packages/agent-interface/src/motion-elements.js";
applyBundledRuntime();
const args = process.argv.slice(2);
if (args.includes("--help")) console.log(MOTION_ELEMENT_USAGE);
else try { console.log(JSON.stringify(await renderMotionElement(motionElementArgs(args)))); }
catch (error) { console.error((error as Error).message); process.exitCode = 1; }
