import { afterEach, expect, it, vi } from "vitest";
import { createCloudflareCounter, FixedWindowCounter } from "./counter";
import worker from "./worker";

function setup() {
  const stores = new Map<unknown, { values: Map<string, unknown>; alarm: number | null }>();
  const idFromName = vi.fn((key: string) => key);
  function getObject(id: unknown) {
    const store = stores.get(id) ?? { values: new Map<string, unknown>(), alarm: null };
    stores.set(id, store);
    return new FixedWindowCounter({
      storage: {
        transaction: async (run) => run({
          get: async <T>(key: string) => store.values.get(key) as T | undefined,
          put: async (key, value) => { store.values.set(key, value); },
          delete: async (key) => store.values.delete(key),
          setAlarm: async (time) => { store.alarm = time; },
        }),
      },
    });
  }
  const counter = createCloudflareCounter({
    idFromName,
    get(id) {
      const object = getObject(id);
      return { fetch: (url, init) => object.fetch(new Request(url, init)) };
    },
  });
  return { counter, getObject, stores };
}

afterEach(() => vi.restoreAllMocks());

it("uses a separate bound object per key and persists counts across object instances", async () => {
  const now = vi.spyOn(Date, "now").mockReturnValue(0);
  const { counter } = setup();
  await expect(counter.take("visitor:a", 0, 1, 60_000)).resolves.toBe(true);
  await expect(counter.take("visitor:a", 0, 1, 60_000)).resolves.toBe(false);
  await expect(counter.take("visitor:b", 0, 1, 60_000)).resolves.toBe(true);
  now.mockReturnValue(60_000);
  await expect(counter.take("visitor:a", 60_000, 1, 120_000)).resolves.toBe(true);
  await expect(counter.take("visitor:a", 0, 1, 60_000)).resolves.toBe(false);
  await expect(counter.take("visitor:a", 60_000, 1, 120_000)).resolves.toBe(false);
});

it("schedules cleanup, preserves newer windows if an old alarm runs, and deletes expired counts", async () => {
  const now = vi.spyOn(Date, "now").mockReturnValue(0);
  const { counter, getObject, stores } = setup();
  const key = "visitor:a";
  await counter.take(key, 0, 1, 60_000);
  const store = stores.get(key)!;
  expect(store.alarm).toBe(60_000);

  now.mockReturnValue(60_000);
  await counter.take(key, 60_000, 1, 120_000);
  await getObject(key).alarm();
  expect(store.alarm).toBe(120_000);
  expect(store.values.size).toBe(1);

  now.mockReturnValue(120_000);
  await getObject(key).alarm();
  expect(store.values.size).toBe(0);
  await expect(counter.take(key, 60_000, 1, 120_000)).resolves.toBe(false);
  expect(store.values.size).toBe(0);
});

it("keeps an existing shared count and schedules its expiry even when it is already capped", async () => {
  vi.spyOn(Date, "now").mockReturnValue(0);
  const { counter, stores } = setup();
  const values = new Map<string, unknown>([["window", { start: 0, count: 500 }]]);
  stores.set("daily", { values, alarm: null });
  await expect(counter.take("daily", 0, 500, 86_400_000)).resolves.toBe(false);
  expect(stores.get("daily")?.alarm).toBe(86_400_000);
});

it("treats unexpected binding responses as failures", async () => {
  const counter = createCloudflareCounter({
    idFromName: (key) => key,
    get: () => ({ fetch: async () => new Response("private details", { status: 500 }) }),
  });
  await expect(counter.take("daily", 0, 1, 86_400_000)).rejects.toThrow(/^Counter unavailable\.$/);
});

it("uses a SHA-256 visitor key that is stable within a UTC day and rotates at midnight", async () => {
  const now = vi.spyOn(Date, "now").mockReturnValue(0);
  const idFromName = vi.fn((key: string) => key);
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => new Response(null, { status: 429 }));
  const key = "private-configured-key";
  const request = (ip: string, forwarded: string) => worker.fetch(new Request("https://briefready.test/api/extract", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "https://briefready.test", "CF-Connecting-IP": ip, "X-Forwarded-For": forwarded },
    body: JSON.stringify({ text: "Contact [EMAIL_1]" }),
  }), {
    GEMINI_API_KEY: key,
    ASSETS: { fetch: async () => new Response(null, { status: 404 }) },
    COUNTERS: { idFromName, get: () => ({ fetch }) },
  });
  const ip = "192.0.2.1";
  expect((await request(ip, "192.0.2.2")).status).toBe(429);
  now.mockReturnValue(86_399_999);
  await request(ip, "192.0.2.3");
  await request("192.0.2.4", "192.0.2.3");
  now.mockReturnValue(86_400_000);
  await request(ip, "192.0.2.2");
  const [first, sameDay, otherIp, nextDay] = idFromName.mock.calls.map(([name]) => name);
  expect(first).toMatch(/^[a-z:-]+[a-f0-9]{64}$/);
  expect(sameDay).toBe(first);
  expect(new Set([first, otherIp, nextDay]).size).toBe(3);
  const persisted = JSON.stringify([idFromName.mock.calls, fetch.mock.calls]);
  expect(persisted).not.toContain("192.0.2.");
  expect(persisted).not.toContain(key);
});
