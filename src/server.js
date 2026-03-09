const fs = require("fs");
const http = require("http");
const path = require("path");
const { URL } = require("url");
const { AgentService } = require("./services/agentService");
const { KnowledgeService } = require("./services/knowledgeService");
const { LlmService } = require("./services/llmService");
const { LogService } = require("./services/logService");
const { SignatureService } = require("./services/signatureService");

const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
};

function createAppContext(overrides = {}) {
  const dataDir = overrides.dataDir || process.env.DATA_DIR || path.join(process.cwd(), "data");
  const logService = new LogService({ dataDir });
  const knowledgeService = new KnowledgeService({ dataDir });
  const signatureService = new SignatureService({ logService });
  const llmService = new LlmService({
    baseUrl: process.env.MODEL_BASE_URL,
    apiKey: process.env.MODEL_API_KEY,
    model: process.env.MODEL_NAME,
  });
  const agentService = new AgentService({
    dataDir,
    logService,
    signatureService,
    knowledgeService,
    llmService,
  });

  return {
    dataDir,
    logService,
    knowledgeService,
    signatureService,
    llmService,
    agentService,
  };
}

function createServer(context = createAppContext()) {
  return http.createServer(async (request, response) => {
    try {
      const url = new URL(request.url, `http://${request.headers.host || "127.0.0.1"}`);

      if (url.pathname.startsWith("/api/")) {
        await routeApi({ context, request, response, url });
        return;
      }

      serveStaticFile(url.pathname, response);
    } catch (error) {
      sendJson(response, 500, { error: error.message });
    }
  });
}

async function routeApi({ context, request, response, url }) {
  if (request.method === "GET" && url.pathname === "/api/health") {
    sendJson(response, 200, {
      status: "ok",
      llmConfigured: context.llmService.isConfigured(),
      dataDir: context.dataDir,
    });
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/demo/seed") {
    const logs = context.logService.seedDemoLogs();
    const documents = context.knowledgeService.seedDemoDocuments();
    sendJson(response, 200, {
      seededLogs: logs.length,
      seededDocuments: documents.length,
    });
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/logs/ingest") {
    const body = await readJsonBody(request);
    const ingested = context.logService.ingest(body.logs || body);
    sendJson(response, 201, {
      count: ingested.length,
      logs: ingested,
    });
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/logs") {
    sendJson(response, 200, {
      logs: context.logService.query({
        search: url.searchParams.get("search") || "",
        level: url.searchParams.get("level") || undefined,
        service: url.searchParams.get("service") || undefined,
        environment: url.searchParams.get("environment") || undefined,
        from: url.searchParams.get("from") || undefined,
        to: url.searchParams.get("to") || undefined,
        limit: parseNumber(url.searchParams.get("limit")),
      }),
    });
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/logs/summary") {
    sendJson(response, 200, context.logService.getSummary({
      service: url.searchParams.get("service") || undefined,
      environment: url.searchParams.get("environment") || undefined,
    }));
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/signatures/extract") {
    const body = await readJsonBody(request);
    const filters = {
      service: body.service,
      level: body.level,
      environment: body.environment,
      search: body.search,
      from: body.from,
      to: body.to,
    };
    const signatures = body.logs
      ? context.signatureService.extractFromLogs(body.logs)
      : context.signatureService.extract(filters);
    sendJson(response, 200, { signatures });
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/knowledge/documents") {
    const body = await readJsonBody(request);
    const document = context.knowledgeService.ingestDocument(body);
    sendJson(response, 201, document);
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/knowledge/documents") {
    sendJson(response, 200, {
      documents: context.knowledgeService.listDocuments(),
    });
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/knowledge/search") {
    sendJson(response, 200, {
      results: context.knowledgeService.search(
        url.searchParams.get("q") || "",
        parseNumber(url.searchParams.get("limit")) || 5
      ),
    });
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/chat") {
    const body = await readJsonBody(request);
    const answer = await context.agentService.chat(body);
    sendJson(response, 200, answer);
    return;
  }

  sendJson(response, 404, {
    error: `Route not found: ${request.method} ${url.pathname}`,
  });
}

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
  });
  response.end(JSON.stringify(payload, null, 2));
}

function serveStaticFile(requestPath, response) {
  const publicDir = path.join(process.cwd(), "public");
  const resolvedPath = requestPath === "/" ? "/index.html" : requestPath;
  const normalizedPath = path.normalize(resolvedPath).replace(/^(\.\.[/\\])+/, "");
  const filePath = path.join(publicDir, normalizedPath);

  if (!filePath.startsWith(publicDir)) {
    sendJson(response, 403, { error: "Forbidden" });
    return;
  }

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    sendJson(response, 404, { error: "Not found" });
    return;
  }

  const extension = path.extname(filePath).toLowerCase();
  response.writeHead(200, {
    "Content-Type": MIME_TYPES[extension] || "application/octet-stream",
  });
  response.end(fs.readFileSync(filePath));
}

async function readJsonBody(request) {
  const chunks = [];

  for await (const chunk of request) {
    chunks.push(chunk);
  }

  if (chunks.length === 0) {
    return {};
  }

  const body = Buffer.concat(chunks).toString("utf8");
  return body.trim() ? JSON.parse(body) : {};
}

function parseNumber(value) {
  if (value === null || value === undefined || value === "") {
    return undefined;
  }

  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}

function startServer() {
  const port = Number(process.env.PORT || 3000);
  const server = createServer();
  server.listen(port, () => {
    console.log(`AIOps Control Room listening on http://localhost:${port}`);
  });
  return server;
}

if (require.main === module) {
  startServer();
}

module.exports = {
  createAppContext,
  createServer,
  startServer,
};
