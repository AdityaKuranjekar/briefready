/** The money guard: each model call reserves its worst likely price first and is corrected from the token counts. */
import { ExtractionError, MAX_OUTPUT_TOKENS, type FetchLike } from "../extract/model";
import type { Counter } from "./counter";

/** USD per million tokens, paid tier list prices read on 2026-12-27 from https://aistudio.google.com/docs/pricing.
 *  Where a price rises on 2027-01-01 the higher one is used. A model not listed is charged the highest rate. */
const PRICES: Record<string, { input: number; output: number }> = {
  "gemini-3.5-flash-lite": { input: 0.3, output: 2.5 },
  "gemini-3.1-flash-lite": { input: 0.25, output: 1.5 },
  "gemini-3.6-flash": { input: 1.5, output: 7.5 },
  "gemini-3.8-flash": { input: 1.5, output: 7.5 },
};
const HIGHEST = { input: 1.5, output: 7.5 };
/** Credits per million tokens. Treating one credit as one US dollar is an assumption. */
export const ADAPTION_PRICE = { input: 0.06, output: 0.36 };
const DAY = 86_400_000;
export const SPEND_KEY = "spend";
/** Above what the 500-call daily cap should cost at list prices, so it only bites if something runs away. An estimate. */
export const DEFAULT_DAILY_BUDGET_USD = 3;

/** The least one call can be held at. With less than this left, every call is refused. */
export function smallestReservation(model: string, price = PRICES[model] ?? HIGHEST): number {
  return Math.ceil(MAX_OUTPUT_TOKENS * price.output);
}

export interface Usage { inputTokens: number; outputTokens: number; costUsd: number }

export class SpendError extends ExtractionError {
  readonly reason: "spend-ceiling" | "spend-unknown";

  constructor(reason: "spend-ceiling" | "spend-unknown") {
    super("unavailable", "The AI budget does not allow a call.");
    this.reason = reason;
  }
}

/** Amounts are counted in millionths of a dollar. A value that is not a number allows no spending. */
export function budgetMicroUsd(value: string | undefined): number {
  const dollars = value?.trim() ? Number(value) : DEFAULT_DAILY_BUDGET_USD;
  return Number.isFinite(dollars) && dollars > 0 ? Math.floor(dollars * 1_000_000) : 0;
}

function tokens(envelope: unknown): { input: number; output: number } | undefined {
  const { usageMetadata: usage, usage: chat } = (envelope ?? {}) as Record<"usageMetadata" | "usage", Record<string, unknown> | undefined>;
  const count = (value: unknown) => typeof value === "number" && value >= 0 ? value : 0;
  if (typeof chat?.prompt_tokens === "number") return { input: count(chat.prompt_tokens), output: count(chat.completion_tokens) };
  if (!usage || typeof usage.promptTokenCount !== "number") return undefined;
  return { input: count(usage.promptTokenCount), output: count(usage.candidatesTokenCount) + count(usage.thoughtsTokenCount) };
}

/** Wraps the model fetch. If the counter cannot be reached, no call is made: spending fails closed. */
export function meteredFetch(options: {
  fetch: FetchLike; counter: Counter; model: string; price?: { input: number; output: number };
  day: number; ceiling: number; onUsage: (usage: Usage) => void;
  /** For pictures: a picture costs a fixed number of tokens, however many bytes it has. */
  inputTokens?: number;
}): FetchLike {
  const { fetch, counter, day, ceiling, onUsage } = options;
  const price = options.price ?? PRICES[options.model] ?? HIGHEST;
  // Tokens times USD per million tokens is millionths of a dollar.
  const cost = (input: number, output: number) => Math.ceil(input * price.input + output * price.output);
  return async (input, init) => {
    const bytes = new TextEncoder().encode(String(init?.body ?? "")).length;
    const guess = options.inputTokens ?? Math.ceil(bytes / 3);
    const reserved = cost(guess, MAX_OUTPUT_TOKENS);
    let allowed: boolean;
    try {
      allowed = await counter.take(SPEND_KEY, day, ceiling, day + DAY, reserved);
    } catch {
      throw new SpendError("spend-unknown");
    }
    if (!allowed) throw new SpendError("spend-ceiling");
    // A call that throws may still be billed, so its reservation stays.
    const response = await fetch(input, init);
    let actual = 0;
    if (response.ok) {
      const answer = await response.clone().text().catch(() => undefined);
      let used: ReturnType<typeof tokens>;
      try { used = tokens(JSON.parse(answer ?? "")); } catch { used = undefined; }
      // Without token counts, charge for the bytes that went each way.
      actual = used ? cost(used.input, used.output)
        : answer === undefined ? reserved : cost(guess, Math.ceil(new TextEncoder().encode(answer).length / 3));
      if (used) onUsage({ inputTokens: used.input, outputTokens: used.output, costUsd: actual / 1_000_000 });
    }
    if (actual !== reserved) {
      await counter.take(SPEND_KEY, day, Number.MAX_SAFE_INTEGER, day + DAY, actual - reserved).catch(() => {});
    }
    return response;
  };
}
