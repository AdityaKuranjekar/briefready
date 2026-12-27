import { expect, it, vi } from "vitest";
import { createCloudflareCounter, FixedWindowCounter } from "./counter";
import worker from "./worker";

it("uses a separate bound object per key and persists counts across object instances", async () => {
  const stores = new Map<unknown, Map<string, unknown>>();
  const counter = createCloudflareCounter({
    idFromName: (key) => key,
    get(id) {
      const values = stores.get(id) ?? new Map<string, unknown>();
      stores.set(id, values);
      const object = new FixedWindowCounter({
        storage: {
          transaction: async (run) => run({
            get: async <T>(key: string) => values.get(key) as T | undefined,
            put: async (key, value) => { values.set(key, value); },
          }),
        },
      });
      return { fetch: (url, init) => object.fetch(new Request(url, init)) };
    },
  });

  await expect(counter.take("visitor:a", 0, 1)).resolves.toBe(true);
  await expect(counter.take("visitor:a", 0, 1)).resolves.toBe(false);
  await expect(counter.take("visitor:b", 0, 1)).resolves.toBe(true);
  await expect(counter.take("visitor:a", 60_000, 1)).resolves.toBe(true);
  await expect(counter.take("visitor:a", 0, 1)).resolves.toBe(false);
  await expect(counter.take("visitor:a", 60_000, 1)).resolves.toBe(false);
});

it("treats unexpected binding responses as failures", async () => {
  const counter = createCloudflareCounter({
    idFromName: (key) => key,
    get: () => ({ fetch: async () => new Response("private details", { status: 500 }) }),
  });
  await expect(counter.take("daily", 0, 1)).rejects.toThrow(/^Counter unavailable\.$/);
});

it("uses Cloudflare's connecting IP and fails before upstream fetch when limited", async () => {
  const idFromName = vi.fn((key) => key);
  const response = await worker.fetch(new Request("https://briefready.test/api/extract", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "CF-Connecting-IP": "192.0.2.1",
      "X-Forwarded-For": "192.0.2.2",
    },
    body: JSON.stringify({ text: "Contact [EMAIL_1]" }),
  }), {
    GEMINI_API_KEY: "key",
    ASSETS: { fetch: async () => new Response(null, { status: 404 }) },
    COUNTERS: {
      idFromName,
      get: () => ({ fetch: async () => new Response(null, { status: 429 }) }),
    },
  });
  expect(idFromName).toHaveBeenCalledExactlyOnceWith("visitor:192.0.2.1");
  expect(response.status).toBe(429);
});
