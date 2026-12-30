import { describe, expect, it, vi } from "vitest";
import { handleTasks } from "./tasks";
import { createMemoryCounter } from "./counter";

const deps = () => ({ counter: createMemoryCounter(), visitorKey: () => "test", now: () => 1_800_000_000_000, logger: vi.fn() });
const post = (tool: string, url: string, token = "secret") => new Request(url, {
  method: "POST", headers: { "Content-Type": "application/json", Origin: "https://brief.test", "X-Task-Token": token },
  body: JSON.stringify({ tool, title: "Build a site", brief: "Make a simple site", workspace: tool === "jira" ? "team.atlassian.net" : "9cfb482a-81e3-4154-b5b9-2c805e70a02d", project: "WEB", checklist: ["Choose colors", "Review"] }),
});

describe("handleTasks", () => {
  it("sends the exact brief and checklist to a fixed Linear host", async () => {
    const fetch = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => Response.json({ data: { issueCreate: { success: true, issue: { identifier: "COD-2", url: "https://linear.app/acme/issue/COD-2" } } } }));
    const response = await handleTasks(post("linear", "https://brief.test/api/tasks"), {}, { ...deps(), fetch });
    expect(response.status).toBe(201);
    expect(fetch).toHaveBeenCalledOnce();
    const sent = fetch.mock.calls[0]![1]!;
    expect(JSON.parse(sent.body as string)).toMatchObject({ variables: { team: "9cfb482a-81e3-4154-b5b9-2c805e70a02d" } });
    expect(sent.redirect).toBe("manual");
    expect(new Headers(sent.headers).get("Authorization")).toBe("secret");
  });

  it("only calls Jira on its own host", async () => {
    const fetch = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => Response.json({ key: "WEB-1" }));
    const good = await handleTasks(post("jira", "https://brief.test/api/tasks", "me@x.test:key"), {}, { ...deps(), fetch });
    expect(await good.json()).toEqual({ id: "WEB-1", url: "https://team.atlassian.net/browse/WEB-1" });
    const sent = JSON.parse(fetch.mock.calls[0]![1]!.body as string);
    expect(sent.fields).toMatchObject({ project: { key: "WEB" }, issuetype: { name: "Task" }, description: { type: "doc" } });
    expect(sent.fields.description).not.toHaveProperty("issuetype");
    const request = post("jira", "https://brief.test/api/tasks");
    const bad = new Request(request.url, { method: "POST", headers: request.headers, body: JSON.stringify({ tool: "jira", title: "a", brief: "b", checklist: [], workspace: "evil.test/x.atlassian.net" }) });
    expect((await handleTasks(bad, {}, { ...deps(), fetch })).status).toBe(400);
    expect(fetch).toHaveBeenCalledOnce();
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
