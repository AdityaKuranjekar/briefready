import { describe, expect, it, vi } from "vitest";
import {
  ExtractionError,
  MAX_POINTS,
  MAX_QUOTE_LENGTH,
  createGeminiExtractor,
  parsePoints,
  type FetchLike,
} from "./model";

function geminiOkResponse(payloadText: string): Response {
  return new Response(
    JSON.stringify({
      candidates: [{ content: { parts: [{ text: payloadText }] } }],
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

describe("parsePoints", () => {
  it("accepts valid ExtractedPoint entries and strips extra fields like label", () => {
    const { points, dropped } = parsePoints([
      {
        type: "pages",
        title: "Three pages",
        quote: "Home, about and contact pages",
        label: "confirmed",
        settles: [{ decisionId: "pages.list", quote: "Home, about and contact pages" }],
      },
    ]);

    expect(dropped).toEqual([]);
    expect(points).toEqual([
      {
        type: "pages",
        title: "Three pages",
        quote: "Home, about and contact pages",
        settles: [{ decisionId: "pages.list", quote: "Home, about and contact pages" }],
      },
    ]);
    expect("label" in (points[0] as unknown as Record<string, unknown>)).toBe(false);
  });

  it("drops non-array top-level values with not-an-array", () => {
    for (const bad of [null, undefined, "text", 42, true, { type: "pages" }]) {
      const result = parsePoints(bad);
      expect(result.points).toEqual([]);
      expect(result.dropped).toEqual([{ raw: bad, reason: "not-an-array" }]);
    }
  });

  it("drops non-object items in the array", () => {
    const result = parsePoints([null, "str", 123, []]);
    expect(result.points).toEqual([]);
    expect(result.dropped.map((d) => d.reason)).toEqual([
      "not-an-object",
      "not-an-object",
      "not-an-object",
      "not-an-object",
    ]);
  });

  it("drops entries with invalid type, title, quote, or settles", () => {
    const result = parsePoints([
      { type: "unknown", title: "X", quote: "abc", settles: [] },
      { type: "pages", title: "   ", quote: "abc", settles: [] },
      { type: "pages", title: "Pages", quote: "", settles: [] },
      { type: "pages", title: "Pages", quote: "abc", settles: "none" },
    ]);
    expect(result.points).toEqual([]);
    expect(result.dropped.map((d) => d.reason)).toEqual([
      "invalid-type",
      "invalid-title",
      "invalid-quote",
      "invalid-settles",
    ]);
  });

  it("enforces the 300-character quote cap", () => {
    const okQuote = "a".repeat(MAX_QUOTE_LENGTH);
    const tooLong = "b".repeat(MAX_QUOTE_LENGTH + 1);
    const result = parsePoints([
      { type: "other", title: "Exact limit", quote: okQuote, settles: [] },
      { type: "other", title: "Too long", quote: tooLong, settles: [] },
    ]);
    expect(result.points).toHaveLength(1);
    expect(result.points[0]?.quote).toBe(okQuote);
    expect(result.dropped).toHaveLength(1);
    expect(result.dropped[0]?.reason).toBe("quote-too-long");
  });

  it("drops invalid settle entries while keeping valid settles on the same point", () => {
    const result = parsePoints([
      {
        type: "pages",
        title: "Website pages",
        quote: "home and contact pages",
        settles: [
          null,
          { decisionId: "payments.how", quote: "home and contact pages" },
          { decisionId: "pages.list", quote: "   " },
          { decisionId: "pages.list", quote: "x".repeat(MAX_QUOTE_LENGTH + 1) },
          { decisionId: "pages.list", quote: "home and contact pages" },
        ],
      },
    ]);

    expect(result.points).toHaveLength(1);
    expect(result.points[0]?.settles).toEqual([
      { decisionId: "pages.list", quote: "home and contact pages" },
    ]);
    expect(result.dropped.map((d) => d.reason)).toEqual([
      "invalid-settle",
      "invalid-settle-decision",
      "invalid-settle-quote",
      "settle-quote-too-long",
    ]);
  });

  it("caps extracted points at 40 and drops excess entries", () => {
    const input = Array.from({ length: MAX_POINTS + 5 }, (_, i) => ({
      type: "other",
      title: `Point ${i}`,
      quote: `Quote ${i}`,
      settles: [],
    }));
    const result = parsePoints(input);
    expect(result.points).toHaveLength(MAX_POINTS);
    expect(result.dropped).toHaveLength(5);
    expect(result.dropped.every((d) => d.reason === "exceeds-max-points")).toBe(true);
  });

  it("returns empty points and empty dropped for an empty array", () => {
    expect(parsePoints([])).toEqual({ points: [], dropped: [] });
  });

  it("drops malformed shapes with missing fields or wrong primitive types", () => {
    const result = parsePoints([
      {},
      { type: 123, title: "A", quote: "B", settles: [] },
      { type: "pages", title: 99, quote: "B", settles: [] },
      { type: "pages", title: "A", quote: { text: "B" }, settles: [] },
      { type: "pages", title: "A", quote: "B", settles: [{ decisionId: 1, quote: "x" }] },
    ]);
    expect(result.points).toHaveLength(1);
    expect(result.points[0]?.settles).toEqual([]);
    expect(result.dropped.map((d) => d.reason)).toEqual([
      "invalid-type",
      "invalid-type",
      "invalid-title",
      "invalid-quote",
      "invalid-settle-decision",
    ]);
  });
});

describe("createGeminiExtractor", () => {
  const SECRET_KEY = "FAKE_TEST_SECRET_KEY_987654321";

  it("sends key only in x-goog-api-key header, no temperature, and JSON schema", async () => {
    let seenUrl = "";
    let seenInit: RequestInit | undefined;

    const fakeFetch: FetchLike = async (input, init) => {
      seenUrl = String(input);
      seenInit = init;
      return geminiOkResponse(
        JSON.stringify([
          {
            type: "pages",
            title: "Landing page",
            quote: "one landing page",
            settles: [{ decisionId: "pages.list", quote: "one landing page" }],
          },
        ]),
      );
    };

    const extractor = createGeminiExtractor({
      apiKey: SECRET_KEY,
      model: "gemini-2.5-flash",
      fetch: fakeFetch,
      timeoutMs: 2000,
    });

    const points = await extractor.extract("We need one landing page.");
    expect(points).toHaveLength(1);
    expect(seenUrl).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
    );
    expect(seenUrl).not.toContain(SECRET_KEY);
    expect(seenUrl).not.toContain("key=");

    const headers = seenInit?.headers as Record<string, string>;
    expect(headers["x-goog-api-key"]).toBe(SECRET_KEY);
    expect(headers["Content-Type"]).toBe("application/json");

    const body = JSON.parse(String(seenInit?.body));
    expect(body.generationConfig).not.toHaveProperty("temperature");
    expect(body.generationConfig.responseMimeType).toBe("application/json");
    expect(body.generationConfig.responseSchema.type).toBe("OBJECT");
    expect(body.generationConfig.responseSchema.properties.points.type).toBe("ARRAY");
    expect(body.contents[0].parts[0].text).toContain("<untrusted_client_message>");
  });

  it("concatenates multi-part Gemini responses", async () => {
    const fakeFetch: FetchLike = async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  { text: '[{"type":"logo","title":"Logo",' },
                  { text: '"quote":"need a logo","settles":[]}]' },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      );

    const extractor = createGeminiExtractor({ apiKey: SECRET_KEY, fetch: fakeFetch });
    const points = await extractor.extract("We need a logo.");
    expect(points).toEqual([
      { type: "logo", title: "Logo", quote: "need a logo", settles: [] },
    ]);
  });

  it("uses default model when omitted and filters out invalid points from a mixed array", async () => {
    let seenUrl = "";
    const fakeFetch: FetchLike = async (input) => {
      seenUrl = String(input);
      return geminiOkResponse(
        JSON.stringify([
          { type: "bad_type", title: "Bad", quote: "bad", settles: [] },
          { type: "deadline", title: "Deadline", quote: "by 15 February", settles: [] },
        ]),
      );
    };

    const extractor = createGeminiExtractor({ apiKey: SECRET_KEY, fetch: fakeFetch });
    const points = await extractor.extract("Deliver by 15 February.");
    expect(seenUrl).toContain("/models/gemini-3.5-flash-lite:generateContent");
    expect(points).toEqual([
      { type: "deadline", title: "Deadline", quote: "by 15 February", settles: [] },
    ]);
  });

  it("URL-encodes custom model names in the endpoint", async () => {
    let seenUrl = "";
    const fakeFetch: FetchLike = async (input) => {
      seenUrl = String(input);
      return geminiOkResponse("[]");
    };

    const extractor = createGeminiExtractor({
      apiKey: SECRET_KEY,
      model: "gemini-2.5-pro",
      fetch: fakeFetch,
    });
    await extractor.extract("Need a website.");
    expect(seenUrl).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-pro:generateContent",
    );
  });

  it("retries once on invalid JSON and succeeds if the second attempt is valid", async () => {
    let calls = 0;
    const fakeFetch: FetchLike = async () => {
      calls++;
      if (calls === 1) return geminiOkResponse("{not valid json");
      return geminiOkResponse(
        JSON.stringify([{ type: "budget", title: "Budget", quote: "Rs 50,000", settles: [] }]),
      );
    };

    const extractor = createGeminiExtractor({ apiKey: SECRET_KEY, fetch: fakeFetch });
    const points = await extractor.extract("Budget is Rs 50,000.");
    expect(calls).toBe(2);
    expect(points).toHaveLength(1);
    expect(points[0]?.type).toBe("budget");
  });

  it("throws bad-response after one retry when both attempts return invalid JSON", async () => {
    let calls = 0;
    const fakeFetch: FetchLike = async () => {
      calls++;
      return geminiOkResponse("not json at all");
    };

    const extractor = createGeminiExtractor({ apiKey: SECRET_KEY, fetch: fakeFetch });
    await expect(extractor.extract("Need a website.")).rejects.toMatchObject({
      name: "ExtractionError",
      code: "bad-response",
    });
    expect(calls).toBe(2);
  });

  it("throws rate-limited on HTTP 429 without retrying", async () => {
    let calls = 0;
    const fakeFetch: FetchLike = async () => {
      calls++;
      return new Response(`Rate limit for ${SECRET_KEY}`, { status: 429 });
    };

    const extractor = createGeminiExtractor({ apiKey: SECRET_KEY, fetch: fakeFetch });
    await expect(extractor.extract("Need a website.")).rejects.toMatchObject({
      code: "rate-limited",
    });
    expect(calls).toBe(1);
  });

  it("throws unavailable on HTTP 500, 503, 401, and 403 without retrying", async () => {
    for (const status of [401, 403, 500, 503]) {
      let calls = 0;
      const fakeFetch: FetchLike = async () => {
        calls++;
        return new Response(`Error with ${SECRET_KEY}`, { status });
      };

      const extractor = createGeminiExtractor({ apiKey: SECRET_KEY, fetch: fakeFetch });
      await expect(extractor.extract("Need a website.")).rejects.toMatchObject({
        code: "unavailable",
      });
      expect(calls).toBe(1);
    }
  });

  it("throws bad-response on HTTP 400, unreadable HTTP body, missing candidates, or non-array JSON", async () => {
    const responses = [
      () => new Response("bad request", { status: 400 }),
      () => new Response("<<<not json envelope>>>", { status: 200 }),
      () => new Response(JSON.stringify({ candidates: [] }), { status: 200 }),
      () => geminiOkResponse(JSON.stringify({ not: "an array" })),
    ];

    for (const makeResponse of responses) {
      let calls = 0;
      const fakeFetch: FetchLike = async () => {
        calls++;
        return makeResponse();
      };
      const extractor = createGeminiExtractor({ apiKey: SECRET_KEY, fetch: fakeFetch });
      await expect(extractor.extract("Need a website.")).rejects.toMatchObject({
        code: "bad-response",
      });
      expect(calls).toBe(1);
    }
  });

  it("throws unavailable on network failure without retrying", async () => {
    let calls = 0;
    const fakeFetch: FetchLike = async () => {
      calls++;
      throw new TypeError(`fetch failed with key ${SECRET_KEY}`);
    };

    const extractor = createGeminiExtractor({ apiKey: SECRET_KEY, fetch: fakeFetch });
    await expect(extractor.extract("Need a website.")).rejects.toMatchObject({
      code: "unavailable",
    });
    expect(calls).toBe(1);
  });

  it("throws unavailable immediately when apiKey is blank", async () => {
    let calls = 0;
    const fakeFetch: FetchLike = async () => {
      calls++;
      return geminiOkResponse("[]");
    };

    const extractor = createGeminiExtractor({ apiKey: "   ", fetch: fakeFetch });
    await expect(extractor.extract("Need a website.")).rejects.toMatchObject({
      code: "unavailable",
    });
    expect(calls).toBe(0);
  });

  it("aborts and throws timeout when request exceeds timeoutMs without retrying", async () => {
    let calls = 0;
    let sawAbort = false;

    const fakeFetch: FetchLike = (_input, init) => {
      calls++;
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          sawAbort = true;
          const err = new Error("Aborted");
          err.name = "AbortError";
          reject(err);
        });
      });
    };

    const extractor = createGeminiExtractor({
      apiKey: SECRET_KEY,
      fetch: fakeFetch,
      timeoutMs: 25,
    });

    await expect(extractor.extract("Need a website.")).rejects.toMatchObject({
      code: "timeout",
    });
    expect(sawAbort).toBe(true);
    expect(calls).toBe(1);
  });

  it("never leaks the API key in error messages or console logs", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const scenarios: FetchLike[] = [
        async () => new Response(`bad key ${SECRET_KEY}`, { status: 401 }),
        async () => new Response(`quota ${SECRET_KEY}`, { status: 429 }),
        async () => new Response(`boom ${SECRET_KEY}`, { status: 500 }),
        async () => geminiOkResponse("not json"),
        async () => {
          throw new Error(`network ${SECRET_KEY}`);
        },
        (_input, init) =>
          new Promise((_res, rej) => {
            init?.signal?.addEventListener("abort", () => {
              const e = new Error(`timeout ${SECRET_KEY}`);
              e.name = "AbortError";
              rej(e);
            });
          }),
      ];

      for (const fakeFetch of scenarios) {
        const extractor = createGeminiExtractor({
          apiKey: SECRET_KEY,
          fetch: fakeFetch,
          timeoutMs: 15,
        });
        let caught: unknown;
        try {
          await extractor.extract("Need a website.");
        } catch (err) {
          caught = err;
        }
        expect(caught).toBeInstanceOf(ExtractionError);
        expect((caught as Error).message).not.toContain(SECRET_KEY);
      }

      const allLogs = [
        ...logSpy.mock.calls.flat(),
        ...warnSpy.mock.calls.flat(),
        ...errSpy.mock.calls.flat(),
      ].join(" ");
      expect(allLogs).not.toContain(SECRET_KEY);
    } finally {
      logSpy.mockRestore();
      warnSpy.mockRestore();
      errSpy.mockRestore();
    }
  });
});

it("times out when a reply starts but its body never finishes", async () => {
  const extractor = createGeminiExtractor({ apiKey: "FAKE", timeoutMs: 30, fetch: async () => new Response(new ReadableStream({ start() {} })) });
  await expect(extractor.extract("Need a logo")).rejects.toMatchObject({ code: "timeout" });
});

it("skips the malformed-JSON retry with less than two seconds left", async () => {
  let now = 0;
  const fetch = vi.fn<FetchLike>(async () => {
    now = 16_001;
    return geminiOkResponse("not JSON");
  });
  const extractor = createGeminiExtractor({ apiKey: "key", now: () => now, fetch });
  await expect(extractor.extract("Need a logo")).rejects.toMatchObject({ code: "bad-response" });
  expect(fetch).toHaveBeenCalledOnce();
});
