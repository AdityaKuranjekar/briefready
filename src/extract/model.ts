import { DECISIONS } from "../engine/decisions";
import type { ExtractedPoint, ItemType } from "../engine/types";
import type { ReadingDetails } from "../engine/types";
import { ANSWER_SCHEMA, buildPrompt } from "./prompt";
import { parseDetails } from "./proposals";

export const MAX_POINTS = 40;
export const MAX_QUOTE_LENGTH = 300;
export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
export const DEFAULT_TIMEOUT_MS = 18_000;
const MIN_RETRY_MS = 2_000;
const BUSY_RETRIES = 2;
/** Caps what one answer can cost. The spend guard reserves this much before each call. */
export const MAX_OUTPUT_TOKENS = 8_192;

export type ExtractionErrorCode =
  | "timeout"
  | "client-disconnected"
  | "rate-limited"
  | "bad-response"
  | "unavailable";

export class ExtractionError extends Error {
  readonly code: ExtractionErrorCode;

  constructor(code: ExtractionErrorCode, message: string) {
    super(message);
    this.name = "ExtractionError";
    this.code = code;
  }
}

export interface DroppedPoint {
  index?: number;
  raw: unknown;
  reason: string;
}

export interface ParsePointsResult {
  points: ExtractedPoint[];
  dropped: DroppedPoint[];
}

export type DetailedResult = ParsePointsResult & { details: ReadingDetails };

export interface Extractor {
  extract(maskedText: string): Promise<ExtractedPoint[]>;
}

export type FetchLike = (
  input: string | URL,
  init?: RequestInit,
) => Promise<Response>;

export interface GeminiExtractorOptions {
  apiKey: string;
  model?: string;
  fetch?: FetchLike;
  timeoutMs?: number;
  now?: () => number;
  /** Try once more, after a short random wait, when the model answers 429 or 503. */
  retryBusy?: boolean;
}

export interface ExtractionBudget {
  deadline: number;
  now: () => number;
  signal: AbortSignal;
}

export class ExtractionDeadlineError extends ExtractionError {
  constructor() {
    super("timeout", "Model request timed out.");
  }
}

export function checkBudget({ deadline, now, signal }: ExtractionBudget): void {
  signal.throwIfAborted();
  if (now() >= deadline) throw new ExtractionDeadlineError();
}

export async function withinExtractionBudget<T>(
  deadline: number,
  now: () => number,
  clientSignal: AbortSignal | undefined,
  run: (budget: ExtractionBudget) => Promise<T>,
): Promise<T> {
  const disconnected = new ExtractionError("client-disconnected", "The client disconnected.");
  if (clientSignal?.aborted) throw disconnected;
  const remaining = deadline - now();
  if (remaining <= 0) throw new ExtractionDeadlineError();

  const controller = new AbortController();
  let rejectInterrupted!: (error: ExtractionError) => void;
  const interrupted = new Promise<never>((_, reject) => { rejectInterrupted = reject; });
  function interrupt(error: ExtractionError) {
    rejectInterrupted(error);
    controller.abort(error);
  }
  const disconnect = () => interrupt(disconnected);
  const timer = setTimeout(() => interrupt(new ExtractionDeadlineError()), remaining);
  clientSignal?.addEventListener("abort", disconnect, { once: true });
  try {
    return await Promise.race([interrupted, run({ deadline, now, signal: controller.signal })]);
  } finally {
    clearTimeout(timer);
    clientSignal?.removeEventListener("abort", disconnect);
  }
}

const VALID_TYPES = new Set<string>(DECISIONS.map((decision) => decision.type));

const DECISIONS_BY_TYPE = new Map<ItemType, Set<string>>();
for (const decision of DECISIONS) {
  const set = DECISIONS_BY_TYPE.get(decision.type) ?? new Set<string>();
  set.add(decision.id);
  DECISIONS_BY_TYPE.set(decision.type, set);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parsePoints(json: unknown): ParsePointsResult {
  if (!Array.isArray(json)) {
    return {
      points: [],
      dropped: [{ raw: json, reason: "not-an-array" }],
    };
  }

  const points: ExtractedPoint[] = [];
  const dropped: DroppedPoint[] = [];

  for (let index = 0; index < json.length; index++) {
    const raw: unknown = json[index];

    if (points.length >= MAX_POINTS) {
      dropped.push({ index, raw, reason: "exceeds-max-points" });
      continue;
    }

    if (!isPlainObject(raw)) {
      dropped.push({ index, raw, reason: "not-an-object" });
      continue;
    }

    const { type, title, quote, settles } = raw;

    if (typeof type !== "string" || !VALID_TYPES.has(type)) {
      dropped.push({ index, raw, reason: "invalid-type" });
      continue;
    }

    if (typeof title !== "string" || title.trim().length === 0) {
      dropped.push({ index, raw, reason: "invalid-title" });
      continue;
    }

    if (typeof quote !== "string" || quote.trim().length === 0) {
      dropped.push({ index, raw, reason: "invalid-quote" });
      continue;
    }

    const trimmedQuote = quote.trim();
    if (trimmedQuote.length > MAX_QUOTE_LENGTH) {
      dropped.push({ index, raw, reason: "quote-too-long" });
      continue;
    }

    if (!Array.isArray(settles)) {
      dropped.push({ index, raw, reason: "invalid-settles" });
      continue;
    }

    const itemType = type as ItemType;
    const allowedDecisions = DECISIONS_BY_TYPE.get(itemType) ?? new Set<string>();
    const validSettles: { decisionId: string; quote: string }[] = [];

    for (const rawSettle of settles) {
      if (!isPlainObject(rawSettle)) {
        dropped.push({ index, raw: rawSettle, reason: "invalid-settle" });
        continue;
      }
      const { decisionId, quote: settleQuote } = rawSettle;
      if (typeof decisionId !== "string" || !allowedDecisions.has(decisionId)) {
        dropped.push({ index, raw: rawSettle, reason: "invalid-settle-decision" });
        continue;
      }
      if (typeof settleQuote !== "string" || settleQuote.trim().length === 0) {
        dropped.push({ index, raw: rawSettle, reason: "invalid-settle-quote" });
        continue;
      }
      const trimmedSettleQuote = settleQuote.trim();
      if (trimmedSettleQuote.length > MAX_QUOTE_LENGTH) {
        dropped.push({ index, raw: rawSettle, reason: "settle-quote-too-long" });
        continue;
      }
      validSettles.push({ decisionId, quote: trimmedSettleQuote });
    }

    points.push({
      type: itemType,
      title: title.trim(),
      quote: trimmedQuote,
      settles: validSettles,
    });
  }

  return { points, dropped };
}

function extractGeminiText(envelope: unknown): string | null {
  if (!isPlainObject(envelope)) return null;
  const candidates = envelope.candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) return null;
  const first = candidates[0];
  if (!isPlainObject(first)) return null;
  const content = first.content;
  if (!isPlainObject(content)) return null;
  const parts = content.parts;
  if (!Array.isArray(parts) || parts.length === 0) return null;

  const chunks: string[] = [];
  for (const part of parts) {
    if (isPlainObject(part) && typeof part.text === "string") {
      chunks.push(part.text);
    }
  }
  return chunks.length > 0 ? chunks.join("") : null;
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error as { name?: unknown }).name === "AbortError"
  );
}

/** One question to a model, the same for every provider. */
export interface Ask {
  system: string;
  user: string;
  schema: object;
  temperature?: number;
}

/** The provider's HTTP call, with the waits, the retries and the error codes that every provider shares. */
export async function requestText(
  send: () => Promise<Response>,
  pick: (envelope: unknown) => string | null,
  budget: ExtractionBudget,
  retry: { left: number },
): Promise<string> {
  checkBudget(budget);
  let response: Response;
  try {
    response = await send();
    // A busy service usually clears quickly, so the second wait is longer than the first.
    while (retry.left > 0 && (response.status === 429 || response.status === 503)) {
      const wait = (retry.left === BUSY_RETRIES ? 200 : 1_000) + Math.floor(Math.random() * 500);
      if (budget.deadline - budget.now() <= wait + MIN_RETRY_MS) break;
      retry.left--;
      await new Promise((resolve) => setTimeout(resolve, wait));
      checkBudget(budget);
      response = await send();
    }
  } catch (error) {
    checkBudget(budget);
    if (error instanceof ExtractionError) throw error;
    if (isAbortError(error)) throw new ExtractionError("timeout", "Model request timed out.");
    throw new ExtractionError("unavailable", "Model service could not be reached.");
  }

  checkBudget(budget);
  if (response.status === 429) {
    throw new ExtractionError("rate-limited", "Model rate limit reached.");
  }
  if (response.status === 401 || response.status === 403 || response.status >= 500) {
    throw new ExtractionError("unavailable", "Model service is unavailable.");
  }
  if (!response.ok) {
    throw new ExtractionError("bad-response", "Model rejected the request.");
  }

  let envelope: unknown;
  try {
    envelope = await response.json();
  } catch {
    checkBudget(budget);
    throw new ExtractionError("bad-response", "Model returned unreadable response data.");
  }

  checkBudget(budget);
  const text = pick(envelope);
  if (text === null) {
    throw new ExtractionError("bad-response", "Model response did not include generated text.");
  }
  return text;
}

export function askGemini(
  { apiKey, model, fetch }: { apiKey: string; model: string; fetch: FetchLike },
  { system, user, schema, temperature }: Ask,
  budget: ExtractionBudget,
  retry = { left: 0 },
): Promise<string> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: "user", parts: [{ text: user }] }],
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: schema,
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      ...(temperature === undefined ? {} : { temperature }),
    },
  });
  return requestText(() => fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body,
    signal: budget.signal,
  }), extractGeminiText, budget, retry);
}

/** Reads a model's answer into points and details. Every provider goes through this. */
export async function readDetailed(
  ask: (retry: { left: number }) => Promise<string>,
  budget: ExtractionBudget,
  retryBusy = false,
): Promise<DetailedResult> {
  let parsed: unknown;
  const retry = { left: retryBusy ? BUSY_RETRIES : 0 };
  for (let attempt = 0; attempt < 2; attempt++) {
    const text = await ask(retry);
    try {
      parsed = JSON.parse(text);
      break;
    } catch {
      checkBudget(budget);
      if (attempt === 1 || budget.deadline - budget.now() < MIN_RETRY_MS) {
        throw new ExtractionError("bad-response", "Model returned invalid JSON.");
      }
    }
  }

  // The older answer was the point list alone.
  const list = isPlainObject(parsed) ? parsed.points : parsed;
  if (!Array.isArray(list)) {
    throw new ExtractionError("bad-response", "Model response JSON had no point list.");
  }

  const result = { ...parsePoints(list), details: parseDetails(parsed) };
  checkBudget(budget);
  return result;
}

export function createGeminiExtractor(options: GeminiExtractorOptions): Extractor & {
  extractDetailed(maskedText: string, budget: ExtractionBudget): Promise<DetailedResult>;
} {
  const apiKey = options.apiKey;
  const model = options.model ?? DEFAULT_GEMINI_MODEL;
  const fetchFn: FetchLike = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const now = options.now ?? Date.now;

  async function extractDetailed(maskedText: string, budget: ExtractionBudget): Promise<DetailedResult> {
    if (apiKey.trim().length === 0) {
      throw new ExtractionError("unavailable", "Model API key is missing.");
    }
    const question = { ...buildPrompt(maskedText), schema: ANSWER_SCHEMA };
    return readDetailed((retry) => askGemini({ apiKey, model, fetch: fetchFn }, question, budget, retry), budget, options.retryBusy);
  }

  return {
    extractDetailed,
    async extract(maskedText) {
      const { points } = await withinExtractionBudget(now() + timeoutMs, now, undefined, (budget) => extractDetailed(maskedText, budget));
      return points;
    },
  };
}
