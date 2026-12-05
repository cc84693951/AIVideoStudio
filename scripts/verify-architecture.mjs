#!/usr/bin/env node
/**
 * Clean-Room Architecture & Physical Isolation Guard
 *
 * Enforces two non-negotiable commercial platform rules:
 * 1. Physical Engine Isolation:
 *    - `@platform/engine-topic` (AI Topic Video Pipeline) MUST NEVER import `@platform/engine-commerce`
 *    - `@platform/engine-commerce` (E-Commerce Product Video Pipeline) MUST NEVER import `@platform/engine-topic`
 *    - `@platform/contracts`, `@platform/core-*` MUST NEVER import either business engine
 * 2. Commercial License Hygiene (Closed-Source Desktop Installer Safety):
 *    - Zero AGPL-3.0 / GPL-3.0 dependencies or imports from external vendor repos (`clipforge`, `short-video-factory`, `remotion`)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PACKAGES_DIR = path.join(ROOT, "packages");

const FORBIDDEN_PACKAGES = new Set([
  "clipforge",
  "short-video-factory",
  "remotion",
  "@remotion/cli",
  "@remotion/renderer",
  "@remotion/bundler",
]);

const IMPORT_RULES = [
  {
    pkgDir: "engine-topic",
    forbiddenSubstrings: ["@platform/engine-commerce", "engine-commerce", "02_京东电商产品视频"],
    reason: "Engine A (AI Topic) must stay strictly isolated from Engine B (E-Commerce).",
  },
  {
    pkgDir: "engine-commerce",
    forbiddenSubstrings: ["@platform/engine-topic", "engine-topic", "01_AI主题自动出片"],
    reason: "Engine B (E-Commerce) must stay strictly isolated from Engine A (AI Topic).",
  },
  {
    pkgDir: "contracts",
    forbiddenSubstrings: ["@platform/engine-topic", "@platform/engine-commerce"],
    reason: "Shared contracts must remain engine-agnostic.",
  },
  {
    pkgDir: "core-ab-matrix",
    forbiddenSubstrings: ["@platform/engine-topic", "@platform/engine-commerce"],
    reason: "Core A/B matrix must remain engine-agnostic.",
  },
  {
    pkgDir: "core-renderer",
    forbiddenSubstrings: ["@platform/engine-topic", "@platform/engine-commerce", "remotion"],
    reason: "Core renderer must remain engine-agnostic and 100% MIT clean-room.",
  },
  {
    pkgDir: "core-jianying",
    forbiddenSubstrings: ["@platform/engine-topic", "@platform/engine-commerce"],
    reason: "Core Jianying draft exporter must remain engine-agnostic.",
  },
];

function walkSourceFiles(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", "dist", "target", ".next"].includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkSourceFiles(full, acc);
    } else if (/\.(ts|tsx|mts|mjs|js|rs)$/.test(entry.name)) {
      acc.push(full);
    }
  }
  return acc;
}

const violations = [];

// 1. Check all package.json files for forbidden AGPL/commercial-restricted packages
const pkgJsonPaths = [path.join(ROOT, "package.json")];
if (fs.existsSync(PACKAGES_DIR)) {
  for (const d of fs.readdirSync(PACKAGES_DIR)) {
    const p = path.join(PACKAGES_DIR, d, "package.json");
    if (fs.existsSync(p)) pkgJsonPaths.push(p);
  }
}

for (const pkgPath of pkgJsonPaths) {
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  const allDeps = { ...pkg.dependencies, ...pkg.devDependencies, ...pkg.peerDependencies };
  for (const depName of Object.keys(allDeps)) {
    if (FORBIDDEN_PACKAGES.has(depName)) {
      violations.push(`[LICENSE-GUARD] Forbidden dependency "${depName}" found in ${path.relative(ROOT, pkgPath)}`);
    }
  }
}

// 2. Check cross-engine import boundaries and external vendor leakage
for (const rule of IMPORT_RULES) {
  const dir = path.join(PACKAGES_DIR, rule.pkgDir);
  for (const file of walkSourceFiles(dir)) {
    const content = fs.readFileSync(file, "utf8");
    const lines = content.split(/\r?\n/);
    lines.forEach((line, idx) => {
      if (!/\b(import|export|require)\b/.test(line)) return;
      for (const bad of rule.forbiddenSubstrings) {
        if (line.includes(bad)) {
          violations.push(
            `[ISOLATION-GUARD] ${path.relative(ROOT, file)}:${idx + 1} matched "${bad}" -> ${rule.reason}`
          );
        }
      }
    });
  }
}

// 3. Global scan against accidental relative imports into vendor AGPL directories
for (const file of walkSourceFiles(PACKAGES_DIR)) {
  const content = fs.readFileSync(file, "utf8");
  if (/vendor[\\/](clipforge|short-video-factory)/.test(content)) {
    violations.push(`[CLEAN-ROOM-GUARD] ${path.relative(ROOT, file)} references AGPL vendor directory!`);
  }
}

if (violations.length > 0) {
  console.error("❌ Architecture / Clean-Room Verification FAILED:");
  for (const v of violations) console.error("  -", v);
  process.exit(1);
}

console.log(
  `✅ Architecture & License Guard PASSED (${pkgJsonPaths.length} manifests checked, physical isolation verified).`
);
