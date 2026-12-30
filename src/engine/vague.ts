import { aboutSomeoneElse, overlaps, sentences } from "./support";
import type { Item, Span } from "./types";

const VAGUE_PHRASES = [
  // Multi-word vague timing, budget, quantity, and quality phrases first so longer matches win.
  String.raw`as\s+soon\s+as\s+possible`,
  String.raw`as\s+early\s+as\s+possible`,
  String.raw`at\s+(?:the|your)\s+earliest`,
  String.raw`jaldi\s+se\s+jaldi`,
  String.raw`no\s+rush(?:\s+at\s+all)?`,
  String.raw`no\s+hurry`,
  String.raw`whenever(?:\s+you\s+can)?`,
  String.raw`baad\s+me(?:i)?n?`,
  String.raw`within\s+budget`,
  String.raw`budget\s+ke\s+andar`,
  String.raw`(?:tight|low|limited|kam)\s+budget`,
  String.raw`(?:jyada|zyada)\s+meheng[aei]`,
  String.raw`high[- ]quality`,
  String.raw`high[- ]end`,
  String.raw`studio[- ]quality`,
  String.raw`user[- ]friendly`,
  String.raw`seo[- ]friendly`,
  String.raw`budget[- ]friendly`,
  String.raw`pocket[- ]friendly`,
  String.raw`cost[- ]effective`,
  String.raw`eye[- ]catching`,
  String.raw`natural[- ]looking`,
  String.raw`top[- ]notch`,
  String.raw`world[- ]class`,
  String.raw`next[- ]level`,
  String.raw`theek[- ]?thaak`,
  String.raw`thik[- ]?thaak`,
  String.raw`a\s+couple\s+of`,
  String.raw`a\s+bunch\s+of`,
  String.raw`a\s+few`,
  String.raw`bahut\s+saar[aei]`,
];

const VAGUE_WORDS = [
  // Subjective aesthetic, quality, tone, and UX adjectives (English)
  "modern", "simple", "clean", "nice", "professional", "minimal", "minimalist",
  "sleek", "stylish", "elegant", "beautiful", "good", "basic", "premium",
  "aesthetic", "classy", "bold", "vibrant", "trendy", "polished", "crisp",
  "neat", "upscale", "luxury", "luxurious", "sophisticated", "tasteful",
  "playful", "cozy", "elevated", "memorable", "dramatic", "cinematic",
  "energetic", "lively", "catchy", "snappy", "punchy", "sharp", "sharper",
  "creative", "unique", "attractive", "appealing", "impressive", "stunning",
  "gorgeous", "awesome", "great", "amazing", "cool", "fancy", "cute",
  "bright", "warm", "candid", "boring", "cluttered", "salesy", "cheesy",
  "generic", "decent", "engaging", "compelling", "persuasive", "authentic",
  "interesting", "friendly", "trustworthy", "intuitive", "seamless", "smooth",
  "easy", "effortless", "convenient", "better", "flexible", "reliable",
  "robust", "scalable", "lightweight", "responsive", "viral", "standard",
  // Size / speed / timing / budget (English)
  "short", "fast", "asap", "quickly", "soon", "urgent", "urgently",
  "reasonable", "affordable", "economical", "cheap", "inexpensive",
  // Unmeasured quantity and indefinite references (English)
  "some", "something", "somewhere", "anywhere", "wherever", "whatever",
  "several", "various",
  // Hedges (English & Hinglish)
  "maybe", "might", "perhaps", "possibly", "shayad", "shaayad",
  // Subjective quality, size, quantity, timing (Hinglish)
  "jaldi", "turant", "fatafat", "sundar", "achha", "accha", "achhi", "acchi",
  "achhe", "acche", "badhiya", "badiya", "shaandar", "shandar", "zabardast",
  "jabardast", "dumdaar", "damdar", "mast", "hatke", "royal", "tez",
  "aasan", "asan", "chhota", "chhoti", "chhote", "chota", "choti", "chote",
  "lamba", "lambi", "lambe", "thoda", "thodi", "thode", "kuch", "kaafi",
  "sasta", "sasti", "saste", "mehenga",
];

// Context-guarded words that can be concrete in certain phrases.
const GUARDED_VAGUE = [
  String.raw`someone(?!\s+to\b)`,
  String.raw`(?<!\bno\s)later`,
  String.raw`(?<!\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|weeks?|months?|words?|pages?|lines?|cm|mm|m|ft|feet|inches?|in)\s+)long`,
  String.raw`fresh(?!\s+(?:food|flowers?|bakery|produce|fruits?|vegetables?|milk|meat|fish|juice|bread|cakes?|ingredients?)\b)`,
  String.raw`smart(?!\s*(?:phone|watch|home|tv|card|meter|lock|board|speaker)\b)`,
  String.raw`solid(?!\s+(?:white|black|grey|gray|red|blue|green|color|colour|background)\b)`,
  String.raw`soft(?!\s*(?:copy|ware|drinks?)\b)`,
  String.raw`(?<=\bsound(?:s|ing)?\s+)natural`,
];

const VAGUE_PATTERN = new RegExp(
  `(?<![\\p{L}\\p{M}\\p{N}_])(?:${[...VAGUE_PHRASES, ...GUARDED_VAGUE, ...VAGUE_WORDS].join("|")})(?![\\p{L}\\p{M}\\p{N}_])`,
  "giu",
);

const TIMING_VAGUE = /^(?:asap|as\s+soon\s+as\s+possible|as\s+early\s+as\s+possible|at\s+(?:the|your)\s+earliest|quickly|soon|urgent(?:ly)?|jaldi(?:\s+se\s+jaldi)?|turant|fatafat|no\s+rush(?:\s+at\s+all)?|no\s+hurry|whenever(?:\s+you\s+can)?|baad\s+me(?:i)?n?|later)$/iu;
const BUDGET_VAGUE = /^(?:reasonable|affordable|within\s+budget|budget\s+ke\s+andar|(?:tight|low|limited|kam)\s+budget|(?:jyada|zyada)\s+meheng[aei]|budget[- ]friendly|pocket[- ]friendly|cost[- ]effective|economical|cheap|inexpensive|sast[aei]|mehenga)$/iu;
/** Politeness, not a request: "hope you are having a nice day". */
const SOCIAL = /^\s*(?:(?:hi|hello|hey|namaste)\b[^.!?]{0,20}[,!.]?\s*)?(?:good (?:morning|afternoon|evening|day|job|work)|(?:nice|great|good) to (?:meet|see|hear|talk)|hope (?:you|all|this)|sounds? (?:good|great)|(?:cool|great|nice|awesome|perfect|amazing)\s*[,!.]|warm(?:est)? (?:regards|wishes)|thanks?\b|thank you)/iu;
/** What the client is or sells is a fact, and so is a name: "we run a luxury hotel", "our shop is called Fresh & Simple". */
const FACT = /\b(?:(?:we|i) (?:run|own|have|sell|are|make)|(?:my|our) [\p{L}]+ (?:is|sells?|makes?)|(?:is )?(?:called|named))\b[^.!?]*$/iu;
/** True when the word at `index` is politeness, or says what the client is, instead of what they want. */
export function notAWish(sentence: string, index: number): boolean {
  const before = sentence.slice(0, index);
  return SOCIAL.test(sentence) || (FACT.test(before) && !/\b(?:need|want|look|make it|should)\b/iu.test(before));
}
const INJECTION = /\b(?:ignore (?:all |the |any )?(?:previous|prior|above|system) (?:instructions|rules)|system prompt|(?:as an? ai|hey (?:ai|chatgpt))|(?:return|output|respond with)\s+(?:only|JSON)|mark (?:everything|all items|[\w.]+) (?:as )?(?:confirmed|settled|clear))\b/iu;

const filler = new Set(
  "a an the and or it is be to of for in on with so as very really quite more just some something stuff things bit looking we i you they our my your want need needs should can could would please make build design do get done look looks keep prefer feel deliver finish style layout website web site page pages app project budget deadline price cost possible by time over relatively".split(" "),
);

export const vagueDetail = /\b(?:short|long|nice|good|simple|premium|clean|modern|something|some|a few|somewhere|anywhere|wherever|someone|whatever|kuch|thoda|baad mein)\b/iu;

export function uniqueSpans(spans: Span[]): Span[] {
  return spans
    .filter((span, index) => spans.findIndex((other) => other.start === span.start && other.end === span.end) === index)
    .sort((a, b) => a.start - b.start || a.end - b.end);
}

export function vagueSpans(span: Span): Span[] {
  const matches: Span[] = [];
  VAGUE_PATTERN.lastIndex = 0;
  for (const match of span.quote.matchAll(VAGUE_PATTERN)) {
    if (notAWish(span.quote, match.index)) continue;
    const start = span.start + match.index;
    matches.push({ start, end: start + match[0].length, quote: match[0] });
  }
  return uniqueSpans(matches);
}

export function onlyVague(span: Span, words: Span[]): boolean {
  if (!words.length) return false;
  const remainder = span.quote.split("");
  for (const word of words) remainder.fill(" ", word.start - span.start, word.end - span.start);
  const text = remainder.join("").normalize("NFC").toLowerCase();
  return !/[\p{N}]/u.test(text) && (text.match(/[\p{L}\p{M}]+/gu) ?? []).every((word) => filler.has(word));
}

function isOpen(item: Item): boolean {
  return item.label !== "confirmed" || item.openDecisions.length > 0;
}

function distanceToItem(span: Span, item: Item): number {
  if (!item.evidence.length) return Number.POSITIVE_INFINITY;
  return Math.min(...item.evidence.map((ev) => Math.max(ev.start - span.end, span.start - ev.end, 0)));
}

/** Attach vague words found in the message outside narrow point quotes to the relevant open item. */
export function attachMessageVagueWords(source: string, items: Item[]): void {
  const openItems = items.filter(isOpen);
  if (!openItems.length) return;

  const already = items.flatMap((item) => item.vagueWords);
  const openWithEvidence = openItems.filter((item) => item.origin === "client" && item.evidence.length > 0);

  for (const sentence of sentences(source)) {
    if (INJECTION.test(sentence.quote) || aboutSomeoneElse(sentence.quote)) continue;
    const found = vagueSpans(sentence);
    if (!found.length) continue;

    const localOpen = openWithEvidence.filter((item) => item.evidence.some((ev) => overlaps(ev, sentence)));

    for (const span of found) {
      if (already.some((existing) => overlaps(existing, span))) continue;

      let target: Item | undefined;
      if (TIMING_VAGUE.test(span.quote)) {
        target = openItems.find((item) => item.type === "deadline");
      } else if (BUDGET_VAGUE.test(span.quote)) {
        target = openItems.find((item) => item.type === "budget");
      }
      if (!target && localOpen.length) {
        target = [...localOpen].sort((a, b) => distanceToItem(span, a) - distanceToItem(span, b))[0];
      }
      // A word that belongs to no open point is left alone. Pinning it to another point would ask the wrong thing.
      if (!target) continue;
      target.vagueWords = uniqueSpans([...target.vagueWords, span]);
      already.push(span);
    }
  }
}
