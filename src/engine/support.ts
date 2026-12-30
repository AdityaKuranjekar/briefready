import type { Span } from "./types";

const negation = /\b(?:no|not|never|without|don['’]?t|doesn['’]?t|didn['’]?t|won['’]?t|can['’]?t|cannot|isn['’]?t|aren['’]?t|nah[iy]+n?|nai|nhi|mat|(?:hata|nikal)\s*(?:do|dijiye|dein)|hatao|(?:abhi|filhal)\s+rehne\s+(?:do|dijiye|dein))\b|नहीं|मत/iu;
const hedge = /\b(?:maybe|(?:i|we)\s+doubt|doubtful|unless|if\s+possible|might|not\s+sure|perhaps|possibly|shayad|shaayad|agar\s+(?:possible|ho\s+sake|budget)|only\s+if|if\s+(?:the\s+|my\s+|our\s+)?(?:budget|price|cost)|if\s+it(?:['’]?s|\s+is)|later(?!\s+than)|(?:next|second)\s+(?:phase|version)|phase\s+(?:2|two)|baad\s+me(?:i)?n?)\b|शायद/iu;
const correction = /\b(?:actually|instead|scrap\s+that|scratch\s+that|forget\s+that|correction|uski\s+jagah|iske\s+bajay)\b|उसकी जगह|इसके बजाय/iu;
const refersBack = /\b(?:scrap\s+that|scratch\s+that|forget\s+that|actually\s*[,–—-]?\s*(?:no|nahi)|(?:remove|drop|skip|cancel|delete)\s+(?:it|that)|(?:do|use|make|go\s+with)\s+(?:\w+\s+instead|an?\s+\w+\s+one|(?:it|that)\b[^.!?]*\binstead)|(?:actually|correction)\s*[,–—-]?\s*(?:use|make)\s+(?:it|that))\b/iu;
const common = new Set("the and for with from this that these those please need needs want wants make have will should would could about actually instead scrap scratch forget correction project website site work build add use put give send some must our your but also then just change switch replace keep only date due deliver finish don doesn didn won isn aren any all yes thanks thank thing okay chahiye nahi hai".split(" "));

export function overlaps(a: Span, b: Span): boolean {
  return a.start < b.end && b.start < a.end;
}

/** The engine splits the same message for every point, so the last few splits are kept. Callers must not change them. */
const splits = new Map<string, Span[]>();
export function sentences(source: string): Span[] {
  const known = splits.get(source);
  if (known) return known;
  const result: Span[] = [];
  const boundaries = /[.!?।]+["'”’)]*(?=\s|$)|\r?\n[^\S\r\n]*\r?\n/gu;
  let start = 0;
  for (const boundary of source.matchAll(boundaries)) {
    const end = boundary.index + boundary[0].length;
    add(end);
    start = end;
  }
  add(source.length);
  if (splits.size >= 8) splits.delete(splits.keys().next().value!);
  splits.set(source, result);
  return result;

  function add(end: number) {
    const text = source.slice(start, end);
    const quote = text.trim();
    if (!quote) return;
    const offset = start + text.length - text.trimStart().length;
    result.push({ start: offset, end: offset + quote.length, quote });
  }
}

function topics(text: string): string[] {
  return (text.normalize("NFC").toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [])
    .filter((word) => word.length > 2 && !common.has(word))
    .map((word) => word.replace(/(?:ing|ed)$|(?<=[^s])s$/u, ""));
}

const cancel = /\b(?:no|without|cancel|drop|skip|remove|forget|scrap|scratch|leave\s+out|(?:do\s+not|don['’]?t|not)\s+(?:want|need|required)|not\s+needed|on\s+second\s+thoughts?|changed\s+my\s+mind|nah[iy]+n?\s+chahiye|mat|(?:hata|nikal)\s*(?:do|dijiye|dein)|hatao|(?:abhi|filhal)\s+rehne\s+(?:do|dijiye|dein))\b|नहीं चाहिए/iu;
const secondThought = /\b(?:on\s+second\s+thoughts?|changed\s+(?:my|our)\s+mind)\b/iu;
const omission = /\b(?:skip|omit|exclude|drop|leave out|remove|forget)\s+(?:(?:any|all|the|an?|our)\s+)?$/iu;
/** A dislike or a past event is not a request: "payments would be a headache", "our last developer promised 1 March". */
const notARequest = /\b(?:headache|nightmare|hated?|useless|tried|avoid|worried|scared|too\s+(?:much|complicated|expensive)|not\s+a\s+fan|(?:our|my|the)\s+(?:last|previous|old|ex)\W+(?:\w+\s+)?(?:developer|designer|agency|freelancer|vendor|guy|site|website|person|team)|promised|vanished|disappeared|ran\s+away|bhaag\s+gaya)\b/iu;
const wants = /\b(?:want|need|please|add|include|chahiye|looking\s+for|but|just|only)\b/iu;
const notTheirs = /\b(?:my\s+(?:cousin|brother|sister|uncle|aunt|neighbou?r|colleague)['’]?s?\s+(?:\w+\s+)?(?:has|have|had|got|added|uses?)|my\s+friend|friend['’]?s|competitors?|other\s+(?:shops?|sites?|people|companies)|someone(?!\s+(?:to|who)\b)|he\s+has|she\s+has|they\s+have|earlier|previously|used\s+to|we\s+had|i\s+had|(?<!\bse\s)pehle)\b/iu;
/** "Actually 8000 max" corrects the number just before it without naming it again. */
const newNumber = /^[^\p{L}\p{N}]*(?:actually|sorry|correction|no|wait|make\s+(?:it|that))\b.*\d/iu;
const calendarDate = /\b(?:\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}(?:st|nd|rd|th)?)\b/iu;
/** "Make it 20 January" moves the date, however much was said since the first one. It never touches a price. */
const movesDate = new RegExp(String.raw`\b(?:make|move|change|push|shift)\s+(?:it|that|this|the\s+(?:date|deadline|launch))(?:\s+to)?\s+` + calendarDate.source, "iu");
const politeRequest = /\b(?:(?:can|could|would|will)\s+(?:you|u)|please|how\s+much|price|cost|quote|charge|kitna|kitne|sakte|sakoge)\b/iu;
const leftOpen = /\b(?:you\s+decide|up\s+to\s+you|whichever|either|your\s+call|not\s+(?:yet\s+)?decided|jo\s+aap|(?:we'?re|we\s+are|i'?m|i\s+am|was|were)\s+(?:thinking|hoping|considering|wondering|leaning)|thinking\s+(?:of|about)|(?:i|we)(?:'?ll|\s+will)\s+(?:confirm(?!\s+(?:each|every|all)\s+(?:(?:the|our)\s+)?(?:bookings?|appointments?|orders?|slots?|one)\b)|let\s+you\s+know|get\s+back|check(?!\s+(?:the\s+)?(?:facts|translation))|see|tell\s+you|decide)|soch\s+rahe?|bata(?:unga|ungi|enge|denge)|dekhte\s+hain)\b/iu;

/** "My friend has online booking" describes someone else's work, not this project. */
export const aboutSomeoneElse = (sentence: string): boolean => notTheirs.test(sentence) && !wants.test(sentence);

const themselves = /\b(?:myself|ourselves|on\s+(?:my|our)\s+own|khud)\b/iu;
const theyPay = /\b(?:we|i)(?:[’']ll|\s+(?:will|can|could|would))?\s+(?:only\s+)?pay\b/iu;
const payingUs = /\b(?:advance|(?:send|make|do|transfer)\s+(?:you\s+)?(?:the\s+|a\s+)?(?:payment|money|amount)|pay\s+(?:you|u)|payment\s+to\s+(?:you|u))\b/iu;
const clientProduces = /\b(?:I|we)(?:['’]ll| will| can)\s+(?:write|film|shoot|edit|take|click|design|create|make)\b|\b(?:hum|main)\s+(?:hi\s+)?(?:likh\w*|bana\w*|(?:shoot|edit|click)\s+kar\w*)\b/iu;
/** "Send a quote by tomorrow" dates the price, not the work. */
const quoteDate = /\b(?:quote|quotation|estimate)\b/iu;
/** "I will do the order form myself" and "I will send the advance by UPI" are the client's side, not work to build. */
export function clientDoesIt(source: string, span: Span, type: string): boolean {
  if (type === "content" || type === "upkeep") return false;
  const sentence = sentences(source).find((part) => overlaps(part, span));
  if (!sentence) return false;
  const own = clauses(sentence).filter((clause) => overlaps(clause, span)).map(({ quote }) => quote).join(" ");
  // "We'll confirm each booking ourselves" says how booking works. It does not take the work away.
  return themselves.test(own) && !(type === "booking" && /\b(?:confirm|approve)/iu.test(own) && !/\b(?:take|handle|manage)\b(?:\s+(?:and|&|or)\s+(?:confirm|approve)|[^,;]{0,40}\b(?:ourselves|myself)\b)/iu.test(sentence.quote)) || (type === "payments" && theyPay.test(own)) || ((type === "payments" || type === "deadline") && payingUs.test(own)) || (type === "deadline" && quoteDate.test(own)) ||
    (["writing", "photo", "video", "social", "logo"].includes(type) && clientProduces.test(own));
}

/** Clauses, so "Home and menu page, no blog" does not cancel the pages. */
function clauses(sentence: Span): Span[] {
  const result: Span[] = [];
  let start = 0;
  for (const cut of sentence.quote.matchAll(/[,;:()\n]|\s[-–—]+\s|\s(?=(?:and|but|aur|lekin|par|also|or|ya)\s)/giu)) {
    result.push({ start: sentence.start + start, end: sentence.start + cut.index, quote: sentence.quote.slice(start, cut.index) });
    start = cut.index + cut[0].length;
  }
  result.push({ start: sentence.start + start, end: sentence.end, quote: sentence.quote.slice(start) });
  return result.filter(({ quote }) => quote.trim());
}

const saysNo = (text: string) => negation.test(text.replace(/\bnot\s+sure\b|\bno\s+(?:rush|hurry)\b/giu, ""));

/** When in doubt this returns something other than "ok": a needless question costs less than a false promise. */
export function checkSupport(source: string, span: Span): "ok" | "negated" | "hedged" | "corrected" {
  const parts = sentences(source);
  const context = parts.filter((part) => overlaps(part, span));
  const subject = new Set(topics(source.slice(span.start, span.end)));
  const sharesSubject = (text: string) => topics(text).some((word) => subject.has(word));
  let doubtful = false;

  for (const sentence of context) {
    const all = clauses(sentence);
    const own = all.filter((clause) => overlaps(clause, span));
    const ownText = own.map(({ quote }) => quote).join(" ");
    if (saysNo(ownText)) return "negated";
    if (omission.test(source.slice(own[0]?.start ?? sentence.start, span.start))) return "negated";
    const after = all[all.indexOf(own[own.length - 1]!) + 1];
    if (after && saysNo(after.quote) && !topics(after.quote).length) return "negated";
    // "We don't need a blog, shop, orders": the "no" may cover the whole list.
    const before = all.filter((clause) => clause.end <= span.start);
    const last = before[before.length - 1];
    if (last && saysNo(last.quote) && !topics(last.quote).length && !wants.test(ownText)) return "negated";
    if (before.some(({ quote }) => saysNo(quote) || notTheirs.test(quote)) && !wants.test(ownText)) doubtful = true;
    if (hedge.test(sentence.quote) || leftOpen.test(sentence.quote) || notARequest.test(sentence.quote) || notTheirs.test(ownText)) doubtful = true;
    if (/\?/u.test(sentence.quote.slice(-3)) && !politeRequest.test(sentence.quote)) doubtful = true;
    const nextWords = source.slice(span.end, sentence.end), earlierWords = source.slice(sentence.start, span.start);
    if (/^[\s,/]*(?:or|ya)\s/iu.test(nextWords) || /\s(?:or|ya)\s+$/iu.test(earlierWords)) doubtful = true;
  }

  const later = parts.filter((part) => part.start >= span.end);
  // "Logo in blue. Or maybe green." and "WhatsApp orders. I'll confirm." take back what was just said.
  const next = later[0]?.quote ?? "";
  const takesBack = next.match(leftOpen) ?? next.match(hedge);
  if (/^(?:or|ya)\s/iu.test(next) || (takesBack && !topics(next.replace(takesBack[0], "")).length)) doubtful = true;
  const own = source.slice(span.start, span.end);
  const changed = later.some(({ quote }, index) => {
    if (movesDate.test(quote)) return calendarDate.test(own);
    if ((correction.test(quote) || cancel.test(quote)) && sharesSubject(quote)) return true;
    if (index > 0) return false;
    if (newNumber.test(quote) && /\d/u.test(own)) return true;
    return refersBack.test(quote) || secondThought.test(quote) || (saysNo(quote) && !topics(quote).length);
  });
  if (changed) return "corrected";
  return doubtful ? "hedged" : "ok";
}
