import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const sites = [
  { name: "clinic", port: 5173, root: fileURLToPath(new URL("../apps/clinic/dist/", import.meta.url)) },
  { name: "payer", port: 5174, root: fileURLToPath(new URL("../apps/payer/dist/", import.meta.url)) },
  { name: "appeals", port: 5175, root: fileURLToPath(new URL("../apps/appeals/dist/", import.meta.url)) },
];

const workerPolicy = "default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'";
const contentTypes = new Map([
  [".css", "text/css; charset=utf-8"],
  [".html", "text/html; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".mjs", "text/javascript; charset=utf-8"],
  [".svg", "image/svg+xml"],
]);

function publicAgentFile(pathname) {
  return pathname === "/agent-manifest.json"
    || pathname.endsWith(".network.json")
    || pathname === "/links.json"
    || pathname === "/agent-mcp.json"
    || pathname.startsWith("/.well-known/")
    || pathname === "/bridge/agent-manifest.json";
}

function responseHeaders(pathname, filePath) {
  const headers = {
    "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
    "Content-Type": contentTypes.get(path.extname(filePath)) ?? "application/octet-stream",
    Expires: "0",
    Pragma: "no-cache",
    "X-Content-Type-Options": "nosniff",
  };

  if (publicAgentFile(pathname)) {
    headers["Access-Control-Allow-Origin"] = "*";
  }
  if (pathname === "/runtime/sandbox-worker.js") {
    headers["Content-Security-Policy"] = workerPolicy;
  }

  return headers;
}

function createSiteServer(site) {
  return createServer(async (request, response) => {
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405, { Allow: "GET, HEAD" });
      response.end();
      return;
    }

    let pathname;
    try {
      pathname = decodeURIComponent(new URL(request.url ?? "/", "http://localhost").pathname);
    } catch {
      response.writeHead(400);
      response.end("Bad request");
      return;
    }

    const root = path.resolve(site.root);
    const filePath = path.resolve(root, `.${pathname}`);
    if (filePath !== root && !filePath.startsWith(`${root}${path.sep}`)) {
      response.writeHead(403);
      response.end("Forbidden");
      return;
    }

    let fileInfo;
    try {
      fileInfo = await stat(filePath);
    } catch {
      response.writeHead(404);
      response.end("Not found");
      return;
    }

    const servedPath = fileInfo.isDirectory() ? path.join(filePath, "index.html") : filePath;
    if (fileInfo.isDirectory()) {
      try {
        fileInfo = await stat(servedPath);
      } catch {
        response.writeHead(404);
        response.end("Not found");
        return;
      }
    }
    if (!fileInfo.isFile()) {
      response.writeHead(404);
      response.end("Not found");
      return;
    }

    response.writeHead(200, {
      ...responseHeaders(pathname, servedPath),
      "Content-Length": fileInfo.size,
    });
    if (request.method === "HEAD") {
      response.end();
      return;
    }
    createReadStream(servedPath).pipe(response);
  });
}

const servers = sites.map((site) => {
  const server = createSiteServer(site);
  server.on("error", (error) => {
    console.error(`Could not serve ${site.name} on port ${site.port}:`, error.message);
    process.exitCode = 1;
  });
  server.listen(site.port, "::1", () => {
    console.log(`${site.name} serving ${site.root} at http://[::1]:${site.port}/`);
  });
  return server;
});

function stopServers() {
  for (const server of servers) {
    server.close();
  }
}

process.once("SIGINT", stopServers);
process.once("SIGTERM", stopServers);