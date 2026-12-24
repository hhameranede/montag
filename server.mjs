import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import worker from "./worker.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const HOST = "0.0.0.0";
const IS_PROD = process.env.NODE_ENV === "production";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".woff2": "font/woff2",
};

function normalizeParams(params) {
  return params.map((value) => {
    if (value === undefined) return null;
    if (typeof value === "boolean") return value ? 1 : 0;
    return value;
  });
}

function createLocalD1Database() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON;");

  const migrationsDir = path.join(__dirname, "migrations");
  if (fs.existsSync(migrationsDir)) {
    const files = fs
      .readdirSync(migrationsDir)
      .filter((name) => name.endsWith(".sql"))
      .sort();
    for (const file of files) {
      const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
      sqlite.exec(sql);
    }
  }

  function makePrepared(sql, params = []) {
    const bound = normalizeParams(params);
    return {
      bind(...nextParams) {
        return makePrepared(sql, nextParams);
      },
      async first() {
        const stmt = sqlite.prepare(sql);
        const row = stmt.get(...bound);
        return row ?? null;
      },
      async all() {
        const stmt = sqlite.prepare(sql);
        return { results: stmt.all(...bound) };
      },
      async run() {
        const stmt = sqlite.prepare(sql);
        const info = stmt.run(...bound);
        return {
          success: true,
          meta: {
            changes: Number(info.changes ?? 0),
            last_row_id: Number(info.lastInsertRowid ?? 0),
          },
        };
      },
      _executeSync() {
        const stmt = sqlite.prepare(sql);
        if (/^\s*(SELECT|PRAGMA|WITH)\b|\bRETURNING\b/i.test(sql)) {
          return { results: stmt.all(...bound), success: true };
        }
        const info = stmt.run(...bound);
        return {
          results: [],
          success: true,
          meta: {
            changes: Number(info.changes ?? 0),
            last_row_id: Number(info.lastInsertRowid ?? 0),
          },
        };
      },
    };
  }

  return {
    prepare(sql) {
      return makePrepared(sql);
    },
    async batch(statements) {
      sqlite.exec("BEGIN");
      try {
        const results = statements.map((statement) => statement._executeSync());
        sqlite.exec("COMMIT");
        return results;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
    async exec(sql) {
      sqlite.exec(sql);
      return { count: 1, duration: 0 };
    },
  };
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function buildRequestUrl(req) {
  const forwardedProto = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim();
  const proto = forwardedProto === "https" || forwardedProto === "http" ? forwardedProto : "http";
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || `${HOST}:${PORT}`)
    .split(",")[0]
    .trim();
  return new URL(req.url || "/", `${proto}://${host}`);
}

async function sendWebResponse(res, webResponse) {
  res.statusCode = webResponse.status;
  const setCookies = typeof webResponse.headers.getSetCookie === "function"
    ? webResponse.headers.getSetCookie()
    : [];
  for (const [key, value] of webResponse.headers.entries()) {
    if (key.toLowerCase() === "set-cookie") continue;
    res.setHeader(key, value);
  }
  if (setCookies.length > 0) {
    res.setHeader("Set-Cookie", setCookies);
  }
  const body = await webResponse.arrayBuffer();
  res.end(Buffer.from(body));
}

function createStaticAssetsHandler() {
  const distDir = path.join(__dirname, "dist");
  return {
    async fetch(request) {
      const url = new URL(request.url);
      let pathname;
      try {
        pathname = decodeURIComponent(url.pathname);
      } catch {
        return new Response("Bad Request", { status: 400 });
      }

      const relativePath = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
      const candidate = path.resolve(distDir, relativePath);
      const isInsideDist = candidate === distDir || candidate.startsWith(distDir + path.sep);

      if (isInsideDist && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        const ext = path.extname(candidate).toLowerCase();
        const data = fs.readFileSync(candidate);
        return new Response(data, {
          status: 200,
          headers: { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" },
        });
      }

      if (!path.extname(pathname)) {
        const indexPath = path.join(distDir, "index.html");
        if (fs.existsSync(indexPath)) {
          return new Response(fs.readFileSync(indexPath), {
            status: 200,
            headers: { "Content-Type": "text/html; charset=utf-8" },
          });
        }
      }

      return new Response("Not Found", { status: 404 });
    },
  };
}

const env = {
  DB: createLocalD1Database(),
  ASSETS: IS_PROD ? createStaticAssetsHandler() : null,
  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID || "",
  GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET || "",
  GOOGLE_REDIRECT_URI: process.env.GOOGLE_REDIRECT_URI || "",
  GOOGLE_TOKEN_ENCRYPTION_KEY: process.env.GOOGLE_TOKEN_ENCRYPTION_KEY || "",
  STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY || "",
  STRIPE_PRICE_DEVELOPER: process.env.STRIPE_PRICE_DEVELOPER || "",
  STRIPE_PRICE_PRO: process.env.STRIPE_PRICE_PRO || "",
  STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET || "",
  PADDLE_ENV: process.env.PADDLE_ENV || "sandbox",
  PADDLE_API_KEY: process.env.PADDLE_API_KEY || "",
  PADDLE_PRICE_DEVELOPER: process.env.PADDLE_PRICE_DEVELOPER || "",
  PADDLE_PRICE_PRO: process.env.PADDLE_PRICE_PRO || "",
  PADDLE_WEBHOOK_SECRET: process.env.PADDLE_WEBHOOK_SECRET || "",
  PAGESPEED_API_KEY: process.env.PAGESPEED_API_KEY || "",
  RESEND_API_KEY: process.env.RESEND_API_KEY || "",
  EMAIL_FROM: process.env.EMAIL_FROM || "",
};

let viteServer = null;
if (!IS_PROD) {
  const { createServer: createViteServer } = await import("vite");
  viteServer = await createViteServer({
    server: {
      middlewareMode: true,
      host: HOST,
      allowedHosts: true,
    },
    appType: "spa",
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = buildRequestUrl(req);
    const isApiRoute = url.pathname === "/healthz" || url.pathname.startsWith("/api/");

    if (isApiRoute || IS_PROD) {
      const headers = new Headers();
      for (const [key, value] of Object.entries(req.headers)) {
        if (value === undefined) continue;
        if (Array.isArray(value)) {
          for (const item of value) headers.append(key, item);
        } else {
          headers.set(key, value);
        }
      }
      const method = req.method || "GET";
      const hasBody = method !== "GET" && method !== "HEAD";
      const body = hasBody ? await readRequestBody(req) : undefined;
      const webRequest = new Request(url.toString(), { method, headers, body });
      const webResponse = await worker.fetch(webRequest, env);
      await sendWebResponse(res, webResponse);
      return;
    }

    viteServer.middlewares(req, res, () => {
      res.statusCode = 404;
      res.end("Not Found");
    });
  } catch (error) {
    console.error("[orgarank] Request error:", error);
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ error: "internal_server_error" }));
  }
});

server.listen(PORT, HOST, () => {
  console.log(`OrgaRank running on http://${HOST}:${PORT} (${IS_PROD ? "production" : "development"})`);
});
