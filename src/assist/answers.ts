import type { Span } from "../engine/types";
import { datePattern } from "./checks";
import { spanAt, split } from "./text";
import type { AnswerMatch, FoundAnswer, OpenQuestion } from "./types";

const unsure = /\?|\b(?:not sure|don['’]t know|do not know|no idea|idk|maybe|probably|not decided|later|will (?:tell|let|check|confirm|see)|let me|pata nahi\w*|dekhte|dekh ke|baad (?:mein|me))\b/iu;
const emptyWords = /^(?:yes|no|ok(?:ay)?|sure|fine|haan|nahi|thanks?|thank you|done|same|any(?:thing)?|whatever|you decide|up to you|sounds good|go ahead)$/iu;
const negated = /\b(?:not|don['’]t|do not|won['’]t|never|without|nahi)\b/iu;
const amount = /(?:(?:₹|\$|€|£|\b(?:rs\.?|inr))\s?)?(?<![\p{L}\p{N}])\d[\d,]*(?:\.\d+)?(?:\s?(?:-|to)\s?\d[\d,]*)?(?:\s?(?:k|lakhs?|thousand|rupees)\b)?/giu;
const currency = /₹|\$|€|£|\b(?:rs\.?|inr)\s?\d|\d\s?(?:rupees|k\b|lakh)/iu;
const platform = /\b(?:both )?(?:android|iphone|ios)(?: (?:and|&|aur) (?:android|iphone|ios))?\b|\bweb only\b/giu;
const payment = /\bpay(?:ment)? (?:online|on delivery)\b|\bcash on delivery\b|\bonline payments?\b|\bCOD\b/giu;
const contentFromThem = /\b(?:we|i)(?:['’]ll| will| can| shall) (?:send|provide|give|share|write|supply) (?:you )?(?:(?:the|all|our|my) )*(?:photos?|text|content|images?|pictures?)(?: and (?:the )?(?:text|photos?|content|images?))?\b|\b(?:photos?|text|content) (?:hum|main) (?:denge|dunga|doonga|bhejenge)\b/giu;
const language = "(?:english|hindi|marathi|gujarati|tamil|telugu|kannada|malayalam|bengali|punjabi|urdu|french|german|spanish|arabic|japanese|chinese)";
const languageList = new RegExp(`^(?:(?:in|into|to) )?(${language}(?:(?:\\s*,\\s*|\\s+(?:and|aur|&)\\s+)${language})*)(?: only| please)?$`, "iu");

/** Where in `piece` the answer to this question is written, if it plainly is. */
type Finder = (piece: string) => Span | undefined;

function only(piece: string, pattern: RegExp): Span | undefined {
  const matches = [...piece.matchAll(pattern)];
  if (matches.length !== 1) return undefined;
  return spanAt(piece, matches[0]!.index, matches[0]!.index + matches[0]![0].length);
}

const finders: Record<string, Finder> = {
  "budget.range": (piece) => /\b(?:budget|spend|afford)\b/iu.test(piece) || currency.test(piece) ? only(piece, amount) : undefined,
  "deadline.date": (piece) => /\b(?:ago|since|opened|started)\b/iu.test(piece) || !/\b(?:need|by|before|within|deadline|launch|chahiye|tak|date)\b/iu.test(piece)
    ? undefined : only(piece, datePattern),
  "payments.how": (piece) => only(piece, payment),
  "app.platform": (piece) => /\bor\b/iu.test(piece) ? undefined : only(piece, platform),
  "content.who": (piece) => only(piece, contentFromThem),
  "translation.languages": (piece) => {
    const list = languageList.exec(piece)?.[1];
    return list ? spanAt(piece, piece.indexOf(list), piece.indexOf(list) + list.length) : undefined;
  },
  "photo.count": (piece) => only(piece, /\b\d{1,4} (?:products?|items?|subjects?)\b/giu),
  "document.count": (piece) => only(piece, /\b\d{1,4} (?:slides?|pages?)\b/giu),
  "pages.list": (piece) => only(piece, /\b(?:one|single)[- ]page\b/giu),
};

/** The client typed "2. ...": it answers question two, if what follows fits that question. */
function fits(question: OpenQuestion, text: string): boolean {
  if (unsure.test(text)) return false;
  if (/^(?:yes|no|haan|nahi)$/iu.test(text)) return /^(?:do|does|is|are|have|has|will|can)\b/iu.test(question.ask) && !/\bor\b/iu.test(question.ask.split("?")[0]!);
  if (emptyWords.test(text)) return false;
  if (question.id === "budget.range") return /\d/u.test(text);
  if (question.id === "deadline.date") return text.search(datePattern) !== -1;
  if (question.id === "app.platform") return /\b(?:android|iphone|ios|web|both)\b/iu.test(text);
  if (question.id === "payments.how") return /\b(?:online|delivery|cash|cod|upi|card|both)\b/iu.test(text);
  if (/^How many\b/iu.test(question.ask)) return /\d|\b(?:one|two|three|four|five|six|ten)\b/iu.test(text);
  return true;
}

const trimmed = (source: string, start: number, end: number): Span => {
  while (start < end && /\s/u.test(source[start]!)) start++;
  while (end > start && /[\s.!,;]/u.test(source[end - 1]!)) end--;
  return spanAt(source, start, end);
};

function numbered(questions: readonly OpenQuestion[], answer: string): FoundAnswer[] | undefined {
  const lines = [...answer.matchAll(/^[ \t]*(\d{1,2})[.)][ \t]+(.+)$/gmu)];
  if (!lines.length) return undefined;
  return lines.flatMap((line) => {
    const question = questions[Number(line[1]) - 1];
    const end = line.index + line[0].length;
    const span = trimmed(answer, end - line[2]!.length, end);
    const repeated = lines.filter((other) => other[1] === line[1]).length > 1;
    return question && !repeated && span.quote && fits(question, span.quote) ? [{ id: question.id, answer: span.quote, ...span }] : [];
  });
}

function loose(questions: readonly OpenQuestion[], answer: string): FoundAnswer[] {
  const pieces = split(answer, /\r?\n|;|(?<!\b[Rr]s\.)(?<=[.!?।])\s+|,?\s+but\s+/gu)
    .filter(({ quote }) => !unsure.test(quote))
    .map((piece) => trimmed(answer, piece.start, piece.end));
  return questions.flatMap((question) => {
    const options = (question.options ?? []).filter((option) => option.includes(" ") && !/^(?:yes|no|i do)\b/iu.test(option));
    const hits = pieces.flatMap((piece) => {
      let span = finders[question.id]?.(piece.quote);
      for (const option of options) {
        const at = span ? -1 : piece.quote.toLowerCase().indexOf(option.toLowerCase());
        if (at !== -1) span = spanAt(piece.quote, at, at + option.length);
      }
      if (!span || negated.test(piece.quote.slice(0, span.start))) return [];
      return [spanAt(answer, piece.start + span.start, piece.start + span.end)];
    });
    // Two different answers in one reply means we do not know which one they meant.
    if (new Set(hits.map(({ quote }) => quote.toLowerCase())).size !== 1) return [];
    return [{ id: question.id, answer: hits[0]!.quote, ...hits[0]! }];
  });
}

/** Matches a client's follow-up to the open questions. Anything not plainly answered stays open. */
export function answersFound(openQuestions: readonly OpenQuestion[], clientAnswer: string): AnswerMatch {
  const found = numbered(openQuestions, clientAnswer) ?? loose(openQuestions, clientAnswer);
  const answered = new Set(found.map(({ id }) => id));
  return { found, open: openQuestions.map(({ id }) => id).filter((id) => !answered.has(id)) };
}
