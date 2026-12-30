import type { FetchLike } from "../extract/model";
import type { Counter } from "./counter";
import { hashVisitor } from "./counter";

const DAY = 86_400_000;
const MINUTE = 60_000;
const MAX_BYTES = 48 * 1024;
const PER_MINUTE = 60;
type Tool = "linear" | "notion" | "jira";
type TaskInput = { tool: Tool; title: string; brief: string; checklist: string[]; workspace?: string; project?: string };

export interface TasksDeps { counter: Counter; visitorKey(request: Request): string; now?: () => number; logger(line: string): void; fetch?: FetchLike }

class Refused extends Error { constructor(readonly code: string, readonly status: number) { super(code); } }
const fail = (code: string, status: number) => new Refused(code, status);

function valid(value: unknown): TaskInput {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw fail("invalid", 400);
  const v = value as Record<string, unknown>;
  if (!["linear", "notion", "jira"].includes(String(v.tool)) || typeof v.title !== "string" || !v.title.trim() || v.title.length > 160 ||
    typeof v.brief !== "string" || !v.brief.trim() || v.brief.length > 10_000 || !Array.isArray(v.checklist) || v.checklist.length > 60 ||
    v.checklist.some((line) => typeof line !== "string" || !line.trim() || line.length > 1_000) ||
    (v.workspace !== undefined && (typeof v.workspace !== "string" || v.workspace.length > 200)) ||
    (v.project !== undefined && (typeof v.project !== "string" || v.project.length > 200))) throw fail("invalid", 400);
  return v as unknown as TaskInput;
}

async function readBody(request: Request): Promise<unknown> {
  if (Number(request.headers.get("Content-Length") ?? 0) > MAX_BYTES) throw fail("body-too-large", 413);
  if (request.headers.get("Content-Type")?.split(";", 1)[0]?.trim().toLowerCase() !== "application/json") throw fail("unsupported-media-type", 415);
  const reader = request.body?.getReader();
  if (!reader) throw fail("invalid", 400);
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0, body = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) { void reader.cancel().catch(() => {}); throw fail("body-too-large", 413); }
      body += decoder.decode(value, { stream: true });
    }
    return JSON.parse(body + decoder.decode());
  } catch (cause) { throw cause instanceof Refused ? cause : fail("invalid", 400); }
}

function target(input: TaskInput): { url: string; headers: Record<string, string>; body: unknown; result(response: unknown): { id: string; url: string } } {
  const checklist = input.checklist.map((line) => `- [ ] ${line}`).join("\n");
  // Linear and Notion both need to know where the new item goes.
  if (input.tool !== "jira" && !/^[0-9a-f]{8}-?(?:[0-9a-f]{4}-?){3}[0-9a-f]{12}$/i.test(input.workspace ?? "")) throw fail("invalid", 400);
  if (input.tool === "linear") return {
    url: "https://api.linear.app/graphql", headers: { "Content-Type": "application/json" },
    body: { query: "mutation CreateTask($team: String!, $title: String!, $description: String!) { issueCreate(input: { teamId: $team, title: $title, description: $description }) { success issue { identifier url } } }", variables: { team: input.workspace, title: input.title, description: `${input.brief}\n\nChecklist\n${checklist}` } },
    result: (raw) => { const issue = (raw as { data?: { issueCreate?: { issue?: { identifier?: string; url?: string } } } }).data?.issueCreate?.issue; if (!issue?.url) throw fail("service-error", 502); return { id: issue.identifier ?? "", url: issue.url }; },
  };
  if (input.tool === "notion") return {
    url: "https://api.notion.com/v1/pages", headers: { "Content-Type": "application/json", "Notion-Version": "2022-06-28" },
    body: { parent: { page_id: input.workspace }, properties: { title: { title: [{ text: { content: input.title } }] } }, // Notion takes at most 2,000 characters in one piece of text.
      children: [{ object: "block", type: "paragraph", paragraph: { rich_text: (input.brief.match(/[\s\S]{1,1900}/g) ?? []).map((content) => ({ type: "text", text: { content } })) } }, ...input.checklist.map((line) => ({ object: "block", type: "to_do", to_do: { rich_text: [{ type: "text", text: { content: line } }], checked: false } }))] },
    result: (raw) => { const page = raw as { id?: string; url?: string }; if (!page.url) throw fail("service-error", 502); return { id: page.id ?? "", url: page.url }; },
  };
  const host = input.workspace ?? "";
  if (!/^[A-Z][A-Z0-9_]{1,30}$/i.test(input.project ?? "")) throw fail("invalid", 400);
  if (!/^[a-z0-9][a-z0-9-]*\.atlassian\.net$/i.test(host)) throw fail("invalid", 400);
  return {
    url: `https://${host}/rest/api/3/issue`, headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: { fields: { project: { key: input.project ?? "" }, summary: input.title, description: { type: "doc", version: 1, content: [{ type: "paragraph", content: [{ type: "text", text: input.brief }] }, ...(input.checklist.length ? [{ type: "bulletList", content: input.checklist.map((line) => ({ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: line }] }] })) }] : [])] }, issuetype: { name: "Task" } } },
    result: (raw) => { const item = raw as { key?: string; self?: string }; if (!item.key) throw fail("service-error", 502); return { id: item.key, url: `https://${host}/browse/${encodeURIComponent(item.key)}` }; },
  };
}

export async function handleTasks(request: Request, _env: unknown, deps: TasksDeps): Promise<Response> {
  const now = deps.now ?? Date.now, started = now();
  let response: Response;
  try {
    const url = new URL(request.url), origin = request.headers.get("Origin"), site = request.headers.get("Sec-Fetch-Site");
    if (request.method !== "POST" || url.pathname !== "/api/tasks") throw fail("not-found", 404);
    if ((origin !== null && origin !== url.origin) || site === "cross-site" || site === "same-site" || origin === null) throw fail("forbidden-origin", 403);
    const visitor = await hashVisitor(deps.visitorKey(request), Math.floor(started / DAY) * DAY, "briefready-tasks");
    if (!await deps.counter.take(`tasks-minute:${visitor}`, Math.floor(started / MINUTE) * MINUTE, PER_MINUTE, Math.floor(started / MINUTE) * MINUTE + MINUTE)) throw fail("too-many-requests", 429);
    const token = request.headers.get("X-Task-Token") ?? "";
    if (!token || token.length > 4096) throw fail("invalid", 400);
    const input = valid(await readBody(request));
    const endpoint = target(input);
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 8_000);
    try {
      const result = await (deps.fetch ?? fetch)(endpoint.url, { method: "POST", redirect: "manual", signal: controller.signal, headers: { ...endpoint.headers, Authorization: input.tool === "jira" ? `Basic ${btoa(token)}` : input.tool === "linear" ? token : `Bearer ${token}` }, body: JSON.stringify(endpoint.body) });
      if (!result.ok) throw fail("service-error", 502);
      response = Response.json(endpoint.result(await result.json()), { status: 201 });
    } finally { clearTimeout(timer); }
  } catch (cause) {
    const error = cause instanceof Refused ? cause : fail("service-error", 502);
    response = Response.json({ error: error.code }, { status: error.status });
  }
  deps.logger(JSON.stringify({ route: "tasks", status: response.status, ms: Math.max(0, now() - started) }));
  const headers = new Headers(response.headers); headers.set("Cache-Control", "no-store");
  return new Response(response.body, { status: response.status, headers });
}
