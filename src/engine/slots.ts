/** What the message already states, so no question asks it again. Vague words never count as stated. */
import { checkSupport, sentences } from "./support";

const languages = "English|Hindi|Urdu|Bengali|Bangla|Marathi|Gujarati|Punjabi|Tamil|Telugu|Kannada|Malayalam|Odia|Assamese|Arabic|French|German|Spanish|Portuguese|Italian|Russian|Chinese|Mandarin|Japanese|Korean|Kashmiri|Konkani|Nepali";
const places = "instagram|insta|youtube|facebook|linkedin|whatsapp|tiktok|zomato|swiggy|amazon|flipkart|shopify|web\\s?site|radio|print";
const numbers = "[1-9][\\d,]*|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dozen|do|teen|chaar|char|paanch|chhe|das";
/** Numbers of these size a thing or a firm. They do not count what is to be made. */
const measures = /^(?:secs?|seconds?|mins?|minutes?|hours?|hrs?|days?|weeks?|months?|years?|yrs?|words?|persons?|lakh|k|rs|rupees|bhk|numbers?)$/iu;
const filler = /^(?:the|a|an|of|more|new|short|long|different|final|such|ka|ki|ke)$/iu;

/** A maybe or a change of mind is not a statement. */
const sure = (message: string, start: number, quote: string) => checkSupport(message, { start, end: start + quote.length, quote }) === "ok";

/** The nouns the message gives a number for: "8 reels", "40 candles", "roz 1 post". */
function counted(message: string): string[] {
  const found: string[] = [];
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}.]|\\d\\s?(?:-|–|to|or|ya)\\s?)(${numbers}|1|one|ek)(?![\\p{L}\\p{N}]|\\s?(?:-|–|to|or|ya)\\s?\\d)((?:[ -]+[\\p{L}']+){1,3})`, "giu");
  for (const match of message.matchAll(pattern)) {
    // "kheench do pls" is a request, and "we have 500 items" is stock, not the size of the job.
    const lead = message.slice(0, match.index).match(/[^.!?;\n]*$/u)![0];
    if (/\b(?:kheench|khich|kar|bana|likh|bhej|de)\s*$/iu.test(lead) && /^do$/iu.test(match[1]!)) continue;
    if (/\b(?:we|i)(?:['’]ll| will)?\s+(?:have|sell|stock|carry|got|send|share)\b/iu.test(lead)) continue;
    if (!sure(message, match.index, match[0])) continue;
    const one = /^(?:1|one|ek)$/iu.test(match[1]!);
    const words = match[2]!.match(/[\p{L}']+/gu)!;
    if (measures.test(words[0]!)) continue;
    // "30 product photos" counts photos; "1 post" needs no plural.
    for (const word of words) if (!filler.test(word) && !measures.test(word) && (one || /s$/iu.test(word))) found.push(word.toLowerCase());
    if (/\d/u.test(match[1]!) && !/s$/iu.test(words[0]!)) found.push(words[0]!.toLowerCase());
  }
  const repeats = /\b(?:a|one|monthly|weekly|daily)\s+(newsletter|blog|article|report|post|reel|video|episode)\b|\b(newsletter|article|post|reel|video|episode)\s+(?:every|each|a|per)\s+(?:day|week|month)\b/giu;
  for (const match of message.matchAll(repeats)) found.push((match[1] ?? match[2])!.toLowerCase(), "piece");
  return found;
}

const same = [/^(?:reel|video|film)$/u, /^(?:slide|page)$/u, /^(?:piece|article|description|blog|newsletter|script)$/u, /^(?:photo|picture|image|shot|tasveer)$/u];
const anything = /^(?:product|item|subject|piece|thing|cheez|cheezein|cheezon)$/u;
/** Counted words that are not things someone would photograph or write about. */
const notThings = /^(?:slide|page|round|revision|episode|option|concept|copie|copy|article|post|reel|video|newsletter|blog|store|shop|branch)$/u;
const singular = (word: string) => word.toLowerCase().replace(/(?<=sh|ch)es$|(?<=[^s])s$/u, "");

function countStated(part: string, message: string): boolean {
  const nouns = (/\b(?:how many|number of|kitn[ei])\s+([^?,]+)/iu.exec(part)?.[1]?.match(/[\p{L}]+/gu) ?? [])
    .slice(0, 4).map(singular);
  const have = counted(message).map(singular);
  return nouns.some((noun) => have.some((said) => said === noun || same.some((group) => group.test(noun) && group.test(said)) ||
    anything.test(noun) && !notThings.test(said)));
}

/** A length said about one thing does not give the length of another: "an hour each", "some short clips". */
function lengthStated(part: string, message: string): boolean {
  const duration = /\b(?:\d+|an?|one|half an)[\s-]*(?:seconds?|secs?|minutes?|mins?|min|hours?|hrs?|words?)\b/iu;
  const timed = sentences(message).filter(({ start, quote }) => duration.test(quote) && sure(message, start + duration.exec(quote)!.index, duration.exec(quote)![0]));
  if (!timed.length) return false;
  const thing = /\b(video|reel|film|clip|episode|song|talk|jingle|intro|voice\s?over)s?\b/iu.exec(part)?.[1];
  if (!thing) return true;
  const named = new RegExp(`\\b${thing}`, "iu");
  return !named.test(message) || sentences(message).some(({ quote }, index, all) =>
    named.test(quote) && (duration.test(quote) || duration.test(all[index + 1]?.quote ?? "") && /\beach\b/iu.test(all[index + 1]!.quote)));
}

/** What the client says they already have or will bring, by kind of material. */
const supplied: Record<string, RegExp> = {
  footage: /\bwe(?:['’]ll| will| can)?\s+(?:shoot|film|record)\b|\b(?:send|share|provide|supply|have)\b[^.!?;\n]{0,25}\b(?:footage|clips|recordings)\b|\b(?:footage|clips|recordings?)\s+(?:hum\s+)?(?:de\s?denge|denge|bhej\w*)/iu,
  photos: /(?<!\bno )\b(?:send|share|provide|supply|give|have)\b(?:(?!\bno\b)[^.!?;\n]){0,30}\b(?:photos?|pictures?|pics|images?)\b|\b(?:photos?|pictures?|pics|images?|tasveer\w*|products)\s+(?:(?:are|is)\s+ready|hum\s+(?:de|bhej\w*)\s*(?:denge|dunga)?|hum\s+denge|denge)/iu,
  text: /\b(?:send|share|provide|supply|give|have|got)\b(?:(?!\bno\b)[^.!?;\n]){0,30}\b(?:text|content|copy|stories|story|notes|script)\b|\b(?:text|content|copy|script|story|stories|matter)\s+(?:(?:is|are)\s+)?(?:already\s+)?(?:final|ready|done|hum\s+denge|denge|bhej\w*)|\b(?:wrote|written)\b[^.!?;\n]{0,25}\b(?:story|text|content|script)\b|\b(?:story|text|content|script)\b[^.!?;\n]{0,15}\balready written\b/iu,
  captions: /\b(?:send|share|provide|write|give)\b[^.!?;\n]{0,20}\bcaptions?\b|\bcaptions?\s+(?:hum\s+)?(?:denge|likh\w*|bhej\w*)/iu,
  logo: /\b(?:have|got|send|share)\b[^.!?;\n]{0,20}\blogo\b|\blogo\s+(?:already\s+)?(?:hai|denge|bhej\w*)/iu,
};
const material: Record<string, RegExp> = {
  footage: /footage|clips?\b|record|\bfilm it\b|shoot/iu, photos: /photos?|pictures?|images?|tasveer/iu,
  text: /\b(?:text|content|copy|story|stories|words|script|matter)\b/iu, captions: /captions?/iu, logo: /\blogo\b/iu,
};
const whoBrings = /\b(?:will you|would you|can you|do you have|have you got)\b[^?]*\b(?:send|supply|provide|share|give|write|draft|have|ready|got)\b|\bdo you (?:already )?have\b|\bshould i (?:make|write|draft|film|shoot|arrange|record)\b|\b(?:aap|hum)\b[^?]*\b(?:bhejenge|denge|doge|likhenge|karenge)\b|\bya (?:main|shoot)\b/iu;

function says(message: string, pattern: RegExp): boolean {
  const found = pattern.exec(message);
  return Boolean(found) && sure(message, found!.index, found![0]);
}

/** Returns the part of one question still open, or nothing when the message states it. */
function open(part: string, message: string): string | undefined {
  if (whoBrings.test(part)) {
    const kinds = Object.keys(material).filter((kind) => material[kind]!.test(part));
    const got = kinds.filter((kind) => says(message, supplied[kind]!));
    if (kinds.length && got.length === kinds.length) return undefined;
    // "Text and photos": they have covered one, so only the other is asked.
    if (got.length === 1 && kinds.length === 2 && kinds.includes("text") && kinds.includes("photos") && /should i/iu.test(part)) {
      return got[0] === "text" ? "Will you send the photos too, or should I arrange them?" : "Will you send the text too, or should I write it?";
    }
    return part;
  }
  // Text that already exists has its own length.
  if (/\bhow long should (?:each|it)\b|\bhow many (?:pieces|articles)\b/iu.test(part) &&
      /\b(?:proof-?read|copy-?edit|transcri)\w*/iu.test(message)) return undefined;
  const stated =
    /\b(?:how many (?:words|seconds|minutes)|how long|kitn[ai] lamb[ai]|word count|duration)\b/iu.test(part) ? lengthStated(part, message)
    : /\b(?:how many|number of|kitn[ei])\b/iu.test(part) ? countStated(part, message)
    : /\bwhich pages\b.*\btranslat|\btranslat\w*.*\b(?:pages|files)\b|\bkaun se pages ya files\b/iu.test(part)
      // The whole thing, with its size: "translate our website ... about 20 pages".
      ? /\btranslat\w*\s+(?:our|the|my|this)\b/iu.test(message) && /\b\d+\s*pages?\b/iu.test(message)
    : /\b(?:which|what|kis|kaun\w*)\s+(?:\w+\s+)?(?:languages?|bhasha)\b/iu.test(part)
      ? new RegExp(/\b(?:into|target)\b/iu.test(part) ? `\\b(?:(?:in|to|into)\\s+(?:${languages})\\b|(?:${languages})\\s+(?:and|mein|me)\\b)` : `\\b(?:${languages})\\b`, "iu").test(message)
    : /\b(?:which|what) platforms?\b|\bkis platform\b/iu.test(part)
      ? /\b(?:instagram|insta|youtube|facebook|linkedin|whatsapp|tiktok)\b/iu.test(message)
    : /\bwhere (?:will|would|should)\b(?![^?]*shoot)|\bhow will (?:you|it|they|this|the)\b[^?]*\bused?\b|\bkahan (?:use|dikha\w*)\b|\byeh kaise use\b|\bused (?:online|in print)\b/iu.test(part)
      ? new RegExp(`\\b(?:for|on|to|in)\\s+(?:(?:our|my|the)\\s+)?(?:${places})\\b|\\b(?:${places})\\s+(?:and\\s+\\w+\\s+)?(?:pe|par|ke liye|handle|channel|marketing|page|ad)\\b|\\b(?:investors|print karni|print[- ]ready|copy print)\\b`, "iu").test(message)
    : /\b(?:what|which) (?:specific )?(?:topics?|themes?)\b|\bkin topics\b/iu.test(part)
      ? /\b(?:share|send|give)\b[^.!?;\n]{0,20}\b(?:stories|topics)\b|\bproduct descriptions?\b|\b(?:articles?|posts?|blogs?) (?:on|about)\b|\b(?:proof-?read|translat|transcri|copy-?edit)\w*/iu.test(message)
    : false;
  return stated ? undefined : part;
}

/** A question as far as it is still open: dropped whole, halved, or unchanged. */
export function unanswered(question: string, message: string): string | undefined {
  const parts = question.split(/(?<=\?)\s+(?!For example)|,\s*(?:and|aur)\s+(?=(?:how|for which|which|har|kis)\b)/iu);
  if (parts.length < 2) return open(question, message);
  const left = parts.flatMap((part) => {
    const kept = open(part, message);
    return kept ? [kept] : [];
  });
  if (left.length === parts.length) return question;
  if (!left.length) return undefined;
  // "How long should each be?" lost its noun with the first half.
  const text = left.join(" ").replace(/\beach be\?/u, "each one be?").replace(/\beach\?$/u, "each one?").replace(/^\p{Ll}/u, (letter) => letter.toUpperCase());
  return text.endsWith("?") || text.endsWith(".") ? text : text + "?";
}
