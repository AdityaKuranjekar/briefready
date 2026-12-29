/** Turns what was read into short nouns a checklist can carry. Every word is the client's, or names the kind of work. */
import { checkSupport } from "./support";
import type { Item, Span } from "./types";

const page = String.raw`(?:home|about(?: us)?|menu|contact(?: us)?|services|products|portfolio|gallery|faq|pricing|testimonials|blog)\b(?!\s+(?:up\s+)?forms?\b)(?:\s+page\b)?`;
const separator = String.raw`(?:\s*,\s*(?:(?:and|aur|&)\s+)?|\s+(?:and|aur|&)\s+)(?:(?:a|an|the)\s+)?`;
const pageList = new RegExp(String.raw`\b${page}(?:${separator}${page})+`, "giu");
const numberWords = "two three four five six seven eight nine ten".split(" ");

/** The pages the client listed by name. A page they refused is left out. */
export function pageNames(source: string, evidence: readonly Span[]): string[] {
  const names = new Map<string, string>();
  for (const span of evidence) {
    for (const list of span.quote.matchAll(pageList)) {
      for (const found of list[0].matchAll(new RegExp(page, "giu"))) {
        const start = span.start + list.index + found.index;
        const quote = found[0].replace(/\s+page$/iu, "");
        if (checkSupport(source, { start, end: start + quote.length, quote }) !== "ok") continue;
        names.set(quote.toLowerCase(), quote.charAt(0).toUpperCase() + quote.slice(1).toLowerCase());
      }
    }
  }
  return names.size > 1 ? [...names.values()] : [];
}

/** "4 pages" or "4 page ka", when they said how many. */
export function statedPages(source: string): number[] {
  return [...source.matchAll(/(?<![\d.,-])\b([2-9]|[1-9]\d|two|three|four|five|six|seven|eight|nine|ten)\s+(?:web\s?)?pages?\b/giu)]
    .map(([, count]) => Number(count) || numberWords.indexOf(count!.toLowerCase()) + 2);
}

const listed = (names: string[]) => names.slice(0, -1).join(", ") + " and " + names.at(-1);

/** A whole sentence, or an instruction, where a noun belongs. */
const sentenceLike = /^(?:it|we|i|they|customers?|people|users?|visitors?|need\w*|want\w*|please|can|could|should|would|there|also|build|make|create)\b|^(?:order|book|pay)\s+(?:online|from|a)\b/iu;
const asking = /^(?:(?:hi|hello|hey)\b[,!]?\s*)?(?:(?:it|we|i)\s+)?(?:(?:also\s+)?(?:need|needs|want|wants|would like)(?:\s+to\s+have)?|(?:please|can you|could you)(?:\s+(?:make|build|create|design|do))?|(?:build|make|create))\s+(?:(?:us|me)\s+)?(?:(?:a|an|the|some)\s+)?/iu;
const date = /\b(?:(by|before|on|within)\s+)?(\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\s+\d{4})?)/iu;
/** "Take it over from 1 March" says when work starts, not when it is due. "From 1 to 5 March" is a range, not a start. */
export const starts = (source: string, day: string): boolean => {
  const at = source.toLowerCase().indexOf(day.toLowerCase());
  return at > 0 && /\b(?:from|start(?:s|ing)?(?:\s+(?:on|from|by))?|begin(?:s|ning)?(?:\s+(?:on|from))?)\s+(?:the\s+)?$/iu.test(source.slice(0, at));
};
/** What they say they will send, up to where the sentence turns to something else. */
const theySend = /\b(?:we|i)(?:['’]ll| will| can| shall)\s+(?:also\s+)?(?:send|share|provide|supply|give)\s+(?:(?!\b(?:but|you)\b)[^.;!?\n])*/iu;
const assets = /\b(?:(?:menu|website)\s+)?(?:text|photos?|copy|content|images?|pictures?)\b/giu;

const nouns: Partial<Record<Item["type"], (said: string) => string>> = {
  pages: () => "Website",
  app: () => "App",
  ordering: (said) => /\bonline\b/iu.test(said) ? "Online ordering" : "Ordering",
  payments: (said) => /\bonline\b/iu.test(said) ? "Online payments" : "Payments",
  booking: (said) => /\bonline\b/iu.test(said) ? "Online booking" : "Bookings",
  form: (said) => /\bcontact\b/iu.test(said) ? "Contact form" : "Form",
  style: () => "Look and style",
};

export function readableTitle(item: Pick<Item, "type" | "title" | "label" | "openDecisions" | "evidence">, source: string): string {
  const { type, title, evidence } = item;
  const said = evidence.map(({ quote }) => quote).join(" ");
  if (type === "pages") {
    const names = item.openDecisions.includes("pages.list") ? [] : pageNames(source, evidence);
    const count = statedPages(source);
    // They said how many and not which: the number stays in sight.
    if (!pageNames(source, [{ start: 0, end: source.length, quote: source }]).length && count.length === 1) {
      return (sentenceLike.test(title) || /^pages?$/iu.test(title) ? "Website" : title) + ", " + count[0] + " pages";
    }
    if (names.length && count.includes(names.length)) return names.length + " pages: " + listed(names);
    if (names.length && (sentenceLike.test(title) || /^pages\b|\bpage\s*,/iu.test(title))) return "Pages: " + listed(names);
  }
  if (type === "content") {
    const sent = item.label === "confirmed" ? theySend.exec(said)?.[0] : undefined;
    const what = sent ? [...new Set([...sent.matchAll(assets)].map(([asset]) => asset.toLowerCase()))].join(" and ") : "";
    return what ? what.charAt(0).toUpperCase() + what.slice(1) + " from the client" : title;
  }
  if (type === "deadline") {
    const found = item.label === "confirmed" && (sentenceLike.test(title) || /^\d/u.test(title)) ? date.exec(said) : null;
    if (found && !found[1] && starts(source, found[2]!)) return "Start " + found[2];
    return found ? "Finish " + (found[1]?.toLowerCase() ?? "by") + " " + found[2] : title;
  }
  if (type === "approval" || type === "budget" || type === "hosting" || !sentenceLike.test(title)) return title;
  const noun = nouns[type]?.(said);
  if (noun) return noun;
  const rest = title.replace(asking, "").replace(/[.!?,;\s]+$/u, "");
  return rest ? rest.charAt(0).toUpperCase() + rest.slice(1) : title;
}

/** Drops a quote that another quote of the same item already shows in full. */
export function withoutRepeats(spans: Span[]): Span[] {
  const end = ({ start, quote }: Span) => start + quote.replace(/[.,;:!?।\s]+$/u, "").length;
  return spans.filter((span, at) => !spans.some((other, otherAt) => otherAt !== at &&
    other.start <= span.start && end(other) >= end(span) &&
    (other.start < span.start || end(other) > end(span) || otherAt < at)));
}

/** "No rush" and "ASAP" in one message cannot both be what they mean. */
export function timingClash(source: string): { hurry: Span; calm: Span } | undefined {
  const calm = /\b(?:no (?:rush|hurry|urgency)|not urgent|take your time|koi jaldi nahi|jaldi nahi)\b/iu.exec(source);
  if (!calm) return undefined;
  const rest = source.slice(0, calm.index) + " ".repeat(calm[0].length) + source.slice(calm.index + calm[0].length);
  const hurry = /\b(?:asap|as soon as possible|urgent(?:ly)?|quickly|jaldi|turant)\b/iu.exec(rest);
  const span = (found: RegExpExecArray) => ({ start: found.index, end: found.index + found[0].length, quote: found[0] });
  return hurry ? { hurry: span(hurry), calm: span(calm) } : undefined;
}

const term = String.raw`(?:online payments?|payments?(?: gateway)?|online orders?|online ordering|shopping cart|checkout|online booking|bookings?|appointments?|blog|gallery|login)`;
const refusal = new RegExp(String.raw`\b(?:no|without|skip|(?:do not|don['’]?t) (?:need|want|add))\s+(?:(?:an?|the|any|online)\s+){0,2}${term}\b|\b${term}\s+(?:(?:is|are)\s+)?(?:not (?:needed|required)|nahi+n?\s+chahiye|mat\b)`, "giu");

/** What they said they do not want, in their words. Something they ask for again later is not listed. */
export function outOfScope(source: string): string[] {
  return [...source.matchAll(refusal)].filter((found) => {
    const named = new RegExp(term, "iu").exec(found[0])![0];
    const later = source.slice(found.index + found[0].length);
    const again = later.toLowerCase().indexOf(named.toLowerCase());
    const start = found.index + found[0].length + again;
    return again < 0 || checkSupport(source, { start, end: start + named.length, quote: source.slice(start, start + named.length) }) !== "ok";
  }).map(([quote]) => quote);
}
