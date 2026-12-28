import type { Brief, Item, Span } from "../engine/types";
import { displayLabel } from "../reply";
import { tasteFor, type ReplyLine } from "./state";

/** How one stretch of the client's message is drawn. */
export interface Mark {
  start: number; end: number;
  /** "asked": a question in the reply is about it. "vague": open to readings. "clear": it settles something. */
  kind: "asked" | "vague" | "clear";
  /** Positions in the reply, from 0, of the questions about these words. */
  questions: number[];
  items: string[];
}

export type Group = "confirmed" | "unclear" | "missing";
/** Which of the three groups of the brief a point is listed in. */
export function groupOf(item: Item): Group {
  const label = displayLabel(item);
  if (item.place !== "waiting" || label === "confirmed") return "confirmed";
  return label === "missing" ? "missing" : "unclear";
}

/** A question takes the colour of the point it asks about. Its number says which question it is. */
export function toneOf(brief: Brief, line: ReplyLine): Group | "none" {
  const ids = line.question?.itemIds ?? [];
  const item = brief.items.find(({ id }) => ids.includes(id));
  return item ? groupOf(item) : "none";
}

/** The words one question is about. None when they never mentioned the thing. */
export function phraseFor(brief: Brief, line: ReplyLine): Span | undefined {
  if (line.id === "also" && brief.also) {
    const start = brief.source.indexOf(brief.also.quote);
    return start < 0 ? undefined : { start, end: start + brief.also.quote.length, quote: brief.also.quote };
  }
  const question = line.question;
  if (!question) return undefined;
  if (question.about) return question.about;
  // An AI question whose words we cannot find is never pinned on other words.
  if (question.id.startsWith("extra-")) return undefined;
  const items = brief.items.filter(({ id }) => question.itemIds.includes(id));
  if (/\.reference$/.test(question.id)) {
    const taste = tasteFor(brief, question);
    if (taste) return taste;
    const vague = items.flatMap(({ vagueWords }) => vagueWords)[0];
    if (vague) return vague;
  }
  return items.find(({ evidence }) => evidence.length)?.evidence[0];
}

/** Their message cut into stretches. Only asked and vague words are marked; settled ones are underlined. */
export function marksFor(brief: Brief, lines: ReplyLine[]): Mark[] {
  const asked = lines.map((line) => phraseFor(brief, line));
  const vague = brief.items
    // "Quickly" stays vague beside a real date: the date is what counts, not the word.
    .filter(({ place, type }) => place === "waiting" || type === "deadline").flatMap(({ id, vagueWords }) => vagueWords.map((span) => ({ ...span, id })));
  // An open item's first quote names the thing itself; any further one is them settling part of it.
  const settled = brief.items.flatMap((item) => item.evidence
    .filter((_, at) => item.place !== "waiting" || displayLabel(item) === "confirmed" || at > 0)
    .map((span) => ({ ...span, id: item.id })));
  const evidence = brief.items.flatMap((item) => item.evidence.map((span) => ({ ...span, id: item.id })));
  const spans = [...evidence, ...vague, ...asked.filter((span) => span !== undefined)];
  const cuts = [...new Set([0, brief.source.length, ...spans.flatMap(({ start, end }) => [start, end])])].sort((a, b) => a - b);
  const marks: Mark[] = [];
  for (let at = 0; at < cuts.length - 1; at++) {
    const start = cuts[at]!, end = cuts[at + 1]!;
    const covers = (span: Span) => span.start <= start && span.end >= end;
    const questions = asked.flatMap((span, index) => span && covers(span) ? [index] : []);
    const items = [...new Set(evidence.filter(covers).map(({ id }) => id))];
    const kind = questions.length ? "asked" : vague.some(covers) ? "vague" : settled.some(covers) ? "clear" : null;
    if (!kind) continue;
    const last = marks.at(-1);
    if (last && last.end === start && last.kind === kind && last.questions.join() === questions.join()) {
      last.end = end;
      last.items = [...new Set([...last.items, ...items])];
    } else marks.push({ start, end, kind, questions, items });
  }
  return marks;
}
