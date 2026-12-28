import { describe, expect, it, vi } from "vitest";
import { createMemoryCounter } from "./counter";
import { handle, type Dependencies, type Env } from "./handle";
import worker from "./worker";

const base = "https://briefready.test";
const env = { GEMINI_API_KEY: "key" };
const point = { type: "pages", title: "Contact form", quote: "contact form", settles: [] };
const upstream = () => Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify([point]) }] } }] });

function setup(overrides: Partial<Dependencies> = {}, configuration: Env = env) {
  const counter = createMemoryCounter();
  const fetch = vi.fn<NonNullable<Dependencies["fetch"]>>(async () => upstream());
  const deps: Dependencies = {
    counter, fetch, logger: vi.fn(), now: () => 0,
    visitorKey: (request) => request.headers.get("test-visitor") ?? "192.0.2.1",
    ...overrides,
  };
  const send = (path: string, init?: RequestInit) => handle(new Request(base + path, init), configuration, deps);
  const post = (visitor = "192.0.2.1") => send("/api/extract", {
    method: "POST",
    headers: { Origin: base, "Content-Type": "application/json", "test-visitor": visitor },
    body: JSON.stringify({ text: "We need a contact form." }),
  });
  const health = async () => (await send("/api/health")).json() as Promise<{ ai: boolean }>;
  return { counter: deps.counter, fetch, send, post, health };
}

async function code(response: Response) {
  return (await response.json() as { error?: string }).error;
}

describe("the limit on every API request", () => {
  it.each(["/api", "/api/health", "/api/junk", "/api/extract"])("refuses %s before reading the body or the counters", async (path) => {
    const take = vi.fn(async () => true);
    const read = vi.fn(async () => 0);
    const app = setup({ counter: { take, read }, limit: async () => false });
    const body = new ReadableStream({ pull() { throw new Error("body was read"); } }, { highWaterMark: 0 });
    const response = await app.send(path, { method: "POST", body, duplex: "half" } as RequestInit);
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("60");
    expect(await code(response)).toBe("too-many-requests");
    expect(take).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
  });

  it("counts an IPv6 /64 as one network", async () => {
    const limit = vi.fn(async () => true);
    const app = setup({ limit });
    await app.send("/api/health", { headers: { "test-visitor": "2001:db8:1:1:aaaa::1" } });
    expect(limit).toHaveBeenCalledWith("2001:db8:1:1::/64");
  });

  it("carries on when the limiter is broken", async () => {
    const app = setup({ limit: async () => { throw new Error("down"); } });
    expect((await app.post()).status).toBe(200);
  });

  it("is wired to the Workers binding, and works without it", async () => {
    const limit = vi.fn(async () => ({ success: false }));
    const request = () => new Request(`${base}/api/health`, { headers: { "CF-Connecting-IP": "192.0.2.9" } });
    const bindings = { ASSETS: { fetch: async () => new Response() }, COUNTERS: { idFromName: () => 0, get: () => ({ fetch: async () => Response.json({ count: 0 }) }) } };
    vi.spyOn(console, "log").mockImplementation(() => {});
    expect((await worker.fetch(request(), { ...bindings, API_LIMIT: { limit } })).status).toBe(429);
    expect(limit).toHaveBeenCalledWith({ key: "192.0.2.9" });
    expect((await worker.fetch(request(), bindings)).status).toBe(200);
    vi.restoreAllMocks();
  });
});

describe("slots given back", () => {
  it("returns the visitor's day slot when the budget refuses, and keeps the minute as the brake", async () => {
    const app = setup({}, { ...env, AI_DAILY_BUDGET_USD: "0" });
    for (let i = 0; i < 10; i++) expect((await app.post()).status).toBe(200);
    expect((await app.post()).status).toBe(429);
    for (const key of ["daily", "hourly"]) expect(await app.counter.read!(key, 0)).toBe(0);
    expect(app.fetch).not.toHaveBeenCalled();
  });

  it("lets the visitor use the whole day after budget refusals", async () => {
    let now = 0;
    const configuration: Env = { ...env, AI_DAILY_BUDGET_USD: "0", VISITOR_DAILY_CAP: "1" };
    const app = setup({ now: () => now }, configuration);
    expect((await app.post()).status).toBe(200);
    configuration.AI_DAILY_BUDGET_USD = "3";
    now = 60_000;
    expect((await app.post()).status).toBe(200);
    expect(app.fetch).toHaveBeenCalledOnce();
  });

  it("keeps the slots once the model has been called", async () => {
    const app = setup();
    app.fetch.mockImplementation(async () => new Response(null, { status: 500 }));
    await app.post();
    expect(await app.counter.read!("daily", 0)).toBe(1);
    expect(await app.counter.read!("hourly", 0)).toBe(1);
  });
});

describe("caps", () => {
  it("allows one network 100 reads a day", async () => {
    let now = 0;
    const app = setup({ now: () => now }, { ...env, SHARED_HOURLY_CAP: "500", VISITOR_HOURLY_CAP: "500" });
    for (let i = 0; i < 100; i++) {
      now = Math.floor(i / 10) * 60_000;
      expect((await app.post()).status).toBe(200);
    }
    now = 600_000;
    const refused = await app.post();
    expect(await code(refused)).toBe("visitor-daily-limit");
    expect(refused.headers.get("retry-after")).toBe("85800");
  });

  it("never lets one network take the whole hour everyone shares", async () => {
    let now = 0;
    const app = setup({ now: () => now });
    for (let i = 0; i < 50; i++) {
      now = Math.floor(i / 10) * 60_000;
      expect((await app.post()).status).toBe(200);
    }
    now = 300_000;
    const refused = await app.post();
    expect(await code(refused)).toBe("visitor-hourly-limit");
    expect(refused.headers.get("retry-after")).toBe("3300");
    expect((await app.post("198.51.100.7")).status).toBe(200);
    // The refused read took no slot from the day.
    expect(await app.counter.read!("daily", 0)).toBe(51);
  });

  it("stops many networks at 100 an hour and comes back the next hour", async () => {
    let now = 1_800_000;
    const app = setup({ now: () => now });
    for (let i = 0; i < 100; i++) expect((await app.post(`10.0.0.${i}`)).status).toBe(200);
    const refused = await app.post("10.0.1.1");
    expect(refused.status).toBe(429);
    expect(refused.headers.get("retry-after")).toBe("1800");
    expect(await code(refused)).toBe("shared-hourly-limit");
    expect(await app.counter.read!("daily", 0)).toBe(100);
    now = 3_600_000;
    expect((await app.post("10.0.1.1")).status).toBe(200);
  });

  it("stops asking storage for ten seconds once everyone's share is full", async () => {
    let now = 0;
    const app = setup({ now: () => now, cache: {} }, { ...env, SHARED_HOURLY_CAP: "1" });
    await app.post("10.0.0.1");
    expect(await code(await app.post("10.0.0.2"))).toBe("shared-hourly-limit");
    const take = vi.spyOn(app.counter, "take");
    now = 9_000;
    const refused = await app.post("10.0.0.3");
    expect(await code(refused)).toBe("shared-hourly-limit");
    expect(refused.headers.get("retry-after")).toBe("3591");
    expect(take).not.toHaveBeenCalled();
    now = 10_000;
    await app.post("10.0.0.3");
    expect(take).toHaveBeenCalled();
  });

  it("does not spend an hourly slot when the day is full", async () => {
    const app = setup({}, { ...env, SHARED_HOURLY_CAP: "600" });
    for (let i = 0; i < 500; i++) await app.post(`10.0.${i >> 8}.${i & 255}`);
    const refused = await app.post("10.9.9.9");
    expect(await code(refused)).toBe("shared-daily-limit");
    expect(refused.headers.get("retry-after")).toBe("86400");
    expect(await app.counter.read!("hourly", 0)).toBe(500);
  });

  it("puts Retry-After on the minute limit and on a busy model", async () => {
    const app = setup({ now: () => 45_000 });
    for (let i = 0; i < 10; i++) await app.post();
    expect((await app.post()).headers.get("retry-after")).toBe("15");
    app.fetch.mockImplementation(async () => new Response(null, { status: 429 }));
    const busy = await app.post("192.0.2.2");
    expect(busy.status).toBe(429);
    expect(busy.headers.get("retry-after")).toBe("30");
  });
});

describe("health", () => {
  it.each([["spend", 3_000_000], ["daily", 500], ["hourly", 100]] as const)("says ai:false when the %s count is used up", async (key, amount) => {
    const app = setup();
    await app.counter.take(key, 0, amount, 86_400_000, amount);
    expect(await app.health()).toMatchObject({ ai: false });
  });

  it("says ai:false when the budget allows nothing", async () => {
    expect(await setup({}, { ...env, AI_DAILY_BUDGET_USD: "0" }).health()).toMatchObject({ ai: false });
  });

  it("says ai:false when the counter is unreachable", async () => {
    const down = async () => { throw new Error("down"); };
    expect(await setup({ counter: { take: down, read: down } }).health()).toEqual({ ok: true, ai: false });
  });

  it("reads storage once in ten seconds however often it is asked", async () => {
    let now = 0;
    const read = vi.fn(async () => 0);
    const app = setup({ now: () => now, counter: { take: async () => true, read }, cache: {} });
    await Promise.all(Array.from({ length: 20 }, () => app.health()));
    expect(read).toHaveBeenCalledTimes(3);
    now = 10_000;
    await app.health();
    expect(read).toHaveBeenCalledTimes(6);
  });
});
