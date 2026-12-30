export type RiskKind =
  | "pay-after-launch"
  | "free-sample"
  | "unlimited-changes"
  | "small-changes-later"
  | "exposure-not-pay"
  | "source-files"
  | "short-deadline";

export interface Risk {
  kind: RiskKind;
  label: string;
  quote: string;
  start: number;
  end: number;
  question: string;
}

interface Rule {
  kind: RiskKind;
  label: string;
  question: string;
  patterns: RegExp[];
  /** If any guard matches the local clause around the hit, skip this match. */
  guards?: RegExp[];
}

const RULES: readonly Rule[] = [
  {
    kind: "pay-after-launch",
    label: "Pay only after launch",
    question: "Can we split payment, with part upfront before I start and the rest on delivery?",
    patterns: [
      /\b(?:pay|payment|paid|release\s+(?:the\s+)?(?:payment|money|funds|amount)|settle\s+(?:the\s+)?(?:payment|bill|invoice))\s+(?:you\s+)?(?:only\s+)?(?:after|once|when)\s+(?:the\s+)?(?:site|website|app|project|store|work|it)?\s*(?:is\s+)?(?:launched|live|goes\s+live|delivered|done|finished|completed|making\s+money|starts?\s+earning)\b/i,
      /\b(?:full|100%|entire|total)\s+(?:payment|amount)\s+(?:after|on|once)\s+(?:launch|delivery|completion|going\s+live)\b/i,
      /\bno\s+(?:advance|upfront|deposit)\b/i,
      /\b(?:launch|live|delivery|kaam)\s+(?:hone\s+)?(?:pura\s+hone\s+)?ke\s+baad\s+(?:hi\s+)?(?:pay|payment|paise|paisa)\b/i,
      /\b(?:pehle|pahle)\s+kaam\s+(?:dikhao|karo|pura\s+karo|khatam\s+karo)[^.!?\n]{0,25}\b(?:phir|fir|baad\s+me(?:in)?)\s+(?:pay|payment|paise|paisa)\b/i,
      /\b(?:kaam\s+dekh\s+kar|dekhne\s+ke\s+baad)\s+(?:pay|payment|paise|paisa)\b/i,
      /\b(?:advance|upfront)\s+nahi\s+(?:de|denge|milega|hoga)\b/i,
    ],
    guards: [
      /\b(?:\d{1,2}\s*%|half|balance|remaining|rest|second\s+(?:half|milestone|part)|final\s+(?:half|part|milestone)|baaki|baki)\b/i,
      /\b(?:upfront|advance|deposit)\s+(?:now|today|first|to\s+start)\b/i,
    ],
  },
  {
    kind: "free-sample",
    label: "Free sample first",
    question: "Would you like to start with a small paid test task instead of a free sample?",
    patterns: [
      /\b(?:free|unpaid)\s+(?:sample|test\s*(?:task|work|project|design|page)?|mockup|mock-up|draft|demo|prototype|trial\s+(?:task|work|design|project))\b/i,
      /\b(?:do|make|send|share|design|build|create)\s+(?:us\s+|me\s+)?(?:a\s+|one\s+|1\s+)?(?:sample|mockup|mock-up|draft|demo|page|logo|homepage)\s+(?:for\s+)?free\b/i,
      /\b(?:sample|mockup|mock-up|draft|demo|test\s+task)\s+(?:first|before\s+(?:we\s+)?(?:hire|pay|commit|confirm|start))\b/i,
      /\b(?:free\s+me(?:in)?|bina\s+paise\s+ke)\s+(?:ek\s+)?(?:sample|design|mockup|demo|trial|logo|page)\b/i,
      /\b(?:pehle|pahle)\s+(?:ek\s+)?(?:free\s+)?(?:sample|demo|mockup|design)\s+(?:dikhao|bhej\s*do|bana\s*do|de\s*do)\b/i,
      /\b(?:sample|demo|mockup)\s+(?:bana\s*do|bhej\s*do|dikhao)[^.!?\n]{0,25}\b(?:phir|fir)\s+(?:decide|confirm|hire|pay)\b/i,
    ],
    guards: [
      /\bpaid\s+(?:sample|test|trial|mockup|demo)\b/i,
      /\b(?:happy|willing|ready)\s+to\s+pay\s+for\s+(?:a\s+|the\s+)?(?:sample|test|trial|mockup)\b/i,
      /\bfree\s+(?:trial\s+(?:button|cta|banner|section|link)|shipping|delivery|consultation|call)\b/i,
    ],
  },
  {
    kind: "unlimited-changes",
    label: "Unlimited changes",
    question: "Can we agree on two rounds of changes, with extra rounds priced separately?",
    patterns: [
      /\bunlimited\s+(?:revisions?|changes?|edits?|tweaks?|iterations?|rounds?)\b/i,
      /\b(?:as\s+many|any\s+number\s+of)\s+(?:revisions?|changes?|edits?|tweaks?)\s+as\s+(?:we\s+)?(?:need|want|needed)\b/i,
      /\b(?:keep\s+)?(?:revising|editing|tweaking|changing|revisions?|changes?)\s+until\s+(?:we\s+are\s+|i\s+am\s+|we\s+|it\s+is\s+)?(?:100%\s+)?(?:happy|satisfied|love\s+it|perfect)\b/i,
      /\b(?:jab\s+tak)\s+(?:pasand|perfect|final|khush|satisfied)\s+(?:na\s+aaye|na\s+ho|nahi\s+hota)[^.!?\n]{0,30}\b(?:change|changes|edit|revision|revisions|tweak)\b/i,
      /\b(?:jitni\s+baar|jitne\s+baar)\s+(?:bole|chahe|zaroorat\s+ho)[^.!?\n]{0,25}\b(?:change|changes|edit|revision)\b/i,
    ],
    guards: [
      /\b(?:no|not|without|don't\s+need|do\s+not\s+need)\s+unlimited\b/i,
    ],
  },
  {
    kind: "small-changes-later",
    label: "Extra changes later",
    question: "How should we handle small changes after handover, as a separate quote or hourly rate?",
    patterns: [
      /\b(?:small|minor|quick|tiny|little)\s+(?:changes?|tweaks?|edits?|fixes?|updates?)\s+(?:later|after\s+(?:launch|handover|delivery)|whenever\s+(?:we\s+)?need(?:ed)?|on\s+and\s+off|from\s+time\s+to\s+time)\b/i,
      /\b(?:a\s+few|some)\s+(?:small|minor|quick)\s+(?:changes?|tweaks?|edits?|updates?)\s+(?:down\s+the\s+line|afterwards|later)\b/i,
      /\b(?:baad\s+me(?:in)?|launch\s+ke\s+baad)\s+(?:chote|chhote|chote\s+mote|chhote\s+mote|thode|halke\s+fulke|small)\s+(?:changes?|edits?|tweaks?|updates?)\b/i,
      /\b(?:chote\s+mote|chhote\s+mote|chote|halke\s+fulke)\s+(?:changes?|edits?|updates?)\s+(?:baad\s+me(?:in)?|hote\s+rahenge|kar\s+dena)\b/i,
    ],
    guards: [
      /\b(?:billed?\s+separately|pay\s+hourly|hourly\s+rate|separate\s+(?:quote|retainer|budget)|paid\s+retainer|extra\s+cost)\b/i,
    ],
  },
  {
    kind: "exposure-not-pay",
    label: "Exposure instead of pay",
    question: "What is the paid budget for this project before we begin?",
    patterns: [
      /\b(?:great|good|lots\s+of|huge)\s+(?:exposure|visibility|publicity)\s+(?:for\s+you|for\s+your\s+portfolio|instead\s+of\s+(?:pay|payment|money|budget))\b/i,
      /\b(?:exposure|visibility|credit|shoutout)\s+instead\s+of\s+(?:pay|payment|money|budget|fee)\b/i,
      /\b(?:no\s+budget|tight\s+on\s+budget|zero\s+budget|cannot\s+pay|can't\s+pay)[^.!?\n]{0,45}\b(?:exposure|portfolio|credit|visibility|future\s+(?:paid\s+)?(?:work|projects?)|revenue\s+share|profit\s+share|equity)\b/i,
      /\b(?:great|good)\s+for\s+your\s+portfolio\b/i,
      /\b(?:work\s+for|only\s+offer)\s+(?:exposure|credit|equity|revenue\s+share|profit\s+share)\b/i,
      /\b(?:abhi\s+)?(?:budget|paise|paisa)\s+nahi\s+(?:hai|h)[^.!?\n]{0,45}\b(?:exposure|portfolio|credit|aage\s+(?:bahut\s+)?kaam|bada\s+project|baad\s+me(?:in)?\s+kaam)\b/i,
      /\b(?:paise|payment)\s+ki\s+jagah\s+(?:exposure|credit|portfolio|equity)\b/i,
      /\bportfolio\s+ke\s+liye\s+(?:accha|achha|best|badiya|badhiya)\s+(?:hoga|rahega)\b/i,
    ],
  },
  {
    kind: "source-files",
    label: "All source files",
    question: "Should editable source files be included in this quote, or priced as an add-on?",
    patterns: [
      /\b(?:share|send|give|hand\s+over|include|deliver|provide|need|want)\s+(?:us\s+|me\s+)?(?:all\s+)?(?:the\s+)?(?:editable\s+|raw\s+|original\s+)?(?:source|working|project|psd|figma|ai|after\s+effects)\s+files?\b/i,
      /\b(?:all|every)\s+(?:the\s+)?(?:raw|editable|source|working)\s+(?:files?|footage)\b/i,
      /\b(?:saari|sari|sab|saare|sare|pura|poora)\s+(?:source|raw|editable|working|figma|psd)\s+files?\s+(?:chahiye|de\s*dena|share\s+karna|bhej\s*dena|dena)\b/i,
      /\b(?:source|raw|editable|working)\s+files?\s+(?:bhi\s+)?(?:chahiye|de\s*dena|share\s+karna|bhej\s*dena)\b/i,
    ],
    guards: [
      /\b(?:i|we)\s+(?:will|'ll|can)?\s*(?:share|send|provide|upload|attach)\s+(?:you\s+)?(?:our|my|the\s+client'?s)\s+(?:brand|logo|raw|source|working|design|photo|image)/i,
      /\bhere\s+(?:are|is)\s+(?:our|my)\s+(?:raw|source|logo|brand)/i,
      /\b(?:sending|sharing|attaching)\s+(?:you\s+)?(?:our|my)\s+(?:raw|source|logo|brand)/i,
    ],
  },
  {
    kind: "short-deadline",
    label: "Very short deadline",
    question: "Is that deadline fixed, or can we set a realistic delivery date or rush fee?",
    patterns: [
      /\b(?:need|want|deliver|finish|complete|launch|ready|done|live)\s+(?:it\s+|this\s+|everything\s+|the\s+(?:site|website|app|logo|design|video|work|project)\s+)?(?:by\s+)?(?:tonight|today\s+itself|eod\s+today|end\s+of\s+(?:the\s+)?day\s+today|tomorrow\s+morning|within\s+(?:24|[1-9]|1[0-9]|2[0-3])\s*(?:hours?|hrs?)|in\s+(?:24|[1-9]|1[0-9]|2[0-3])\s*(?:hours?|hrs?))\b/i,
      /\b(?:by\s+tonight|by\s+tomorrow\s+morning|within\s+(?:24|[1-9]|1[0-9]|2[0-3])\s*(?:hours?|hrs?))\b/i,
      /\b(?:aaj\s+(?:raat|sham|shaam)\s+tak|aaj\s+hi|kal\s+subah\s+tak|(?:24|[1-9]|1[0-9]|2[0-3])\s*(?:ghante|ghanto|hours?|hrs?)\s+me(?:in)?)\s+(?:chahiye|de\s*do|bhej\s*do|ready\s+chahiye|kar\s*do|hona\s+chahiye)\b/i,
      /\b(?:chahiye|ready\s+chahiye|deliver\s+karna\s+hai)\s+(?:aaj\s+(?:raat|sham|shaam)\s+tak|aaj\s+hi|kal\s+subah\s+tak|(?:24|[1-9]|1[0-9]|2[0-3])\s*(?:ghante|hours?|hrs?)\s+me(?:in)?)\b/i,
    ],
    guards: [
      /\b(?:call|talk|chat|meet|meeting|quote|estimate|rate|pricing|reply|respond|response|start|kickoff|kick\s+off|confirm|let\s+me\s+know|baat|milte)\b/i,
    ],
  },
];

/** Returns the sentence or clause around a match so guards check local context, not the whole message. */
function clauseAround(source: string, start: number, end: number): string {
  let left = start;
  while (left > 0 && !/[.!?\n]/.test(source[left - 1]!)) left--;
  let right = end;
  while (right < source.length && !/[.!?\n]/.test(source[right]!)) right++;
  return source.slice(left, right);
}

/**
 * Scans a client message for common payment and scope traps.
 * Every returned item carries an exact quote from `source` (`source.slice(start, end)`).
 */
export function findRisks(source: string): Risk[] {
  if (!source.trim()) return [];
  const found: Risk[] = [];

  for (const rule of RULES) {
    let best: { start: number; end: number; quote: string } | null = null;

    for (const pattern of rule.patterns) {
      const global = new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : pattern.flags + "g");
      for (const match of source.matchAll(global)) {
        if (match.index === undefined || !match[0]) continue;
        const start = match.index;
        const end = start + match[0].length;
        const clause = clauseAround(source, start, end);
        if (rule.guards?.some((guard) => guard.test(clause))) continue;
        if (!best || start < best.start) {
          best = { start, end, quote: source.slice(start, end) };
        }
      }
    }

    if (best) {
      found.push({
        kind: rule.kind,
        label: rule.label,
        quote: best.quote,
        start: best.start,
        end: best.end,
        question: rule.question,
      });
    }
  }

  return found.sort((a, b) => a.start - b.start);
}
