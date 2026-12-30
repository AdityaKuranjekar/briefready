import type { FetchLike } from "../extract/model";
import { BROWSERS, ENVELOPE_TYPE, HIDDEN, MAX_FRAMES, MESSAGES, NAMES, OWN_FILE, pick, RELEASE, SCREENS } from "../web/errors/shape";

export interface ErrorsEnv {
  SENTRY_DSN?: string;
}

const MAX_BODY_BYTES = 8 * 1024;
const TIMEOUT_MS = 3_000;

class Refused extends Error {
  constructor(readonly code: string, readonly status: number, readonly extra?: HeadersInit) {
    super(code);
  }
}

async function readText(request: Request): Promise<string> {
  const tooLarge = () => new Refused("body-too-large", 413);
  if (Number(request.headers.get("Content-Length") ?? 0) > MAX_BODY_BYTES) throw tooLarge();
  if (request.headers.get("Content-Type")?.split(";", 1)[0]?.trim().toLowerCase() !== ENVELOPE_TYPE) {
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
    return text + decoder.decode();
  } catch (cause) {
    throw cause instanceof Refused ? cause : new Refused("invalid", 400);
  }
}

const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};

const position = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) < 10_000_000;

/** A new envelope made only of allowed values. Nothing from the request is passed on as it came. */
function rebuild(text: string, now: number): string {
  let parts: unknown[];
  try {
    parts = text.trimEnd().split("\n").map((line) => JSON.parse(line) as unknown);
  } catch {
    throw new Refused("invalid", 400);
  }
  const event = object(parts[2]);
  const values = object(event.exception).values;
  if (parts.length !== 3 || object(parts[1]).type !== "event" || !Array.isArray(values) || values.length !== 1) {
    throw new Refused("invalid", 400);
  }
  const thrown = object(values[0]);
  const rawFrames = object(thrown.stacktrace).frames;
  const frames = (Array.isArray(rawFrames) ? rawFrames.slice(-MAX_FRAMES) : []).flatMap((raw) => {
    const { filename, lineno, colno } = object(raw);
    return typeof filename === "string" && OWN_FILE.test(filename) && position(lineno) && position(colno)
      ? [{ filename, lineno, colno, in_app: true }]
      : [];
  });
  const tags = object(event.tags);
  const id = crypto.randomUUID().replaceAll("-", "");
  const clean = {
    event_id: id,
    timestamp: now / 1000,
    platform: "javascript",
    level: "error",
    ...(typeof event.release === "string" && RELEASE.test(event.release) ? { release: event.release } : {}),
    exception: {
      values: [{
        type: pick(NAMES, thrown.type, "Error"),
        value: pick(MESSAGES, thrown.value, HIDDEN),
        ...(frames.length ? { stacktrace: { frames } } : {}),
      }],
    },
    tags: { screen: pick(SCREENS, tags.screen, "unknown"), browser: pick(BROWSERS, tags.browser, "other") },
    sdk: { name: "briefready", version: "1", settings: { infer_ip: "never" } },
  };
  return [{ event_id: id }, { type: "event" }, clean].map((part) => JSON.stringify(part)).join("\n");
}

function target(dsn: string | undefined): string | null {
  try {
    const url = new URL(dsn?.trim() ?? "");
    const path = /^(.*\/)(\d+)$/.exec(url.pathname);
    if (url.protocol !== "https:" || !url.username || !path) return null;
    return `https://${url.host}${path[1]}api/${path[2]}/envelope/?sentry_version=7&sentry_key=${url.username}`;
  } catch {
    return null;
  }
}

/**
 * Serves POST /api/errors. `limit` answers false when no more reports should be taken.
 * No header of the visitor's request goes upstream, so their address does not either.
 */
export async function handleErrors(
  request: Request,
  env: ErrorsEnv,
  limit: () => Promise<boolean>,
  options: { fetch?: FetchLike; now?: () => number } = {},
): Promise<Response> {
  const done = (status: number, body: string | null = null, extra?: HeadersInit) => {
    const headers = new Headers(extra);
    headers.set("Cache-Control", "no-store");
    return new Response(body, { status, headers });
  };
  try {
    if (request.method !== "POST") throw new Refused("method-not-allowed", 405, { Allow: "POST" });
    const site = request.headers.get("Sec-Fetch-Site");
    if (request.headers.get("Origin") !== new URL(request.url).origin || site === "cross-site" || site === "same-site") {
      throw new Refused("forbidden-origin", 403);
    }
    const url = target(env.SENTRY_DSN);
    if (!url) return done(204);
    if (!await limit()) throw new Refused("too-many-requests", 429);
    const body = rebuild(await readText(request), (options.now ?? Date.now)());
    const fetchFn = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
    // A lost report is not the visitor's problem, so a failure here still answers 204.
    await fetchFn(url, {
      method: "POST",
      headers: { "Content-Type": ENVELOPE_TYPE },
      body,
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch(() => {});
    return done(204);
  } catch (cause) {
    const refused = cause instanceof Refused ? cause : new Refused("unavailable", 503);
    return done(refused.status, JSON.stringify({ error: refused.code }), { "Content-Type": "application/json", ...refused.extra });
  }
}
