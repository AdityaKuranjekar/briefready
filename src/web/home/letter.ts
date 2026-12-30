import { UNSURE, type Phrase, type Picks } from "./graph";

/** A phrase stays open until a reading is chosen: skipping it and "I'm not sure" read the same. */
export const openPhrases = (picks: Picks) => [0, 1, 2].filter((phrase) => picks[phrase] == null || picks[phrase] === UNSURE);

export function letterFor(words: readonly Phrase[], picks: Picks) {
  const open = openPhrases(picks);
  return {
    open: open.map((phrase) => ({ phrase, text: words[phrase]!.client })),
    known: [0, 1, 2].filter((phrase) => !open.includes(phrase)).map((phrase) => ({ phrase, text: words[phrase]!.readings[picks[phrase]!]! })),
  };
}

export const listed = (known: readonly { text: string }[]) =>
  known.map(({ text }) => text.charAt(0).toLowerCase() + text.slice(1)).join(", ");
