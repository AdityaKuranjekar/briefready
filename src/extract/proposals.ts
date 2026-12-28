/** Everything a model says besides its points. AI proposes, this file decides what is kept. */
import { aboutAnother, questionTopics } from "../engine/topics";
import { DECISIONS } from "../engine/decisions";
import { isHinglish } from "../engine/language";
import { locateAll, locateQuote } from "../engine/quote";
import { toYou } from "../engine/readback";
import { aboutSomeoneElse, checkSupport, clientDoesIt, sentences, overlaps } from "../engine/support";
import { READING_REASONS, type ItemType, type QuestionProposal, type Reading, type ReadingDetails } from "../engine/types";
import { isSubjectPoint, workMentions, workTerms } from "../engine/work";
import { messageView } from "./guard";

const MAX_WORK = 10;
const MAX_QUESTIONS = 3;
const MAX_QUESTION_LENGTH = 160;
const MAX_QUOTE = 300;
const MAX_SUMMARY = 240;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const isText = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.trim().length > 0 && value.length <= max;

/** Keeps only the known shapes and codes. Anything else is as if the model had not said it. */
export function parseDetails(json: unknown): ReadingDetails {
  if (!isRecord(json)) return {};
  const details: ReadingDetails = {};
  const { reading, work, questions, also } = json;
  if (isRecord(reading) && typeof reading.kind === "string" && Object.hasOwn(READING_REASONS, reading.kind) &&
      (READING_REASONS[reading.kind as Reading["kind"]] as readonly string[]).includes(reading.reason as string)) {
    details.reading = { kind: reading.kind, reason: reading.reason } as Reading;
  }
  const jobs = (Array.isArray(work) ? work : []).flatMap((entry: unknown) =>
    isRecord(entry) && typeof entry.type === "string" && Object.hasOwn(workTerms, entry.type) && isText(entry.quote, MAX_QUOTE)
      ? [{ type: entry.type as ItemType, quote: entry.quote }] : []).slice(0, MAX_WORK);
  if (jobs.length) details.work = jobs;
  const asked = (Array.isArray(questions) ? questions : []).flatMap((entry: unknown) =>
    isRecord(entry) && typeof entry.decisionId === "string" && isText(entry.question, 2 * MAX_QUESTION_LENGTH)
      ? [{ decisionId: entry.decisionId, question: entry.question, ...(isText(entry.quote, MAX_QUOTE) ? { quote: entry.quote } : {}) }] : [])
    .slice(0, 2 * MAX_QUESTIONS);
  if (asked.length) details.questions = asked;
  if (isRecord(also) && isText(also.question, 2 * MAX_QUESTION_LENGTH) && isText(also.quote, MAX_QUOTE)) {
    details.also = { question: also.question, quote: also.quote };
  }
  if (isText(json.summary, 2 * MAX_SUMMARY)) details.summary = json.summary;
  return details;
}


const promise = /\bwould you like (?:a|an|to see a)\b[^?]{0,20}\b(?:sample|draft|preview|trial|demo|discount)\b|\b(?:i|we)(?:['’]ll| will| can| shall)\b|\b(?:free|guarantee\w*|promise\w*|discount\w*|(?:is|are|it['’]s|all) included|included (?:in (?:the )?(?:price|cost|quote)|for free)|no (?:extra )?(?:charge|cost)|definitely)\b|\b(?:main|hum)\b[^?]{0,40}\b(?:dunga|dungi|karunga|karungi|karenge)\b/iu;
const money = /[₹$€£%]|\b(?:rs|inr|usd|rupees?|lakh|lac|crore)\b/iu;
const link = /https?:|www\.|@|\b[\w-]+\.(?:com|in|org|net|co|io)\b/iu;
/** Words that add a number or a date. They pass only when the client used them. */
const facts = /^(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|hundred|thousand|teen|chaar|paanch|january|february|march|april|june|july|august|september|october|november|december|monday|tuesday|wednesday|thursday|friday|saturday|sunday|today|tonight|tomorrow|weekend)$/u;
const openers = new Set("what which who how where when will do does is are can could should would have has any for and also so please your the kya aap kaun kab kahan kitne kitni kitna kaise kis kaunsa kaunsi konsa yeh ye in website video reel logo app".split(" "));
/** Capitals that name a platform or a file, not a person or a firm. */
const channelsAndFiles = /^(?:instagram|facebook|youtube|linkedin|whatsapp|google|android|iphone|ios|zomato|swiggy|amazon|flipkart|shopify|pdfs?|pngs?|svgs?|jpe?gs?|mp[34]|cmyk|hd|seo|ui|ux|diy|isbn|english|hindi|hinglish|marathi|devanagari)$/iu;
const words = (text: string) => text.match(/[\p{L}\p{M}'’]+/gu) ?? [];

/** One plain question that brings in nothing the message does not already say. */
export function honestQuestion(question: string, message: string, decisionId?: string): boolean {
  if (question.length > MAX_QUESTION_LENGTH || !/^[^?]+\?$/u.test(question) || /[.!।\n]\s*\S/u.test(question.replace(/\be\.g\.|\bi\.e\./giu, ""))) return false;
  const numbers: string[] = message.match(/\p{N}+/gu) ?? [];
  if ((question.match(/\p{N}+/gu) ?? []).some((number) => !numbers.includes(number)) || money.test(question) || link.test(question) || promise.test(question)) return false;
  if (messageView(question).injection) return false;
  const said = new Set(words(message).map((word) => word.toLowerCase()));
  const standard = DECISIONS.find(({ id }) => id === decisionId);
  const ours = new Set(words(standard ? standard.ask + " " + standard.question : "").map((word) => word.toLowerCase()));
  return words(question).every((word, index) => {
    const lower = word.toLowerCase();
    if (said.has(lower)) return true;
    if (facts.test(lower)) return false;
    // A capital we cannot account for is treated as a name.
    return !/^\p{Lu}/u.test(word) || word === "I" || ours.has(lower) || channelsAndFiles.test(word) || index === 0 && openers.has(lower);
  }) && (!decisionId || Boolean(questionTopics[decisionId]?.test(question)) && !aboutAnother(decisionId, question) &&
    (decisionId === "budget.range" || decisionId === "upkeep.who" || !/\b(?:budget|price|cost|charge|paisa)\b/iu.test(question)) &&
    (decisionId === "deadline.date" || !/\b(?:deadline|what date|kab tak)\b/iu.test(question)));
}

/** Words that join a sentence together and add no fact. */
const glue = new Set(("so someone something you your you’re you’ll you’d need needs needed want wants looking would like a an the and or of for on in to with by at it its is are be ready send sending share " +
  "that which who this these also be them their will using with long some all it its he she his her has have " +
  "toh aapko aapka aapke aapki aap chahiye hai hain aur ke liye ka ki ko tak mein pe par se bhejenge wala " +
  "banwana banwani banana karwana jo jise jiska jiske jisme ya bhi apna apne apni unka unke unki sab ek").split(" "));

/** The model's read-back is kept only if it says nothing the client did not. */
export function honestSummary(summary: string, message: string): boolean {
  if (summary.length > MAX_SUMMARY || !/^(?:So|Toh) [^?!\n]*\.$/u.test(summary) || /[.।]\s/u.test(summary)) return false;
  if (money.test(summary) || link.test(summary) || promise.test(summary) || /\b(?:I|we|no|not|without|nahi|settle|properly)\b/iu.test(summary)) return false;
  // "So you need proofread your thesis" or "you’ll type it for you" is worse than no opening at all.
  if (/^So you need (?:to\s|proofread\s|manage\s|edit\s|design\s)|\byou[’']ll\b.*\bfor you\b/iu.test(summary)) return false;
  if (messageView(summary).injection || isHinglish(message) !== summary.startsWith("Toh ")) return false;
  const numbers = (text: string): string[] => text.match(/\p{N}+/gu) ?? [];
  // Every count and date they gave is repeated. Their budget is left out on purpose.
  const facts = sentences(message).filter(({ quote }) => !money.test(quote) && !/budget/iu.test(quote)).flatMap(({ quote }) => numbers(quote));
  if (numbers(summary).some((n) => !numbers(message).includes(n)) || facts.some((n) => !numbers(summary).includes(n))) return false;
  if (/\bsend\b/iu.test(message) && !/\b(?:send|bhej\w*)/iu.test(summary)) return false;
  const said = toYou(message).toLowerCase().replaceAll("'", "’");
  return words(summary).every((word) => {
    const lower = word.toLowerCase().replaceAll("'", "’");
    if (glue.has(lower)) return true;
    const spans = [lower, lower.replace(/s$/u, ""), lower + "s", lower.replace(/ing$/u, "")].flatMap((form) => locateAll(said, form));
    // A word they only refused or took back is not theirs to hear again.
    return spans.some((span) => !["negated", "corrected"].includes(checkSupport(said, span)));
  });
}

/** Checks a model's extras against the original message. */
export function checkDetails(source: string, details: ReadingDetails): ReadingDetails {
  const { text } = messageView(source);
  const checked: ReadingDetails = {};
  if (details.reading) checked.reading = details.reading;

  const mentions = workMentions(text);
  const work = (details.work ?? []).filter(({ type, quote }) => {
    const span = locateQuote(text, quote);
    if (!span || !/\p{L}{3}/u.test(span.quote)) return false;
    // A true quote for another kind of work does not support this one.
    const named = Object.entries(workTerms).filter(([, terms]) => terms.test(span.quote)).map(([name]) => name);
    if (named.length && !named.includes(type)) return false;
    const sentence = sentences(text).find((part) => overlaps(part, span))!.quote;
    return !["negated", "corrected"].includes(checkSupport(text, span)) && !clientDoesIt(text, span, type) &&
      !aboutSomeoneElse(sentence) && !isSubjectPoint(type, span, mentions);
  });
  if (work.length) checked.work = work;

  const taken = new Set<string>();
  const questions = (details.questions ?? []).flatMap(({ decisionId, question, quote }): QuestionProposal[] => {
    // "How should customers pay when they order?" is not the ordering question, so that one is asked in our words.
    const mixedUp = decisionId === "ordering.how" && /order/iu.test(question) && !questionTopics[decisionId]!.test(question);
    const asked = mixedUp ? DECISIONS.find(({ id }) => id === decisionId)!.ask : question.trim();
    const span = quote ? locateQuote(text, quote) : null;
    const about = span && !["negated", "corrected"].includes(checkSupport(text, span)) ? { quote: span.quote } : {};
    const listed = mixedUp || Object.hasOwn(questionTopics, decisionId) && honestQuestion(asked, source, decisionId);
    // A question of its own is allowed, but only about words the client really wrote.
    if (!listed && !("quote" in about && honestQuestion(asked, source))) return [];
    const key = listed ? decisionId : asked.toLowerCase();
    if (taken.has(key) || taken.size >= MAX_QUESTIONS) return [];
    taken.add(key);
    return [{ decisionId: listed ? decisionId : "new", question: asked, ...about }];
  });
  if (questions.length) checked.questions = questions;

  const { also } = details;
  if (also && locateQuote(text, also.quote) && honestQuestion(also.question.trim(), source)) {
    checked.also = { question: also.question.trim(), quote: also.quote };
  }
  // Their budget is not repeated back to them, so only that clause goes, not the whole sentence.
  const summary = details.summary?.trim().replace(/,?\s*(?:and\s+)?your budget is [^,.]*(?=[,.])/iu, "");
  if (summary && honestSummary(summary, source)) checked.summary = summary;
  return checked;
}
