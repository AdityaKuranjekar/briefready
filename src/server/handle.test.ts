import { afterEach, describe, expect, it, vi } from "vitest";
import { PROMPT_VERSION } from "../extract/prompt";
import { extractWithRules } from "../extract/rules";
import { mask } from "../privacy/mask";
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

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((finish) => { resolve = finish; });
  return { promise, resolve };
}

function setup(overrides: Partial<Dependencies> = {}, configuration: Env = env) {
  const fetch = vi.fn<NonNullable<Dependencies["fetch"]>>(async () => upstream());
  const deps: Dependencies = {
    counter: createMemoryCounter(),
    fetch,
    visitorKey: (request) => request.headers.get("test-visitor") ?? "visitor",
    logger: vi.fn(),
    ...overrides,
  };
  return {
    fetch,
    send: (path: string, init?: RequestInit) => handle(new Request(base + path, init), configuration, deps),
    post: (body = JSON.stringify({ text: message }), headers: Record<string, string> = {}) =>
      handle(new Request(base + "/api/extract", {
        method: "POST",
        headers: { Origin: base, "Content-Type": "application/json", ...headers },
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

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("API routing and security", () => {
  it.each(["/api", "/api/", "/api/unknown", "/api/health/"])("returns 404 for %s without looking up assets", async (path) => {
    const assets = { fetch: vi.fn(async () => new Response("asset")) };
    await expectError(await setup({ assets }).send(path), 404, "not-found");
    expect(assets.fetch).not.toHaveBeenCalled();
  });

  it.each([
    ["/api/health", "POST", "GET, HEAD"],
    ["/api/extract", "GET", "POST"],
    ["/api/extract", "OPTIONS", "POST"],
  ])("returns 405 with Allow for %s using %s", async (path, method, allowed) => {
    const response = await setup().send(path, { method });
    expect(response.headers.get("allow")).toBe(allowed);
    await expectError(response, 405, "method-not-allowed");
  });

  it("answers an uptime checker's HEAD on health, with no body", async () => {
    const response = await setup().send("/api/health", { method: "HEAD" });
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("");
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

  it("a new key on every call does not reset the visitor's limit", async () => {
    const app = setup();
    const codes: number[] = [];
    for (let i = 0; i < 40; i++) codes.push((await app.post(undefined, { "X-Own-Key": "AIzaSyMadeUp" + String(i).padStart(6, "0"), "X-Own-Provider": "gemini" })).status);
    expect(codes).toContain(429);
  });

  it("accepts the exact origin and forwards masked text to the configured model", async () => {
    const app = setup();
    const response = await app.post(undefined, { Origin: base, "Sec-Fetch-Site": "same-origin" });
    expect(response.status).toBe(200);
    expect(response.headers.has("access-control-allow-origin")).toBe(false);
    expect(await response.json()).toEqual({ points: [point], model: "test-model", promptVersion: PROMPT_VERSION });
    const [url, init] = app.fetch.mock.calls[0]!;
    expect(String(url)).toContain("/models/test-model:generateContent");
    expect(new Headers(init?.headers).get("x-goog-api-key")).toBe(secret);
    expect(String(init?.body)).toContain(message);
  });

  it("rejects a POST without Origin even when Sec-Fetch-Site says same-origin", async () => {
    const app = setup();
    const response = await app.send("/api/extract", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Sec-Fetch-Site": "same-origin" },
      body: JSON.stringify({ text: message }),
    });
    await expectError(response, 403, "forbidden-origin");
    expect(app.fetch).not.toHaveBeenCalled();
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
    expect(policy).toContain("script-src 'self' https://*.clarity.ms");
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
    await expectError(await setup().send("/api/extract", { method: "POST", headers: { Origin: base } }), 415, "unsupported-media-type");
  });

  it.each(["", "{bad", '{"text":"unterminated'])("rejects malformed or empty JSON (%j)", async (body) => {
    await expectError(await setup().post(body), 400, "invalid-json");
  });

  it("rejects invalid UTF-8", async () => {
    const response = await setup().send("/api/extract", {
      method: "POST",
      headers: { Origin: base, "Content-Type": "application/json" },
      body: new Uint8Array([0xff]),
    });
    await expectError(response, 400, "invalid-json");
  });

  it.each(["null", "[]", '"text"', "{}", '{"text":1}', '{"text":""}', '{"text":"   "}'])("rejects invalid text payload %s", async (body) => {
    await expectError(await setup().post(body), 400, "invalid-text");
  });

  it.each([1, 3000])("accepts %i emoji and a JSON charset parameter", async (length) => {
    const response = await setup().post(JSON.stringify({ text: "🙂".repeat(length) }), { "Content-Type": "Application/JSON; charset=UTF-8" });
    expect(response.status).toBe(200);
  });

  it("accepts a 6000-unit browser message that grows after masking short emails", async () => {
    const emails = Array.from({ length: 200 }, (_, index) => `${index.toString(36)}@b.co`).join(" ");
    const source = emails.padEnd(6000, " ");
    const { text } = mask(source);
    expect(text.length).toBeGreaterThan(6000);
    expect((await setup().post(JSON.stringify({ text }))).status).toBe(200);
  });

  it("accepts exactly 9000 UTF-16 units", async () => {
    expect((await setup().post(JSON.stringify({ text: "\u{1f642}".repeat(4500) }))).status).toBe(200);
  });

  it("rejects 9001 UTF-16 units even when there are only 4501 code points", async () => {
    await expectError(await setup().post(JSON.stringify({ text: "\u{1f642}".repeat(4500) + "a" })), 400, "invalid-text");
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
      headers: { Origin: base, "Content-Type": "application/json", "Content-Length": "1" },
      body,
      duplex: "half",
    };
    await expectError(await app.send("/api/extract", init), 413, "body-too-large");
    expect(cancel).toHaveBeenCalled();
    expect(app.fetch).not.toHaveBeenCalled();
  });
});

describe("quota and upstream failures", () => {
  it.each([
    ["2001:DB8:1::1", "2001:0db8:0001:0000:abcd:0:0:1", "2001:db8:1:1::1"],
    ["192.0.2.30", "::FFFF:192.0.2.30", "192.0.2.31"],
    ["0:0:0:0:0:ffff:c000:021e", "::ffff:192.0.2.30", "::ffff:c000:21f"],
  ])("shares the visitor quota for %s and %s while allowing %s", async (first, second, other) => {
    const app = setup({ now: () => 0 });
    const post = (ip: string) => app.post(undefined, { "test-visitor": ip });
    const responses = await Promise.all(Array.from({ length: 10 }, () => post(first)));
    expect(responses.every(({ status }) => status === 200)).toBe(true);
    await expectError(await post(second), 429, "visitor-minute-limit");
    expect((await post(other)).status).toBe(200);
  });

  it("enforces a concurrent per-visitor cap and resets on the next minute", async () => {
    let now = 0;
    const app = setup({ now: () => now });
    const responses = await Promise.all(Array.from({ length: 11 }, () => app.post()));
    expect(responses.filter(({ status }) => status === 200)).toHaveLength(10);
    await expectError(responses.find(({ status }) => status === 429)!, 429, "visitor-minute-limit");
    expect(app.fetch).toHaveBeenCalledTimes(10);
    expect((await app.post(undefined, { "test-visitor": "other" })).status).toBe(200);
    now = 60_000;
    expect((await app.post()).status).toBe(200);
  });

  it("caps a visitor at 100 per UTC day before counting against the shared cap", async () => {
    let now = 0;
    const counter = createMemoryCounter();
    const take = vi.spyOn(counter, "take");
    const app = setup({ now: () => now, counter }, { ...env, SHARED_HOURLY_CAP: "500", VISITOR_HOURLY_CAP: "500" });
    for (let minute = 0; minute < 10; minute++) {
      now = minute * 60_000;
      const responses = await Promise.all(Array.from({ length: 10 }, () => app.post()));
      expect(responses.every(({ status }) => status === 200)).toBe(true);
    }
    now += 60_000;
    await expectError(await app.post(), 429, "visitor-daily-limit");
    expect(take.mock.calls.filter(([key]) => key === "daily")).toHaveLength(100);
    expect(app.fetch).toHaveBeenCalledTimes(100);
    expect((await app.post(undefined, { "test-visitor": "other" })).status).toBe(200);
    now = 86_400_000;
    expect((await app.post()).status).toBe(200);
  });

  it("enforces the global daily cap and resets at midnight UTC", async () => {
    let now = 86_399_999;
    const app = setup({ now: () => now }, { ...env, SHARED_HOURLY_CAP: "1000" });
    for (let i = 0; i < 500; i++) {
      expect((await app.post(undefined, { "test-visitor": String(i) })).status).toBe(200);
    }
    await expectError(await app.post(undefined, { "test-visitor": "next" }), 429, "shared-daily-limit");
    expect(app.fetch).toHaveBeenCalledTimes(500);
    now++;
    expect((await app.post(undefined, { "test-visitor": "next" })).status).toBe(200);
  });

  it("gives the shared slot back when the budget refuses the read", async () => {
    const counter = createMemoryCounter();
    const app = setup({ counter, now: () => 0 }, { GEMINI_API_KEY: secret, AI_DAILY_BUDGET_USD: "0" });
    expect(await (await app.post()).json()).toMatchObject({ mode: "rules", problem: "spend-ceiling" });
    expect(app.fetch).not.toHaveBeenCalled();
    expect(await counter.read!("daily", 0)).toBe(0);
  });

  it("says AI is not set up without a key", async () => {
    const app = setup({}, {});
    await expectError(await app.post(), 503, "not-set-up");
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

  it("tries a busy model twice more, then stops", async () => {
    const fetch = vi.fn(async () => new Response("", { status: 503 }));
    await expectError(await setup({ fetch }).post(), 503, "unavailable");
    expect(fetch).toHaveBeenCalledTimes(3);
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

describe("extraction safeguards", () => {
  it.each(["private@example.in", "+91 98765 43210", "1234 5678 9012", "ABCDE1234F"])("uses rules for detected personal data", async (value) => {
    const text = `We need a website with home and contact pages. Reference ${value}.`;
    const app = setup();
    const response = await app.post(JSON.stringify({ text }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      points: extractWithRules(text), mode: "rules", problem: "privacy-blocked", model: "test-model", promptVersion: PROMPT_VERSION,
    });
    expect(app.fetch).not.toHaveBeenCalled();
  });

  it("accepts already-masked text, including placeholders with long numeric suffixes", async () => {
    const text = "Send to [EMAIL_1] and call [PHONE_9876543210]. ID [AADHAAR_123456789012].";
    const app = setup();
    expect((await app.post(JSON.stringify({ text }))).status).toBe(200);
    expect(app.fetch).toHaveBeenCalledOnce();
    expect(app.fetch.mock.calls[0]?.[1]?.body).toContain(text);
  });

  it("returns rules at the original deadline when a retry ignores abort", async () => {
    vi.useFakeTimers();
    const text = "Need a website with home and contact pages.";
    const logger = vi.fn<(line: string) => void>();
    const first = deferred<Response>();
    const firstStarted = deferred<void>();
    const secondStarted = deferred<AbortSignal | null | undefined>();
    const fetch = vi.fn<NonNullable<Dependencies["fetch"]>>()
      .mockImplementationOnce(() => {
        firstStarted.resolve();
        return first.promise;
      })
      .mockImplementationOnce((_, init) => {
        secondStarted.resolve(init?.signal);
        return new Promise<Response>(() => {});
      });
    const result = setup({ fetch, logger, now: () => Date.now() }).post(JSON.stringify({ text }));
    await firstStarted.promise;
    await vi.advanceTimersByTimeAsync(16_000);
    first.resolve(Response.json({ candidates: [{ content: { parts: [{ text: "invalid JSON" }] } }] }));
    const signal = await secondStarted.promise;
    await vi.advanceTimersByTimeAsync(1999);
    expect(signal?.aborted).toBe(false);
    expect(logger).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(signal?.aborted).toBe(true);
    const response = await result;
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      points: extractWithRules(text), mode: "rules", problem: "timeout", model: "test-model", promptVersion: PROMPT_VERSION,
    });
    expect(logger).toHaveBeenCalledOnce();
    expect(JSON.parse(logger.mock.calls[0]![0])).toMatchObject({ outcome: "timeout", attempts: 2, ms: 18_000 });
  });

  it("includes quota checks in the deadline and skips model work after expiry", async () => {
    vi.useFakeTimers();
    const text = "Need a website with home and contact pages.";
    const started = deferred<void>();
    const quota = deferred<boolean>();
    const take = vi.fn(() => {
      started.resolve();
      return quota.promise;
    });
    const app = setup({ counter: { take } });
    const result = app.post(JSON.stringify({ text }));
    await started.promise;
    await vi.advanceTimersByTimeAsync(18_000);
    expect(await (await result).json()).toMatchObject({ points: extractWithRules(text), problem: "timeout" });
    quota.resolve(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(take).toHaveBeenCalledOnce();
    expect(app.fetch).not.toHaveBeenCalled();
  });

  it("cancels an in-flight model call on browser disconnect", async () => {
    const client = new AbortController();
    const started = deferred<AbortSignal | null | undefined>();
    const fetch = vi.fn<NonNullable<Dependencies["fetch"]>>((_, init) => {
      started.resolve(init?.signal);
      return new Promise<Response>(() => {});
    });
    const result = setup({ fetch }).send("/api/extract", {
      method: "POST", headers: { Origin: base, "Content-Type": "application/json" }, body: JSON.stringify({ text: message }), signal: client.signal,
    });
    const signal = await started.promise;
    client.abort();
    await expectError(await result, 499, "client-disconnected");
    expect(signal?.aborted).toBe(true);
    expect(fetch).toHaveBeenCalledOnce();
  });

  it("logs one JSON line with counts and no request or model text", async () => {
    const text = "Jamboree quartz veldspar";
    const ip = "192.0.2.30";
    const logger = vi.fn<(line: string) => void>();
    const fetch = async () => upstream([
      { ...point, title: "UnlistedTitle", quote: text },
      { ...point, type: "UnlistedType", quote: "UnlistedQuote" },
      { ...point, type: "UnlistedType" },
    ]);
    const app = setup({ fetch, logger });
    expect((await app.post(JSON.stringify({ text }), { "test-visitor": ip })).status).toBe(200);
    expect(logger).toHaveBeenCalledOnce();
    const line = logger.mock.calls[0]![0];
    expect(JSON.parse(line)).toEqual({
      requestId: expect.any(String), outcome: "ok", provider: "gemini", ms: expect.any(Number), attempts: 1,
      characters: text.length, pointsKept: 1, pointsDropped: { "invalid-type": 2 },
      model: "test-model", promptVersion: PROMPT_VERSION,
    });
    for (const value of [...text.split(" "), ip, secret, "UnlistedTitle", "UnlistedType", "UnlistedQuote"]) {
      expect(line).not.toContain(value);
    }
    await app.post("broken");
    expect(logger).toHaveBeenCalledTimes(2);
    expect(JSON.parse(logger.mock.calls[1]![0])).toMatchObject({ outcome: "invalid-json", attempts: 0, characters: 0 });
  });
});
