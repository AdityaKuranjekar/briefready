import type { FetchLike } from "../extract/model";
import { hashVisitor, type Counter } from "./counter";

export type OwnProvider = "gemini" | "adaption";

export interface OwnKey {
  provider: OwnProvider;
  apiKey: string;
}

export type ReadOwnKeyResult =
  | { kind: "none" }
  | { kind: "ok"; key: OwnKey }
  | { kind: "invalid"; reason: "missing-key" | "bad-key" | "bad-provider" };

export interface OwnKeyEnv {
  GEMINI_API_KEY?: string;
  RESEND_API_KEY?: string;
}

export interface OwnKeyDeps {
  counter: Counter;
  visitorKey: (request: Request) => string;
  fetch?: FetchLike;
  now?: () => number;
  logger: (line: string) => void;
}

const MINUTE = 60_000;
const DAY = 86_400_000;
const CHECKS_PER_MINUTE = 15;
const TIMEOUT_MS = 5_000;
const KEY_PATTERN = /^[\x21-\x7e]{8,256}$/;

const ENDPOINTS: Record<OwnProvider, string> = {
  gemini: "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1",
  adaption: "https://api.prod.adaptionlabs.ai/api/v1/models",
};

export function readOwnKey(request: Request): ReadOwnKeyResult {
  const rawKey = request.headers.get("X-Own-Key");
  const rawProvider = request.headers.get("X-Own-Provider");
  const hasKey = rawKey !== null && rawKey.trim().length > 0;
  const hasProvider = rawProvider !== null && rawProvider.trim().length > 0;
  if (!hasKey && !hasProvider) return { kind: "none" };
  if (!hasKey) return { kind: "invalid", reason: "missing-key" };

  const provider = (rawProvider ?? "").trim().toLowerCase();
  if (provider !== "gemini" && provider !== "adaption") {
    return { kind: "invalid", reason: "bad-provider" };
  }
  const apiKey = rawKey.trim();
  if (!KEY_PATTERN.test(apiKey)) {
    return { kind: "invalid", reason: "bad-key" };
  }
  return { kind: "ok", key: { provider, apiKey } };
}

function noStoreJson(body: object, status = 200, extra?: HeadersInit): Response {
  const headers = new Headers(extra);
  headers.set("Cache-Control", "no-store");
  return Response.json(body, { status, headers });
}

function sameOrigin(request: Request): boolean {
  const url = new URL(request.url);
  const origin = request.headers.get("Origin");
  const site = request.headers.get("Sec-Fetch-Site");
  if (site === "cross-site" || site === "same-site") return false;
  if (origin === null || origin !== url.origin) return false;
  return true;
}

async function probeProvider(
  { provider, apiKey }: OwnKey,
  fetchFn: FetchLike,
): Promise<{ status: number; body: { ok: boolean; provider: OwnProvider; error?: string; message: string } }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const headers: Record<string, string> = provider === "gemini"
      ? { "x-goog-api-key": apiKey }
      : { Authorization: `Bearer ${apiKey}` };
    const upstream = await fetchFn(ENDPOINTS[provider], {
      method: "GET",
      headers,
      redirect: "manual",
      signal: controller.signal,
    });
    if (upstream.status >= 300 && upstream.status < 400) {
      return { status: 502, body: { ok: false, provider, error: "unavailable", message: "Provider redirected unexpectedly." } };
    }
    if (upstream.ok) {
      return { status: 200, body: { ok: true, provider, message: "Key works." } };
    }
    if (upstream.status === 401 || upstream.status === 403) {
      return { status: 400, body: { ok: false, provider, error: "rejected", message: "The provider rejected this key." } };
    }
    if (upstream.status === 429) {
      return { status: 429, body: { ok: false, provider, error: "rate-limited", message: "The provider is busy. Try again soon." } };
    }
    return { status: 502, body: { ok: false, provider, error: "unavailable", message: "Could not verify key right now." } };
  } catch {
    return { status: 502, body: { ok: false, provider, error: "unavailable", message: "Could not reach the provider." } };
  } finally {
    clearTimeout(timer);
  }
}

/** Serves POST /api/test-key. Never logs or echoes the key. */
export async function handleTestKey(request: Request, env: OwnKeyEnv, deps: OwnKeyDeps): Promise<Response> {
  const now = deps.now ?? Date.now;
  const started = now();
  let provider: OwnProvider | undefined;
  let response: Response;

  if (request.method !== "POST") {
    response = noStoreJson({ ok: false, error: "method-not-allowed", message: "Use POST." }, 405, { Allow: "POST" });
  } else if (!sameOrigin(request)) {
    response = noStoreJson({ ok: false, error: "forbidden-origin", message: "Origin not allowed." }, 403);
  } else {
    const day = Math.floor(started / DAY) * DAY;
    const minute = Math.floor(started / MINUTE) * MINUTE;
    const visitor = await hashVisitor(deps.visitorKey(request), day, env.GEMINI_API_KEY || env.RESEND_API_KEY || "briefready");
    const allowed = await deps.counter.take(`test-key-minute:${visitor}`, minute, CHECKS_PER_MINUTE, minute + MINUTE);
    if (!allowed) {
      response = noStoreJson({ ok: false, error: "too-many-requests", message: "Too many checks. Wait a minute and try again." }, 429);
    } else {
      const parsed = readOwnKey(request);
      if (parsed.kind === "none" || parsed.kind === "invalid") {
        const message = parsed.kind === "none" || parsed.reason === "missing-key"
          ? "Enter an API key first."
          : parsed.reason === "bad-provider"
            ? "Choose Gemini or Adaption."
            : "Key format looks invalid.";
        response = noStoreJson({ ok: false, error: "invalid-key", message }, 400);
      } else {
        provider = parsed.key.provider;
        const fetchFn = deps.fetch ?? ((input, init) => globalThis.fetch(input, init));
        const result = await probeProvider(parsed.key, fetchFn);
        response = noStoreJson(result.body, result.status);
      }
    }
  }

  deps.logger(JSON.stringify({ route: "test-key", provider, status: response.status, ms: Math.max(0, now() - started) }));
  return response;
}
