/** A stateless MCP server over streamable HTTP. No AI calls, and nothing from a message is stored or logged. */
import { buildBrief } from "../engine/buildBrief";
import type { Item, Label } from "../engine/types";
import { messageView } from "../extract/guard";
import { extractWithRules } from "../extract/rules";
import type { SharedPoint } from "../loop/types";
import { mask, summary } from "../privacy/mask";
import { visibleText } from "../privacy/readable";
import { hashVisitor } from "./counter";
import type { Dependencies, Env } from "./handle";

/** The loop's drift check. It is given masked words only. */
export type Compare = (agreed: SharedPoint[], message: string) => unknown;
export type McpDeps = Dependencies & { compare?: Compare };

const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const MAX_BODY_BYTES = 32 * 1024;
const MINUTE = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;

const masked = (text: string) => mask(visibleText(text));

/** Masks first, then reads with the rules. Every quote comes from the masked text. */
export function checkText(source: string) {
  const { text, entries } = masked(source);
  const view = messageView(text);
  const brief = buildBrief(text, view.blocked ? [] : extractWithRules(view.text));
  const labelled = (label: Label) => brief.items.filter((item) => item.label === label).map(point);
  const reading = brief.reading && brief.reading.kind !== "request" ? brief.reading : undefined;
  return {
    masked: text,
    private: summary(entries),
    ...(reading && { blocked: reading.reason }),
    confirmed: labelled("confirmed"),
    unclear: labelled("unclear"),
    missing: labelled("missing"),
    questions: brief.questions.map(({ ask }) => ask),
    laterQuestions: brief.laterQuestions.map(({ ask }) => ask),
  };
}

const point = ({ title, evidence, reason }: Item) => ({ title, quotes: evidence.map(({ quote }) => quote), reason });

const string = { type: "string" };
const object = (properties: Record<string, object>, required = Object.keys(properties)) =>
  ({ type: "object", properties, required, additionalProperties: false });
const readOnly = { readOnlyHint: true, openWorldHint: false };

const TOOLS = [
  {
    name: "check_request",
    description: "Read a client's message and say what is confirmed, unclear and missing, with their words and the questions to ask. Private details are masked first.",
    inputSchema: object({ text: string }),
    annotations: readOnly,
  },
  {
    name: "mask_private_data",
    description: "Replace emails, phone numbers, IDs, bank details, addresses and names with placeholders.",
    inputSchema: object({ text: string }),
    annotations: readOnly,
  },
  {
    name: "check_change",
    description: "Compare the agreed points with a new message from the client and say what was added, changed, removed or left unclear.",
    inputSchema: object({
      agreed: { type: "array", items: object({ id: string, title: string, status: { enum: ["confirmed", "unclear", "missing"] }, quote: string }, ["title"]) },
      message: string,
    }),
    annotations: readOnly,
  },
];

class BadArguments extends Error {}

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function words(value: unknown, name: string): string {
  if (typeof value !== "string" || !value.trim()) throw new BadArguments(`"${name}" must be some text.`);
  return value;
}

function only(value: unknown, keys: string[]): Record<string, unknown> {
  if (!record(value) || Object.keys(value).some((key) => !keys.includes(key))) {
    throw new BadArguments(`Send only: ${keys.join(", ")}.`);
  }
  return value;
}

function agreedPoint(value: unknown, index: number): SharedPoint {
  const { id, title, status = "confirmed", quote } = only(value, ["id", "title", "status", "quote"]);
  if (status !== "confirmed" && status !== "unclear" && status !== "missing") throw new BadArguments("Unknown status.");
  return {
    id: typeof id === "string" ? id : `point-${index + 1}`,
    title: masked(words(title, "title")).text,
    status,
    ...(typeof quote === "string" && { quote: masked(quote).text }),
  };
}

async function run(name: string, args: unknown, compare?: Compare): Promise<unknown> {
  if (name === "check_change") {
    const { agreed, message } = only(args, ["agreed", "message"]);
    if (!Array.isArray(agreed)) throw new BadArguments(`"agreed" must be a list of points.`);
    const points = agreed.map(agreedPoint);
    const text = masked(words(message, "message")).text;
    if (!compare) throw new BadArguments("Change checking is not available yet.");
    return compare(points, text);
  }
  const text = words(only(args, ["text"]).text, "text");
  if (name === "check_request") return checkText(text);
  const result = masked(text);
  return { text: result.text, private: summary(result.entries) };
}

function reply(body: object | null, status = 200, headers?: HeadersInit): Response {
  const all = new Headers(headers);
  all.set("Cache-Control", "no-store");
  return body ? Response.json(body, { status, headers: all }) : new Response(null, { status, headers: all });
}

type Id = string | number | null;
const result = (id: Id, value: unknown) => reply({ jsonrpc: "2.0", id, result: value });
const failure = (code: number, message: string, status = 200, id: Id = null, headers?: HeadersInit) =>
  reply({ jsonrpc: "2.0", id, error: { code, message } }, status, headers);
const later = (now: number, window: number) => ({ "Retry-After": String(Math.ceil((window - now % window) / 1000)) });

/** Stops reading as soon as the cap is passed, whatever Content-Length says. */
async function readBody(request: Request): Promise<string | null> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      void reader.cancel().catch(() => {});
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}

/** The same visitor caps as reading a message on the site, counted apart from them. */
async function overLimit(request: Request, env: Env, deps: McpDeps, id: Id): Promise<Response | undefined> {
  const now = (deps.now ?? Date.now)();
  const day = Math.floor(now / DAY) * DAY;
  const visitor = await hashVisitor(deps.visitorKey(request), day, env.GEMINI_API_KEY?.trim() || "briefready-mcp");
  const caps = [
    ["minute", MINUTE, env.VISITOR_MINUTE_CAP, 10],
    ["hourly", HOUR, env.VISITOR_HOURLY_CAP, 50],
    ["daily", DAY, env.VISITOR_DAILY_CAP, 100],
  ] as const;
  for (const [name, length, set, standard] of caps) {
    const start = Math.floor(now / length) * length;
    const cap = set?.trim() && Number.isInteger(Number(set)) && Number(set) >= 0 ? Number(set) : standard;
    if (!await deps.counter.take(`mcp-${name}:${visitor}`, start, cap, start + length)) {
      return failure(-32000, "Too many requests. Try again later.", 429, id, later(now, length));
    }
  }
}

export async function handleMcp(request: Request, env: Env, deps: McpDeps): Promise<Response> {
  try {
    if (deps.limit && !await deps.limit(deps.visitorKey(request)).catch(() => true)) {
      return failure(-32000, "Too many requests. Try again later.", 429, null, later((deps.now ?? Date.now)(), MINUTE));
    }
    const origin = request.headers.get("Origin");
    if (origin !== null && origin !== new URL(request.url).origin) return failure(-32000, "Origin not allowed.", 403);
    if (request.method !== "POST") return reply(null, 405, { Allow: "POST" });
    if (request.headers.get("Content-Type")?.split(";", 1)[0]?.trim().toLowerCase() !== "application/json") {
      return failure(-32000, "Send application/json.", 415);
    }
    const version = request.headers.get("MCP-Protocol-Version");
    if (version !== null && !VERSIONS.includes(version)) return failure(-32000, "Unknown protocol version.", 400);

    const body = await readBody(request);
    if (body === null) return failure(-32000, "Request is over 32 KB.", 413);
    let message: unknown;
    try { message = JSON.parse(body); } catch { return failure(-32700, "Not valid JSON.", 400); }
    if (!record(message) || message.jsonrpc !== "2.0") return failure(-32600, "Not a JSON-RPC request.", 400);
    const { id, method, params } = message;
    if (typeof method !== "string") {
      return "result" in message || "error" in message ? reply(null, 202) : failure(-32600, "Not a JSON-RPC request.", 400);
    }
    if (id === undefined) return reply(null, 202);
    if (typeof id !== "string" && typeof id !== "number") return failure(-32600, "Bad request id.", 400);

    const input = record(params) ? params : {};
    switch (method) {
      case "initialize": return result(id, {
        protocolVersion: VERSIONS.find((known) => known === input.protocolVersion) ?? VERSIONS[0],
        capabilities: { tools: {} },
        serverInfo: { name: "briefready", version: "1.0.0" },
      });
      case "ping": return result(id, {});
      case "tools/list": return result(id, { tools: TOOLS });
      case "tools/call": {
        const tool = TOOLS.find(({ name }) => name === input.name);
        if (!tool) return failure(-32602, "Unknown tool.", 200, id);
        const refused = await overLimit(request, env, deps, id);
        if (refused) return refused;
        try {
          const found = await run(tool.name, input.arguments, deps.compare);
          return result(id, { content: [{ type: "text", text: JSON.stringify(found) }], structuredContent: found });
        } catch (cause) {
          if (!(cause instanceof BadArguments)) throw cause;
          return result(id, { content: [{ type: "text", text: cause.message }], isError: true });
        }
      }
      default: return failure(-32601, "Unknown method.", 200, id);
    }
  } catch {
    // The cause may hold words from the message, so it is neither sent back nor logged.
    return failure(-32603, "Unavailable. Try again.", 503);
  }
}
