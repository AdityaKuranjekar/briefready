import { spanAt } from "./text";
import type { TasteChoice } from "./types";

type Taste = "premium" | "modern" | "clean" | "catchy" | "simple";
/** The kinds of work we have fitting choices for. Anything else is asked for an example instead. */
export type TasteKind = "logo" | "web" | "video" | "writing" | "photo";
type Trade = TasteKind | "other";

const words: Record<string, Taste> = {
  premium: "premium", luxury: "premium", luxurious: "premium", elegant: "premium", classy: "premium", royal: "premium", shandaar: "premium", shandar: "premium",
  modern: "modern", trendy: "modern", stylish: "modern",
  clean: "clean", professional: "clean", saaf: "clean",
  catchy: "catchy", attractive: "catchy", "eye-catching": "catchy", bold: "catchy", unique: "catchy", hatke: "catchy", mast: "catchy", zabardast: "catchy", jabardast: "catchy", dhamakedar: "catchy",
  simple: "simple", minimal: "simple", saada: "simple", sada: "simple", sundar: "clean",
};
const wordPattern = new RegExp(`(?<![\\p{L}\\p{N}-])(?:${Object.keys(words).join("|")})(?![\\p{L}\\p{N}-])`, "giu");

const trades: [Trade, RegExp][] = [
  ["video", /\b(?:videos?|reels?|animations?|film|shoot(?:ing)? a video|youtube|edit(?:ing)? (?:our|the|my) (?:reel|video))\b/giu],
  ["photo", /\b(?:photos?|photography|photoshoot|pictures?)\b/giu],
  ["writing", /\b(?:articles?|blogs?|copywriting|captions?|content writing|script|description)\b/giu],
  ["web", /\b(?:web ?site|site|app|page|portfolio|online store|dashboard)\b/giu],
  ["logo", /\blogos?\b/giu],
  ["other", /\b(?:poster|flyer|brochure|packaging|label|banner|menu card|invite|invitation|card)s?\b/giu],
];

const options: Record<Taste, Record<TasteKind, string[]>> = {
  premium: {
    logo: ["quiet with lots of space", "classic with fine serif letters", "rich with deep colours and gold"],
    web: ["quiet and spacious", "editorial like a magazine", "rich with deep colours"],
    video: ["slow and cinematic", "crisp with minimal text", "rich colours with soft music"],
    writing: ["calm and precise", "expert and detailed", "warm and storytelling"],
    photo: ["soft natural light", "dark and dramatic", "bright studio white"],
  },
  modern: {
    logo: ["flat geometric shapes", "bold type only", "soft rounded shapes"],
    web: ["large type and open space", "dark with bright accents", "soft cards and rounded corners"],
    video: ["fast cuts", "smooth motion graphics", "handheld and natural"],
    writing: ["short and conversational", "direct with headings", "current with examples"],
    photo: ["bright and minimal", "candid lifestyle", "strong colour backdrops"],
  },
  clean: {
    logo: ["one colour and simple type", "a small icon beside the name", "lots of space, no extra lines"],
    web: ["white space and few colours", "a strict grid with clear boxes", "one column, one action per screen"],
    video: ["plain cuts with no effects", "small neat captions", "a single steady background"],
    writing: ["short sentences", "clear headings and lists", "formal with no jargon"],
    photo: ["plain white background", "soft even light", "one object with no props"],
  },
  catchy: {
    logo: ["bright contrasting colours", "a playful mascot", "big bold lettering"],
    web: ["a big headline", "bright colours", "movement as you scroll"],
    video: ["a hook in the first seconds", "music with quick cuts", "large on-screen text"],
    writing: ["a question as the opening", "punchy short headlines", "a touch of humour"],
    photo: ["strong colours", "an unusual angle", "people in action"],
  },
  simple: {
    logo: ["only the name in clean type", "one plain symbol with the name", "one colour that prints anywhere"],
    web: ["one page with the essentials", "a few pages with plain menus", "large buttons and very little text"],
    video: ["one person talking", "photos with text and music", "straight cuts with captions"],
    writing: ["everyday words", "short pieces with one idea", "step-by-step points"],
    photo: ["plain background", "natural light", "one product in each shot"],
  },
};

/** "Premium plan", "modern history", "clean the data": the word is not describing the work's look. */
const notTaste = /^\s+(?:plans?\b|subscription|membership|tier|version|account|users?\b|history|art\b|languages|question|doubt|request|task\b|to (?:use|understand)|water|energy)/iu;
const cleaningVerb = /^\s+(?:up\b|the\b|our\b|my\b|this\b|these\b)/iu;
const rejected = /(?:\b(?:not|no|nothing|never|don['’]t want|do not want|without)\b(?:\s+\p{L}+){0,2}\s+|\bfor (?:working |busy )?)$/iu;

/** "We'll send the clips and the logo": what they hand over is not what they want made. */
const supplied = /\b(?:send(?:ing)?|share|sharing|have|has|got|attach(?:ed)?|provide|give|already)\b[^.!?\n]*$/iu;

/** The kind of work the word is about: named in the same sentence, or else the first work they ask for. */
function tradeNear(message: string): (at: number) => Trade {
  const mentions = trades.flatMap(([trade, pattern]) => [...message.matchAll(pattern)].map((m) => ({ trade, at: m.index })))
    .filter(({ at }) => !supplied.test(message.slice(Math.max(0, at - 60), at)))
    .sort((a, b) => a.at - b.at);
  return (at) => {
    const same = mentions.filter((mention) => !/[.!?\n।]/u.test(message.slice(Math.min(at, mention.at), Math.max(at, mention.at))))
      .sort((a, b) => Math.abs(a.at - at) - Math.abs(b.at - at));
    return (same[0] ?? mentions[0])?.trade ?? "other";
  };
}

/** Turns a taste word into choices the client can pick from. At most three words, one per meaning.
 *  `kind` is the caller's better knowledge of the work. With no fitting set, `options` is empty. */
export function tasteChoices(message: string, kind?: TasteKind): TasteChoice[] {
  const found: TasteChoice[] = [];
  const seen = new Set<string>();
  let trade: ((at: number) => Trade) | undefined;
  for (const match of message.matchAll(wordPattern)) {
    const word = match[0];
    const taste = words[word.toLowerCase()]!;
    const end = match.index + word.length;
    const before = message.slice(Math.max(0, match.index - 40), match.index);
    const after = message.slice(end, end + 30);
    if (seen.has(word.toLowerCase())) continue;
    if (notTaste.test(after) || rejected.test(before) || /^\s+nahin?\b/iu.test(after)) continue;
    if (word.toLowerCase() === "clean" && cleaningVerb.test(after)) continue;
    // A capitalised word before another capitalised word is part of a name.
    if (/^\p{Lu}/u.test(word) && /^ \p{Lu}/u.test(after)) continue;
    seen.add(word.toLowerCase());
    trade ??= tradeNear(message);
    const work = kind ?? trade(match.index);
    const [a, b, c] = work === "other" ? [] : options[taste][work];
    found.push({
      ...spanAt(message, match.index, end), word, options: a ? [a, b!, c!] : [],
      question: a ? `When you say “${word}”, which is closer: ${a}, ${b}, or ${c}? Or something else?`
        : `When you say “${word}”, could you send one example you like?`,
    });
    if (found.length === 3) break;
  }
  return found;
}
