import type { ExtractedPoint, ExtractionProposal, ReadingDetails } from "../engine/types";
import { mask, unmask, type MaskEntry } from "../privacy/mask";
import { visibleText } from "../privacy/readable";
import { classifyReading, messageView } from "./guard";
import { ExtractionError } from "./model";
import { locateQuote } from "../engine/quote";
import { checkDetails } from "./proposals";

type ExtractPoints = (maskedText: string) => Promise<ExtractedPoint[] | ExtractionProposal | RulesExtractionResult>;

export type ModelExtractor = { extract: ExtractPoints } | ExtractPoints;

export interface ExtractSafelyOptions {
  source: string;
  extractor?: ModelExtractor | null;
  rules: (source: string) => ExtractedPoint[];
}

/** `reading` is set only when no brief should be built. `work`, `questions` and `also` are checked already. */
export interface SafeExtractionResult extends ReadingDetails {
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

/** A model sometimes leaves out "by 20 January". What the rules can settle from exact words is kept. */
export function keepClearPoints(points: ExtractedPoint[], rulePoints: readonly ExtractedPoint[], source: string): ExtractedPoint[] {
  const missed = rulePoints.filter(({ type, settles }) => settles.length && settles.every(({ decisionId }) =>
    !points.some((point) => point.type === type && point.settles.some((entry) => entry.decisionId === decisionId && locateQuote(source, entry.quote)))));
  return [...points, ...missed];
}

function unmaskDetails(details: ReadingDetails, entries: readonly MaskEntry[]): ReadingDetails {
  const back = (text: string) => unmask(text, entries);
  return {
    ...(details.reading ? { reading: details.reading } : {}),
    ...(details.work ? { work: details.work.map(({ type, quote }) => ({ type, quote: back(quote) })) } : {}),
    ...(details.questions ? { questions: details.questions.map(({ decisionId, question, quote }) => ({ decisionId, question: back(question), ...(quote ? { quote: back(quote) } : {}) })) } : {}),
    ...(details.summary ? { summary: back(details.summary) } : {}),
    ...(details.also ? { also: { question: back(details.also.question), quote: back(details.also.quote) } } : {}),
  };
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
  // Hidden characters and planted instructions are removed before anything reads the message.
  const view = messageView(source);
  if (view.blocked) return { points: [], mode: "rules", reading: view.blocked };

  /** Code, not the model, decides whether there is a brief to build. */
  function decide(result: SafeExtractionResult, ground: readonly ExtractedPoint[], proposed: ReadingDetails = {}): SafeExtractionResult {
    // A model cannot turn a vague or rude message into a job. It may only help with work the code does not know.
    const byCode = classifyReading(view, ground);
    const reading = byCode.kind === "too-vague" || byCode.kind === "abusive"
      ? byCode : classifyReading(view, [...ground, ...result.points], proposed.reading);
    if (reading.kind !== "request") return { ...result, points: [], reading };
    const { reading: _, ...extras } = checkDetails(source, proposed);
    return { ...result, ...extras };
  }
  const fallback = (problem: string): SafeExtractionResult => {
    const points = rules(view.text);
    return decide({ points, mode: "rules", problem }, points);
  };

  if (!extractor) return fallback("No model extractor configured.");

  // The model sees the whole visible message, tagged as data. Its quotes are then checked against the cleaned one.
  const masked = mask(visibleText(source));
  try {
    const result = await invokeExtractor(extractor, masked.text);
    if (!Array.isArray(result) && "mode" in result) {
      const points = result.points.map((point) => unmaskPoint(point, masked.entries, result.mode));
      return decide({ ...result, points }, points);
    }
    const proposal = Array.isArray(result) ? { points: result } : result;
    const { points: proposedPoints, ...details } = proposal;
    const points = proposedPoints.map((point) => unmaskPoint(point, masked.entries, "ai"));
    const extras = unmaskDetails(details, masked.entries);
    const rulePoints = rules(view.text);
    if (!points.length && rulePoints.length) {
      return decide({ points: rulePoints, mode: "rules", problem: "The model found nothing; used local rules." }, rulePoints, extras);
    }
    return decide({ points: keepClearPoints(keepVagueWords(points, rulePoints), rulePoints, view.text), mode: "ai" }, rulePoints, extras);
  } catch (error) {
    return fallback(error instanceof ExtractionError ? error.message : "Model extraction failed; used local rules.");
  }
}
