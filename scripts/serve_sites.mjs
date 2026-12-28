import { createReadStream, existsSync } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const sites = [
  { name: "clinic", port: 5173, root: fileURLToPath(new URL("../apps/clinic/dist/", import.meta.url)) },
  { name: "payer", port: 5174, root: fileURLToPath(new URL("../apps/payer/dist/", import.meta.url)) },
  { name: "appeals", port: 5175, root: fileURLToPath(new URL("../apps/appeals/dist/", import.meta.url)) },
];
const payerApiDirectory = new URL("../apps/payer/api/", import.meta.url);
const localPayerPublicKeyText = process.env.LOCAL_PAYER_PUBLIC_KEY_JSON;
if (!localPayerPublicKeyText || !process.env.PAYER_SIGNING_KEY_JWK ||
    !process.env.PAYER_SIGNING_KEY_ID || !process.env.PAYER_ISSUER_ORIGIN) {
  throw new Error("The local payer server requires its in-memory ephemeral signing configuration.");
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.endsWith(".js") && context.parentURL?.startsWith(payerApiDirectory.href)) {
      const sourceUrl = new URL(`${specifier.slice(0, -3)}.ts`, context.parentURL);
      if (existsSync(fileURLToPath(sourceUrl))) {
        return nextResolve(sourceUrl.href, context);
      }
    }
    return nextResolve(specifier, context);
  },
});

const workerPolicy = "default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'";
const payerApiHandlers = await Promise.all([
  import(new URL("../apps/payer/api/decide.ts", import.meta.url)),
  import(new URL("../apps/payer/api/requirements.ts", import.meta.url)),
]);
const payerHandlers = new Map([
  ["/api/decide", payerApiHandlers[0].default],
  ["/api/requirements", payerApiHandlers[1].default],
]);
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
    || pathname === "/payer-public-key.json"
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

async function readJsonBody(request, response) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 16 * 1024) {
      response.writeHead(413, { "Content-Type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: "Request body is too large." }));
      return { ok: false };
    }
    chunks.push(chunk);
  }

  try {
    return { ok: true, body: JSON.parse(Buffer.concat(chunks).toString("utf8")) };
  } catch {
    response.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({ error: "Request body must be valid JSON." }));
    return { ok: false };
  }
}

function parsedQuery(url) {
  const query = {};
  for (const [key, value] of url.searchParams) {
    query[key] = Object.hasOwn(query, key) ? [query[key], value].flat() : value;
  }
  return query;
}

async function handlePayerApi(pathname, request, response, url) {
  const handler = payerHandlers.get(pathname);
  if (!handler) {
    response.writeHead(404, { "Content-Type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({ error: "Not found." }));
    return;
  }

  let body;
  if (request.method === "POST") {
    const parsedBody = await readJsonBody(request, response);
    if (!parsedBody.ok) {
      return;
    }
    body = parsedBody.body;
  }

  let statusCode = 200;
  const headers = {};
  const apiResponse = {
    setHeader(name, value) {
      headers[name] = value;
    },
    status(code) {
      statusCode = code;
      return this;
    },
    json(payload) {
      const responseHeaders = {
        ...headers,
        "Content-Type": headers["Content-Type"] ?? "application/json; charset=utf-8",
      };
      response.writeHead(statusCode, responseHeaders);
      response.end(statusCode === 204 ? undefined : JSON.stringify(payload));
    },
  };

  try {
    await handler({
      method: request.method,
      headers: request.headers,
      body,
      query: parsedQuery(url),
    }, apiResponse);
  } catch {
    if (!response.headersSent) {
      response.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: "Payer API request failed." }));
    }
  }
}

function createSiteServer(site) {
  return createServer(async (request, response) => {
    let pathname;
    let url;
    try {
      url = new URL(request.url ?? "/", "http://localhost");
      pathname = decodeURIComponent(url.pathname);
    } catch {
      response.writeHead(400);
      response.end("Bad request");
      return;
    }

    if (site.name === "payer" && pathname.startsWith("/api/")) {
      await handlePayerApi(pathname, request, response, url);
      return;
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405, { Allow: "GET, HEAD" });
      response.end();
      return;
    }

    if (site.name === "payer" && pathname === "/payer-public-key.json") {
      response.writeHead(200, {
        ...responseHeaders(pathname, pathname),
        "Content-Length": Buffer.byteLength(localPayerPublicKeyText),
      });
      response.end(request.method === "HEAD" ? undefined : localPayerPublicKeyText);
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