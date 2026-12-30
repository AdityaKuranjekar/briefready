import { describe, expect, it, vi } from "vitest";
import { createMemoryCounter } from "./counter";
import { checkText, handleMcp, type McpDeps } from "./mcp";

const URL_ = "https://briefready.example/mcp";
const MESSAGE = "Hi, I need a 4 page website with online payment by 20 January. Call me on 98765 43210.";

const deps = (extra: Partial<McpDeps> = {}): McpDeps => ({
  counter: createMemoryCounter(), visitorKey: () => "203.0.113.7", logger: () => {}, ...extra,
});

const post = (body: unknown, headers: Record<string, string> = {}) => new Request(URL_, {
  method: "POST", headers: { "Content-Type": "application/json", ...headers },
  body: typeof body === "string" ? body : JSON.stringify(body),
});

type Found = { quotes: string[] };
type Reply = {
  result: { protocolVersion: string; tools: { name: string; inputSchema: { type: string } }[]; content: { text: string }[]; structuredContent: { confirmed: Found[]; unclear: Found[]; missing: Found[]; questions: unknown[]; private: Record<string, number> }; isError?: boolean };
  error: { code: number; message: string };
};

async function rpc(method: string, params?: unknown, d = deps()) {
  const response = await handleMcp(post({ jsonrpc: "2.0", id: 1, method, params }), {}, d);
  return { status: response.status, body: await response.json() as Reply };
}

const call = async (name: string, args: unknown, d = deps()) => (await rpc("tools/call", { name, arguments: args }, d)).body;

describe("protocol", () => {
  it("answers initialize with the client's version when we know it", async () => {
    const { body } = await rpc("initialize", { protocolVersion: "2025-03-26" });
    expect(body).toMatchObject({ jsonrpc: "2.0", id: 1, result: { protocolVersion: "2025-03-26", capabilities: { tools: {} }, serverInfo: { name: "briefready" } } });
    expect((await rpc("initialize", { protocolVersion: "1999-01-01" })).body.result.protocolVersion).toBe("2025-11-25");
  });
  it("answers ping and lists three tools", async () => {
    expect((await rpc("ping")).body.result).toEqual({});
    const { tools } = (await rpc("tools/list")).body.result;
    expect(tools.map((tool) => tool.name)).toEqual(["check_request", "mask_private_data", "check_change"]);
    for (const tool of tools) expect(tool.inputSchema.type).toBe("object");
  });
  it("takes notifications and client responses with 202 and no body", async () => {
    for (const body of [{ jsonrpc: "2.0", method: "notifications/initialized" }, { jsonrpc: "2.0", id: 4, result: {} }]) {
      const response = await handleMcp(post(body), {}, deps());
      expect(response.status).toBe(202);
      expect(await response.text()).toBe("");
    }
  });
  it("refuses unknown methods and tools", async () => {
    expect((await rpc("resources/list")).body.error.code).toBe(-32601);
    expect((await call("delete_all", {})).error.code).toBe(-32602);
  });
  it("refuses bad JSON, batches and other shapes", async () => {
    const bad = await handleMcp(post("{nope"), {}, deps());
    expect(bad.status).toBe(400);
    expect((await bad.json() as Reply).error.code).toBe(-32700);
    for (const body of [[], 5, null, { id: 1, method: "ping" }]) {
      const response = await handleMcp(post(body), {}, deps());
      expect((await response.json() as Reply).error.code).toBe(-32600);
    }
  });
  it("refuses more than 32 KB", async () => {
    const response = await handleMcp(post({ jsonrpc: "2.0", id: 1, method: "ping", params: { pad: "x".repeat(33_000) } }), {}, deps());
    expect(response.status).toBe(413);
  });
  it("allows only POST with JSON, a known version, and our own origin or none", async () => {
    const get = await handleMcp(new Request(URL_), {}, deps());
    expect([get.status, get.headers.get("Allow")]).toEqual([405, "POST"]);
    const ping = { jsonrpc: "2.0", id: 1, method: "ping" };
    const status = async (headers: Record<string, string>) => (await handleMcp(post(ping, headers), {}, deps())).status;
    expect(await status({ Origin: "https://evil.example" })).toBe(403);
    expect(await status({ Origin: "null" })).toBe(403);
    expect(await status({ Origin: "https://briefready.example" })).toBe(200);
    expect(await status({ "Content-Type": "text/plain" })).toBe(415);
    expect(await status({ "MCP-Protocol-Version": "1999-01-01" })).toBe(400);
    expect(await status({ "MCP-Protocol-Version": "2025-06-18" })).toBe(200);
  });
  it("limits tool calls for each visitor, and fails closed without the counter", async () => {
    const d = deps();
    const env = { VISITOR_MINUTE_CAP: "1" };
    const one = () => handleMcp(post({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "mask_private_data", arguments: { text: "hi" } } }), env, d);
    expect((await one()).status).toBe(200);
    const second = await one();
    expect(second.status).toBe(429);
    expect(Number(second.headers.get("Retry-After"))).toBeGreaterThan(0);
    const broken = deps({ counter: { take: async () => { throw new Error("down"); } } });
    expect((await rpc("tools/call", { name: "mask_private_data", arguments: { text: "hi" } }, broken)).status).toBe(503);
  });
  it("uses the network limit before reading anything", async () => {
    expect((await rpc("ping", undefined, deps({ limit: async () => false }))).status).toBe(429);
  });
});

describe("tools", () => {
  it("masks before the rules read the message", async () => {
    const result = (await call("check_request", { text: MESSAGE })).result;
    expect(JSON.stringify(result)).not.toContain("43210");
    const found = result.structuredContent;
    expect(found.private).toEqual({ PHONE: 1 });
    expect(found.questions.length).toBeGreaterThan(0);
    const quotes = [...found.confirmed, ...found.unclear, ...found.missing].flatMap((item) => item.quotes);
    expect(quotes.length).toBeGreaterThan(0);
    for (const quote of quotes) expect(MESSAGE).toContain(quote);
    expect(JSON.parse(result.content[0]!.text)).toEqual(found);
  });
  it("masks a number split by a hidden character", () => {
    expect(JSON.stringify(checkText("Call 98765\u200b43210 about the logo"))).not.toContain("43210");
  });
  it("says why a message gets no brief", () => {
    const found = checkText("asdfgh qwerty");
    expect(found.blocked).toBeTruthy();
    expect([...found.confirmed, ...found.unclear, ...found.missing]).toEqual([]);
  });
  it("returns masked text and counts, never the values", async () => {
    const result = (await call("mask_private_data", { text: "Mail ravi@example.com" })).result;
    expect(result.structuredContent).toEqual({ text: "Mail [EMAIL_1]", private: { EMAIL: 1 } });
  });
  it("reports wrong arguments as a tool error", async () => {
    for (const args of [{}, { text: 5 }, { text: "  " }, { text: "hi", extra: 1 }]) {
      expect((await call("check_request", args)).result.isError).toBe(true);
    }
    expect((await call("check_change", { agreed: [{ nope: 1 }], message: "hi" })).result.isError).toBe(true);
  });
  it("hands check_change only masked words", async () => {
    const compare = vi.fn(async () => ({ added: [] }));
    const result = (await call("check_change", {
      agreed: [{ title: "Contact ravi@example.com", quote: "mail ravi@example.com" }],
      message: "Also add a blog. Call 98765 43210.",
    }, deps({ compare }))).result;
    expect(result.structuredContent).toEqual({ added: [] });
    expect(JSON.stringify(compare.mock.calls)).not.toMatch(/ravi@|43210/);
  });
  it("says so when change checking is not connected", async () => {
    const result = (await call("check_change", { agreed: [{ title: "Website" }], message: "Add a blog" })).result;
    expect(result.isError).toBe(true);
  });
  it("logs and stores nothing from the message", async () => {
    const logger = vi.fn();
    const keys: string[] = [];
    await call("check_request", { text: MESSAGE }, deps({ logger, counter: { take: async (key) => { keys.push(key); return true; } } }));
    expect(logger).not.toHaveBeenCalled();
    expect(keys.join()).not.toMatch(/website|203\.0\.113/);
  });
});
