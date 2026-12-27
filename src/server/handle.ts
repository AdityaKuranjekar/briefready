import { createGeminiExtractor, ExtractionError, type FetchLike } from "../extract/model";
import type { Counter } from "./counter";

export interface Env {
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
}

export interface Dependencies {
  counter: Counter;
  visitorKey: (request: Request) => string;
  assets?: { fetch(request: Request): Promise<Response> };
  fetch?: FetchLike;
  now?: () => number;
}

const MAX_BODY_BYTES = 32 * 1024;
const VISITOR_CAP = 10;
const DAILY_CAP = 500;
const MINUTE = 60_000;
const DAY = 86_400_000;

const errorStatuses = {
  "not-found": 404,
  "method-not-allowed": 405,
  "forbidden-origin": 403,
  "unsupported-media-type": 415,
  "body-too-large": 413,
  "invalid-json": 400,
  "invalid-text": 400,
  "rate-limited": 429,
  "unavailable": 503,
  "bad-response": 502,
  "timeout": 504,
} as const;

const securityHeaders = {
  "Content-Security-Policy": [
    "default-src 'none'", "script-src 'self'", "style-src 'self'",
    "font-src 'self'", "img-src 'self'", "connect-src 'self'",
    "base-uri 'none'", "frame-ancestors 'none'", "form-action 'self'",
  ].join("; "),
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Cross-Origin-Resource-Policy": "same-origin",
};

function json(body: object, status = 200, headers?: HeadersInit): Response {
  const responseHeaders = new Headers(headers);
  responseHeaders.set("Cache-Control", "no-store");
  return Response.json(body, { status, headers: responseHeaders });
}

function error(code: keyof typeof errorStatuses, headers?: HeadersInit): Response {
  return json({ error: code }, errorStatuses[code], headers);
}

async function readJson(request: Request): Promise<{ value: unknown } | { error: "body-too-large" | "invalid-json" }> {
  const length = request.headers.get("Content-Length");
  if (length !== null && Number(length) > MAX_BODY_BYTES) {
    void request.body?.cancel().catch(() => {});
    return { error: "body-too-large" };
  }
  if (!request.body) return { error: "invalid-json" };

  const reader = request.body.getReader();
  const bytes = new Uint8Array(MAX_BODY_BYTES);
  let size = 0;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      if (size + chunk.value.byteLength > MAX_BODY_BYTES) {
        void reader.cancel().catch(() => {});
        return { error: "body-too-large" };
      }
      bytes.set(chunk.value, size);
      size += chunk.value.byteLength;
    }
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, size));
    return { value: JSON.parse(text) as unknown };
  } catch {
    return { error: "invalid-json" };
  } finally {
    reader.releaseLock();
  }
}

async function route(request: Request, env: Env, deps: Dependencies): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  if (path !== "/api" && !path.startsWith("/api/")) {
    return deps.assets ? deps.assets.fetch(request) : error("not-found");
  }
  if (path !== "/api/extract" && path !== "/api/health") return error("not-found");

  const origin = request.headers.get("Origin");
  const fetchSite = request.headers.get("Sec-Fetch-Site");
  if ((origin !== null && origin !== url.origin) || fetchSite === "cross-site" || fetchSite === "same-site") {
    return error("forbidden-origin");
  }

  const method = path === "/api/health" ? "GET" : "POST";
  if (request.method !== method) return error("method-not-allowed", { Allow: method });
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (path === "/api/health") return json({ ok: true, ai: Boolean(apiKey) });

  const mediaType = request.headers.get("Content-Type")?.split(";", 1)[0]?.trim().toLowerCase();
  if (mediaType !== "application/json") return error("unsupported-media-type");
  const body = await readJson(request);
  if ("error" in body) return error(body.error);
  const payload = body.value;
  const text = payload && typeof payload === "object" && !Array.isArray(payload) && "text" in payload
    ? payload.text
    : undefined;
  if (typeof text !== "string" || !text.trim() || [...text].length > 6000) return error("invalid-text");
  if (!apiKey) return error("unavailable");

  // A visitor is approximated by the connecting IP, which can be shared or change.
  // Fixed UTC windows allow bursts across boundaries. The daily cap counts admitted
  // requests, including upstream failures. One request may cause Gemini to retry once.
  const now = deps.now?.() ?? Date.now();
  const visitorAllowed = await deps.counter.take(`visitor:${deps.visitorKey(request)}`, Math.floor(now / MINUTE) * MINUTE, VISITOR_CAP);
  if (!visitorAllowed || !await deps.counter.take("daily", Math.floor(now / DAY) * DAY, DAILY_CAP)) {
    return error("rate-limited");
  }

  const extractor = createGeminiExtractor({ apiKey, model: env.GEMINI_MODEL?.trim() || undefined, fetch: deps.fetch });
  try {
    return json({ points: await extractor.extract(text) });
  } catch (cause) {
    return error(cause instanceof ExtractionError && Object.hasOwn(errorStatuses, cause.code) ? cause.code : "unavailable");
  }
}

export async function handle(request: Request, env: Env, deps: Dependencies): Promise<Response> {
  let response: Response;
  try {
    response = await route(request, env, deps);
  } catch {
    response = error("unavailable");
  }
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(securityHeaders)) headers.set(name, value);
  return new Response(request.method === "HEAD" ? null : response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
