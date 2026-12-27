import {
  checkBudget, createGeminiExtractor, DEFAULT_GEMINI_MODEL, DEFAULT_TIMEOUT_MS,
  ExtractionDeadlineError, ExtractionError, type FetchLike, withinExtractionBudget,
} from "../extract/model";
import { PROMPT_VERSION } from "../extract/prompt";
import { extractWithRules } from "../extract/rules";
import { mask } from "../privacy/mask";
import { hashVisitor, type Counter } from "./counter";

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
  logger: (line: string) => void;
}

const MAX_BODY_BYTES = 32 * 1024;
const MAX_TEXT_UNITS = 9_000;
const VISITOR_MINUTE_CAP = 10;
const VISITOR_DAILY_CAP = 30;
const DAILY_CAP = 500;
const MINUTE = 60_000;
const DAY = 86_400_000;
const PLACEHOLDER = /\[(?:EMAIL|PHONE|UPI|URL|PAN|AADHAAR|BANK|ADDRESS|NAME)_\d+\]/g;

const errorStatuses = {
  "not-found": 404,
  "method-not-allowed": 405,
  "forbidden-origin": 403,
  "unsupported-media-type": 415,
  "body-too-large": 413,
  "invalid-json": 400,
  "invalid-text": 400,
  "visitor-minute-limit": 429,
  "visitor-daily-limit": 429,
  "shared-daily-limit": 429,
  "rate-limited": 429,
  "unavailable": 503,
  "bad-response": 502,
  "timeout": 504,
  "client-disconnected": 499,
} as const;

type ErrorCode = keyof typeof errorStatuses;

interface RequestLog {
  requestId: string;
  outcome: ErrorCode | "ok" | "privacy-blocked" | "asset-error";
  ms: number;
  attempts: number;
  characters: number;
  pointsKept: number;
  pointsDropped: Record<string, number>;
  model: string;
  promptVersion: string;
}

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

function error(log: RequestLog, code: ErrorCode, headers?: HeadersInit): Response {
  log.outcome = code;
  return json({ error: code }, errorStatuses[code], headers);
}

function visitorNetwork(address: string): string {
  if (!address.includes(":") || !/^[0-9a-f:.]+$/i.test(address)) return address;

  let ipv6: string;
  try {
    // The URL parser validates IPv6 and canonicalizes any embedded IPv4 address.
    ipv6 = new URL(`http://[${address}]`).hostname.slice(1, -1);
  } catch {
    return address;
  }

  const [head = "", tail] = ipv6.split("::");
  const leading = head ? head.split(":") : [];
  const trailing = tail ? tail.split(":") : [];
  const groups = tail === undefined
    ? leading
    : [...leading, ...Array<string>(8 - leading.length - trailing.length).fill("0"), ...trailing];
  if (groups.slice(0, 6).join(":") === "0:0:0:0:0:ffff") {
    const high = Number.parseInt(groups[6]!, 16);
    const low = Number.parseInt(groups[7]!, 16);
    return [high >> 8, high & 255, low >> 8, low & 255].join(".");
  }
  return `${groups.slice(0, 4).join(":")}::/64`;
}

async function readJson(request: Request, signal: AbortSignal): Promise<{ value: unknown } | { error: "body-too-large" | "invalid-json" }> {
  const length = request.headers.get("Content-Length");
  if (length !== null && Number(length) > MAX_BODY_BYTES) {
    void request.body?.cancel().catch(() => {});
    return { error: "body-too-large" };
  }
  if (!request.body) return { error: "invalid-json" };

  const reader = request.body.getReader();
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener("abort", cancel, { once: true });
  const bytes = new Uint8Array(MAX_BODY_BYTES);
  let size = 0;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      if (size + chunk.value.byteLength > MAX_BODY_BYTES) {
        cancel();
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
    signal.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
}

async function route(request: Request, env: Env, deps: Dependencies, log: RequestLog, started: number, now: () => number): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  if (path !== "/api" && !path.startsWith("/api/")) {
    if (!deps.assets) return error(log, "not-found");
    const response = await deps.assets.fetch(request);
    if (response.status >= 400) log.outcome = "asset-error";
    return response;
  }
  if (path !== "/api/extract" && path !== "/api/health") return error(log, "not-found");

  const origin = request.headers.get("Origin");
  const fetchSite = request.headers.get("Sec-Fetch-Site");
  if ((origin !== null && origin !== url.origin) || fetchSite === "cross-site" || fetchSite === "same-site") {
    return error(log, "forbidden-origin");
  }

  const method = path === "/api/health" ? "GET" : "POST";
  if (request.method !== method) return error(log, "method-not-allowed", { Allow: method });
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (path === "/api/health") return json({ ok: true, ai: Boolean(apiKey) });

  if (origin === null) return error(log, "forbidden-origin");
  const mediaType = request.headers.get("Content-Type")?.split(";", 1)[0]?.trim().toLowerCase();
  if (mediaType !== "application/json") return error(log, "unsupported-media-type");

  const metadata = { model: log.model, promptVersion: log.promptVersion };
  let source: string | undefined;
  function fallback(text: string, problem: "privacy-blocked" | "timeout"): Response {
    const points = extractWithRules(text);
    log.outcome = problem;
    log.pointsKept = points.length;
    return json({ points, mode: "rules", problem, ...metadata });
  }

  try {
    return await withinExtractionBudget(started + DEFAULT_TIMEOUT_MS, now, request.signal, async (budget) => {
      const body = await readJson(request, budget.signal);
      checkBudget(budget);
      if ("error" in body) return error(log, body.error);
      const payload = body.value;
      const text = payload && typeof payload === "object" && !Array.isArray(payload) && "text" in payload
        ? payload.text
        : undefined;
      if (typeof text === "string") log.characters = text.length;
      if (typeof text !== "string" || !text.trim() || text.length > MAX_TEXT_UNITS) return error(log, "invalid-text");
      source = text;

      // Inspect existing placeholders as opaque tokens while checking the rest of the text.
      if (mask(text.replace(PLACEHOLDER, "[MASKED]")).entries.length) return fallback(text, "privacy-blocked");
      if (!apiKey) return error(log, "unavailable");

      const current = now();
      const minute = Math.floor(current / MINUTE) * MINUTE;
      const day = Math.floor(current / DAY) * DAY;
      const visitor = await hashVisitor(visitorNetwork(deps.visitorKey(request)), day, apiKey);
      checkBudget(budget);
      const minuteAllowed = await deps.counter.take(`visitor-minute:${visitor}`, minute, VISITOR_MINUTE_CAP, minute + MINUTE);
      checkBudget(budget);
      if (!minuteAllowed) return error(log, "visitor-minute-limit");
      const dayAllowed = await deps.counter.take(`visitor-daily:${visitor}`, day, VISITOR_DAILY_CAP, day + DAY);
      checkBudget(budget);
      if (!dayAllowed) return error(log, "visitor-daily-limit");
      const sharedAllowed = await deps.counter.take("daily", day, DAILY_CAP, day + DAY);
      checkBudget(budget);
      if (!sharedAllowed) return error(log, "shared-daily-limit");

      const extractor = createGeminiExtractor({
        apiKey,
        model: log.model,
        fetch: (input, init) => {
          log.attempts++;
          return deps.fetch ? deps.fetch(input, init) : globalThis.fetch(input, init);
        },
      });
      const { points, dropped } = await extractor.extractDetailed(text, budget);
      log.pointsKept = points.length;
      for (const { reason } of dropped) log.pointsDropped[reason] = (log.pointsDropped[reason] ?? 0) + 1;
      return json({ points, ...metadata });
    });
  } catch (cause) {
    if (cause instanceof ExtractionDeadlineError && source !== undefined) return fallback(source, "timeout");
    return error(log, cause instanceof ExtractionError ? cause.code : "unavailable");
  }
}

export async function handle(request: Request, env: Env, deps: Dependencies): Promise<Response> {
  const now = deps.now ?? Date.now;
  const started = now();
  const log: RequestLog = {
    requestId: crypto.randomUUID(), outcome: "ok", ms: 0, attempts: 0, characters: 0,
    pointsKept: 0, pointsDropped: {}, model: env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL, promptVersion: PROMPT_VERSION,
  };
  let response: Response;
  try {
    response = await route(request, env, deps, log, started, now);
  } catch {
    response = error(log, "unavailable");
  }
  log.ms = Math.max(0, now() - started);
  deps.logger(JSON.stringify(log));
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(securityHeaders)) headers.set(name, value);
  return new Response(request.method === "HEAD" ? null : response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
