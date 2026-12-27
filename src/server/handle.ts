import {
  checkBudget, createGeminiExtractor, DEFAULT_GEMINI_MODEL, DEFAULT_TIMEOUT_MS,
  ExtractionDeadlineError, ExtractionError, type FetchLike, withinExtractionBudget,
} from "../extract/model";
import { PROMPT_VERSION } from "../extract/prompt";
import { messageView } from "../extract/guard";
import { extractWithRules } from "../extract/rules";
import { mask } from "../privacy/mask";
import { visibleText } from "../privacy/readable";
import { hashVisitor, type Counter } from "./counter";
import { budgetMicroUsd, meteredFetch, SPEND_KEY, SpendError, type Usage } from "./spend";

export interface Env {
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  /** "1", "true", "on" or "yes" sends everyone to the rules path. */
  AI_OFF?: string;
  /** Daily ceiling for model calls in USD. Default 3. Anything that is not a positive number allows none. */
  AI_DAILY_BUDGET_USD?: string;
  VISITOR_MINUTE_CAP?: string;
  VISITOR_DAILY_CAP?: string;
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
  "not-set-up": 503,
  "unavailable": 503,
  "bad-response": 502,
  "timeout": 504,
  "client-disconnected": 499,
} as const;

type ErrorCode = keyof typeof errorStatuses;

type RulesProblem = "privacy-blocked" | "timeout" | "blocked" | "ai-off" | "spend-ceiling" | "spend-unknown";

interface RequestLog {
  requestId: string;
  outcome: ErrorCode | RulesProblem | "ok" | "asset-error";
  inputTokens?: number;
  outputTokens?: number;
  costUsd?: number;
  ms: number;
  attempts: number;
  characters: number;
  pointsKept: number;
  pointsDropped: Record<string, number>;
  model: string;
  promptVersion: string;
}

// Files served without the Worker get the same list from public/_headers; a test keeps the two equal.
export const securityHeaders = {
  "Content-Security-Policy": [
    "default-src 'none'", "script-src 'self'", "style-src 'self'",
    "font-src 'self'", "img-src 'self'", "connect-src 'self'",
    "base-uri 'none'", "frame-ancestors 'none'", "form-action 'self'",
  ].join("; "),
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Strict-Transport-Security": "max-age=31536000",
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

function cap(value: string | undefined, standard: number): number {
  const number = Number(value);
  return value?.trim() && Number.isInteger(number) && number >= 0 ? number : standard;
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
  const off = /^(?:1|true|on|yes)$/i.test(env.AI_OFF?.trim() ?? "");
  const ceiling = budgetMicroUsd(env.AI_DAILY_BUDGET_USD);
  if (path === "/api/health") {
    const today = Math.floor(now() / DAY) * DAY;
    const spent = await deps.counter.read?.(SPEND_KEY, today).catch(() => 0) ?? 0;
    // A rounded share of the ceiling, never amounts or anything about visitors.
    const spentShare = spent ? Math.min(1, Math.round(spent / Math.max(ceiling, 1) * 10) / 10) : 0;
    return json({ ok: true, ai: Boolean(apiKey) && !off, ...(spentShare ? { spentShare } : {}) });
  }

  if (origin === null) return error(log, "forbidden-origin");
  const mediaType = request.headers.get("Content-Type")?.split(";", 1)[0]?.trim().toLowerCase();
  if (mediaType !== "application/json") return error(log, "unsupported-media-type");

  const metadata = { model: log.model, promptVersion: log.promptVersion };
  let source: string | undefined;
  let slot: number | undefined;
  function fallback(text: string, problem: RulesProblem): Response {
    const view = messageView(text);
    const points = view.blocked ? [] : extractWithRules(view.text);
    log.outcome = problem;
    log.pointsKept = points.length;
    const reading = view.blocked ? { reading: view.blocked } : {};
    return json({ points, mode: "rules", problem, ...reading, ...metadata });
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
      const visible = visibleText(text);

      // Inspect existing placeholders as opaque tokens while checking the rest of the text.
      if (mask(visible.replace(PLACEHOLDER, "[MASKED]")).entries.length) return fallback(text, "privacy-blocked");
      // Nothing to read, so nothing is spent or counted.
      if (messageView(text).blocked) return fallback(text, "blocked");
      if (off) return fallback(text, "ai-off");
      if (!apiKey) return error(log, "not-set-up");

      const current = now();
      const minute = Math.floor(current / MINUTE) * MINUTE;
      const day = Math.floor(current / DAY) * DAY;
      const visitor = await hashVisitor(visitorNetwork(deps.visitorKey(request)), day, apiKey);
      checkBudget(budget);
      const minuteAllowed = await deps.counter.take(`visitor-minute:${visitor}`, minute, cap(env.VISITOR_MINUTE_CAP, VISITOR_MINUTE_CAP), minute + MINUTE);
      checkBudget(budget);
      if (!minuteAllowed) return error(log, "visitor-minute-limit");
      const dayAllowed = await deps.counter.take(`visitor-daily:${visitor}`, day, cap(env.VISITOR_DAILY_CAP, VISITOR_DAILY_CAP), day + DAY);
      checkBudget(budget);
      if (!dayAllowed) return error(log, "visitor-daily-limit");
      const sharedAllowed = await deps.counter.take("daily", day, DAILY_CAP, day + DAY);
      checkBudget(budget);
      if (!sharedAllowed) return error(log, "shared-daily-limit");
      slot = day;

      let usage: Usage | undefined;
      const extractor = createGeminiExtractor({
        apiKey,
        model: log.model,
        now,
        retryBusy: true,
        fetch: meteredFetch({
          counter: deps.counter, model: log.model, day, ceiling,
          fetch: (input, init) => {
            log.attempts++;
            return deps.fetch ? deps.fetch(input, init) : globalThis.fetch(input, init);
          },
          onUsage: (used) => {
            usage = {
              inputTokens: (usage?.inputTokens ?? 0) + used.inputTokens,
              outputTokens: (usage?.outputTokens ?? 0) + used.outputTokens,
              costUsd: Number(((usage?.costUsd ?? 0) + used.costUsd).toFixed(6)),
            };
            Object.assign(log, usage);
          },
        }),
      });
      const { points, dropped, details } = await extractor.extractDetailed(visible, budget);
      log.pointsKept = points.length;
      for (const { reason } of dropped) log.pointsDropped[reason] = (log.pointsDropped[reason] ?? 0) + 1;
      // The browser checks every extra against the original message.
      return json({ points, ...details, ...metadata, ...(usage ? { usage } : {}) });
    });
  } catch (cause) {
    if (cause instanceof ExtractionDeadlineError && source !== undefined) return fallback(source, "timeout");
    // Refused for money before any AI call, so the shared slot goes back to the next visitor.
    if (cause instanceof SpendError && slot !== undefined && !log.attempts) {
      await deps.counter.take("daily", slot, DAILY_CAP, slot + DAY, -1).catch(() => {});
    }
    if (cause instanceof SpendError && source !== undefined) return fallback(source, cause.reason);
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
