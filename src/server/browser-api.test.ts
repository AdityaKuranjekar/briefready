import { describe, expect, it, vi } from "vitest";
import type { FetchLike } from "../extract/model";
import { extractWithRules } from "../extract/rules";
import { extractSafely } from "../extract/run";
import { createServerExtractor } from "../web/api";

const source = "Contact form goes to private@example.in.";
const key = "private-api-key";
const leak = source + key;

async function run(fetch: FetchLike, timeoutMs = 100) {
  return extractSafely({
    source,
    rules: extractWithRules,
    extractor: createServerExtractor({ fetch, timeoutMs }),
  });
}

describe("browser server extraction", () => {
  it("sends masked text to the relative endpoint and restores the result locally", async () => {
    const maskedQuote = "Contact form goes to [EMAIL_1]";
    const fetch = vi.fn<FetchLike>(async () => Response.json({
      points: [{ type: "form", title: "Contact form", quote: maskedQuote, settles: [] }],
    }));
    const result = await run(fetch);
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe("/api/extract");
    expect(init?.method).toBe("POST");
    expect(init?.mode).toBe("same-origin");
    expect(init?.body).toBe(JSON.stringify({ text: maskedQuote + "." }));
    expect(result.mode).toBe("ai");
    expect(result.points[0]?.quote).toBe("Contact form goes to private@example.in");
  });

  it.each<[string, FetchLike, string]>([
    ["offline", async () => { throw new Error(leak); }, "unavailable"],
    ["down", async () => new Response(leak, { status: 503 }), "unavailable"],
    ["limited", async () => new Response(leak, { status: 429 }), "limit reached"],
    ["timed out upstream", async () => new Response(leak, { status: 504 }), "timed out"],
    ["non-JSON", async () => new Response(leak), "invalid extraction data"],
    ["wrong envelope", async () => Response.json({ points: leak }), "invalid extraction data"],
    ["invalid point", async () => Response.json({ points: [{ title: leak }] }), "invalid extraction data"],
    ["no usable points", async () => Response.json({ points: [] }), "found nothing"],
  ])("falls back with a safe explanation when the server is %s", async (_, fetch, problem) => {
    const result = await run(fetch);
    expect(result.mode).toBe("rules");
    expect(result.points).toEqual(extractWithRules(source));
    expect(result.points.length).toBeGreaterThan(0);
    expect(result.problem).toContain(problem);
    expect(result.problem).not.toContain(source);
    expect(result.problem).not.toContain(key);
  });

  it.each(["headers", "body"])("falls back and aborts if response %s stalls", async (stall) => {
    let signal: AbortSignal | null | undefined;
    const result = await run(async (_, init) => {
      signal = init?.signal;
      return stall === "headers"
        ? new Promise<Response>(() => {})
        : new Response(new ReadableStream({}));
    }, 5);
    expect(result.mode).toBe("rules");
    expect(result.points).toEqual(extractWithRules(source));
    expect(result.problem).toBe("Server extraction timed out.");
    expect(signal?.aborted).toBe(true);
  });
});
