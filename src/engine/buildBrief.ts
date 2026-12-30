import { classifyReading, messageView } from "../extract/guard";
import { checkDetails } from "../extract/proposals";
import { readableSource } from "../privacy/readable";
import { ALWAYS_NEEDED, ANSWERS, DECISIONS, DECISION_PARTS, ONE_ITEM, PER_ITEM, SCOPE_ANSWERS, SINGLE_VALUE, decisionsFor, designFile, languageAnswer, platformAnswer, recurrence } from "./decisions";
import { hinglishParts, hinglishQuestions, isHinglish, soundsHinglish } from "./language";
import { locateAll } from "./quote";
import { clientBrings } from "./readback";
import { unanswered } from "./slots";
import { pageNames, readableTitle, starts, statedPages, timingClash, withoutRepeats } from "./titles";
import { questionTopics } from "./topics";
import { checkSupport, clientDoesIt, overlaps, sentences } from "./support";
import type { Brief, ExtractedPoint, Item, ItemType, Question, ReadingDetails, RejectedPoint, Span } from "./types";
import { deadlinePressure, isSubjectPoint, isTradeCare, relativeDeadline, requestedWork, workMentions } from "./work";

const vague = ["modern", "simple", "clean", "asap", "quickly", "soon", "reasonable", "nice", "professional",
  "minimal", "minimalist", "sleek", "stylish", "elegant", "beautiful", "fast", "urgent", "affordable", "good",
  "basic", "user-friendly", "high quality", "as soon as possible", "within budget", "at the earliest",
  "short", "long", "premium", "aesthetic", "classy", "jaldi", "sundar", "achha", "accha", "thoda", "kuch", "someone", "somewhere", "anywhere"];
const filler = new Set("a an the and or it is be to of for in on with so as very really quite more just some something stuff things bit looking we i you they our my your want need needs should can could would please make build design do get done look looks keep prefer feel deliver finish style layout website web site page pages app project budget deadline price cost possible by time over relatively".split(" "));
const missingTitles: Partial<Record<ItemType, string>> = { content: "Content", deadline: "Deadline", approval: "Approval", upkeep: "Updates after launch" };
const vagueDetail = /\b(?:short|long|nice|good|simple|premium|clean|modern|something|some|a few|somewhere|anywhere|wherever|someone|whatever|kuch|thoda|baad mein)\b/iu;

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

const CORRECTED = "The client later corrected this request.";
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

/** Check what a quoted detail refers to before using it to settle a decision. */
function answersTheWork(source: string, decisionId: string, evidence: Span): boolean {
  if (decisionId === "translation.scope") {
    const sentence = sentences(source).find((part) => overlaps(part, evidence))!.quote;
    return !/\b(?:etc|and more|among others|for example|such as)\b|\.{3}/iu.test(sentence);
  }
  if (decisionId === "photo.count") {
    const sentence = sentences(source).find((part) => overlaps(part, evidence))!.quote;
    return /\b(?:photo\w*|tasveer\w*|shoot\w*|capture|click|kheench\w*|khich\w*)\b/iu.test(sentence) ||
      /^[\s:;,.-]*(?:products?\s*:\s*)?(?:(?:about|around|roughly)\s+)?(?:\d+|\w+)\s+(?:different\s+)?(?:products?|items?|dishes|rooms?|SKUs?|people|models?|subjects?|log|cheezein)(?:\s+(?:in total|total))?[\s.,!]*$/iu.test(sentence.split(",")[0]!);
  }
  if (Object.hasOwn(belongs, decisionId) &&
      !belongs[decisionId]!(evidence.quote, sentences(source).find((part) => overlaps(part, evidence))!.quote)) return false;
  // “Send photos on WhatsApp” names a channel, not how to order.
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

/** A true quote can sit beside the wrong decision: "I will send the advance" says nothing about content. */
const belongs: Record<string, (evidence: string, sentence: string) => boolean> = {
  "budget.range": (evidence, sentence) => !/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/iu.test(evidence) &&
    (/[₹$£€]|\b(?:rs|inr|usd|rupees|lakh|lac|crore|budget|spend|price)\b|\d\s*k\b/iu.test(evidence) || /\b(?:budget|price range|spend)\b/iu.test(sentence)),
  "payments.how": (_, sentence) => /\b(?:pay\w*|paid|upi|razorpay|stripe|paypal|cod|cash|g\s?pay|paytm|checkout|bhugtan)\b/iu.test(sentence),
  "booking.how": (_, sentence) => /\b(?:book\w*|appointments?|reservations?|slots?|calendar|calendly|confirm\w*)\b/iu.test(sentence),
  "form.fields": (_, sentence) => /\b(?:forms?|fields?|enquir\w*|inquir\w*|ask\w*|collect\w*)\b/iu.test(sentence),
  "content.who": (_, sentence) => /\b(?:text|photos?|pictures?|images?|content|copy|matn|tasveer\w*|writ\w*|likh\w*|them|those|everything)\b/iu.test(sentence),
  "style.reference": (_, sentence) => /\b(?:like|look|style|design\w*|inspired|reference|similar|theme|jaisa)\b/iu.test(sentence),
  "logo.use": (_, sentence) => /\b(?:logos?|design\w*|brand\w*|posters?|flyers?|brochures?|labels?|banners?|packag\w*|use[ds]?|print\w*|sign\s?boards?|svg|png|pdf)\b/iu.test(sentence),
  "approval.who": (_, sentence) => /\b(?:approv\w*|sign[- ]?off|final\w*|manzoori)\b/iu.test(sentence) ||
    /\b(?:decid\w*|confirm\w*)\b/iu.test(sentence) && !/\b(?:book\w*|appointments?|orders?|reservations?)\b/iu.test(sentence),
  // "A schedule page" or "a menu card" does not say which pages there are: a count, or at least two names, does.
  // A bare "landing page" still leaves open what it should get visitors to do.
  "pages.list": (evidence) => /\b(?:one|single|1|(?:bas|sirf)\s+ek)[- ]page\b|\bone[- ]pager\b|\blanding page only\b/iu.test(evidence) ||
    (evidence.match(/\b(?:home|about|contact|menu|gallery|services|products|portfolio|faq|pricing|testimonials|blog)\b/giu)?.length ?? 0) > 1,
  "ordering.how": (_, sentence) => /\b(?:order\w*|buy\w*|purchas\w*|shop\w*|mangwa\w*|cart|checkout)\b/iu.test(sentence),
  "app.platform": (evidence, sentence) => /\b(?:android|ios|iphone|ipad|play\s?store|app\s?store|browser)\b/iu.test(evidence) || /\bapps?\b/iu.test(sentence),
};

/** A date that needs a question first: one not on the calendar, or the date of their event rather than of our work. */
function dateDoubt(source: string, span: Span): string | undefined {
  const sentence = sentences(source).find((part) => overlaps(part, span))!.quote;
  if (/\b(?:event|wedding|function|festival|exhibition|conference|launch|opening)\s+(?:(?:is|will be|takes place)\s+(?:(?:on|by)\b|(?=\d))|on\s+\d)|\bwe\s+(?:open|launch)\s+(?:on\s+)?\d/iu.test(sentence)) {
    return "This is the date of their event. They may need the work earlier.";
  }
  const month = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*";
  const found = new RegExp(`\\b(?:(\\d{1,2})(?:st|nd|rd|th)?[\\s-]+${month}|${month}\\s+(\\d{1,2}))\\b`, "iu").exec(span.quote);
  if (!found) return relativeDeadline.test(span.quote) ? "The client gave a relative deadline. It needs a calendar date." : undefined;
  if (starts(source, found[0])) return "This is when they want it to start. They did not say when it is due.";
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

function assess(source: string, point: ExtractedPoint, mentions: ReturnType<typeof workMentions>): Candidate | RejectedPoint {
  const first = stated(source, point.quote);
  const isSubject = (span: Span) => isSubjectPoint(point.type, span, mentions);
  const span = first && isSubject(first)
    ? locateAll(source, point.quote).find((match) => !isSubject(match) && checkSupport(source, match) === "ok") ?? first
    : first;
  if (!span) return { point, reason: "quote-not-found" };
  const support = checkSupport(source, span);
  if (support === "negated") return { point, reason: "negated" };
  if (clientDoesIt(source, span, point.type)) return { point, reason: "client-does-it" };
  if (isSubject(span) || (point.type === "upkeep" && isTradeCare(source, span))) return { point, reason: "subject" };

  const vagueWords = vagueSpans(span);
  const candidate: Candidate = { point, span, evidence: [span], vagueWords, settled: [] };
  if (support === "corrected") candidate.uncertainty = CORRECTED;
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
    if (!ids.has(answer.decisionId) || Object.hasOwn(DECISION_PARTS, answer.decisionId)) continue;
    const evidence = stated(source, answer.quote);
    if (evidence && ANSWERS[answer.decisionId]?.test(evidence.quote) && checkSupport(source, evidence) === "ok" && !onlyVague(evidence, vagueSpans(evidence)) &&
        !(SCOPE_ANSWERS[answer.decisionId] && vagueDetail.test(evidence.quote)) &&
        answersTheWork(source, answer.decisionId, evidence)) {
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

/** An exact match can fill in an adjacent job, or a single matching job when given separately. */
function scopedMatches(
  source: string, group: Candidate[], groups: Candidate[][], work: ReadonlySet<ItemType>,
  pattern: RegExp, accepts: (span: Span) => boolean,
): Span[] {
  const type = group[0]!.point.type;
  const sameTrade = groups.filter(([candidate]) => candidate!.point.type === type);
  /** Footage is only ever video work and captions only posts, so another job in the sentence cannot claim them. */
  const ownWords = (text: string) => type === "video" && /\b(?:footage|clips?)\b/iu.test(text) || type === "social" && /\bcaptions?\b/iu.test(text);
  return sentences(source).flatMap((part) => {
    const competing = groups.filter((job) => job !== group && work.has(job[0]!.point.type) &&
      job.some(({ span }) => overlaps(span, part)));
    const local = group.filter(({ span }) => overlaps(span, part));
    if (!local.length && (sameTrade.length !== 1 || competing.length && !ownWords(part.quote))) return [];
    return [...part.quote.matchAll(new RegExp(pattern.source, pattern.flags + "g"))].flatMap((answer) => {
      const start = part.start + answer.index;
      const span = { start, end: start + answer[0].length, quote: answer[0] };
      const distance = (job: Candidate[]) => Math.min(...job.filter((entry) => overlaps(entry.span, part))
        .map((entry) => Math.max(entry.span.start - span.end, span.start - entry.span.end, 0)));
      if (!(sameTrade.length === 1 && ownWords(span.quote)) && competing.some((job) => distance(job) <= distance(group))) return [];
      return checkSupport(source, span) === "ok" && accepts(span) ? [span] : [];
    });
  });
}

/** A detail in its own sentence can fill in a single matching job. When there are several jobs
 *  of that type, require the detail beside the deliverable to avoid applying it to all of them. */
function addScopeEvidence(source: string, groups: [Candidate, ...Candidate[]][], work: ReadonlySet<ItemType>): void {
  for (const group of groups) {
    const first = group[0];
    const type = first.point.type;
    if (group.every(({ doubted }) => doubted)) continue;
    for (const { id } of decisionsFor(type)) {
      const pattern = SCOPE_ANSWERS[id];
      if (!pattern || group.some(({ settled }) => settled.includes(id))) continue;
      const [span] = scopedMatches(source, group, groups, work, pattern,
        (evidence) => !vagueSpans(evidence).length && !vagueDetail.test(evidence.quote) && answersTheWork(source, id, evidence));
      if (!span) continue;
      first.settled.push(id);
      first.evidence.push(span);
    }
  }
}

const partQuestions: Record<string, Record<string, string>> = {
  "video.length": { count: "How many videos do you need?", length: "How long should each video be?" },
  "writing.length": { count: "How many pieces do you need?", length: "How long should each piece be?" },
  "social.count": { count: "How many posts do you need?", platforms: "Which platforms are the posts for?", run: "How many weeks or months should the posts run for?" },
};

function compoundDecisions(source: string, group: Candidate[], groups: Candidate[][], work: ReadonlySet<ItemType>): Record<string, string[]> {
  const first = group[0]!;
  const open: Record<string, string[]> = {};
  if (group.some(({ doubted }) => doubted)) return open;
  for (const { id } of decisionsFor(first.point.type)) {
    const parts: Record<string, RegExp> | undefined = Object.hasOwn(DECISION_PARTS, id)
      ? DECISION_PARTS[id as keyof typeof DECISION_PARTS] : undefined;
    if (!parts) continue;
    const recurring = id === "social.count" && scopedMatches(source, group, groups, work, recurrence, () => true).length > 0;
    const required = Object.keys(parts).filter((part) => part !== "run" || recurring);
    const missing = required.filter((part) => {
      const [matched] = scopedMatches(source, group, groups, work, parts[part]!, (span) => {
        const sentence = sentences(source).find((line) => overlaps(line, span))!;
        const lead = source.slice(sentence.start, span.start).split(/[,;]|\b(?:and|but|aur|lekin)\b/iu).at(-1)!;
        if (/\b(?:(?:i|we)\s+(?:already\s+)?(?:have|made)|(?:i|we)(?:['’]ll| will)\s+(?:send|provide|share|supply)|existing|old|previous)\b/iu.test(lead)) return false;
        if (part !== "count") return true;
        // “Do 30-second reels” can be an instruction or the number two.
        return !/^do\b/iu.test(span.quote) || /\b(?:bana|bna|chah(?:i)?ye|kar do|karo)\b/iu.test(sentence.quote) ||
          /\b(?:need|want|chah(?:i)?ye|bana|bna|around|about|roughly|approx(?:imately)?)\b/iu.test(lead);
      });
      if (matched && !group.some(({ evidence }) => evidence.some(({ start, end }) =>
        start <= matched.start && end >= matched.end))) first.evidence.push(matched);
      return !matched;
    });
    if (!missing.length) first.settled.push(id);
    else if (missing.length !== required.length || recurring) open[id] = missing;
  }
  return open;
}

/** The value without lead-in words, so "by 10 January" and "10 January" agree. */
function valueOf(item: Item): string {
  return item.evidence[0]!.quote.toLowerCase().replace(/\b(?:by|before|on|within|in|under|around|need|it|is|the|budget|deadline)\b|[^\p{L}\p{N}]/gu, "");
}

function decisionIds(type: ItemType): string[] {
  return decisionsFor(type).map(({ id }) => id);
}

/** A date settles when. A hurry word beside it stays in sight, but it is not a second deadline. */
function settleTiming(source: string, items: Item[]): void {
  const hurried = /^(?:asap|as soon as possible|urgent(?:ly)?|quickly|soon|jaldi|turant)\W*$/iu;
  const dated = items.filter((item) => item.type === "deadline" && item.label === "confirmed" && !item.openDecisions.length);
  if (dated.length === 1) {
    const [date] = dated as [Item];
    for (const item of [...items]) {
      if (item.type !== "deadline" || item === date || item.reason !== "The client used only vague words to describe this request." ||
          !item.evidence.every(({ quote }) => hurried.test(quote))) continue;
      date.evidence = [...date.evidence, ...item.evidence];
      date.vagueWords = [...date.vagueWords, ...item.vagueWords];
      items.splice(items.indexOf(item), 1);
    }
    return;
  }
  const clash = dated.length ? undefined : timingClash(source);
  if (!clash) return;
  // "By Friday" is a real day. Rush words that disagree never remove it.
  const names = (item: Item) => item.evidence.some(({ quote }) => /\d/u.test(quote) || relativeDeadline.test(quote));
  if (items.some((item) => item.type === "deadline" && names(item))) return;
  for (const item of [...items]) {
    if (item.type === "deadline") items.splice(items.indexOf(item), 1);
  }
  items.push({
    id: "client-timing", type: "deadline", title: `“${clash.hurry.quote}” or “${clash.calm.quote}”`, label: "unclear", place: "waiting",
    origin: "client", evidence: [clash.hurry, clash.calm].sort((a, b) => a.start - b.start), vagueWords: [clash.hurry],
    openDecisions: decisionIds("deadline"), reason: `The client gave different answers: “${clash.hurry.quote}” and “${clash.calm.quote}”.`,
  });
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

  const website = items.some(({ type }) => type === "pages");
  const logo = items.some(({ type, evidence }) => type === "logo" && evidence.some(({ quote }) => /\blogos?\b/iu.test(quote)));
  const hasAssetsQuestion = items.some(({ openDecisions }) => openDecisions.includes("content.who"));
  const urgent = hasAssetsQuestion && deadlinePressure.test(brief.source);
  const dates = [...new Set(items.filter(({ type, openDecisions }) => type === "deadline" && openDecisions.includes("deadline.date"))
    .flatMap(({ evidence }) => evidence.map(({ quote }) => relativeDeadline.exec(quote)?.[0])).filter(Boolean))];
  const dateQuestion = dates.length !== 1 ? undefined : isHinglish(brief.source) ? "Aapne “" + dates[0] + "” likha hai. Exact date kya hai?"
    : "You said “" + dates[0] + "”. Which date is that?";
  const priority = ({ id, rework }: { id: string; rework: number }) => {
    if (id === "deadline.date" && (dateQuestion || mixedTiming)) return 3;
    if (id === "deadline.date" && urgent) return 2.5;
    // The look is settled after the date, which changes what the job costs.
    if (id === "style.reference") return website ? 1.5 : 1;
    // Who says yes does not change the price.
    if (id === "approval.who") return 0.5;
    // Upkeep is priced apart, month by month, so it never takes the place of a question about the build.
    if (id === "upkeep.who") return 0.25;
    return rework;
  };
  const hindi = isHinglish(brief.source);
  const goalPage = items.some(({ type, evidence }) => type === "pages" && evidence.some(({ quote }) => /\blanding page\b/iu.test(quote))) &&
    !/\b(?:home|about|contact|menu|gallery|services)\b/iu.test(brief.source);
  const sending = clientBrings(brief.source).send.join(" ");
  const photos = /photo|picture|image/iu.test(sending), words = /\btext\b|copy/iu.test(sending);
  // They have already said who sends one of the two, so only the other is asked.
  const rest = hindi || photos === words ? undefined
    : photos ? "Will you send the text too, or should I write it?" : "Will you send the photos too, or should I arrange them?";
  const eventDay = items.some(({ type, reason }) => type === "deadline" && reason.startsWith("This is the date of their event"))
    ? /\b\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*/iu.exec(brief.source)?.[0] : undefined;
  const beforeEvent = eventDay && !hindi ? "What date do you need it by, ahead of " + eventDay + "?" : undefined;
  // Two different answers in one message: say so, rather than ask as if they had not answered.
  const clash = (type: ItemType) => items.filter((item) => item.type === type && item.reason.startsWith("The client gave different answers"));
  const clashing = [...new Set(clash("deadline").map(({ evidence }) =>
    /\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*/iu.exec(evidence[0]!.quote)?.[0]).filter(Boolean))];
  const twoDates = clashing.length > 1
    ? hindi ? "Aapne " + clashing.join(" aur ") + " dono likha hai. Kaunsi date pakki hai?"
      : "You mentioned " + clashing.join(" and ") + ". Which date should I plan for?" : undefined;
  const rush = items.some(({ id }) => id === "client-timing") ? timingClash(brief.source) : undefined;
  const mixedTiming = !rush ? undefined
    : hindi ? `Aapne “${rush.hurry.quote}” aur “${rush.calm.quote}” dono likha hai. Koi date hai kya?`
      : `You said “${rush.hurry.quote}” and also “${rush.calm.quote}”. Is there a date you need it by?`;
  // They said how many pages and not which ones, so only the names are asked.
  const count = statedPages(brief.source);
  const whichPages = count.length !== 1 || pageNames(brief.source, [{ start: 0, end: brief.source.length, quote: brief.source }]).length ? undefined
    : hindi ? `Aapne ${count[0]} pages likha hai. Unmein kya kya chahiye?` : `You mentioned ${count[0]} pages. Which ones do you want?`;
  const twoBudgets = !clash("budget").length ? undefined
    : hindi ? "Budget ke do amount aaye hain. Kaunsa maan kar chaloon?" : "You mentioned two budgets. Which one should I plan for?";
  const repeatJob = items.some(({ type, title }) => type === "other" && /earlier work$/u.test(title));
  // One printed piece is asked about by name: "the flyer", not "the design".
  const pieces = new Set(brief.source.toLowerCase().match(/\b(?:poster|flyer|brochure|banner|pamphlet)(?=s?\b)/gu) ?? []);
  const piece = pieces.size === 1 ? [...pieces][0] : undefined;
  // Stable sorting preserves table order when priority and item count tie.
  const fixed = new Set<string>();
  const notAsked: Record<string, string> = {};
  const candidates = DECISIONS.flatMap((decision): Question[] => {
    const pending = items.filter((item) => item.openDecisions.includes(decision.id));
    const parts = partQuestions[decision.id];
    const needed = parts && Object.keys(parts).filter((part) => pending.some((item) =>
      item.questionParts?.[decision.id]?.includes(part) ?? part !== "run"));
    const narrower = needed && pending.some((item) => item.questionParts?.[decision.id])
      ? needed.map((part) => parts[part]).join(" ") : undefined;
    const ask = decision.id === "deadline.date" ? mixedTiming ?? dateQuestion ?? beforeEvent ?? twoDates
      : decision.id === "budget.range" && twoBudgets ? twoBudgets
      : decision.id === "pages.list" && whichPages ? whichPages : narrower;
    // The model words only what the client reads. A date or an amount that clashes keeps our words.
    if (ask && ask !== narrower) fixed.add(decision.id);
    const proposed = fixed.has(decision.id) ? undefined : brief.questionWording?.find(({ decisionId }) => decisionId === decision.id)?.question;
    const worded = proposed && (!hindi || soundsHinglish(proposed)) ? proposed : undefined;
    const fitted = decision.id === "pages.list" && goalPage ? (hindi
        ? "Page par visitor kya kare: aapko message, booking, ya khareedari?"
        : "What should visitors do on the page: message you, book, or buy?")
      : decision.id === "content.who" ? rest
      : decision.id === "other.done" && repeatJob ? (hindi ? "Pichli baar se kuch badalna hai?" : "Has anything changed since last time?")
      : piece && !hindi && !logo ? pieceQuestions[decision.id]?.(piece) : undefined;
    const written = !hindi ? undefined : needed && narrower
      ? needed.map((part) => hinglishParts[decision.id]![part]).join(" ") : hinglishQuestions[decision.id];
    const question = {
      ...decision,
      ...(decision.id === "style.reference" && !website ? { question: "What look do you like?", ask: "Is there a design whose look you like? A name or a link is enough." } : {}),
      ...(decision.id === "logo.use" && !logo ? { question: "Where will the design be used?", ask: "Where will you use the design: online, in print, or somewhere else?" } : {}),
      ...(decision.id === "logo.reference" && !logo ? { question: "Which designs or brands do you like?", ask: "Are there any designs or brands you like? A name or a link is enough." } : {}),
      ...(ask ? { question: ask, ask } : {}),
      ...(fitted ? { ask: fitted } : {}),
      ...(written && !fitted && !fixed.has(decision.id) ? { ask: written } : {}),
      ...(worded ? { ask: worded } : {}),
      options: [...decision.options],
      itemIds: pending.map(({ id }) => id),
    };
    if (!pending.length) return [];
    // What the message already states is not asked. An item the user added is theirs to ask about.
    if (fixed.has(decision.id) || pending.every(({ origin }) => origin === "user")) return [question];
    const still = unanswered(question.ask, brief.source);
    if (still) return [{ ...question, ask: still }];
    notAsked[decision.id] = question.question;
    return [];
  }).sort((a, b) => priority(b) - priority(a) || b.itemIds.length - a.itemIds.length);
  const { questions, laterQuestions, also } = choose(brief, items, candidates, fixed);
  const unused = sentences(brief.source).filter((part) =>
    !items.some(({ evidence }) => evidence.some((span) => overlaps(span, part))));
  return { ...brief, items, questions, laterQuestions, ...(brief.also ? { also } : {}), ...(Object.keys(notAsked).length ? { notAsked } : {}), unused };
}

/** Nothing but the things every job has: we do not know what they want made. */
const unknownJob = (items: Item[]) => items.every((item) => item.origin === "client" && ["content", "deadline", "approval", "budget", "style"].includes(item.type));
/** Questions that fit any job, asked when we cannot write better ones. */
const anyJob = {
  english: { done: "What would you like to have at the end?", like: "Is there an example you like? A link or a photo is enough." },
  hinglish: { done: "Aakhir mein aapko kya chahiye?", like: "Koi example hai jo aapko pasand ho? Link ya photo kaafi hai." },
};
/** Who checks or approves does not change the price, so we never add these ourselves. */
const neverAsked = new Set(["approval.who", "writing.reviewer", "translation.reviewer"]);
const isOwn = (id: string) => /^(?:extra|open)-/u.test(id);

function ownQuestion(items: Item[], source: string, id: string, ask: string, quote?: string): Question {
  const span = quote ? locateAll(source, quote)[0] : undefined;
  const item = items.find(({ evidence }) => span && evidence.some((part) => overlaps(part, span))) ??
    items.find(({ evidence }) => evidence.length) ?? items[0];
  return { id, type: item?.type ?? "other", question: ask, ask, why: quote ? `This one is about “${quote}”, which they mentioned.` : "It helps you price the job.",
    options: [], rework: 2, itemIds: item ? [item.id] : [], ...(span ? { about: span } : {}) };
}

/** At most three. The model's come first, in its order; ours are added for a rush, a date or an amount that needs one, or to reach two. */
function choose(brief: Brief, items: Item[], candidates: Question[], fixed: ReadonlySet<string>) {
  const hindi = isHinglish(brief.source);
  const fromModel = brief.questionWording !== undefined;
  const answered = new Set(items.flatMap(({ answers }) => (answers ?? []).map(({ decisionId }) => decisionId)));
  const settled = (pattern: RegExp, type: ItemType, id: string, ask: string) =>
    pattern.test(ask) && items.some((item) => item.type === type && !item.openDecisions.includes(id));
  // Until we know how customers order, asking about payment or a system for it is too early.
  const orderOpen = candidates.some(({ id }) => id === "ordering.how");
  const site = items.some(({ type }) => type === "pages");
  const early = (id: string, ask: string) => orderOpen && id !== "ordering.how" && /\b(?:pay\w*|orders?|ordering)\b/iu.test(ask) ||
    // Every website needs a domain. It never takes the place of a question about what they wrote.
    site && /\b(?:domain|hosting)\b/iu.test(ask) && !/\b(?:domain|hosting)\b/iu.test(brief.source);
  const own = (brief.questionWording ?? []).flatMap(({ decisionId, question, quote }, index): Question[] => {
    if (hindi && !soundsHinglish(question)) return [];
    // "Which sections or features?" is our pages question in other words. It is asked once.
    const samePages = site && decisionId === "new" && /\b(?:pages?|sections?)\b/iu.test(question);
    const listed = candidates.find(({ id }) => id === (samePages ? "pages.list" : decisionId));
    if (neverAsked.has(decisionId) || early(decisionId, question)) return [];
    if (listed) return [listed];
    const decision = DECISIONS.find(({ id }) => id === decisionId);
    // A decision the brief has already settled is not asked again in other words.
    if (!quote || decision && items.some(({ type }) => type === decision.type) ||
        settled(/\b(?:what date|which date|by when|deadline|kab tak)\b/iu, "deadline", "deadline.date", question) ||
        settled(/\bbudget\b/iu, "budget", "budget.range", question)) return [];
    const still = unanswered(question, brief.source);
    return still && !answered.has("extra-" + index) && items.length ? [ownQuestion(items, brief.source, "extra-" + index, still, quote)] : [];
  });
  const ahead = own.filter((question, index) => own.findIndex(({ id }) => id === question.id) === index).slice(0, 3);
  // "ASAP" is not a date, and a rush changes the price, so it is always asked about.
  const rush = fromModel && /\b(?:asap|urgent(?:ly)?|quickly|soon|jaldi|turant)\b/iu.test(brief.source) &&
    !ahead.some(({ ask }) => /\b(?:when|by what|what date|which date|kab)\b/iu.test(ask.replace(/\bwhen you say\b/iu, "")));
  const must = candidates.filter(({ id }) => fixed.has(id) || rush && id === "deadline.date");
  // Three things change a price more than anything else and are easy to miss. If they named one and the model did
  // not ask about it, we do. If it did, its question goes first, so adding a date never pushes it out. In every other trade the model's own questions fit better than ours.
  const newLogo = !/\b(?:animat\w*|have (?:the|a|our|my) logo|logo files?|existing logo)\b/iu.test(brief.source);
  const costly = !fromModel ? undefined : ["ordering.how", "payments.how", "booking.how", ...(newLogo ? ["logo.use"] : [])]
    .map((wanted) => candidates.find(({ id }) => id === wanted))
    .find((question) => question && items.some(({ id, evidence }) => question.itemIds.includes(id) && evidence.length > 0));
  const asked = costly && ahead.findIndex((question) => question === costly || questionTopics[costly.id]?.test(question.ask));
  const first = costly && (asked! >= 0 ? ahead.splice(asked!, 1)[0]! : costly);
  // For a logo the look is the job, so "bold" is asked about before file formats.
  const look = first && newLogo && /\b(?:bold|modern|minimal\w*|premium|classy|playful|elegant|simple|clean|catchy|unique|creative)\b/iu.exec(brief.source)?.[0];
  if (look && !ahead.some(({ id, ask }) => id === "logo.reference" || ask.toLowerCase().includes(look.toLowerCase()))) {
    const about = candidates.find(({ id }) => id === "logo.reference");
    if (about) ahead.unshift(about);
  }
  ahead.sort((a, b) => Number(b.id === "logo.reference") - Number(a.id === "logo.reference"));
  const added = must.filter((question) => !ahead.includes(question) && question !== first).slice(0, first ? 2 : 3);
  const picked = [...(first ? [first] : []), ...ahead.slice(0, 3 - added.length - (first ? 1 : 0)), ...added];

  const unknown = unknownJob(items) && brief.source.trim().length > 0;
  let filler: Question[];
  if (unknown) {
    const words = anyJob[hindi ? "hinglish" : "english"];
    const done = ownQuestion(items, brief.source, "open-done", words.done);
    const like = ownQuestion(items, brief.source, "open-like", words.like);
    const date = candidates.find(({ id }) => id === "deadline.date");
    filler = [done, ...(date ? [date] : []), like].filter(({ id }) => !answered.has(id));
  } else if (fromModel) {
    // The date suits any job. After it, only what belongs to work they asked for and changes the price.
    const site = /\b(?:web\s?sites?|sites?|landing|app)\b/iu.test(brief.source);
    const fits = ({ id, itemIds }: Question) => !neverAsked.has(id) && !/^(?:budget\.range|hosting\.who)$/u.test(id) &&
      (!/^logo\.(?:exists|reference)$/u.test(id) || /\b(?:logos?|brand\w*)\b/iu.test(brief.source)) &&
      (id === "content.who" ? site : items.some((item) => itemIds.includes(item.id) && (item.evidence.length > 0 || item.origin === "user")));
    filler = [...candidates.filter(({ id }) => id === "deadline.date"), ...candidates.filter((question) => question.id !== "deadline.date" && fits(question))];
  } else {
    // Who says yes is asked only when there is nothing else to ask.
    filler = candidates.some(({ id }) => id !== "approval.who") ? candidates.filter(({ id }) => id !== "approval.who") : candidates;
  }
  const enough = fromModel ? 2 : 3;
  for (const question of filler) {
    if (picked.length >= enough) break;
    if (!picked.some(({ id }) => id === question.id)) picked.push(question);
  }
  // The model's fourth is offered to the user, never put in the reply by us.
  const extra = brief.also && unanswered(brief.also.question, brief.source);
  return {
    questions: picked,
    laterQuestions: candidates.filter((question) => !picked.includes(question)),
    // Not the same question in other words.
    also: extra && !picked.some(({ id, ask }) => ask === extra || questionTopics[id]?.test(extra)) ? { question: extra, quote: brief.also!.quote } : null,
  };
}

const nothing = (source: string): Brief => ({ source, items: [], questions: [], laterQuestions: [], unused: [], rejected: [] });

const pieceQuestions: Record<string, (piece: string) => string> = {
  "logo.use": (piece) => `Will the ${piece} be printed, shared online, or both?`,
  "logo.deliverables": (piece) => `What size should the ${piece} be, and do you need a print-ready file?`,
  "logo.reference": (piece) => `Is there a ${piece} whose style you like? A photo or link is enough.`,
};

/** `details` is what a model proposed besides its points; every part is checked again here. */
export function buildBrief(source: string, points: readonly ExtractedPoint[], details?: ReadingDetails): Brief {
  const view = messageView(source);
  const judged = view.blocked ?? (details?.reading || !points.length ? classifyReading(view, points, details?.reading) : undefined);
  // Without a model's view, an empty point list alone only stops what is plainly vague or rude.
  const reading = !view.blocked && !details?.reading && judged?.kind === "not-a-request" ? undefined : judged;
  // An empty box is not a client message to judge.
  if (reading && reading.kind !== "request" && source.trim()) return { ...nothing(source), reading };

  const checked = details ? checkDetails(source, details) : {};
  const brief = assemble(view.text, points, checked);
  const readable = readableSource(source);
  // Hidden characters were removed before reading, so positions are put back onto the original message.
  const restore = readable.text.length === source.length ? (span: Span) => ({ ...span, quote: source.slice(span.start, span.end) }) : readable.original;
  return {
    ...brief,
    source,
    items: brief.items.map((item) => ({ ...item, evidence: item.evidence.map(restore), vagueWords: item.vagueWords.map(restore) })),
    unused: brief.unused.map(restore),
  };
}

function assemble(source: string, points: readonly ExtractedPoint[], details: ReadingDetails): Brief {
  const rejected: RejectedPoint[] = [];
  const candidates: Candidate[] = [];
  const mentions = workMentions(source);
  const work = requestedWork(source, mentions);
  // A logo they already have is not logo work, so nothing is asked about designing or using it.
  const brings = clientBrings(source);
  const theirLogo = (brings.hasLogo || brings.send.some((what) => /\blogo\b/iu.test(what))) && !work.has("logo");
  for (const point of points) {
    if (theirLogo && point.type === "logo") continue;
    const result = assess(source, point, mentions);
    if ("reason" in result) rejected.push(result);
    else if (point.type !== "content" || work.has("app") || work.has("pages") ||
        !work.has("document") && (!work.has("logo") || work.size > 1 || result.settled.includes("content.who"))) candidates.push(result);
  }
  // A model may miss a deliverable or file it under generic content.
  for (const type of work) {
    if (candidates.some(({ point }) => point.type === type)) continue;
    for (const { quote } of mentions.filter((mention) => mention.type === type && !mention.subject)) {
      const title = quote.charAt(0).toUpperCase() + quote.slice(1);
      const result = assess(source, { type, title, quote, settles: [] }, mentions);
      if (!("reason" in result) && !candidates.some(({ point }) => point.type === type && point.quote === quote)) candidates.push(result);
    }
  }

  // A job the word list does not know, accepted only with the client's own words.
  for (const { type, quote } of details.work ?? []) {
    if (theirLogo && type === "logo" || candidates.some(({ point }) => point.type === type)) continue;
    const result = assess(source, { type, title: quote.charAt(0).toUpperCase() + quote.slice(1), quote, settles: [] }, mentions);
    if ("reason" in result) continue;
    candidates.push(result);
    work.add(type);
  }

  // "Make it 20 January" replaces the first date. Two date rows would ask about something already settled.
  const settledDate = candidates.find(({ point, doubted, settled }) => point.type === "deadline" && !doubted && settled.includes("deadline.date"));
  const current = candidates.filter(({ point, span, uncertainty }) =>
    !(settledDate && point.type === "deadline" && uncertainty === CORRECTED && span.start < settledDate.span.start));
  const groups = merge(current);
  addScopeEvidence(source, groups, work);

  const items = groups.map((group, index): Item => {
    const [first] = group;
    const questionParts = compoundDecisions(source, group, groups, work);
    // The mention that settles most is the most useful title. A doubt anywhere keeps the whole item open.
    const best = [...group].sort((a, b) => Number(!!a.uncertainty) - Number(!!b.uncertainty) || b.settled.length - a.settled.length)[0]!;
    const doubt = group.find(({ doubted }) => doubted)?.uncertainty ?? best.uncertainty;
    const { type } = first.point;
    return {
      id: `client-${index + 1}`, type, title: best.point.title,
      label: doubt ? "unclear" : "confirmed", place: "waiting", origin: "client",
      evidence: withoutRepeats(uniqueSpans(group.flatMap(({ evidence }) => evidence))),
      vagueWords: uniqueSpans(group.flatMap(({ vagueWords }) => vagueWords)),
      ...(Object.keys(questionParts).length ? { questionParts } : {}),
      openDecisions: decisionIds(type).filter((id) => {
        if (id === "logo.exists" && work.has("logo") && !group.some(({ doubted }) => doubted)) return false;
        if (id === "logo.reference" || id === "logo.deliverables") {
          if (!work.has("logo")) return false;
        }
        return !group.some(({ settled }) => settled.includes(id)) || id === "content.who" && !coversContent(group);
      }),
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

  settleTiming(source, items);
  for (const item of items) {
    // "5 pages" with four of them named: one page is still unknown, so the list is not settled.
    const named = item.type === "pages" ? pageNames(source, item.evidence).length : 0;
    if (named && statedPages(source).some((count) => count !== named) && !item.openDecisions.includes("pages.list")) {
      item.openDecisions = decisionIds("pages");
    }
    item.title = readableTitle(item, source);
  }

  // A specified video or post count can be clear while its production details still need answers.
  for (const item of [...items]) {
    if (item.type !== "social" && item.type !== "video") continue;
    const core = item.type === "social" ? "social.count" : "video.length";
    const open = item.openDecisions.filter((id) => id !== core);
    if (item.label !== "confirmed" || item.openDecisions.includes(core) || !open.length) continue;
    item.openDecisions = [];
    items.push({
      id: item.id + "-details", type: item.type, title: item.type === "video" ? "Video production details" : "Captions",
      label: "missing", place: "waiting", origin: "client", evidence: [], vagueWords: [], openDecisions: open,
      reason: "The client request provides no evidence for this item.",
    });
  }

  const hasStandaloneWork = [...work].some((type) => type !== "app" && type !== "pages") || items.some(({ type }) => type === "other");
  for (const type of ALWAYS_NEEDED) {
    if (type === "content" && hasStandaloneWork && !work.has("app") && !work.has("pages") &&
        !items.some((item) => item.type === "pages" || item.type === "app")) continue;
    if (items.some((item) => item.type === type)) continue;
    items.push({
      id: `missing-${type}`, type, title: missingTitles[type] ?? type,
      label: "missing", place: "waiting", origin: "client", evidence: [], vagueWords: [],
      openDecisions: decisionIds(type), reason: "The client request provides no evidence for this item.",
    });
  }
  // Every website needs someone to keep it up to date, whether or not the client thought of it.
  if (items.some(({ type }) => type === "pages") && !items.some(({ type }) => type === "upkeep")) {
    items.push({
      id: "missing-upkeep", type: "upkeep", title: missingTitles.upkeep!, label: "missing", place: "waiting", origin: "client",
      evidence: [], vagueWords: [], openDecisions: decisionIds("upkeep"), reason: "The client request provides no evidence for this item.",
    });
  }
  return finalize({
    ...nothing(source), rejected,
    ...(details.work ? { work: details.work } : {}),
    // A model that read the message has had its say, even if it asked nothing.
    ...(details.questions || details.reading || details.summary ? { questionWording: details.questions ?? [] } : {}),
    ...(details.also ? { also: details.also } : {}),
    ...(details.summary ? { summary: details.summary } : {}),
  }, items);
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
    if (typeChanged) {
      delete updated.answers;
      delete updated.questionParts;
    }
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
const NEEDS_VALUE = new Set(["deadline.date", "budget.range"]);
const notAnAnswer = /^\W*(?:no|none|nope|nahi+n?|not\s+needed|don['’]?t\s+need\b.*|ok(?:ay)?|yes|sure|fine)\W*$|\b(?:not\s+sure|don['’]?t\s+know|no\s+idea|you\s+decide|up\s+to\s+you|your\s+call|whatever|anything|any|maybe|later|tbd|will\s+(?:tell|let)\s+you|dekhte|pata\s+nahi)\b/iu;

/** A wish about how it should feel, not a choice: "make it easy", "the usual way". */
const onlyAWish = /\b(?:eas(?:y|ier|iest)|usual|normal|standard|best|convenient|nothing\s+fancy|as\s+discussed|same\s+as|like\s+(?:others|everyone))\b/iu;
const detailChoice: Record<string, RegExp> = {
  "logo.deliverables": new RegExp(String.raw`^${designFile}(?:(?:\s*[,/]|\s+(?:and|aur))\s*${designFile})*$`, "iu"),
  "logo.reference": /^(?:https?:\/\/\S+|www\.\S+|[A-Z][\p{L}\d&.-]+(?:[ &-]+[A-Z][\p{L}\d&.-]+)*)$/u,
  "video.footage": /^(?:me|us|you|hum|main|aap|the client)$/iu,
  "video.channel": /\b(?:Instagram|Insta|YouTube|Facebook|LinkedIn|TikTok|website|app|cinema|TV|event|launch|opening|trade show)\b/iu,
  "social.captions": /^(?:me|us|you|hum|main|aap|the client)$/iu,
  "writing.topics": /\b[\p{L}]{3,}\b/iu,
  "writing.reviewer": /^(?:(?:Dr\.?\s+)?[A-Z][\p{L}'’-]+(?:\s+[A-Z][\p{L}'’-]+)*|(?:my|our|the)\s+(?:doctor|editor|medical team|manager|dietitian|vet)|me|us|hum|main)$/u,
  "photo.count": /^\d+$/u,
  "photo.location": /^(?:(?:our|my|your|the|a)\s+(?:studio|shop|store|factory|warehouse|office|clinic|gym|home)|[A-Z][\p{L}'’-]+(?:\s+[A-Z][\p{L}'’-]+)*)$/u,
  "photo.use": /\b(?:Instagram|Insta|website|app|online shop|product listings|catalogue|catalog|print|packaging|ads?)\b/iu,
  "document.count": /^[1-9]\d*$/u,
  "document.content": /^(?:me|us|you|hum|main|aap|the client)$/iu,
  "upkeep.who": /^(?:(?:I|we) (?:will )?(?:update|maintain) it(?: ourselves| myself)?|you,? (?:for )?(?:₹|rs\.?|inr|\$)\s*\d[\d,]* (?:a|per) month)$/iu,
  "document.use": /^(?:live presentation|printing|email distribution|internal use|classroom|board meeting)$/iu,
  "translation.languages": languageAnswer,
  "translation.scope": /^(?:all (?:pages|files|slides)|(?:the )?(?:home ?page|contact page|about page)(?:\s*(?:,|and|&)\s*(?:the )?(?:home ?page|contact page|about page))*)$/iu,
  "translation.reviewer": /^(?:me|us|hum|main|(?:our|my|the)\s+(?:editor|reviewer|translator|manager|language team))$/iu,
};

/** Whether an answer settles a decision. A tapped option does. A typed "soon" or "you decide" does not. */
export function settlesDecision(decisionId: string, text: string): boolean {
  const decision = DECISIONS.find(({ id }) => id === decisionId);
  const answer = text.trim();
  if (!decision && !isOwn(decisionId) || !/[\p{L}\p{N}]/u.test(answer)) return false;
  if (decision?.options.includes(answer)) return true;
  const span = { start: 0, end: answer.length, quote: answer };
  if (notAnAnswer.test(answer) || onlyVague(span, vagueSpans(span)) || /\?\s*$/u.test(answer)) return false;
  if (Object.hasOwn(partQuestions, decisionId)) return !onlyAWish.test(answer) &&
    (matchedAnswerParts(decisionId, answer).length > 0 || /^[1-9]\d*$/u.test(answer));
  const names = Boolean(ANSWERS[decisionId]?.test(answer));
  if (SCOPE_ANSWERS[decisionId]) return !vagueDetail.test(answer) && !onlyAWish.test(answer) &&
    (names || Boolean(detailChoice[decisionId]?.test(answer)));
  return names || (!NEEDS_VALUE.has(decisionId) && !onlyAWish.test(answer));
}

/** Free-text replies can fill individual parts too. Bare numbers need a count-only question. */
function matchedAnswerParts(id: string, text: string): string[] {
  const patterns = DECISION_PARTS[id as keyof typeof DECISION_PARTS];
  if (!patterns) return [];
  const parts = Object.entries(patterns).filter(([, pattern]) => {
    const match = pattern.exec(text);
    return match && checkSupport(text, { start: match.index, end: match.index + match[0].length, quote: match[0] }) === "ok";
  }).map(([part]) => part);
  if (id === "video.length" && /^[1-9]\d*\s*(?:seconds?|minutes?|secs?|mins?)(?: each)?$/iu.test(text)) parts.push("length");
  if (id === "writing.length" && /^[1-9]\d*\s*words?(?: each)?$/iu.test(text)) parts.push("length");
  if (id === "social.count" && platformAnswer.test(text)) parts.push("platforms");
  if (id === "social.count" && /^[1-9]\d*\s*(?:days?|weeks?|months?)$/iu.test(text)) parts.push("run");
  return parts;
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
  if (isOwn(decisionId)) {
    const asked = [...brief.questions, ...brief.laterQuestions].find(({ id }) => id === decisionId);
    if (!asked) return brief;
    const noted = brief.items.map((item) => item.id !== asked.itemIds[0] ? item
      : { ...item, answers: [...(item.answers ?? []), { decisionId, text: text.trim() }] });
    return finalize(withoutSuggestion(brief, decisionId), noted);
  }
  const open = brief.items.filter((item) => item.openDecisions.includes(decisionId));
  // The question sits under the first of these items on screen, so that is the one being answered.
  const answered = new Set(open.filter((item) => !PER_ITEM.includes(item.type) || item === open[0]).map(({ id }) => id));
  let changed = false;
  const items = brief.items.map((item) => {
    if (!answered.has(item.id)) return item;
    const compound = partQuestions[decisionId];
    const pending = compound && (item.questionParts?.[decisionId] ?? Object.keys(compound).filter((part) => part !== "run"));
    const answer = text.trim();
    const explicit = matchedAnswerParts(decisionId, answer);
    if (pending?.length === 1 && pending[0] === "count" && /^[1-9]\d*$/u.test(answer)) explicit.push("count");
    const remaining = pending?.filter((part) => !explicit.includes(part));
    if (pending && remaining?.length === pending.length) return item;
    changed = true;
    return {
      ...item,
      ...(remaining ? { questionParts: { ...item.questionParts, [decisionId]: remaining } } : {}),
      openDecisions: remaining?.length ? item.openDecisions : item.openDecisions.filter((id) => id !== decisionId),
      answers: [...(item.answers ?? []), { decisionId, text: answer }],
    };
  });
  return changed ? finalize(withoutSuggestion(brief, decisionId), items) : brief;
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
