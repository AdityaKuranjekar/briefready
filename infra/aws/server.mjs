// AWS path: NOT DEPLOYED and never run on AWS. The same request handler as the Cloudflare Worker, on Node.
// Local: COUNTER=memory PUBLIC_ORIGIN=http://localhost:8080 node infra/aws/server.mjs  (after `npm run build`)
// Covers the site, /api/extract and /api/health. The client loop (/api/projects, /api/client) is not ported.
import { createHash, createHmac } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { registerHooks, stripTypeScriptTypes } from "node:module";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// The source is TypeScript with extensionless imports, so no build step is needed.
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith(".") && context.parentURL?.endsWith(".ts")) {
      const candidate = new URL(`${specifier}.ts`, context.parentURL);
      if (existsSync(candidate)) return next(candidate.href, context);
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (!url.endsWith(".ts")) return next(url, context);
    return { format: "module", shortCircuit: true, source: stripTypeScriptTypes(readFileSync(new URL(url), "utf8"), { mode: "transform" }) };
  },
});
const { handle, securityHeaders } = await import("../../src/server/handle.ts");
const { createMemoryCounter } = await import("../../src/server/counter.ts");

const hmac = (key, data) => createHmac("sha256", key).update(data).digest();
const sha256 = (data) => createHash("sha256").update(data).digest("hex");

/** AWS Signature Version 4 for one JSON API call, so that no SDK is needed. */
export function signRequest({ region, service, target, body, credentials, now = new Date() }) {
  const host = `${service}.${region}.amazonaws.com`;
  const stamp = now.toISOString().replace(/[-:]|\.\d{3}/g, "");
  const day = stamp.slice(0, 8);
  const signed = {
    "content-type": "application/x-amz-json-1.0",
    host,
    "x-amz-date": stamp,
    ...(credentials.sessionToken ? { "x-amz-security-token": credentials.sessionToken } : {}),
    "x-amz-target": target,
  };
  const names = Object.keys(signed).join(";");
  const canonical = ["POST", "/", "", ...Object.entries(signed).map(([name, value]) => `${name}:${value}`), "", names, sha256(body)].join("\n");
  const scope = `${day}/${region}/${service}/aws4_request`;
  const key = [day, region, service, "aws4_request"].reduce(hmac, `AWS4${credentials.secretAccessKey}`);
  const signature = hmac(key, ["AWS4-HMAC-SHA256", stamp, scope, sha256(canonical)].join("\n")).toString("hex");
  const { host: _, ...headers } = signed;
  headers.authorization = `AWS4-HMAC-SHA256 Credential=${credentials.accessKeyId}/${scope}, SignedHeaders=${names}, Signature=${signature}`;
  return { url: `https://${host}/`, headers };
}

/** Lambda puts short-lived credentials in the environment. */
export function dynamoSender(env) {
  return async (operation, input) => {
    const body = JSON.stringify(input);
    const { url, headers } = signRequest({
      region: env.AWS_REGION,
      service: "dynamodb",
      target: `DynamoDB_20120810.${operation}`,
      body,
      credentials: { accessKeyId: env.AWS_ACCESS_KEY_ID, secretAccessKey: env.AWS_SECRET_ACCESS_KEY, sessionToken: env.AWS_SESSION_TOKEN },
    });
    const response = await fetch(url, { method: "POST", headers, body, signal: AbortSignal.timeout(2_000) });
    const answer = await response.json();
    if (!response.ok) throw Object.assign(new Error("DynamoDB refused."), { name: String(answer.__type).split("#").pop() });
    return answer;
  };
}

/** One item for each key and window, changed by a single conditional update, so it is atomic. */
export function dynamoCounter(send, tableName = "briefready-counters") {
  const item = (key, start) => ({ TableName: tableName, Key: { k: { S: `${key}#${start}` } } });
  return {
    async read(key, start) {
      const { Item } = await send("GetItem", { ...item(key, start), ConsistentRead: true });
      return Number(Item?.n.N ?? 0);
    },
    async take(key, start, limit, expiresAt, amount = 1) {
      const room = Math.min(limit - amount, Number.MAX_SAFE_INTEGER);
      try {
        await send("UpdateItem", {
          ...item(key, start),
          UpdateExpression: "ADD n :amount SET expires = :expires",
          ConditionExpression: amount <= limit ? "attribute_not_exists(n) OR n <= :room" : "n <= :room",
          ExpressionAttributeValues: {
            ":amount": { N: String(amount) },
            ":room": { N: String(room) },
            ":expires": { N: String(Math.ceil(expiresAt / 1000)) },
          },
        });
        return true;
      } catch (error) {
        if (error.name === "ConditionalCheckFailedException") return false;
        throw error;
      }
    },
  };
}

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".json": "application/json",
};

export function fileAssets(directory) {
  const root = resolve(directory);
  return {
    async fetch(request) {
      const { pathname } = new URL(request.url);
      const path = join(root, pathname === "/" ? "index.html" : pathname);
      // Dot files and _headers are settings, not pages.
      if (!path.startsWith(root + sep) || /\/[._]/.test(pathname) || !existsSync(path) || !statSync(path).isFile()) {
        return new Response("Not found", { status: 404 });
      }
      const cache = pathname.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache";
      return new Response(readFileSync(path), { headers: { "Content-Type": TYPES[extname(path)] ?? "application/octet-stream", "Cache-Control": cache } });
    },
  };
}

export function createApp({ env, assets = fileAssets("dist"), logger = console.log }) {
  // Counts in memory would reset with every new Lambda copy, so there they are refused.
  if (env.AWS_LAMBDA_FUNCTION_NAME && !(env.COUNTER_TABLE && env.ORIGIN_SECRET)) throw new Error("COUNTER_TABLE and ORIGIN_SECRET are needed.");
  const counter = !env.COUNTER_TABLE ? createMemoryCounter() : dynamoCounter(dynamoSender(env), env.COUNTER_TABLE);
  const cache = {};
  return async (request, address) => {
    if (env.ORIGIN_SECRET && request.headers.get("x-origin-secret") !== env.ORIGIN_SECRET) {
      return new Response("Forbidden", { status: 403, headers: securityHeaders });
    }
    // Behind CloudFront the request names the function's own host, so the public one is put back.
    const { pathname, search } = new URL(request.url);
    const hasBody = request.method !== "GET" && request.method !== "HEAD";
    const incoming = new Request(new URL(pathname + search, env.PUBLIC_ORIGIN ?? request.url), {
      method: request.method,
      headers: request.headers,
      signal: request.signal,
      ...(hasBody ? { body: request.body, duplex: "half" } : {}),
    });
    return handle(incoming, env, {
      counter,
      assets,
      cache,
      logger,
      visitorKey: () => address,
      limit: (network) => {
        const minute = Math.floor(Date.now() / 60_000) * 60_000;
        return counter.take(`api:${sha256(network)}`, minute, 60, minute + 60_000);
      },
    });
  };
}

export async function toLambdaResult(response) {
  return {
    statusCode: response.status,
    headers: Object.fromEntries(response.headers),
    body: Buffer.from(await response.arrayBuffer()).toString("base64"),
    isBase64Encoded: true,
  };
}

/** CloudFront adds "address:port". Only trusted because ORIGIN_SECRET keeps others out. */
const viewer = (headers) => headers.get("cloudfront-viewer-address")?.replace(/:\d+$/, "") ?? "unknown";

let lambdaApp;
/** Lambda function URL events. */
export async function handler(event) {
  lambdaApp ??= createApp({ env: process.env });
  const headers = new Headers(event.headers);
  const { method } = event.requestContext.http;
  const body =
    event.body === undefined || method === "GET" || method === "HEAD" ? undefined : Buffer.from(event.body, event.isBase64Encoded ? "base64" : "utf8");
  const url = `https://${headers.get("host") ?? "lambda.invalid"}${event.rawPath}${event.rawQueryString ? `?${event.rawQueryString}` : ""}`;
  const request = new Request(url, { method, headers, body });
  return toLambdaResult(await lambdaApp(request, viewer(headers)));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.chdir(fileURLToPath(new URL("../..", import.meta.url)));
  const app = createApp({ env: process.env });
  createServer(async (incoming, outgoing) => {
    try {
      const gone = new AbortController();
      outgoing.on("close", () => gone.abort());
      const hasBody = incoming.method !== "GET" && incoming.method !== "HEAD";
      const request = new Request(`http://localhost${incoming.url}`, {
        method: incoming.method,
        headers: incoming.headers,
        signal: gone.signal,
        ...(hasBody ? { body: incoming, duplex: "half" } : {}),
      });
      const response = await app(request, incoming.socket.remoteAddress ?? "unknown");
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      outgoing.end(Buffer.from(await response.arrayBuffer()));
    } catch {
      if (!outgoing.headersSent) outgoing.writeHead(400);
      outgoing.end();
    }
  }).listen(Number(process.env.PORT ?? 8080));
}
