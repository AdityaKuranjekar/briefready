import { afterEach, describe, expect, it, vi } from "vitest";
import { createMemoryCounter } from "./counter";
import { handle, type Dependencies, type Env } from "./handle";

const base = "https://briefready.test";
const secret = "private-gemini-key";
const message = "Private message for [EMAIL_1].";
const env = { GEMINI_API_KEY: secret, GEMINI_MODEL: "test-model" };
const point = { type: "pages", title: "Private message", quote: "Private message", settles: [] };

function upstream(points: unknown = [point]) {
  return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(points) }] } }] });
}

function setup(overrides: Partial<Dependencies> = {}, configuration: Env = env) {
  const fetch = vi.fn<NonNullable<Dependencies["fetch"]>>(async () => upstream());
  const deps: Dependencies = {
    counter: createMemoryCounter(),
    fetch,
    visitorKey: (request) => request.headers.get("test-visitor") ?? "visitor",
    ...overrides,
  };
  return {
    fetch,
    send: (path: string, init?: RequestInit) => handle(new Request(base + path, init), configuration, deps),
    post: (body = JSON.stringify({ text: message }), headers: Record<string, string> = {}) =>
      handle(new Request(base + "/api/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body,
      }), configuration, deps),
  };
}

async function expectError(response: Response, status: number, code: string) {
  expect(response.status).toBe(status);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(response.headers.has("access-control-allow-origin")).toBe(false);
  const raw = await response.text();
  expect(JSON.parse(raw)).toEqual({ error: code });
  expect(raw).not.toContain(message);
  expect(raw).not.toContain(secret);
}

afterEach(() => vi.restoreAllMocks());

describe("API routing and security", () => {
  it.each(["/api", "/api/", "/api/unknown", "/api/health/"])("returns 404 for %s without looking up assets", async (path) => {
    const assets = { fetch: vi.fn(async () => new Response("asset")) };
    await expectError(await setup({ assets }).send(path), 404, "not-found");
    expect(assets.fetch).not.toHaveBeenCalled();
  });

  it.each([
    ["/api/health", "POST", "GET"],
    ["/api/extract", "GET", "POST"],
    ["/api/extract", "OPTIONS", "POST"],
  ])("returns 405 with Allow for %s using %s", async (path, method, allowed) => {
    const response = await setup().send(path, { method });
    expect(response.headers.get("allow")).toBe(allowed);
    await expectError(response, 405, "method-not-allowed");
  });

  it.each<Record<string, string>>([
    { Origin: "https://other.test" },
    { Origin: "null" },
    { Origin: "http://briefready.test" },
    { "Sec-Fetch-Site": "cross-site" },
    { "Sec-Fetch-Site": "same-site" },
  ])("rejects foreign origins and fetch sites (%j)", async (headers) => {
    const app = setup();
    await expectError(await app.post(undefined, headers), 403, "forbidden-origin");
    expect(app.fetch).not.toHaveBeenCalled();
  });

  it("accepts the exact origin and forwards masked text to the configured model", async () => {
    const app = setup();
    const response = await app.post(undefined, { Origin: base, "Sec-Fetch-Site": "same-origin" });
    expect(response.status).toBe(200);
    expect(response.headers.has("access-control-allow-origin")).toBe(false);
    expect(await response.json()).toEqual({ points: [point] });
    const [url, init] = app.fetch.mock.calls[0]!;
    expect(String(url)).toContain("/models/test-model:generateContent");
    expect(new Headers(init?.headers).get("x-goog-api-key")).toBe(secret);
    expect(String(init?.body)).toContain(message);
  });

  it.each([
    [env, true],
    [{}, false],
    [{ GEMINI_API_KEY: " " }, false],
  ] as const)("returns health with only ok and ai (%j)", async (configuration, ai) => {
    const app = setup({}, configuration);
    const response = await app.send("/api/health", { headers: { Origin: base } });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, ai });
    expect(app.fetch).not.toHaveBeenCalled();
  });

  it("applies a self-only script and font policy to static responses", async () => {
    const assets = { fetch: vi.fn(async () => new Response("<main>BriefReady</main>", { headers: { "Content-Type": "text/html" } })) };
    const response = await setup({ assets }).send("/");
    expect(await response.text()).toBe("<main>BriefReady</main>");
    expect(response.headers.get("content-type")).toBe("text/html");
    const policy = response.headers.get("content-security-policy")?.split("; ");
    expect(policy).toContain("script-src 'self'");
    expect(policy).toContain("font-src 'self'");
    expect(policy).toContain("default-src 'none'");
    expect(policy).toContain("frame-ancestors 'none'");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(response.headers.get("cross-origin-resource-policy")).toBe("same-origin");
  });
});

describe("JSON and text validation", () => {
  it.each(["text/plain", "application/jsonp", "application/x-www-form-urlencoded", ""])("rejects content type %j", async (type) => {
    await expectError(await setup().post(undefined, { "Content-Type": type }), 415, "unsupported-media-type");
  });

  it("rejects a missing Content-Type", async () => {
    await expectError(await setup().send("/api/extract", { method: "POST" }), 415, "unsupported-media-type");
  });

  it.each(["", "{bad", '{"text":"unterminated'])("rejects malformed or empty JSON (%j)", async (body) => {
    await expectError(await setup().post(body), 400, "invalid-json");
  });

  it("rejects invalid UTF-8", async () => {
    const response = await setup().send("/api/extract", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: new Uint8Array([0xff]),
    });
    await expectError(response, 400, "invalid-json");
  });

  it.each(["null", "[]", '"text"', "{}", '{"text":1}', '{"text":""}', '{"text":"   "}'])("rejects invalid text payload %s", async (body) => {
    await expectError(await setup().post(body), 400, "invalid-text");
  });

  it.each([1, 6000])("accepts %i characters and a JSON charset parameter", async (length) => {
    const response = await setup().post(JSON.stringify({ text: "🙂".repeat(length) }), { "Content-Type": "Application/JSON; charset=UTF-8" });
    expect(response.status).toBe(200);
  });

  it("rejects 6001 characters", async () => {
    await expectError(await setup().post(JSON.stringify({ text: "a".repeat(6001) })), 400, "invalid-text");
  });

  it("accepts exactly 32 KiB", async () => {
    await expectError(await setup().post(" ".repeat(32768)), 400, "invalid-json");
  });

  it("rejects an oversized declared length", async () => {
    await expectError(await setup().post(undefined, { "Content-Length": "32769" }), 413, "body-too-large");
  });

  it("rejects an oversized streamed body with a falsely small content length", async () => {
    const app = setup();
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(16_384));
        controller.enqueue(new Uint8Array(16_385));
      },
      cancel,
    });
    const init = {
      method: "POST",
      headers: { "Content-Type": "application/json", "Content-Length": "1" },
      body,
      duplex: "half",
    };
    await expectError(await app.send("/api/extract", init), 413, "body-too-large");
    expect(cancel).toHaveBeenCalled();
    expect(app.fetch).not.toHaveBeenCalled();
  });
});

describe("quota and upstream failures", () => {
  it("enforces a concurrent per-visitor cap and resets on the next minute", async () => {
    let now = 0;
    const app = setup({ now: () => now });
    const responses = await Promise.all(Array.from({ length: 11 }, () => app.post()));
    expect(responses.filter(({ status }) => status === 200)).toHaveLength(10);
    await expectError(responses.find(({ status }) => status === 429)!, 429, "rate-limited");
    expect(app.fetch).toHaveBeenCalledTimes(10);
    expect((await app.post(undefined, { "test-visitor": "other" })).status).toBe(200);
    now = 60_000;
    expect((await app.post()).status).toBe(200);
  });

  it("enforces the global daily cap and resets at midnight UTC", async () => {
    let now = 86_399_999;
    const app = setup({ now: () => now });
    for (let i = 0; i < 500; i++) {
      expect((await app.post(undefined, { "test-visitor": String(i) })).status).toBe(200);
    }
    await expectError(await app.post(undefined, { "test-visitor": "next" }), 429, "rate-limited");
    expect(app.fetch).toHaveBeenCalledTimes(500);
    now++;
    expect((await app.post(undefined, { "test-visitor": "next" })).status).toBe(200);
  });

  it("returns unavailable without a key", async () => {
    const app = setup({}, {});
    await expectError(await app.post(), 503, "unavailable");
    expect(app.fetch).not.toHaveBeenCalled();
  });

  it("fails closed when the counter fails", async () => {
    const app = setup({ counter: { take: async () => { throw new Error(message + secret); } } });
    await expectError(await app.post(), 503, "unavailable");
    expect(app.fetch).not.toHaveBeenCalled();
  });

  it.each([
    [429, 429, "rate-limited"],
    [401, 503, "unavailable"],
    [500, 503, "unavailable"],
    [400, 502, "bad-response"],
    [200, 502, "bad-response"],
  ] as const)("sanitizes upstream status %i", async (upstreamStatus, status, code) => {
    const logs = (["log", "info", "debug", "warn", "error"] as const).map((method) => vi.spyOn(console, method));
    const app = setup({ fetch: async () => new Response(message + secret, { status: upstreamStatus }) });
    await expectError(await app.post(), status, code);
    for (const log of logs) expect(log).not.toHaveBeenCalled();
  });

  it("sanitizes exceptions from the model fetch", async () => {
    const app = setup({ fetch: async () => { throw new Error(message + secret); } });
    await expectError(await app.post(), 503, "unavailable");
  });

  it("maps upstream aborts to a gateway timeout", async () => {
    const app = setup({ fetch: async () => { throw new DOMException(message + secret, "AbortError"); } });
    await expectError(await app.post(), 504, "timeout");
  });
});
