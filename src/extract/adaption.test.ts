import { describe, expect, it, vi } from "vitest";
import { createAdaptionExtractor, strictSchema } from "./adaption";
import { createGeminiExtractor, ExtractionError, type FetchLike } from "./model";

const point = { type: "video", title: "Short video", quote: "a short video", settles: [] };
const body = { points: [point], summary: "So you need a short video.", work: [], questions: [], reading: { kind: "request", reason: "work-request" }, also: null };
const chat = (content: unknown) => Response.json({ choices: [{ message: { content: JSON.stringify(content) } }] });
const gemini = (content: unknown) => Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(content) }] } }] });
const budget = () => ({ deadline: Date.now() + 5_000, now: Date.now, signal: new AbortController().signal });

describe("Adaption", () => {
  it("sends a strict schema at temperature 0 with a bearer key", async () => {
    const fetch = vi.fn<FetchLike>(async () => chat(body));
    await createAdaptionExtractor({ apiKey: "k-secret", fetch }).extractDetailed("We need a short video.", budget());
    const [url, init] = fetch.mock.calls[0]!;
    expect(String(url)).toBe("https://api.prod.adaptionlabs.ai/api/v1/chat/completions");
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer k-secret");
    const sent = JSON.parse(String(init?.body));
    expect(sent).toMatchObject({ model: "qwen4-35b-a3b", temperature: 0, response_format: { type: "json_schema", json_schema: { strict: true } } });
    expect(String(init?.body)).not.toContain("k-secret");
  });

  it("gives the same result as Gemini for the same answer", async () => {
    const a = await createAdaptionExtractor({ apiKey: "k", fetch: async () => chat(body) }).extractDetailed("m", budget());
    const b = await createGeminiExtractor({ apiKey: "k", fetch: async () => gemini(body) }).extractDetailed("m", budget());
    expect(a).toEqual(b);
  });

  it("turns the schema into the strict form", () => {
    expect(strictSchema({ type: "OBJECT", properties: { a: { type: "STRING", enum: ["x"] }, b: { type: "OBJECT", properties: {}, nullable: true } }, required: ["a"] })).toEqual({
      type: "object", additionalProperties: false, required: ["a", "b"],
      properties: { a: { type: "string", enum: ["x"] }, b: { type: ["object", "null"], properties: {}, required: [], additionalProperties: false } },
    });
  });

  it.each([[429, "rate-limited"], [401, "unavailable"], [400, "bad-response"], [200, "bad-response"]] as const)("maps status %i without the key", async (status, code) => {
    const extractor = createAdaptionExtractor({ apiKey: "k-secret", fetch: async () => new Response("k-secret", { status }) });
    const cause = await extractor.extractDetailed("m", budget()).catch((error: unknown) => error);
    expect(cause).toBeInstanceOf(ExtractionError);
    expect((cause as ExtractionError).code).toBe(code);
    expect((cause as Error).message).not.toContain("k-secret");
  });
});
