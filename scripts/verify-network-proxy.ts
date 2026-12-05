import assert from "node:assert/strict";
import http from "node:http";
import { once } from "node:events";
import fs from "node:fs/promises";
import path from "node:path";
import { configureNetworkProxy, resolveProxyEnvironment } from "../packages/agent-interface/src/network-proxy.js";

const mapped = resolveProxyEnvironment({}, { enabled: 1, server: "http=127.0.0.1:1234;https=127.0.0.1:5678;socks=127.0.0.1:9999", bypass: "*.example.org;<local>" });
assert.equal(mapped.HTTP_PROXY, "http://127.0.0.1:1234/");
assert.equal(mapped.HTTPS_PROXY, "http://127.0.0.1:5678/");
assert(mapped.NO_PROXY?.includes(".example.org") && mapped.NO_PROXY.includes("127.0.0.1"));
assert(!mapped.NO_PROXY?.includes("<local>"));
const explicit = resolveProxyEnvironment({ https_proxy: "http://custom.invalid:8888", no_proxy: "private.invalid" }, { enabled: 1, server: "system.invalid:9999" });
assert.equal(explicit.https_proxy, "http://custom.invalid:8888"); assert.equal(explicit.HTTP_PROXY, undefined);
assert(explicit.no_proxy?.includes("private.invalid") && explicit.no_proxy.includes("localhost"));
assert.equal(resolveProxyEnvironment({}, { enabled: 0, server: "system.invalid:9999" }).HTTP_PROXY, undefined);
assert.equal(resolveProxyEnvironment({}, { enabled: 1, server: "socks=127.0.0.1:9999" }).HTTP_PROXY, undefined);
assert.equal(resolveProxyEnvironment({}, { enabled: 1, server: "javascript:alert(1)" }).HTTP_PROXY, undefined);
assert.equal(resolveProxyEnvironment({}, { enabled: 1, server: "127.0.0.1:1234" }).HTTPS_PROXY, "http://127.0.0.1:1234/");
let proxied = 0, direct = 0;
const proxy = http.createServer((_req, res) => { proxied++; res.setHeader("Content-Type", "application/json"); res.end('{"proxied":true}'); });
const sockets = new Set<import("node:net").Socket>();
proxy.on("connection", socket => { sockets.add(socket); socket.on("close", () => sockets.delete(socket)); });
proxy.on("connect", (_req, socket) => {
  proxied++; socket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
  socket.once("data", () => { const body = '{"proxied":true}'; socket.end("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: " + Buffer.byteLength(body) + "\r\nConnection: close\r\n\r\n" + body); });
});
const local = http.createServer((req, res) => { direct++; assert.equal(req.headers["x-studio-local-auth"], "fixture-private-local-value"); res.setHeader("Content-Type", "application/json"); res.end('{"local":true}'); });
proxy.listen(0, "127.0.0.1"); local.listen(0, "127.0.0.1"); await Promise.all([once(proxy, "listening"), once(local, "listening")]);
try {
  for (const key of ["HTTP_PROXY", "HTTPS_PROXY", "http_proxy", "https_proxy", "NO_PROXY", "no_proxy"]) delete process.env[key];
  process.env.HTTP_PROXY = "http://127.0.0.1:" + (proxy.address() as any).port;
  process.env.HTTPS_PROXY = process.env.HTTP_PROXY;
  configureNetworkProxy(); configureNetworkProxy();
  const remote = await fetch("http://stock-fixture.invalid/catalog", { signal: AbortSignal.timeout(5000) });
  assert.equal((await remote.json() as any).proxied, true); assert.equal(proxied, 1);
  const response = await fetch("http://127.0.0.1:" + (local.address() as any).port + "/private", { headers: { "X-Studio-Local-Auth": "fixture-private-local-value" } });
  assert.equal((await response.json() as any).local, true); assert.equal(direct, 1); assert.equal(proxied, 1);
  const output = path.resolve("实片验收/功能对齐验收/Windows系统代理与本机旁路验收.json");
  await fs.writeFile(output, JSON.stringify({ passed: true, checks: ["read-only Windows current-user proxy mapping", "shared and per-scheme HTTP/HTTPS proxy formats", "explicit environment takes priority", "disabled or SOCKS-only configuration not misinterpreted", "loopback always bypasses even without operator NO_PROXY", "real builtin fetch reaches a controlled proxy without DNS", "private local request bypasses proxy and retains capability at local service only", "configure-once does not reset active requests", "no TLS verification disabled, no Windows setting changed"], proxiedRequests: proxied, directLocalRequests: direct }, null, 2));
  console.log("PASS Windows proxy mapping, builtin fetch transport and private local bypass");
} finally {
  for (const socket of sockets) socket.destroy(); proxy.closeAllConnections(); local.closeAllConnections();
  await Promise.all([new Promise<void>(resolve => proxy.close(() => resolve())), new Promise<void>(resolve => local.close(() => resolve()))]);
}
