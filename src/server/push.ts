import type { FetchLike } from "../extract/model";
import { hashVisitor, type Counter } from "./counter";

export type PushProvider = "slack" | "discord";

export interface PushEnv {
  GEMINI_API_KEY?: string;
  RESEND_API_KEY?: string;
}

export interface PushDeps {
  counter: Counter;
  visitorKey: (request: Request) => string;
  fetch?: FetchLike;
  now?: () => number;
  timeoutMs?: number;
  logger: (line: string) => void;
}

interface PushPayload {
  provider: PushProvider;
  url: URL;
  title: string;
  text: string;
  questions: string[];
}

const DAY = 86_400_000;
const MINUTE = 60_000;
const REQUESTS_PER_MINUTE = 60;
const MAX_BODY_BYTES = 32 * 1024;
const DEFAULT_TIMEOUT_MS = 5_000;

const SLACK_PATH = /^\/services\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+$/;
const DISCORD_PATH = /^\/api\/webhooks\/\d+\/[A-Za-z0-9_-]+$/;

class Refused extends Error {
  constructor(readonly code: string, readonly status: number, readonly extra?: HeadersInit) {
    super(code);
  }
}

export function isAllowedWebhook(provider: PushProvider, raw: string): URL | null {
  if (!raw || raw.length > 500 || raw.includes("..")) return null;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.port) return null;
  if (provider === "slack") {
    return parsed.hostname === "hooks.slack.com" && SLACK_PATH.test(parsed.pathname) && !parsed.search && !parsed.hash
      ? parsed
      : null;
  }
  return parsed.hostname === "discord.com" && DISCORD_PATH.test(parsed.pathname) && !parsed.hash
    ? parsed
    : null;
}

function clip(value: string, max: number): string {
  return value.length <= max ? value : value.slice(0, Math.max(0, max - 3)) + "...";
}

async function readBody(request: Request): Promise<unknown> {
  const tooLarge = () => new Refused("body-too-large", 413);
  if (Number(request.headers.get("Content-Length") ?? 0) > MAX_BODY_BYTES) throw tooLarge();
  if (request.headers.get("Content-Type")?.split(";", 1)[0]?.trim().toLowerCase() !== "application/json") {
    throw new Refused("unsupported-media-type", 415);
  }
  const reader = request.body?.getReader();
  if (!reader) throw new Refused("invalid", 400);
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) {
        void reader.cancel().catch(() => {});
        throw tooLarge();
      }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode()) as unknown;
  } catch (cause) {
    throw cause instanceof Refused ? cause : new Refused("invalid", 400);
  }
}

function parsePayload(raw: unknown): PushPayload {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Refused("invalid", 400);
  const record = raw as Record<string, unknown>;
  const provider = record.provider;
  if (provider !== "slack" && provider !== "discord") throw new Refused("invalid-provider", 400);
  if (typeof record.url !== "string") throw new Refused("invalid-webhook", 400);
  const url = isAllowedWebhook(provider, record.url.trim());
  if (!url) throw new Refused("invalid-webhook", 400);
  const title = typeof record.title === "string" ? record.title.trim() : "";
  const text = typeof record.text === "string" ? record.text.trim() : "";
  if (!title || title.length > 200 || !text || text.length > 8_000) throw new Refused("invalid", 400);
  const rawQuestions = record.questions;
  let questions: string[] = [];
  if (rawQuestions !== undefined) {
    if (!Array.isArray(rawQuestions) || rawQuestions.length > 10 || !rawQuestions.every((q) => typeof q === "string")) {
      throw new Refused("invalid", 400);
    }
    questions = rawQuestions.map((q) => q.trim().slice(0, 300)).filter(Boolean);
  }
  return { provider, url, title, text, questions };
}

function buildMessage({ provider, title, text, questions }: PushPayload): string {
  const parts = [`*${title.replaceAll("*", "")}*`, text];
  if (questions.length) {
    parts.push("", "Open questions:", ...questions.map((q, index) => `${index + 1}. ${q}`));
  }
  const joined = parts.join("\n");
  if (provider === "slack") return JSON.stringify({ text: clip(joined, 3_800) });
  return JSON.stringify({ content: clip(joined.replace(/^\*([^*]+)\*/, "**$1**"), 1_900) });
}

/** Serves POST /api/push for Slack and Discord only. Never logs or stores the address. */
export async function handlePush(request: Request, env: PushEnv, deps: PushDeps): Promise<Response> {
  const now = deps.now ?? Date.now;
  const started = now();
  let provider: PushProvider | undefined;
  let response: Response;

  try {
    if (request.method !== "POST") throw new Refused("method-not-allowed", 405, { Allow: "POST" });
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");
    const site = request.headers.get("Sec-Fetch-Site");
    if ((origin !== null && origin !== url.origin) || site === "cross-site" || site === "same-site" || origin === null) {
      throw new Refused("forbidden-origin", 403);
    }

    const day = Math.floor(started / DAY) * DAY;
    const minute = Math.floor(started / MINUTE) * MINUTE;
    const visitor = await hashVisitor(deps.visitorKey(request), day, env.GEMINI_API_KEY || env.RESEND_API_KEY || "briefready");
    if (!await deps.counter.take(`push-minute:${visitor}`, minute, REQUESTS_PER_MINUTE, minute + MINUTE)) {
      throw new Refused("too-many-requests", 429);
    }

    const payload = parsePayload(await readBody(request));
    provider = payload.provider;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), deps.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    const fetchFn = deps.fetch ?? ((input, init) => globalThis.fetch(input, init));
    try {
      const upstream = await fetchFn(payload.url.href, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: buildMessage(payload),
        redirect: "manual",
        signal: controller.signal,
      });
      if (upstream.status >= 300 && upstream.status < 400) throw new Refused("redirect-blocked", 502);
      if (!upstream.ok) throw new Refused("delivery-failed", 502);
      response = Response.json({ ok: true });
    } catch (cause) {
      if (cause instanceof Refused) throw cause;
      if (controller.signal.aborted) throw new Refused("timeout", 504);
      throw new Refused("delivery-failed", 502);
    } finally {
      clearTimeout(timer);
    }
  } catch (cause) {
    const refused = cause instanceof Refused ? cause : new Refused("unavailable", 503);
    response = Response.json({ error: refused.code }, { status: refused.status, headers: refused.extra });
  }

  deps.logger(JSON.stringify({ route: "push", provider, status: response.status, ms: Math.max(0, now() - started) }));
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "no-store");
  return new Response(response.body, { status: response.status, headers });
}
