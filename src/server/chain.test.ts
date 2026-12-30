import { afterEach, describe, expect, it, vi } from "vitest";
import { createMemoryCounter } from "./counter";
import { handle, type Dependencies, type Env } from "./handle";
import { SPEND_KEY } from "./spend";

const base = "https://briefready.test";
const env: Env = { GEMINI_API_KEY: "g-secret", ADAPTION_API_KEY: "a-secret" };
const message = "We need a short video. Make it pop.";
const point = { type: "video", title: "Short video", quote: "a short video", settles: [] };
const usage = { prompt_tokens: 1_000_000, completion_tokens: 0 };
const chat = (content: unknown = { points: [point] }) => Response.json({ choices: [{ message: { content: JSON.stringify(content) } }], usage });
const gemini = (content: unknown) => Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(content) }] } }] });
const isGemini = (url: string | URL) => String(url).includes("googleapis");
const readings = (designer: string, rest = designer) => ({ phrases: [{ index: 0, designer, developer: rest, client: rest, tester: rest }] });

function setup(fetch: NonNullable<Dependencies["fetch"]>, configuration: Env = env) {
  const logger = vi.fn<(line: string) => void>();
  const counter = createMemoryCounter();
  const upstream = vi.fn(fetch);
  const deps: Dependencies = { counter, fetch: upstream, logger, visitorKey: () => "visitor" };
  const post = (path: string, body: unknown, headers: Record<string, string> = {}) => handle(new Request(base + path, {
    method: "POST", headers: { Origin: base, "Content-Type": "application/json", ...headers }, body: JSON.stringify(body),
  }), configuration, deps);
  return { logger, counter, upstream, post, read: () => post("/api/extract", { text: message }),
    health: async () => (await handle(new Request(base + "/api/health"), configuration, deps)).json(),
    log: () => JSON.parse(logger.mock.calls.at(-1)![0]) as Record<string, unknown> };
}

afterEach(() => vi.useRealTimers());

describe("provider chain", () => {
  it("asks Adaption after Gemini says 429, logs it and counts its price", async () => {
    const app = setup(async (url) => isGemini(url) ? new Response("", { status: 429 }) : chat(), { ...env, AI_DAILY_BUDGET_USD: "3" });
    const response = await app.read();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ points: [point], model: "qwen4-35b-a3b" });
    expect(app.log()).toMatchObject({ outcome: "ok", provider: "adaption", model: "qwen4-35b-a3b", inputTokens: 1_000_000, costUsd: 0.06 });
    expect(await app.counter.read!(SPEND_KEY, Math.floor(Date.now() / 86_400_000) * 86_400_000)).toBeGreaterThanOrEqual(60_000);
  });

  it.each([401, 500, 400, 200])("moves on after Gemini status %i", async (status) => {
    const app = setup(async (url) => isGemini(url) ? new Response("", { status }) : chat());
    expect(await (await app.read()).json()).toMatchObject({ points: [point] });
  });

  it("uses Adaption when there is no Gemini key", async () => {
    const app = setup(async () => chat(), { ADAPTION_API_KEY: "a-secret", ADAPTION_MODEL: "other" });
    expect(await (await app.read()).json()).toMatchObject({ points: [point], model: "other" });
    expect(app.upstream).toHaveBeenCalledTimes(1);
    expect(await app.health()).toMatchObject({ ai: true });
  });

  it("falls back to rules when both fail, and never leaks a key", async () => {
    const app = setup(async () => { throw new Error("g-secret a-secret"); });
    const response = await app.read();
    expect(response.status).toBe(200);
    const raw = await response.text();
    expect(JSON.parse(raw)).toMatchObject({ mode: "rules", problem: "ai-failed" });
    expect(raw + app.logger.mock.calls.join()).not.toMatch(/secret/u);
  });

  it("keeps time for the second try and keeps one deadline", async () => {
    vi.useFakeTimers();
    const app = setup(() => new Promise<Response>(() => {}));
    let done: Response | undefined;
    void app.read().then((response) => { done = response; });
    // Hashing the visitor runs outside the fake clock.
    await vi.waitFor(() => expect(app.upstream).toHaveBeenCalledTimes(1));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(app.upstream).toHaveBeenCalledTimes(2);
    expect(done).toBeUndefined();
    await vi.advanceTimersByTimeAsync(8_000);
    expect(await done!.json()).toMatchObject({ mode: "rules", problem: "timeout" });
  });
});

describe("POST /api/readers", () => {
  const ask = { text: message, phrases: ["Make it pop"] };

  it("asks Gemini once at 0.7 and returns a phrase the readers split on", async () => {
    const app = setup(async () => gemini(readings("brighter colours", "add movement")));
    const response = await app.post("/api/readers", ask);
    expect(await response.json()).toMatchObject({ unclear: [{ quote: "Make it pop", readings: { designer: "brighter colours", tester: "add movement" } }] });
    expect(app.upstream).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(app.upstream.mock.calls[0]![1]?.body))).toMatchObject({ generationConfig: { temperature: 0.7 } });
  });

  it("returns nothing when the readers agree", async () => {
    const app = setup(async () => gemini(readings("brighter colours")));
    expect(await (await app.post("/api/readers", ask)).json()).toMatchObject({ unclear: [], mode: "ai" });
  });

  it("asks Adaption when Gemini fails, and gives rules when both do", async () => {
    const app = setup(async (url) => isGemini(url) ? new Response("", { status: 429 }) : chat(readings("a", "b")));
    expect((await (await app.post("/api/readers", ask)).json() as { unclear: unknown[] }).unclear).toHaveLength(1);
    const down = setup(async () => new Response("", { status: 500 }));
    expect(await (await down.post("/api/readers", ask)).json()).toMatchObject({ unclear: [], mode: "rules" });
  });

  it("sends at most 4 phrases, all from the message", async () => {
    const app = setup(async () => chat({ phrases: [] }));
    await app.post("/api/readers", { text: "one two three four five", phrases: ["not there", "one", "two", "three", "four", "five"] });
    const sent = String(app.upstream.mock.calls[0]![1]?.body);
    expect(sent).toContain("3. four");
    expect(sent).not.toContain("4. five");
    expect(sent).not.toContain("not there");
  });

  it("has the checks of /api/extract", async () => {
    const app = setup(async () => chat(), { ...env, VISITOR_MINUTE_CAP: "0" });
    expect((await app.post("/api/readers", ask, { Origin: "https://other.test" })).status).toBe(403);
    expect((await app.post("/api/readers", ask, { "Content-Type": "text/plain" })).status).toBe(415);
    expect((await app.post("/api/readers", { text: "x".repeat(9_001), phrases: ["x"] })).status).toBe(400);
    expect((await app.post("/api/readers", { text: message })).status).toBe(400);
    expect(await (await app.post("/api/readers", { text: "Make it pop, mail a@b.com", phrases: ["pop"] })).json()).toMatchObject({ unclear: [], problem: "privacy-blocked" });
    expect((await app.post("/api/readers", ask)).status).toBe(429);
    expect(app.upstream).not.toHaveBeenCalled();
  });
});
