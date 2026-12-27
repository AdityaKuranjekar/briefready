import type { Span } from "../engine/types";
import { firstPlain, spanAt } from "./text";
import type { Contradiction, ContradictionKind } from "./types";

const questions: Record<ContradictionKind, string> = {
  simplicity: "You'd like it simple, and you've listed several features. Which ones are a must for the first version?",
  urgency: "You mentioned both urgency and no rush. Is there a date you need it by?",
  budget: "You mentioned a tight budget and premium quality throughout. Where should the money go first?",
  same: "Which parts should stay exactly as they are, and which should change?",
};

const no = /\b(?:not|no|don['’]t|do not|never|koi)\s+(?:\w+\s+)?$/iu;
const simple = /\bkeep (?:it|the (?:\w+ )?(?:site|website|app|design)) (?:(?:very|really|super) )?(?:simple|minimal|basic)\b(?! to)|\b(?:simple|minimal|basic) (?:website|site|app|design)\b|\b(?:site|website|app|design) (?:ekdum |bilkul )?(?:simple|saada) (?:rakh\w*|chahiye|hona)\b/giu;
const features = /\b(log[- ]?in|sign[- ]?up|payments?|cart|checkout|booking|chat|blog|gallery|dashboard|map|search|reviews?|notifications?|admin|wishlist|coupons?|tracking|newsletter|calendar|forum|subscriptions?|video call|multi[- ]?language|invoic\w+|inventory)\b/giu;
const urgent = /\b(?:urgent(?:ly)?|asap|immediately|as soon as possible|jaldi)\b/giu;
const relaxed = /\b(?:take your (?:own )?time|no (?:rush|hurry)|not urgent|no deadline|aaram se|(?:koi )?jaldi nahin?)\b(?! to (?:reply|respond|quote|get back|answer))/giu;
const tight = /\b(?:(?:small|tight|low|limited|shoestring) budget|budget (?:is )?(?:very |quite |really )?(?:low|tight|small|limited|kam)|kam budget|as cheap as possible)\b/giu;
const allPremium = /\b(?:premium everything|everything (?:(?:should|must|has to) be |to be )?(?:premium|top[- ]class|high[- ]end|the best|luxur\w+)|(?:premium|top[- ]class|best) (?:quality )?(?:in )?everything|sab kuch (?:premium|best|top[- ]class))\b/giu;
const keepSame = /\b(?:keep (?:everything|it all|all of it)(?: exactly)? (?:the )?(?:same|as (?:it )?is|unchanged)|keep the (?:design|look) (?:exactly )?(?:the )?same|(?:don['’]t|do not) change anything|sab kuch same|kuch (?:bhi )?(?:change|badalna) (?:mat|nahi)\w*)\b/giu;
const redo = /\b(?:redesign|revamp|makeover|(?:completely |totally )?new (?:design|look)|naya design|change the (?:whole |entire )?(?:design|look))\b/giu;

/** From the first listed feature to the last, when the message lists five or more different ones. */
function featureList(message: string): Span | undefined {
  const matches = [...message.matchAll(features)];
  if (new Set(matches.map((m) => m[0].toLowerCase().replace(/s$/, ""))).size < 5) return undefined;
  const last = matches.at(-1)!;
  return spanAt(message, matches[0]!.index, last.index + last[0].length);
}

/** Pairs of the client's own words that pull against each other. */
export function contradictions(message: string): Contradiction[] {
  const found: Contradiction[] = [];
  const add = (kind: ContradictionKind, first: Span | undefined, second: () => Span | undefined) => {
    const other = first && second();
    if (first && other) found.push({ kind, first, second: other, question: questions[kind] });
  };
  add("simplicity", firstPlain(message, simple, no), () => featureList(message));
  add("urgency", firstPlain(message, urgent, no, /^\s+nahi/iu), () => firstPlain(message, relaxed));
  add("budget", firstPlain(message, tight, no), () => firstPlain(message, allPremium, no));
  add("same", firstPlain(message, keepSame), () => firstPlain(message, redo, no));
  return found;
}
