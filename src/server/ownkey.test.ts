import { describe, expect, it } from "vitest";
import { createMemoryCounter } from "./counter";
import { handleTestKey, readOwnKey } from "./ownkey";

const ORIGIN = "https://briefready.app";

function req(headers: Record<string, string> = {}, method = "POST") {
  return new Request(`${ORIGIN}/api/test-key`, {
    method,
    headers: { Origin: ORIGIN, ...headers },
  });
}

describe("readOwnKey", () => {
  it("returns none when neither header is set", () => {
    expect(readOwnKey(req())).toEqual({ kind: "none" });
  });

  it("accepts a valid gemini or adaption key", () => {
    const gemini = readOwnKey(req({ "X-Own-Key": "AIzaSyTestKey12345", "X-Own-Provider": "Gemini" }));
    expect(gemini).toEqual({ kind: "ok", key: { provider: "gemini", apiKey: "AIzaSyTestKey12345" } });

    const adaption = readOwnKey(req({ "X-Own-Key": "adp_live_12345678", "X-Own-Provider": "adaption" }));
    expect(adaption).toEqual({ kind: "ok", key: { provider: "adaption", apiKey: "adp_live_12345678" } });
  });

  it("rejects unknown providers, missing keys, and bad characters", () => {
    expect(readOwnKey(req({ "X-Own-Key": "AIzaSyTestKey12345", "X-Own-Provider": "openai" }))).toEqual({
      kind: "invalid",
      reason: "bad-provider",
    });
    expect(readOwnKey(req({ "X-Own-Provider": "gemini" }))).toEqual({
      kind: "invalid",
      reason: "missing-key",
    });
    expect(readOwnKey(req({ "X-Own-Key": "short", "X-Own-Provider": "gemini" }))).toEqual({
      kind: "invalid",
      reason: "bad-key",
    });
    expect(readOwnKey(req({ "X-Own-Key": "key with spaces 1234", "X-Own-Provider": "gemini" }))).toEqual({
      kind: "invalid",
      reason: "bad-key",
    });
  });
});

describe("handleTestKey", () => {
  it("enforces POST and same origin", async () => {
    const logs: string[] = [];
    const deps = { counter: createMemoryCounter(), visitorKey: () => "1.2.3.4", logger: (l: string) => logs.push(l) };

    const getRes = await handleTestKey(req({}, "GET"), {}, deps);
    expect(getRes.status).toBe(405);

    const crossRes = await handleTestKey(
      new Request(`${ORIGIN}/api/test-key`, { method: "POST", headers: { Origin: "https://evil.example" } }),
      {},
      deps,
    );
    expect(crossRes.status).toBe(403);
  });

  it("never repeats or logs the secret key on success or failure", async () => {
    const secret = "AIzaSySuperSecretKey987654321";
    const logs: string[] = [];
    const deps = {
      counter: createMemoryCounter(),
      visitorKey: () => "1.2.3.4",
      logger: (l: string) => logs.push(l),
      fetch: async () => new Response(JSON.stringify({ error: `bad ${secret}` }), { status: 401 }),
    };

    const res = await handleTestKey(req({ "X-Own-Key": secret, "X-Own-Provider": "gemini" }), {}, deps);
    expect(res.status).toBe(400);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const body = await res.text();
    expect(body).not.toContain(secret);
    expect(logs.join("\n")).not.toContain(secret);
  });

  it("calls the right provider endpoint and returns ok on 200", async () => {
    const seen: { url: string; headers: Headers }[] = [];
    const deps = {
      counter: createMemoryCounter(),
      visitorKey: () => "1.2.3.4",
      logger: () => {},
      fetch: async (input: string | URL, init?: RequestInit) => {
        seen.push({ url: String(input), headers: new Headers(init?.headers) });
        return Response.json({ models: [] });
      },
    };

    const gRes = await handleTestKey(req({ "X-Own-Key": "AIzaSyValidKey12345", "X-Own-Provider": "gemini" }), {}, deps);
    expect(gRes.status).toBe(200);
    expect(await gRes.json()).toMatchObject({ ok: true, provider: "gemini" });
    expect(seen[0]?.url).toContain("generativelanguage.googleapis.com");
    expect(seen[0]?.headers.get("x-goog-api-key")).toBe("AIzaSyValidKey12345");

    const aRes = await handleTestKey(req({ "X-Own-Key": "adp_valid_key_12345", "X-Own-Provider": "adaption" }), {}, deps);
    expect(aRes.status).toBe(200);
    expect(await aRes.json()).toMatchObject({ ok: true, provider: "adaption" });
    expect(seen[1]?.url).toContain("api.prod.adaptionlabs.ai");
    expect(seen[1]?.headers.get("Authorization")).toBe("Bearer adp_valid_key_12345");
  });

  it("rate limits repeated checks", async () => {
    const deps = {
      counter: createMemoryCounter(),
      visitorKey: () => "1.2.3.4",
      now: () => 1_700_000_000_000,
      logger: () => {},
      fetch: async () => Response.json({ models: [] }),
    };
    let last = 200;
    for (let i = 0; i < 20; i++) {
      const res = await handleTestKey(req({ "X-Own-Key": "AIzaSyValidKey12345", "X-Own-Provider": "gemini" }), {}, deps);
      last = res.status;
    }
    expect(last).toBe(429);
  });
});
