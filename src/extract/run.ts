import type { ExtractedPoint } from "../engine/types";
import { mask, unmask, type MaskEntry } from "../privacy/mask";
import { ExtractionError } from "./model";

type ExtractPoints = (maskedText: string) => Promise<ExtractedPoint[] | RulesExtractionResult>;

export type ModelExtractor = { extract: ExtractPoints } | ExtractPoints;

export interface ExtractSafelyOptions {
  source: string;
  extractor?: ModelExtractor | null;
  rules: (source: string) => ExtractedPoint[];
}

export interface SafeExtractionResult {
  points: ExtractedPoint[];
  mode: "ai" | "rules";
  problem?: string;
}

export interface RulesExtractionResult extends SafeExtractionResult {
  mode: "rules";
}

const LINKING = new Set("a an the and or of for to in on by with from before after your our their client".split(" "));
const words = (text: string) => text.normalize("NFC").toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];

/** Titles reach the client's reply, so a model may only reuse words from its own quote.
 *  Otherwise "online orders" could be titled "Cart with online payment" and be promised. */
export function honestTitle(title: string, quote: string): string {
  const quoted = new Set(words(quote));
  const own = words(title);
  if (own.some((word) => !LINKING.has(word)) && own.every((word) => quoted.has(word) || LINKING.has(word))) return title.trim();
  const plain = quote.trim().replace(/[.,;:!?]+$/u, "");
  return plain.charAt(0).toUpperCase() + plain.slice(1);
}

/** A model sometimes skips "modern" or "ASAP". Our word list never does, so any vague word it left out is put back. */
export function keepVagueWords(points: ExtractedPoint[], rulePoints: readonly ExtractedPoint[]): ExtractedPoint[] {
  const quoted = points.map(({ quote }) => quote.toLowerCase());
  const missed = rulePoints.filter(({ type, quote, settles }) => !settles.length &&
    (type === "style" ? !quoted.some((text) => text.includes(quote.toLowerCase())) : type === "deadline" && !points.some((point) => point.type === "deadline")));
  return [...points, ...missed];
}

function unmaskPoint(
  point: ExtractedPoint,
  entries: readonly MaskEntry[],
  mode: SafeExtractionResult["mode"],
): ExtractedPoint {
  const quote = unmask(point.quote, entries);
  const title = unmask(point.title, entries);
  return {
    type: point.type,
    title: mode === "ai" ? honestTitle(title, quote) : title,
    quote,
    settles: point.settles.map((entry) => ({
      decisionId: entry.decisionId,
      quote: unmask(entry.quote, entries),
    })),
  };
}

function invokeExtractor(
  extractor: ModelExtractor,
  maskedText: string,
): ReturnType<ExtractPoints> {
  return typeof extractor === "function"
    ? extractor(maskedText)
    : extractor.extract(maskedText);
}

export async function extractSafely(
  options: ExtractSafelyOptions,
): Promise<SafeExtractionResult> {
  const { source, extractor, rules } = options;

  if (!extractor) {
    return {
      points: rules(source),
      mode: "rules",
      problem: "No model extractor configured.",
    };
  }

  const masked = mask(source);
  try {
    const result = await invokeExtractor(extractor, masked.text);
    if (!Array.isArray(result)) {
      return { ...result, points: result.points.map((point) => unmaskPoint(point, masked.entries, result.mode)) };
    }
    const points = result.map((point) => unmaskPoint(point, masked.entries, "ai"));
    const rulePoints = rules(source);
    if (!points.length && rulePoints.length) {
      return { points: rulePoints, mode: "rules", problem: "The model found nothing; used local rules." };
    }
    return { points: keepVagueWords(points, rulePoints), mode: "ai" };
  } catch (error) {
    const problem =
      error instanceof ExtractionError
        ? error.message
        : "Model extraction failed; used local rules.";
    return {
      points: rules(source),
      mode: "rules",
      problem,
    };
  }
}
