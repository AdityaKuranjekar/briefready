import { describe, expect, it } from "vitest";
import { createMemoryCounter } from "./counter";
import { handlePush, isAllowedWebhook } from "./push";

const ORIGIN = "https://briefready.app";
const SLACK_URL = "https://hooks.slack.com/services/T00000000/B00000000/XXXXXXXXXXXXXXXXXXXXXXXX";
const DISCORD_URL = "https://discord.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyz0123456789";

function pushRequest(body: unknown, headers: Record<string, string> = {}, method = "POST") {
  return new Request(`${ORIGIN}/api/push`, {
    method,
    headers: { Origin: ORIGIN, "Content-Type": "application/json", ...headers },
    body: method === "POST" ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined,
  });
}

describe("isAllowedWebhook", () => {
  it("allows valid Slack and Discord webhook URLs", () => {
    expect(isAllowedWebhook("slack", SLACK_URL)?.href).toBe(SLACK_URL);
    expect(isAllowedWebhook("discord", DISCORD_URL)?.href).toBe(DISCORD_URL);
  });

  it("rejects mismatched providers, http, other hosts, ports, credentials, and traversal", () => {
    expect(isAllowedWebhook("slack", DISCORD_URL)).toBeNull();
    expect(isAllowedWebhook("discord", SLACK_URL)).toBeNull();
    expect(isAllowedWebhook("slack", SLACK_URL.replace("https://", "http://"))).toBeNull();
    expect(isAllowedWebhook("slack", "https://hooks.slack.com.evil.com/services/T1/B1/X1")).toBeNull();
    expect(isAllowedWebhook("slack", "https://user:pass@hooks.slack.com/services/T1/B1/X1")).toBeNull();
    expect(isAllowedWebhook("slack", "https://hooks.slack.com:8443/services/T1/B1/X1")).toBeNull();
    expect(isAllowedWebhook("slack", "https://hooks.slack.com/services/T1/../B1/X1")).toBeNull();
    expect(isAllowedWebhook("discord", "https://127.0.0.1/api/webhooks/123/abc")).toBeNull();
    expect(isAllowedWebhook("discord", "https://discord.com/api/webhooks/notanumber/abc")).toBeNull();
  });
});

describe("handlePush", () => {
  it("enforces POST, same origin, and JSON content type", async () => {
    const deps = { counter: createMemoryCounter(), visitorKey: () => "1.2.3.4", logger: () => {} };

    expect((await handlePush(pushRequest({}, {}, "GET"), {}, deps)).status).toBe(405);
    expect(
      (await handlePush(
        new Request(`${ORIGIN}/api/push`, {
          method: "POST",
          headers: { Origin: "https://other.example", "Content-Type": "application/json" },
          body: "{}",
        }),
        {},
        deps,
      )).status,
    ).toBe(403);
    expect((await handlePush(pushRequest({}, { "Content-Type": "text/plain" }), {}, deps)).status).toBe(415);
  });

  it("enforces body size cap", async () => {
    const deps = { counter: createMemoryCounter(), visitorKey: () => "1.2.3.4", logger: () => {} };
    const big = JSON.stringify({ provider: "slack", url: SLACK_URL, title: "Big", text: "a".repeat(40_000) });
    const res = await handlePush(pushRequest(big), {}, deps);
    expect(res.status).toBe(413);
  });

  it("sends to Slack and Discord without redirects and never logs the webhook URL", async () => {
    const logs: string[] = [];
    const seen: { url: string; redirect?: RequestRedirect; body: string }[] = [];
    const deps = {
      counter: createMemoryCounter(),
      visitorKey: () => "1.2.3.4",
      logger: (line: string) => logs.push(line),
      fetch: async (input: string | URL, init?: RequestInit) => {
        seen.push({ url: String(input), redirect: init?.redirect, body: String(init?.body ?? "") });
        return new Response("ok", { status: 200 });
      },
    };

    const sRes = await handlePush(
      pushRequest({ provider: "slack", url: SLACK_URL, title: "Bakery site", text: "Summary here", questions: ["Which pages?"] }),
      {},
      deps,
    );
    expect(sRes.status).toBe(200);
    expect(sRes.headers.get("Cache-Control")).toBe("no-store");
    expect(seen[0]?.url).toBe(SLACK_URL);
    expect(seen[0]?.redirect).toBe("manual");
    expect(JSON.parse(seen[0]!.body).text).toContain("Bakery site");

    const dRes = await handlePush(
      pushRequest({ provider: "discord", url: DISCORD_URL, title: "Bakery site", text: "Summary here" }),
      {},
      deps,
    );
    expect(dRes.status).toBe(200);
    expect(seen[1]?.url).toBe(DISCORD_URL);
    expect(seen[1]?.redirect).toBe("manual");
    expect(JSON.parse(seen[1]!.body).content).toContain("Bakery site");

    const allLogs = logs.join("\n");
    expect(allLogs).not.toContain(SLACK_URL);
    expect(allLogs).not.toContain(DISCORD_URL);
    expect(allLogs).not.toContain("XXXXXXXXXXXXXXXXXXXXXXXX");
  });

  it("rejects redirects from upstream", async () => {
    const deps = {
      counter: createMemoryCounter(),
      visitorKey: () => "1.2.3.4",
      logger: () => {},
      fetch: async () => new Response(null, { status: 302, headers: { Location: "https://evil.example" } }),
    };
    const res = await handlePush(
      pushRequest({ provider: "slack", url: SLACK_URL, title: "Test", text: "Body" }),
      {},
      deps,
    );
    expect(res.status).toBe(502);
  });

  it("aborts after 5 seconds", async () => {
    const deps = {
      counter: createMemoryCounter(),
      visitorKey: () => "1.2.3.4",
      logger: () => {},
      timeoutMs: 30,
      fetch: (_input: string | URL, init?: RequestInit) =>
        new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
        }),
    };
    const res = await handlePush(
      pushRequest({ provider: "slack", url: SLACK_URL, title: "Slow", text: "Body" }),
      {},
      deps,
    );
    expect(res.status).toBe(504);
  });

  it("applies the same minute counter limit as projects.ts", async () => {
    const deps = {
      counter: createMemoryCounter(),
      visitorKey: () => "1.2.3.4",
      now: () => 1_700_000_000_000,
      logger: () => {},
      fetch: async () => new Response("ok", { status: 200 }),
    };
    let last = 200;
    for (let i = 0; i < 62; i++) {
      const res = await handlePush(
        pushRequest({ provider: "slack", url: SLACK_URL, title: "Burst", text: "Body" }),
        {},
        deps,
      );
      last = res.status;
    }
    expect(last).toBe(429);
  });
});
