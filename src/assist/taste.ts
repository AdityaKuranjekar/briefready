import { spanAt } from "./text";
import type { TasteChoice } from "./types";

type Taste = "premium" | "modern" | "clean" | "catchy" | "simple";
type Trade = "brand" | "web" | "video" | "writing" | "photo" | "other";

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
  ["brand", /\b(?:logo|poster|flyer|brochure|packaging|label|banner|menu card|invite|invitation|card)s?\b/giu],
];

const options: Record<Taste, Record<Trade, string[]>> = {
  premium: {
    brand: ["quiet with lots of space", "classic with fine serif letters", "rich with deep colours and gold"],
    web: ["quiet and spacious", "editorial like a magazine", "rich with deep colours"],
    video: ["slow and cinematic", "crisp with minimal text", "rich colours with soft music"],
    writing: ["calm and precise", "expert and detailed", "warm and storytelling"],
    photo: ["soft natural light", "dark and dramatic", "bright studio white"],
    other: ["quiet and understated", "classic and formal", "rich and detailed"],
  },
  modern: {
    brand: ["flat geometric shapes", "bold type only", "soft rounded shapes"],
    web: ["large type and open space", "dark with bright accents", "soft cards and rounded corners"],
    video: ["fast cuts", "smooth motion graphics", "handheld and natural"],
    writing: ["short and conversational", "direct with headings", "current with examples"],
    photo: ["bright and minimal", "candid lifestyle", "strong colour backdrops"],
    other: ["plain and minimal", "bright and colourful", "dark and sharp"],
  },
  clean: {
    brand: ["one colour and simple type", "a small icon beside the name", "lots of space, no extra lines"],
    web: ["white space and few colours", "a strict grid with clear boxes", "one column, one action per screen"],
    video: ["plain cuts with no effects", "small neat captions", "a single steady background"],
    writing: ["short sentences", "clear headings and lists", "formal with no jargon"],
    photo: ["plain white background", "soft even light", "one object with no props"],
    other: ["few colours", "clear sections", "formal and tidy"],
  },
  catchy: {
    brand: ["bright contrasting colours", "a playful mascot", "big bold lettering"],
    web: ["a big headline", "bright colours", "movement as you scroll"],
    video: ["a hook in the first seconds", "music with quick cuts", "large on-screen text"],
    writing: ["a question as the opening", "punchy short headlines", "a touch of humour"],
    photo: ["strong colours", "an unusual angle", "people in action"],
    other: ["bright and loud", "playful", "one surprising idea"],
  },
  simple: {
    brand: ["only the name in clean type", "one plain symbol with the name", "one colour that prints anywhere"],
    web: ["one page with the essentials", "a few pages with plain menus", "large buttons and very little text"],
    video: ["one person talking", "photos with text and music", "straight cuts with captions"],
    writing: ["everyday words", "short pieces with one idea", "step-by-step points"],
    photo: ["plain background", "natural light", "one product in each shot"],
    other: ["only the essentials", "plain and easy to read", "few steps"],
  },
};

/** "Premium plan", "modern history", "clean the data": the word is not describing the work's look. */
const notTaste = /^\s+(?:plans?\b|subscription|membership|tier|version|account|users?\b|history|art\b|languages|question|doubt|request|task\b|to (?:use|understand)|water|energy)/iu;
const cleaningVerb = /^\s+(?:up\b|the\b|our\b|my\b|this\b|these\b)/iu;
const rejected = /(?:\b(?:not|no|nothing|never|don['’]t want|do not want|without)\b(?:\s+\p{L}+){0,2}\s+|\bfor (?:working |busy )?)$/iu;

function tradeNear(message: string): (at: number) => Trade {
  const mentions = trades.flatMap(([trade, pattern]) => [...message.matchAll(pattern)].map((m) => ({ trade, at: m.index })));
  return (at) => mentions.reduce<{ trade: Trade; distance: number }>((best, mention) => {
    const distance = Math.abs(mention.at - at);
    return distance < best.distance ? { trade: mention.trade, distance } : best;
  }, { trade: "other", distance: Infinity }).trade;
}

/** Turns a taste word into choices the client can pick from. At most three, one per meaning. */
export function tasteChoices(message: string): TasteChoice[] {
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
    const [a, b, c] = options[taste][trade(match.index)] as [string, string, string];
    found.push({
      ...spanAt(message, match.index, end), word, options: [a, b, c],
      question: `When you say “${word}”, which is closer: ${a}, ${b}, or ${c}? Or something else?`,
    });
    if (found.length === 3) break;
  }
  return found;
}
