import { ALWAYS_NEEDED, ANSWERS, DECISIONS, ONE_ITEM, PER_ITEM, SINGLE_VALUE, decisionsFor } from "./decisions";
import { locateAll } from "./quote";
import { checkSupport, clientDoesIt, overlaps, sentences } from "./support";
import type { Brief, ExtractedPoint, Item, ItemType, RejectedPoint, Span } from "./types";

const vague = ["modern", "simple", "clean", "asap", "quickly", "soon", "reasonable", "nice", "professional",
  "minimal", "minimalist", "sleek", "stylish", "elegant", "beautiful", "fast", "urgent", "affordable", "good",
  "basic", "user-friendly", "high quality", "as soon as possible", "within budget", "at the earliest"];
const filler = new Set("a an the and or it is be to of for in on with so as very really quite more just some something stuff things bit looking we i you they our my your want need needs should can could would please make build design do get done look looks keep prefer feel deliver finish style layout website web site page pages app project budget deadline price cost possible by time over relatively".split(" "));
const missingTitles: Partial<Record<ItemType, string>> = { content: "Content", deadline: "Deadline", approval: "Approval" };

function uniqueSpans(spans: Span[]): Span[] {
  return spans.filter((span, index) => spans.findIndex((other) => other.start === span.start && other.end === span.end) === index)
    .sort((a, b) => a.start - b.start || a.end - b.end);
}

function vagueSpans(span: Span): Span[] {
  return uniqueSpans(vague.flatMap((word) => locateAll(span.quote, word).map((match) => ({
    ...match, start: span.start + match.start, end: span.start + match.end,
  }))));
}

function onlyVague(span: Span, words: Span[]): boolean {
  if (!words.length) return false;
  const remainder = span.quote.split("");
  for (const word of words) remainder.fill(" ", word.start - span.start, word.end - span.start);
  const text = remainder.join("").normalize("NFC").toLowerCase();
  return !/[\p{N}]/u.test(text) && (text.match(/[\p{L}\p{M}]+/gu) ?? []).every((word) => filler.has(word));
}

/** A count with its unit, a file format, or the client's own test for "done". A range ("2-3 options") is still open. */
const measured = /(?<!\d\s*(?:-|–|to|or|se|ya)\s*)\b(?:\d+|one|two|three|four|five|six|ek|do|teen)\s+(?:\w+\s+)?(?:rounds?|revisions?|concepts?|options?|languages?|copies|months?|mahine|users?|versions?|variants?)\b|\b(?:svg|png|pdf|jpe?g|mp4|mov|psd|figma)\b|\bdone\s+means\b/iu;

interface Candidate {
  point: ExtractedPoint;
  span: Span;
  evidence: Span[];
  vagueWords: Span[];
  settled: string[];
  uncertainty?: string;
  /** The client hedged or corrected this, as opposed to only using vague words. */
  doubted?: boolean;
}

/** "Send photos on WhatsApp" names a channel, not how to order. A channel counts only beside the order itself. */
function answersTheWork(source: string, decisionId: string, evidence: Span): boolean {
  if (decisionId !== "ordering.how" || /\b(?:form|cart|checkout)\b/iu.test(evidence.quote)) return true;
  const ordering = /\b(?:order\w*|buy\w*|purchas\w*|shop\w*|mangwa\w*)\b/iu;
  const sentence = sentences(source).find((part) => overlaps(part, evidence))!;
  const own = sentence.quote.split(/;|\b(?:and|but|aur|lekin)\b/iu).find((part) => part.includes(evidence.quote)) ?? evidence.quote;
  return ordering.test(own) || ordering.test(sentence.quote) && !/\b(?:photos?|pictures?|images?|content|logo|files?|bills?|invoices?)\b/iu.test(own);
}

/** Text and photos are separate work, so a promise to send one says nothing about the other. */
function kinds(spans: Span[]): string[] {
  const words = { photos: /photo|picture|image|tasveer/iu, text: /\b(?:text|copy(?:writing)?|matn)\b/iu, content: /content/iu };
  return Object.entries(words).filter(([, word]) => spans.some(({ quote }) => word.test(quote))).map(([kind]) => kind);
}

function coversContent(group: Candidate[]): boolean {
  const answers = group.filter(({ settled }) => settled.includes("content.who")).flatMap(({ evidence }) => evidence.slice(1));
  if (answers.some((answer) => !kinds([answer]).length)) return true;
  const given = kinds(answers);
  const has = (kind: string) => given.includes(kind) || given.includes("content");
  return kinds(group.flatMap(({ evidence }) => evidence)).every((kind) => kind === "content" ? has("text") : has(kind));
}

/** A count "per week" does not say how many weeks. */
function openEnded(source: string, decisionId: string, evidence: Span): boolean {
  if (decisionId !== "social.count" && decisionId !== "video.length") return false;
  const sentence = sentences(source).find((part) => overlaps(part, evidence))!.quote;
  return /\b(?:per|a|every|each)\s+(?:week|month|day)\b|\b(?:weekly|monthly|daily)\b|\bhar\s+(?:hafte|mahine|din)\b/iu.test(sentence) &&
    !/\bfor\s+(?:\d+|one|two|three|four|five|six)\s+(?:days?|weeks?|months?)\b/iu.test(sentence);
}

/** A date that needs a question first: one not on the calendar, or the date of their event rather than of our work. */
function dateDoubt(source: string, span: Span): string | undefined {
  const sentence = sentences(source).find((part) => overlaps(part, span))!.quote;
  if (/\b(?:our|the|my)\s+(?:event|wedding|function|festival|exhibition|conference)\s+is\s+(?:on|by)\b/iu.test(sentence)) {
    return "This is the date of their event. They may need the work earlier.";
  }
  const month = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*";
  const found = new RegExp(`\\b(?:(\\d{1,2})(?:st|nd|rd|th)?[\\s-]+${month}|${month}\\s+(\\d{1,2}))\\b`, "iu").exec(span.quote);
  if (!found) return undefined;
  const day = Number(found[1] ?? found[4]);
  const index = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ").indexOf((found[2] ?? found[3])!.toLowerCase());
  return day > [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][index]! ? "That date is not on the calendar." : undefined;
}

/** "No UPI. Actually add UPI.": the same words twice, and the later request replaces the refusal. */
function stated(source: string, quote: string): Span | null {
  const all = locateAll(source, quote);
  const first = all[0];
  if (!first || checkSupport(source, first) !== "negated") return first ?? null;
  const last = all[all.length - 1]!;
  const asked = sentences(source).some((part) => overlaps(part, last) && /\b(?:add|need|want|actually|please|include|chahiye)\b/iu.test(part.quote));
  return asked && checkSupport(source, last) === "ok" ? last : first;
}

function assess(source: string, point: ExtractedPoint): Candidate | RejectedPoint {
  const span = stated(source, point.quote);
  if (!span) return { point, reason: "quote-not-found" };
  const support = checkSupport(source, span);
  if (support === "negated") return { point, reason: "negated" };
  if (clientDoesIt(source, span, point.type)) return { point, reason: "client-does-it" };

  const vagueWords = vagueSpans(span);
  const candidate: Candidate = { point, span, evidence: [span], vagueWords, settled: [] };
  if (support === "corrected") candidate.uncertainty = "The client later corrected this request.";
  else if (support === "hedged") candidate.uncertainty = "The client expressed uncertainty about this request.";
  else if (onlyVague(span, vagueWords)) candidate.uncertainty = "The client used only vague words to describe this request.";

  candidate.doubted = support !== "ok";
  const badDate = point.type === "deadline" ? dateDoubt(source, span) : undefined;
  if (badDate) {
    candidate.uncertainty = badDate;
    candidate.doubted = true;
    return candidate;
  }

  const ids = new Set(decisionsFor(point.type).map(({ id }) => id));
  for (const answer of point.settles) {
    if (!ids.has(answer.decisionId)) continue;
    const evidence = stated(source, answer.quote);
    if (evidence && ANSWERS[answer.decisionId]?.test(evidence.quote) && checkSupport(source, evidence) === "ok" && !onlyVague(evidence, vagueSpans(evidence)) &&
        answersTheWork(source, answer.decisionId, evidence) && !openEnded(source, answer.decisionId, evidence)) {
      candidate.settled.push(answer.decisionId);
      candidate.evidence.push(evidence);
    }
  }
  // "Files in SVG and PNG" or "2 rounds of changes" already says what the finished work is.
  if (point.type === "other" && support === "ok" && measured.test(span.quote) && !vagueWords.length) candidate.settled.push("other.done");
  // "A logo for print" says where it will be used, even when the extractor only saw "a logo".
  const sentence = sentences(source).find((part) => overlaps(part, span))!;
  const use = point.type === "logo" && support === "ok" ? /\blogos?\s+(?:for|on)\s+(?:print|sign\s?boards?|banners?|packaging)\b/iu.exec(sentence.quote) : null;
  if (use) {
    candidate.settled.push("logo.use");
    candidate.evidence.push({ start: sentence.start + use.index, end: sentence.start + use.index + use[0].length, quote: use[0] });
  }
  return candidate;
}

function merge(candidates: Candidate[]): [Candidate, ...Candidate[]][] {
  const groups: [Candidate, ...Candidate[]][] = [];
  for (const candidate of candidates) {
    const matching = groups.filter((group) => group.some(({ point, span }) =>
      point.type === candidate.point.type && (ONE_ITEM.includes(point.type) || overlaps(span, candidate.span))));
    const first = matching[0];
    if (!first) {
      groups.push([candidate]);
      continue;
    }
    first.push(candidate);
    for (const group of matching.slice(1)) {
      first.push(...group);
      groups.splice(groups.indexOf(group), 1);
    }
  }
  return groups;
}

/** The value without lead-in words, so "by 10 January" and "10 January" agree. */
function valueOf(item: Item): string {
  return item.evidence[0]!.quote.toLowerCase().replace(/\b(?:by|before|on|within|in|under|around|need|it|is|the|budget|deadline)\b|[^\p{L}\p{N}]/gu, "");
}

function decisionIds(type: ItemType): string[] {
  return decisionsFor(type).map(({ id }) => id);
}

function finalize(brief: Brief, inputItems: Item[]): Brief {
  const items = inputItems.map((item): Item => {
    if (item.condition) return { ...item, place: "clear-if", reason: "This item depends on your condition." };
    if (item.label === "missing" && (!item.answers?.length || item.openDecisions.length)) return { ...item, place: "waiting", reason: "The client request provides no evidence for this item." };
    if (item.label !== "confirmed" && (!item.answers?.length || item.openDecisions.length)) return { ...item, place: "waiting" };
    if (item.openDecisions.length) return { ...item, place: "waiting", reason: "This item still needs a decision." };
    // A stated date is clear as the client's wish. The reply repeats it as a wish and never agrees to it.
    if (item.type === "deadline") return { ...item, place: "clear", reason: "Their wish, not your promise. You confirm the date with the price." };
    return { ...item, place: "clear", reason: item.answers?.length ? "The client's answer settles this item."
      : "The client request settles every decision for this item." };
  });

  // Stable sorting preserves table order when priority and item count tie.
  const questions = DECISIONS.map((decision) => ({
    ...decision, options: [...decision.options],
    itemIds: items.filter((item) => item.openDecisions.includes(decision.id)).map(({ id }) => id),
  })).filter(({ itemIds }) => itemIds.length > 0)
    .sort((a, b) => b.rework - a.rework || b.itemIds.length - a.itemIds.length);
  const unused = sentences(brief.source).filter((part) =>
    !items.some(({ evidence }) => evidence.some((span) => overlaps(span, part))));
  return { ...brief, items, questions: questions.slice(0, 3), laterQuestions: questions.slice(3), unused };
}

export function buildBrief(source: string, points: readonly ExtractedPoint[]): Brief {
  const rejected: RejectedPoint[] = [];
  const candidates: Candidate[] = [];
  for (const point of points) {
    const result = assess(source, point);
    if ("reason" in result) rejected.push(result);
    else candidates.push(result);
  }

  const items = merge(candidates).map((group, index): Item => {
    const [first] = group;
    // The mention that settles most is the most useful title. A doubt anywhere keeps the whole item open.
    const best = [...group].sort((a, b) => Number(!!a.uncertainty) - Number(!!b.uncertainty) || b.settled.length - a.settled.length)[0]!;
    const doubt = group.find(({ doubted }) => doubted)?.uncertainty ?? best.uncertainty;
    const { type } = first.point;
    return {
      id: `client-${index + 1}`, type, title: best.point.title,
      label: doubt ? "unclear" : "confirmed", place: "waiting", origin: "client",
      evidence: uniqueSpans(group.flatMap(({ evidence }) => evidence)),
      vagueWords: uniqueSpans(group.flatMap(({ vagueWords }) => vagueWords)),
      openDecisions: decisionIds(type).filter((id) => !group.some(({ settled }) => settled.includes(id)) ||
        id === "content.who" && !coversContent(group)),
      reason: doubt ?? "The client request supports this item.",
    };
  });

  for (const type of SINGLE_VALUE) {
    const stated = items.filter((item) => item.type === type && item.label === "confirmed");
    if (new Set(stated.map((item) => valueOf(item))).size < 2) continue;
    for (const item of stated) {
      item.label = "unclear";
      item.openDecisions = decisionIds(type);
      item.reason = `The client gave different answers: ${stated.map(({ evidence }) => `“${evidence[0]!.quote}”`).join(" and ")}.`;
    }
  }

  for (const type of ALWAYS_NEEDED) {
    if (items.some((item) => item.type === type)) continue;
    items.push({
      id: `missing-${type}`, type, title: missingTitles[type] ?? type,
      label: "missing", place: "waiting", origin: "client", evidence: [], vagueWords: [],
      openDecisions: decisionIds(type), reason: "The client request provides no evidence for this item.",
    });
  }
  return finalize({ source, items: [], questions: [], laterQuestions: [], unused: [], rejected }, items);
}

type ItemChanges = Partial<Pick<Item, "title" | "type" | "openDecisions">> & { condition?: string | null };

export function editItem(brief: Brief, itemId: string, changes: ItemChanges): Brief {
  return finalize(brief, brief.items.map((item) => {
    if (item.id !== itemId) return item;
    const type = changes.type ?? item.type;
    const typeChanged = type !== item.type;
    const allowed = decisionIds(type);
    const open = changes.openDecisions ?? (typeChanged ? allowed : item.openDecisions);
    const { condition, ...rest } = item;
    const updated: Item = { ...rest, type, title: changes.title ?? item.title,
      openDecisions: allowed.filter((id) => open.includes(id)) };
    const nextCondition = changes.condition === undefined ? condition : changes.condition?.trim();
    if (nextCondition) updated.condition = nextCondition;
    if (typeChanged) delete updated.answers;
    if (typeChanged && updated.label !== "missing") {
      updated.label = "unclear";
      updated.reason = "The item type changed after the client request was assessed.";
    } else if (item.label === "confirmed" && item.openDecisions.some((id) => !updated.openDecisions.includes(id))) {
      updated.label = "unclear";
      updated.reason = "An open decision was removed without client evidence.";
    } else if (!nextCondition && condition && updated.label === "unclear") {
      updated.reason = item.origin === "user" ? "You added this item." : "The client request leaves this item unclear.";
    }
    return updated;
  }));
}

/** Decisions whose typed answer must contain a date or a number. */
const NEEDS_VALUE = new Set(["deadline.date", "budget.range", "video.length", "social.count"]);
const notAnAnswer = /^\W*(?:no|none|nope|nahi+n?|not\s+needed|don['’]?t\s+need\b.*|ok(?:ay)?|yes|sure|fine)\W*$|\b(?:not\s+sure|don['’]?t\s+know|no\s+idea|you\s+decide|up\s+to\s+you|your\s+call|whatever|anything|any|maybe|later|tbd|will\s+(?:tell|let)\s+you|dekhte|pata\s+nahi)\b/iu;

/** A wish about how it should feel, not a choice: "make it easy", "the usual way". */
const onlyAWish = /\b(?:eas(?:y|ier|iest)|usual|normal|standard|best|convenient|nothing\s+fancy|as\s+discussed|same\s+as|like\s+(?:others|everyone))\b/iu;

/** Whether an answer settles a decision. A tapped option does. A typed "soon" or "you decide" does not. */
export function settlesDecision(decisionId: string, text: string): boolean {
  const decision = DECISIONS.find(({ id }) => id === decisionId);
  const answer = text.trim();
  if (!decision || !/[\p{L}\p{N}]/u.test(answer)) return false;
  if (decision.options.includes(answer)) return true;
  const span = { start: 0, end: answer.length, quote: answer };
  if (notAnAnswer.test(answer) || onlyVague(span, vagueSpans(span)) || /\?\s*$/u.test(answer)) return false;
  const names = Boolean(ANSWERS[decisionId]?.test(answer));
  return names || (!NEEDS_VALUE.has(decisionId) && !onlyAWish.test(answer));
}

/** Record the client's answer. Items it settles cross the line; the label still describes the original message. */
function withoutSuggestion(brief: Brief, decisionId: string): Brief {
  if (brief.suggestions?.[decisionId] === undefined) return brief;
  const { [decisionId]: _, ...rest } = brief.suggestions;
  const { suggestions: __, ...without } = brief;
  return Object.keys(rest).length ? { ...without, suggestions: rest } : without;
}

/** The user's own idea. The decision stays open until the client agrees. */
export function suggestDecision(brief: Brief, decisionId: string, text: string | null): Brief {
  if (!text?.trim()) return withoutSuggestion(brief, decisionId);
  return { ...brief, suggestions: { ...brief.suggestions, [decisionId]: text.trim() } };
}

export function answerDecision(brief: Brief, decisionId: string, text: string): Brief {
  if (!settlesDecision(decisionId, text)) return brief;
  const open = brief.items.filter((item) => item.openDecisions.includes(decisionId));
  // The question sits under the first of these items on screen, so that is the one being answered.
  const answered = new Set(open.filter((item) => !PER_ITEM.includes(item.type) || item === open[0]).map(({ id }) => id));
  return finalize(withoutSuggestion(brief, decisionId), brief.items.map((item) => answered.has(item.id) ? {
    ...item,
    openDecisions: item.openDecisions.filter((id) => id !== decisionId),
    answers: [...(item.answers ?? []), { decisionId, text: text.trim() }],
  } : item));
}

export function withCondition(brief: Brief, itemId: string, condition: string): Brief {
  return editItem(brief, itemId, { condition });
}

export function addUserItem(brief: Brief, item: Pick<Item, "type" | "title"> & { condition?: string }): Brief;
export function addUserItem(brief: Brief, type: ItemType, title: string): Brief;
export function addUserItem(brief: Brief, item: (Pick<Item, "type" | "title"> & { condition?: string }) | ItemType, title = ""): Brief {
  const input = typeof item === "string" ? { type: item, title } : item;
  let number = 1;
  while (brief.items.some(({ id }) => id === `user-${number}`)) number++;
  const added: Item = {
    id: `user-${number}`, type: input.type, title: input.title, origin: "user", label: "unclear", place: "waiting",
    evidence: [], vagueWords: [], openDecisions: decisionIds(input.type), reason: "You added this item.",
  };
  if (input.condition?.trim()) added.condition = input.condition.trim();
  return finalize(brief, [...brief.items, added]);
}

export function removeItem(brief: Brief, itemId: string): Brief {
  return finalize(brief, brief.items.filter(({ id }) => id !== itemId));
}
