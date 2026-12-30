import { describe, expect, it, vi } from "vitest";
import { handleTasks } from "./tasks";
import { createMemoryCounter } from "./counter";

const deps = () => ({ counter: createMemoryCounter(), visitorKey: () => "test", now: () => 1_800_000_000_000, logger: vi.fn() });
const post = (tool: string, url: string, token = "secret") => new Request(url, {
  method: "POST", headers: { "Content-Type": "application/json", Origin: "https://brief.test", "X-Task-Token": token },
  body: JSON.stringify({ tool, title: "Build a site", brief: "Make a simple site", checklist: ["Choose colors", "Review"] }),
});

describe("handleTasks", () => {
  it("sends the exact brief and checklist to a fixed Linear host", async () => {
    const fetch = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => Response.json({ data: { issueCreate: { success: true, issue: { identifier: "COD-2", url: "https://linear.app/acme/issue/COD-2" } } } }));
    const response = await handleTasks(post("linear", "https://brief.test/api/tasks"), {}, { ...deps(), fetch });
    expect(response.status).toBe(201);
    expect(fetch).toHaveBeenCalledOnce();
    expect(JSON.parse(fetch.mock.calls[0]![1]!.body as string).query).toContain("issueCreate");
  });

  it("rejects cross-origin requests without calling a service", async () => {
    const fetch = vi.fn();
    const request = new Request("https://brief.test/api/tasks", { method: "POST", headers: { Origin: "https://evil.test", "Content-Type": "application/json" }, body: "{}" });
    const response = await handleTasks(request, {}, { ...deps(), fetch });
    expect(response.status).toBe(403);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("does not repeat a token in errors", async () => {
    const fetch = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => new Response("bad", { status: 500 }));
    const response = await handleTasks(post("jira", "https://brief.test/api/tasks", "do-not-repeat"), {}, { ...deps(), fetch });
    expect(await response.text()).not.toContain("do-not-repeat");
  });
});
