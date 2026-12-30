/** The second model provider. It reads the answer with the same code as Gemini. */
import {
  ExtractionError, MAX_OUTPUT_TOKENS, readDetailed, requestText,
  type Ask, type DetailedResult, type ExtractionBudget, type FetchLike,
} from "./model";
import { ANSWER_SCHEMA, buildPrompt } from "./prompt";

export const DEFAULT_ADAPTION_MODEL = "qwen4-35b-a3b";
const ENDPOINT = "https://api.prod.adaptionlabs.ai/api/v1/chat/completions";

interface Schema {
  type: string;
  enum?: readonly string[];
  items?: object;
  properties?: object;
  nullable?: boolean;
}

/** Our schemas are written for Gemini. Strict JSON Schema wants every property required and no others. */
export function strictSchema(schema: object): object {
  const { type, enum: values, items, properties, nullable } = schema as Schema;
  const name = type.toLowerCase();
  return {
    type: nullable ? [name, "null"] : name,
    ...(values ? { enum: [...values] } : {}),
    ...(items ? { items: strictSchema(items) } : {}),
    ...(properties ? {
      properties: Object.fromEntries(Object.entries(properties).map(([key, value]) => [key, strictSchema(value as object)])),
      required: Object.keys(properties),
      additionalProperties: false,
    } : {}),
  };
}

function pick(envelope: unknown): string | null {
  const content = (envelope as { choices?: { message?: { content?: unknown } }[] } | null)?.choices?.[0]?.message?.content;
  return typeof content === "string" && content ? content : null;
}

export function askAdaption(
  { apiKey, model, fetch }: { apiKey: string; model: string; fetch: FetchLike },
  { system, user, schema, temperature = 0 }: Ask,
  budget: ExtractionBudget,
  retry = { left: 0 },
): Promise<string> {
  const body = JSON.stringify({
    model,
    temperature,
    max_tokens: MAX_OUTPUT_TOKENS,
    response_format: { type: "json_schema", json_schema: { name: "answer", strict: true, schema: strictSchema(schema) } },
    messages: [{ role: "system", content: system }, { role: "user", content: user }],
  });
  return requestText(() => fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey.trim()}`, "User-Agent": "BriefReady/1.0" },
    body,
    signal: budget.signal,
  }), pick, budget, retry);
}

export function createAdaptionExtractor(options: { apiKey: string; model?: string; fetch?: FetchLike; retryBusy?: boolean }) {
  const { apiKey, model = DEFAULT_ADAPTION_MODEL, fetch = (input, init) => globalThis.fetch(input, init), retryBusy } = options;
  return {
    async extractDetailed(maskedText: string, budget: ExtractionBudget): Promise<DetailedResult> {
      if (!apiKey.trim()) throw new ExtractionError("unavailable", "Model API key is missing.");
      const question = { ...buildPrompt(maskedText), schema: ANSWER_SCHEMA };
      return readDetailed((retry) => askAdaption({ apiKey, model, fetch }, question, budget, retry), budget, retryBusy);
    },
  };
}
