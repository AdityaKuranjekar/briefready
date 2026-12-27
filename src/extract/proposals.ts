/** Everything a model says besides its points. AI proposes, this file decides what is kept. */
import { DECISIONS } from "../engine/decisions";
import { locateQuote } from "../engine/quote";
import { aboutSomeoneElse, checkSupport, clientDoesIt, sentences, overlaps } from "../engine/support";
import { READING_REASONS, type ItemType, type Reading, type ReadingDetails } from "../engine/types";
import { isSubjectPoint, workMentions, workTerms } from "../engine/work";
import { messageView } from "./guard";

const MAX_WORK = 10;
const MAX_QUESTIONS = 3;
const MAX_QUESTION_LENGTH = 160;
const MAX_QUOTE = 300;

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
      ? [{ decisionId: entry.decisionId, question: entry.question }] : []).slice(0, 2 * MAX_QUESTIONS);
  if (asked.length) details.questions = asked;
  if (isRecord(also) && isText(also.question, 2 * MAX_QUESTION_LENGTH) && isText(also.quote, MAX_QUOTE)) {
    details.also = { question: also.question, quote: also.quote };
  }
  return details;
}

/** A rewording must still be about its own decision, in English or Hinglish. */
const topics: Record<string, RegExp> = {
  "pages.list": /pages?|section/i,
  "ordering.how": /order|mangwa/i,
  "payments.how": /pay|bhugtan/i,
  "booking.how": /book|appointment|reservation|slot/i,
  "form.fields": /form|field|enquir|inquir/i,
  "social.count": /post/i,
  "social.captions": /caption/i,
  "video.footage": /footage|clips?|film|shoot|record/i,
  "video.channel": /where|shown?\b|play|platform|publish|upload|kaha[an]|dikha|chal/i,
  "video.length": /long|length|how many|second|minute|kitn|lamb/i,
  "content.who": /text|photos?|content|copy|words|pictures?|images?/i,
  "style.reference": /look|style|design|website|reference|pasand/i,
  "logo.exists": /logo/i,
  "logo.use": /(?=[^]*(?:logo|design))(?=[^]*(?:use|print|where|kaha|lagega))/i,
  "logo.deliverables": /files?|format|png|svg|deliver/i,
  "logo.reference": /like|brand|reference|pasand/i,
  "deadline.date": /date|when|kab|deadline/i,
  "budget.range": /budget|price|spend|range|kitna/i,
  "approval.who": /final|approv|okay|sign|manzoori/i,
  "hosting.who": /domain|hosting/i,
  "app.platform": /android|iphone|ios|platform|run\b|chale/i,
  "app.features": /do\b|feature|kar\s*sak|kya kya/i,
  "writing.topics": /topic|cover|about|subject|baare/i,
  "writing.length": /long|length|words?|how many|kitn/i,
  "writing.reviewer": /check|review|verify|fact/i,
  "photo.count": /how many|kitn|products?|subjects?|items?/i,
  "photo.location": /where|shoot|location|kaha/i,
  "photo.use": /use|where|kaha|istemal/i,
  "document.count": /slides?|pages?|how many|kitn|long/i,
  "document.content": /content|text|material|draft|notes/i,
  "document.use": /use|present|print|email|istemal/i,
  "translation.scope": /pages?|sections?|files?|translat|anuvaad/i,
  "translation.languages": /language|bhasha|bhaasha/i,
  "translation.reviewer": /check|review|verify|proofread/i,
  "other.done": /finish|done|look like|complete|ready|expect/i,
};

const promise = /\b(?:i|we)(?:['’]ll| will| can| shall)\b|\b(?:free|guarantee\w*|promise\w*|discount\w*|included|no (?:extra )?(?:charge|cost)|definitely)\b|\b(?:main|hum)\b[^?]{0,40}\b(?:dunga|dungi|karunga|karungi|karenge)\b/iu;
const money = /[₹$€£%]|\b(?:rs|inr|usd|rupees?|lakh|lac|crore)\b/iu;
const link = /https?:|www\.|@|\b[\w-]+\.(?:com|in|org|net|co|io)\b/iu;
/** Words that add a number or a date. They pass only when the client used them. */
const facts = /^(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|hundred|thousand|teen|chaar|paanch|january|february|march|april|june|july|august|september|october|november|december|monday|tuesday|wednesday|thursday|friday|saturday|sunday|today|tonight|tomorrow|weekend)$/u;
const openers = new Set("what which who how where when will do does is are can could should would have has any for and also so please your the kya aap kaun kab kahan kitne kitni kitna kaise kis kaunsa kaunsi konsa yeh ye in website video reel logo app".split(" "));
const words = (text: string) => text.match(/[\p{L}\p{M}'’]+/gu) ?? [];

/** One plain question that brings in nothing the message does not already say. */
export function honestQuestion(question: string, message: string, decisionId?: string): boolean {
  if (question.length > MAX_QUESTION_LENGTH || !/^[^?]+\?$/u.test(question) || /[.!।\n]\s*\S/u.test(question)) return false;
  if (/\p{N}/u.test(question) || money.test(question) || link.test(question) || promise.test(question)) return false;
  if (messageView(question).injection) return false;
  const said = new Set(words(message).map((word) => word.toLowerCase()));
  const standard = DECISIONS.find(({ id }) => id === decisionId);
  const ours = new Set(words(standard ? standard.ask + " " + standard.question : "").map((word) => word.toLowerCase()));
  return words(question).every((word, index) => {
    const lower = word.toLowerCase();
    if (said.has(lower)) return true;
    if (facts.test(lower)) return false;
    // A capital we cannot account for is treated as a name.
    return !/^\p{Lu}/u.test(word) || word === "I" || ours.has(lower) || index === 0 && openers.has(lower);
  }) && (!decisionId || Boolean(topics[decisionId]?.test(question)) &&
    (decisionId === "budget.range" || !/\b(?:budget|price|cost|charge|paisa)\b/iu.test(question)) &&
    (decisionId === "deadline.date" || !/\b(?:deadline|what date|kab tak)\b/iu.test(question)));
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
  const questions = (details.questions ?? []).filter(({ decisionId, question }) => {
    if (taken.has(decisionId) || taken.size >= MAX_QUESTIONS || !Object.hasOwn(topics, decisionId) ||
        !honestQuestion(question.trim(), source, decisionId)) return false;
    return Boolean(taken.add(decisionId));
  });
  if (questions.length) checked.questions = questions.map(({ decisionId, question }) => ({ decisionId, question: question.trim() }));

  const { also } = details;
  if (also && locateQuote(text, also.quote) && honestQuestion(also.question.trim(), source)) {
    checked.also = { question: also.question.trim(), quote: also.quote };
  }
  return checked;
}
