import { readOwnKey, handleTestKey } from "./ownkey";
import { handlePush } from "./push";
import { handleTasks } from "./tasks";
import { handleScreens } from "./screens";
import { createAdaptionExtractor, DEFAULT_ADAPTION_MODEL } from "../extract/adaption";
import {
  checkBudget, createGeminiExtractor, DEFAULT_GEMINI_MODEL, DEFAULT_TIMEOUT_MS,
  ExtractionDeadlineError, ExtractionError, type ExtractionBudget, type FetchLike, withinExtractionBudget,
} from "../extract/model";
import { PROMPT_VERSION } from "../extract/prompt";
import { messageView } from "../extract/guard";
import { extractWithRules } from "../extract/rules";
import { mask, PLACEHOLDER } from "../privacy/mask";
import { visibleText } from "../privacy/readable";
import { askReaders, readerPhrases } from "../readers/readers";
import { hashVisitor, type Counter } from "./counter";
import { compareMessage } from "../loop/compare";
import { handleMcp } from "./mcp";
import { handleProjects, type ProjectsEnv } from "./projects";
import { handleErrors } from "./errors";
import { ADAPTION_PRICE, budgetMicroUsd, meteredFetch, smallestReservation, SPEND_KEY, SpendError, type Usage } from "./spend";

export interface Env extends Partial<ProjectsEnv> {
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  /** The second provider. */
  ADAPTION_API_KEY?: string;
  SENTRY_DSN?: string;
  ADAPTION_MODEL?: string;
  /** "1", "true", "on" or "yes" sends everyone to the rules path. */
  AI_OFF?: string;
  /** Daily ceiling for model calls in USD. Default 3. Anything that is not a positive number allows none. */
  AI_DAILY_BUDGET_USD?: string;
  VISITOR_MINUTE_CAP?: string;
  VISITOR_DAILY_CAP?: string;
  VISITOR_HOURLY_CAP?: string;
  /** Raise only for a benchmark run. */
  SHARED_HOURLY_CAP?: string;
}

export interface Dependencies {
  counter: Counter;
  visitorKey: (request: Request) => string;
  assets?: { fetch(request: Request): Promise<Response> };
  /** A cheap first limit for one network. False refuses; absent or failing allows. */
  limit?: (network: string) => Promise<boolean>;
  /** Lives as long as the isolate, so repeated health checks do not reach storage. */
  cache?: {
    health?: { until: number; body: Promise<object> };
    /** Everyone's share was full a moment ago, so storage is not asked again yet. */
    full?: { until: number; code: "shared-hourly-limit" | "shared-daily-limit"; window: number };
  };
  fetch?: FetchLike;
  now?: () => number;
  logger: (line: string) => void;
}

const MAX_BODY_BYTES = 32 * 1024;
const MAX_TEXT_UNITS = 9_000;
const VISITOR_MINUTE_CAP = 10;
const VISITOR_DAILY_CAP = 100;
// Half of everyone's hour, so one network can never take it all.
const VISITOR_HOURLY_CAP = 50;
const DAILY_CAP = 500;
// A burst from many computers takes at most a fifth of the day, and AI is back within the hour.
const SHARED_HOURLY_CAP = 100;
const MINUTE = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;
const HEALTH_CACHE_MS = 10_000;
// Short, because a slot given back can free a share again.
const FULL_MEMO_MS = 10_000;
// Of the shared 18 seconds, what the first provider must leave for the second.
const SECOND_TRY_MS = 8_000;

const errorStatuses = {
  "not-found": 404,
  "method-not-allowed": 405,
  "bad-own-key": 400,
  "forbidden-origin": 403,
  "unsupported-media-type": 415,
  "body-too-large": 413,
  "invalid-json": 400,
  "invalid-text": 400,
  "visitor-minute-limit": 429,
  "visitor-hourly-limit": 429,
  "visitor-daily-limit": 429,
  "shared-daily-limit": 429,
  "shared-hourly-limit": 429,
  "too-many-requests": 429,
  "rate-limited": 429,
  "not-set-up": 503,
  "unavailable": 503,
  "bad-response": 502,
  "timeout": 504,
  "client-disconnected": 499,
} as const;

type ErrorCode = keyof typeof errorStatuses;

type RulesProblem = "privacy-blocked" | "timeout" | "blocked" | "ai-off" | "spend-ceiling" | "spend-unknown" | "ai-failed";

interface RequestLog {
  requestId: string;
  outcome: ErrorCode | RulesProblem | "ok" | "asset-error";
  inputTokens?: number;
  outputTokens?: number;
  costUsd?: number;
  ms: number;
  attempts: number;
  refused?: string;
  characters: number;
  pointsKept: number;
  pointsDropped: Record<string, number>;
  model: string;
  /** Who answered. */
  provider?: Provider["name"];
  promptVersion: string;
}

interface Provider {
  name: "gemini" | "adaption";
  apiKey: string;
  model: string;
  price?: typeof ADAPTION_PRICE;
}

/** The providers that have a key, Gemini first. */
function providersOf(env: Env): Provider[] {
  const gemini = env.GEMINI_API_KEY?.trim();
  const adaption = env.ADAPTION_API_KEY?.trim();
  return [
    ...(gemini ? [{ name: "gemini" as const, apiKey: gemini, model: env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL }] : []),
    ...(adaption ? [{ name: "adaption" as const, apiKey: adaption, model: env.ADAPTION_MODEL?.trim() || DEFAULT_ADAPTION_MODEL, price: ADAPTION_PRICE }] : []),
  ];
}

// Files served without the Worker get the same list from public/_headers; a test keeps the two equal.
export const securityHeaders = {
  "Content-Security-Policy": [
    "default-src 'none'", "script-src 'self' https://*.clarity.ms", "style-src 'self'",
    "font-src 'self'", "img-src 'self' blob: https://*.clarity.ms https://c.bing.com", "connect-src 'self' https://*.clarity.ms https://c.bing.com",
    "base-uri 'none'", "frame-ancestors 'none'", "form-action 'self'",
  ].join("; "),
  // Only Clarity loads from another site, on the home page and after consent. It gets no cookies.
  "Cross-Origin-Embedder-Policy": "credentialless",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(), microphone=(self), geolocation=(), payment=(), usb=()",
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

/** Retry-After, in whole seconds until the window that refused ends. */
function retryAfter(now: number, window: number): HeadersInit {
  return { "Retry-After": String(Math.ceil((window - now % window) / 1000)) };
}

async function health(env: Env, deps: Dependencies, now: number): Promise<object> {
  const day = Math.floor(now / DAY) * DAY;
  const ceiling = budgetMicroUsd(env.AI_DAILY_BUDGET_USD);
  const count = async (key: string, start: number) => await deps.counter.read?.(key, start) ?? 0;
  const providers = providersOf(env);
  const cheapest = Math.min(...providers.map(({ model, price }) => smallestReservation(model, price)));
  let spent = 0;
  let usedUp: boolean;
  try {
    const [money, daily, hourly] = await Promise.all([
      count(SPEND_KEY, day), count("daily", day), count("hourly", Math.floor(now / HOUR) * HOUR),
    ]);
    spent = money;
    usedUp = money + cheapest > ceiling || daily >= DAILY_CAP ||
      hourly >= cap(env.SHARED_HOURLY_CAP, SHARED_HOURLY_CAP);
  } catch {
    usedUp = true;
  }
  const ai = providers.length > 0 && !switchedOff(env) && !usedUp;
  // A rounded share of the ceiling, never amounts or anything about visitors.
  const spentShare = spent ? Math.min(1, Math.round(spent / Math.max(ceiling, 1) * 10) / 10) : 0;
  return { ok: true, ai, ...(spentShare ? { spentShare } : {}) };
}

const switchedOff = (env: Env) => /^(?:1|true|on|yes)$/i.test(env.AI_OFF?.trim() ?? "");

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
  const mcp = path === "/mcp";
  if (!mcp && path !== "/api" && !path.startsWith("/api/")) {
    if (!deps.assets) return error(log, "not-found");
    const response = await deps.assets.fetch(request);
    if (response.status >= 400) log.outcome = "asset-error";
    return response;
  }
  // Before the body is read or storage is touched, so that junk stays cheap.
  if (deps.limit && !await deps.limit(visitorNetwork(deps.visitorKey(request))).catch(() => true)) {
    return error(log, "too-many-requests", retryAfter(now(), MINUTE));
  }
  const byNetwork = { ...deps, visitorKey: (incoming: Request) => visitorNetwork(deps.visitorKey(incoming)) };
  if (mcp) return handleMcp(request, env, { ...byNetwork, compare: compareMessage });
  if (/^\/api\/(?:projects|client|receipt-key)(?:\/|$)/.test(path)) return handleProjects(request, env as ProjectsEnv, byNetwork);
  if (path === "/api/screens") return handleScreens(request, env, byNetwork);
  if (path === "/api/tasks") return handleTasks(request, env, byNetwork);
  if (path === "/api/errors") {
    const start = Math.floor(now() / HOUR) * HOUR;
    return handleErrors(request, env, () => deps.counter.take("errors-hourly", start, 100, start + HOUR));
  }
  if (path === "/api/push") return handlePush(request, env, byNetwork);
  if (path === "/api/test-key") return handleTestKey(request, env, byNetwork);
  if (path !== "/api/extract" && path !== "/api/readers" && path !== "/api/health") return error(log, "not-found");

  const origin = request.headers.get("Origin");
  const fetchSite = request.headers.get("Sec-Fetch-Site");
  if ((origin !== null && origin !== url.origin) || fetchSite === "cross-site" || fetchSite === "same-site") {
    return error(log, "forbidden-origin");
  }

  // Uptime checkers ask with HEAD: the same answer without a body.
  const allowed = path === "/api/health" ? ["GET", "HEAD"] : ["POST"];
  if (!allowed.includes(request.method)) return error(log, "method-not-allowed", { Allow: allowed.join(", ") });
  const readers = path === "/api/readers";
  // Readers run at a higher temperature, so they try the cheaper provider first.
  // A visitor's own key pays for its own reading. It is used for this request only and never logged or kept.
  const own = readOwnKey(request);
  if (own.kind === "invalid") return error(log, "bad-own-key");
  const mine = own.kind === "ok";
  const providers = mine ? providersOf(own.key.provider === "gemini" ? { ...env, GEMINI_API_KEY: own.key.apiKey, ADAPTION_API_KEY: "" }
    : { ...env, GEMINI_API_KEY: "", ADAPTION_API_KEY: own.key.apiKey }) : readers ? providersOf(env).reverse() : providersOf(env);
  if (providers[0]) log.model = providers[0].model;
  const off = switchedOff(env);
  const ceiling = budgetMicroUsd(env.AI_DAILY_BUDGET_USD);
  if (path === "/api/health") {
    const current = now();
    let cached = deps.cache?.health;
    if (!cached || cached.until <= current) {
      cached = { until: current + HEALTH_CACHE_MS, body: health(env, deps, current) };
      if (deps.cache) deps.cache.health = cached;
    }
    const answer = json(await cached.body);
    return request.method === "HEAD" ? new Response(null, answer) : answer;
  }

  if (origin === null) return error(log, "forbidden-origin");
  const mediaType = request.headers.get("Content-Type")?.split(";", 1)[0]?.trim().toLowerCase();
  if (mediaType !== "application/json") return error(log, "unsupported-media-type");

  const metadata = { model: log.model, promptVersion: log.promptVersion };
  let source: string | undefined;
  // Slots that go back if no AI call is made. The minute slot is never one: it is the brake on this path.
  const held: { key: string; start: number; length: number }[] = [];
  async function take(key: string, length: number, limit: number): Promise<boolean> {
    const start = Math.floor(now() / length) * length;
    const allowed = await deps.counter.take(key, start, limit, start + length);
    if (allowed) held.push({ key, start, length });
    return allowed;
  }
  async function giveBack(): Promise<void> {
    await Promise.all(held.splice(0).map(({ key, start, length }) =>
      deps.counter.take(key, start, Number.MAX_SAFE_INTEGER, start + length, -1).catch(() => {})));
  }
  function fallback(text: string, problem: RulesProblem): Response {
    log.outcome = problem;
    if (readers) return json({ unclear: [], mode: "rules", problem, ...metadata });
    const view = messageView(text);
    const points = view.blocked ? [] : extractWithRules(view.text);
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
      const phrases = readers ? readerPhrases(payload, text) : undefined;
      if (readers && !phrases) return error(log, "invalid-text");
      source = text;
      const visible = visibleText(text);

      // Inspect existing placeholders as opaque tokens while checking the rest of the text.
      if (mask(visible.replace(PLACEHOLDER, "[MASKED]")).entries.length) return fallback(text, "privacy-blocked");
      // Nothing to read, so nothing is spent or counted.
      if (messageView(text).blocked) return fallback(text, "blocked");
      if (off) return fallback(text, "ai-off");
      const [first] = providers;
      if (!first) return error(log, "not-set-up");
      if (phrases && !phrases.length) return json({ unclear: [], mode: "ai", ...metadata });

      const current = now();
      const full = mine ? undefined : deps.cache?.full;
      if (full && full.until > current) return error(log, full.code, retryAfter(current, full.window));
      function sharedFull(code: "shared-hourly-limit" | "shared-daily-limit", window: number): Response {
        const until = Math.min(current + FULL_MEMO_MS, current - current % window + window);
        if (deps.cache) deps.cache.full = { until, code, window };
        return error(log, code, retryAfter(current, window));
      }
      const minute = Math.floor(current / MINUTE) * MINUTE;
      const day = Math.floor(current / DAY) * DAY;
      const visitor = await hashVisitor(visitorNetwork(deps.visitorKey(request)), day, env.GEMINI_API_KEY || env.ADAPTION_API_KEY || "briefready");
      checkBudget(budget);
      const minuteAllowed = await deps.counter.take(`visitor-minute:${visitor}`, minute, cap(env.VISITOR_MINUTE_CAP, VISITOR_MINUTE_CAP), minute + MINUTE);
      checkBudget(budget);
      if (!minuteAllowed) return error(log, "visitor-minute-limit", retryAfter(current, MINUTE));
      const dayAllowed = await take(`visitor-daily:${visitor}`, DAY, cap(env.VISITOR_DAILY_CAP, VISITOR_DAILY_CAP));
      checkBudget(budget);
      if (!dayAllowed) return error(log, "visitor-daily-limit", retryAfter(current, DAY));
      const ownHour = await take(`visitor-hourly:${visitor}`, HOUR, cap(env.VISITOR_HOURLY_CAP, VISITOR_HOURLY_CAP));
      checkBudget(budget);
      if (!ownHour) {
        await giveBack();
        return error(log, "visitor-hourly-limit", retryAfter(current, HOUR));
      }
      const hourAllowed = mine || await take("hourly", HOUR, cap(env.SHARED_HOURLY_CAP, SHARED_HOURLY_CAP));
      checkBudget(budget);
      if (!hourAllowed) {
        await giveBack();
        return sharedFull("shared-hourly-limit", HOUR);
      }
      const sharedAllowed = mine || await take("daily", DAY, DAILY_CAP);
      checkBudget(budget);
      if (!sharedAllowed) {
        await giveBack();
        return sharedFull("shared-daily-limit", DAY);
      }

      let usage: Usage | undefined;
      const logged: FetchLike = async (input, init) => {
          log.attempts++;
          const response = await (deps.fetch ? deps.fetch(input, init) : globalThis.fetch(input, init));
          // The reason a provider refused, as its short code only: its message could repeat their words.
          if (!response.ok) {
            const body = await response.clone().json().catch(() => null) as { error?: { code?: unknown; param?: unknown; type?: unknown } } | null;
            const wall = body ? "" : /(?:error code:?|cf-error-code">)\s*(\d{3,4})/i.exec(await response.clone().text().catch(() => ""))?.[1] ?? "no-code";
            const short = (value: unknown) => /^[\w.-]{1,40}$/.test(String(value ?? "")) ? String(value) : "";
            log.refused = `${response.status} ${short(body?.error?.code)} ${short(body?.error?.param)} ${short(body?.error?.type)} ${wall} ${short(response.headers.get("cf-mitigated"))} ${short(response.headers.get("server"))}`.trim();
          }
          return response;
        };
      const metered = ({ model, price }: Provider) => mine ? logged : meteredFetch({
        counter: deps.counter, model, price, day, ceiling, fetch: logged,
        onUsage: (used) => {
          usage = {
            inputTokens: (usage?.inputTokens ?? 0) + used.inputTokens,
            outputTokens: (usage?.outputTokens ?? 0) + used.outputTokens,
            costUsd: Number(((usage?.costUsd ?? 0) + used.costUsd).toFixed(6)),
          };
          Object.assign(log, usage);
        },
      });
      /** Each provider in turn, inside one deadline. All but the last leave time for the next. */
      async function firstAnswer<T>(ask: (provider: Provider, budget: ExtractionBudget) => Promise<T>): Promise<T> {
        for (const [index, provider] of providers.entries()) {
          const last = index === providers.length - 1;
          try {
            const answer = last ? await ask(provider, budget)
              : await withinExtractionBudget(budget.deadline - SECOND_TRY_MS, now, budget.signal, (share) => ask(provider, share));
            log.provider = provider.name;
            log.model = metadata.model = provider.model;
            return answer;
          } catch (cause) {
            checkBudget(budget);
            if (last || cause instanceof SpendError) throw cause;
          }
        }
        throw new ExtractionError("unavailable", "No model provider.");
      }

      if (phrases) {
        const unclear = await firstAnswer((provider, share) =>
          askReaders({ ...provider, fetch: metered(provider) }, visible, phrases, share));
        log.pointsKept = unclear.length;
        return json({ unclear, mode: "ai", ...metadata, ...(usage ? { usage } : {}) });
      }
      const { points, dropped, details } = await firstAnswer((provider, share) => {
        const options = { apiKey: provider.apiKey, model: provider.model, now, retryBusy: true, fetch: metered(provider) };
        const extractor = provider.name === "gemini" ? createGeminiExtractor(options) : createAdaptionExtractor(options);
        return extractor.extractDetailed(visible, share);
      });
      log.pointsKept = points.length;
      for (const { reason } of dropped) log.pointsDropped[reason] = (log.pointsDropped[reason] ?? 0) + 1;
      // The browser checks every extra against the original message.
      return json({ points, ...details, ...metadata, ...(usage ? { usage } : {}) });
    });
  } catch (cause) {
    if (cause instanceof ExtractionDeadlineError && source !== undefined) return fallback(source, "timeout");
    // Refused for money before any AI call, so the visitor and everyone else keep their slots.
    if (cause instanceof SpendError && !log.attempts) await giveBack();
    if (cause instanceof SpendError && source !== undefined) return fallback(source, cause.reason);
    const code = cause instanceof ExtractionError ? cause.code : "unavailable";
    // With a second provider the whole chain has been tried, so the rules answer.
    if (providers.length > 1 && log.attempts && source !== undefined && code !== "client-disconnected") return fallback(source, "ai-failed");
    return error(log, code, code === "rate-limited" ? { "Retry-After": "30" } : undefined);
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
