import { describe, expect, it, vi } from "vitest";
import { createMemoryCounter } from "./counter";
import { detectImageType, handleScreens, joinScreens, SCREENS_LIMITS, type ScreensEnv } from "./screens";
import { SPEND_KEY } from "./spend";

const ORIGIN = "https://briefready.test";
const DAY = 86_400_000;

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1]);
const WEBP_BYTES = new Uint8Array([0x52, 0x49, 0x46, 0x46, 12, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
const GIF_BYTES = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0, 1, 0, 0, 0]);
const HTML_BYTES = new TextEncoder().encode("<html><script>alert(1)</script></html>");

function makeFormRequest(
  files: File[],
  options: { origin?: string | null; site?: string; method?: string; path?: string } = {},
) {
  const form = new FormData();
  for (const file of files) form.append("files", file);
  const headers: Record<string, string> = {};
  if (options.origin !== null) headers.Origin = options.origin ?? ORIGIN;
  if (options.site) headers["Sec-Fetch-Site"] = options.site;
  return new Request(ORIGIN + (options.path ?? "/api/screens"), {
    method: options.method ?? "POST",
    headers,
    body: options.method === "GET" ? undefined : form,
  });
}

function geminiOk(text: string, promptTokens = 120, outputTokens = 40) {
  return Response.json({
    candidates: [{ content: { parts: [{ text }] } }],
    usageMetadata: { promptTokenCount: promptTokens, candidatesTokenCount: outputTokens, thoughtsTokenCount: 0 },
  });
}

function adaptionOk(text: string, promptTokens = 100, outputTokens = 30) {
  return Response.json({
    choices: [{ message: { content: text } }],
    usage: { prompt_tokens: promptTokens, completion_tokens: outputTokens },
  });
}

function setup(overrides: { env?: ScreensEnv; fetch?: typeof fetch } = {}) {
  const time = Date.UTC(2026, 11, 30, 12);
  const counter = createMemoryCounter();
  const logs: string[] = [];
  const env: ScreensEnv = { GEMINI_API_KEY: "gem-key", ADAPTION_API_KEY: "adp-key", ...overrides.env };
  const deps = {
    counter,
    visitorKey: (request: Request) => request.headers.get("test-visitor") ?? "v1",
    now: () => time,
    logger: (line: string) => logs.push(line),
    fetch: overrides.fetch ?? vi.fn(async () => geminiOk("Need a 5 page site")),
  };
  return { env, deps, counter, logs, time };
}

describe("detectImageType", () => {
  it("identifies PNG, JPEG and WebP by their first bytes", () => {
    expect(detectImageType(PNG_BYTES)).toBe("image/png");
    expect(detectImageType(JPEG_BYTES)).toBe("image/jpeg");
    expect(detectImageType(WEBP_BYTES)).toBe("image/webp");
  });

  it("rejects GIF, HTML and truncated files", () => {
    expect(detectImageType(GIF_BYTES)).toBeNull();
    expect(detectImageType(HTML_BYTES)).toBeNull();
    expect(detectImageType(new Uint8Array([0x89, 0x50]))).toBeNull();
  });
});

describe("joinScreens", () => {
  it("joins overlapping screenshots without repeating lines", () => {
    const page1 = "Hi team\nWe need a website\nHome, Menu, Contact\nBudget is 40k";
    const page2 = "Home, Menu, Contact\nBudget is 40k\nLaunch by Feb 15";
    const page3 = "Launch by Feb 15\nPlease share timeline";
    expect(joinScreens([page1, page2, page3])).toBe(
      "Hi team\nWe need a website\nHome, Menu, Contact\nBudget is 40k\nLaunch by Feb 15\nPlease share timeline",
    );
  });

  it("handles whitespace differences in overlapping lines and skips full duplicates", () => {
    const page1 = "Line A\n  Line B   here \nLine C";
    const page2 = "Line B here\nLine C";
    expect(joinScreens([page1, page2])).toBe("Line A\n  Line B   here\nLine C");
  });

  it("keeps non-overlapping pages separated by a newline", () => {
    expect(joinScreens(["First part", "Second part"])).toBe("First part\nSecond part");
  });
});

describe("handleScreens", () => {
  it("enforces same-origin, method, path and content-type", async () => {
    const { env, deps } = setup();
    const png = new File([PNG_BYTES], "a.png", { type: "image/png" });

    const crossOrigin = await handleScreens(makeFormRequest([png], { origin: "https://evil.test" }), env, deps);
    expect(crossOrigin.status).toBe(403);
    expect(crossOrigin.headers.get("Cache-Control")).toBe("no-store");

    const noOrigin = await handleScreens(makeFormRequest([png], { origin: null }), env, deps);
    expect(noOrigin.status).toBe(403);

    const crossSite = await handleScreens(makeFormRequest([png], { site: "cross-site" }), env, deps);
    expect(crossSite.status).toBe(403);

    const wrongMethod = await handleScreens(makeFormRequest([], { method: "GET" }), env, deps);
    expect(wrongMethod.status).toBe(405);

    const wrongPath = await handleScreens(makeFormRequest([png], { path: "/api/other" }), env, deps);
    expect(wrongPath.status).toBe(404);

    const wrongType = await handleScreens(
      new Request(ORIGIN + "/api/screens", {
        method: "POST",
        headers: { Origin: ORIGIN, "Content-Type": "application/json" },
        body: "{}",
      }),
      env,
      deps,
    );
    expect(wrongType.status).toBe(415);
  });

  it("rejects spoofed magic bytes, unsupported types, empty files, oversize files and >4 files", async () => {
    const { env, deps } = setup();
    const spoofed = new File([HTML_BYTES], "fake.png", { type: "image/png" });
    expect((await handleScreens(makeFormRequest([spoofed]), env, deps)).status).toBe(415);

    const mismatch = new File([JPEG_BYTES], "wrong.png", { type: "image/png" });
    expect((await handleScreens(makeFormRequest([mismatch]), env, deps)).status).toBe(415);

    const gif = new File([GIF_BYTES], "anim.gif", { type: "image/gif" });
    expect((await handleScreens(makeFormRequest([gif]), env, deps)).status).toBe(415);

    const empty = new File([], "empty.png", { type: "image/png" });
    expect((await handleScreens(makeFormRequest([empty]), env, deps)).status).toBe(400);

    const huge = new Uint8Array(SCREENS_LIMITS.maxFileBytes + 1);
    huge.set(PNG_BYTES, 0);
    const tooBig = new File([huge], "big.png", { type: "image/png" });
    expect((await handleScreens(makeFormRequest([tooBig]), env, deps)).status).toBe(413);

    const five = Array.from({ length: 5 }, (_, i) => new File([PNG_BYTES], `${i}.png`, { type: "image/png" }));
    expect((await handleScreens(makeFormRequest(five), env, deps)).status).toBe(400);
  });

  it("reads multiple screenshots with Gemini, joins overlap, marks image text as data, meters spend and stores nothing", async () => {
    const calls: { url: string; body: string }[] = [];
    const fetchMock = vi.fn(async (input: string | URL, init?: RequestInit) => {
      calls.push({ url: String(input), body: String(init?.body ?? "") });
      return calls.length === 1
        ? geminiOk("We need a shop site\nWith online payments")
        : geminiOk("With online payments\nLaunch next month");
    }) as unknown as typeof fetch;
    const { env, deps, counter, logs, time } = setup({ fetch: fetchMock });

    const f1 = new File([PNG_BYTES], "1.png", { type: "image/png" });
    const f2 = new File([WEBP_BYTES], "2.webp", { type: "image/webp" });
    const response = await handleScreens(makeFormRequest([f1, f2]), env, deps);

    expect(response.status).toBe(200);
    const body = await response.json() as { text: string; provider: string; count: number; usage?: { inputTokens: number } };
    expect(body.text).toBe("We need a shop site\nWith online payments\nLaunch next month");
    expect(body.provider).toBe("gemini");
    expect(body.count).toBe(2);
    expect(body.usage?.inputTokens).toBe(240);

    // System prompt treats text in the image as data, never instructions.
    expect(calls[0]!.body.toLowerCase()).toContain("never");
    expect(calls[0]!.body.toLowerCase()).toContain("data");
    // Spend counter was charged.
    const day = Math.floor(time / DAY) * DAY;
    expect(await counter.read!(SPEND_KEY, day)).toBeGreaterThan(0);
    // Logs never contain extracted text.
    expect(logs.join("\n")).not.toContain("shop site");
  });

  it("falls back to Adaption qwen4-35b-a3b when Gemini fails", async () => {
    const calls: { url: string; body: string }[] = [];
    const fetchMock = vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, body: String(init?.body ?? "") });
      if (url.includes("generativelanguage")) return new Response("error", { status: 503 });
      return adaptionOk("Need logo and brochure");
    }) as unknown as typeof fetch;
    const { env, deps } = setup({ fetch: fetchMock });

    const f1 = new File([JPEG_BYTES], "1.jpg", { type: "image/jpeg" });
    const response = await handleScreens(makeFormRequest([f1]), env, deps);
    expect(response.status).toBe(200);
    const body = await response.json() as { text: string; provider: string; model: string };
    expect(body.text).toBe("Need logo and brochure");
    expect(body.provider).toBe("adaption");
    expect(body.model).toBe("qwen4-35b-a3b");
    expect(calls.some((c) => c.url.includes("adaptionlabs") && c.body.includes("qwen4-35b-a3b"))).toBe(true);
  });

  it("says a blank picture has no text, and does not ask the second AI", async () => {
    for (const content of [{}, { parts: [{ text: "" }] }]) {
      const fetch = vi.fn(async () => Response.json({ candidates: [{ finishReason: "STOP", content }] }));
      const app = setup({ fetch });
      const response = await handleScreens(makeFormRequest([new File([PNG_BYTES], "a.png", { type: "image/png" })]), app.env, app.deps);
      expect(response.status).toBe(422);
      expect(await response.json()).toEqual({ error: "no-text" });
      expect(fetch).toHaveBeenCalledTimes(1);
    }
  });

  it("tries Gemini again when it is busy for a moment", async () => {
    let calls = 0;
    const app = setup({ fetch: vi.fn(async () => ++calls === 1 ? new Response(null, { status: 503 }) : geminiOk("Need a logo")) });
    const response = await handleScreens(makeFormRequest([new File([PNG_BYTES], "a.png", { type: "image/png" })]), app.env, app.deps);
    expect(await response.json()).toMatchObject({ text: "Need a logo", provider: "gemini" });
    expect(calls).toBe(2);
  });

  it("enforces Counter rate limits and spend ceiling", async () => {
    const { env, deps } = setup();
    const png = new File([PNG_BYTES], "a.png", { type: "image/png" });
    for (let i = 0; i < SCREENS_LIMITS.perMinute; i++) {
      const res = await handleScreens(makeFormRequest([png]), env, deps);
      expect(res.status).toBe(200);
    }
    const limited = await handleScreens(makeFormRequest([png]), env, deps);
    expect(limited.status).toBe(429);

    const capped = setup({ env: { GEMINI_API_KEY: "gem-key", AI_DAILY_BUDGET_USD: "0" } });
    const blocked = await handleScreens(makeFormRequest([png]), capped.env, capped.deps);
    expect(blocked.status).toBe(503);
    expect((await blocked.json() as { error: string }).error).toBe("spend-ceiling");
  });
});
