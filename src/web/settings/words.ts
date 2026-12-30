import type { Brief, Item, Question, Span } from "../../engine/types";
import type { WorkKind } from "./store";

const KIND_HINTS: Record<WorkKind, string[]> = {
  general: [
    "Agree on the final list of deliverables before starting.",
    "Confirm how many rounds of changes are included.",
    "Confirm what file formats or handover access the client needs.",
    "Agree on the payment schedule and what counts as done.",
  ],
  web: [
    "Confirm whether the site must fit both phones and desktop screens.",
    "Check who owns the domain name and web hosting account.",
    "Confirm where contact forms should send messages.",
    "Agree on who handles text and image updates after launch.",
  ],
  app: [
    "Confirm whether the app is for Android, iPhone, or both.",
    "Check whose developer account will publish the app to the stores.",
    "Confirm if users need to sign in and where their data lives.",
    "Agree on how test builds will be checked before release.",
  ],
  shop: [
    "Confirm how many products and variants need to be added.",
    "Check which payment provider account the client already has.",
    "Confirm shipping zones, delivery fees, and tax rules.",
    "Agree on how new orders should notify the shop owner.",
  ],
  brand: [
    "Confirm which file formats are needed, such as SVG, PNG, and print PDF.",
    "Agree on how many initial concepts and revision rounds are included.",
    "Confirm whether the brand will be used in print or on signboards.",
    "Check if colour codes and font licences are part of the handover.",
  ],
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function slugFor(word: string): string {
  const base = word
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  return base || "word";
}

function normalizeWords(extraUnclear: string[]): string[] {
  const seen = new Set<string>();
  const words: string[] = [];
  for (const raw of extraUnclear) {
    const clean = raw.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    words.push(clean);
  }
  return words;
}

function matchWordInSpans(spans: Span[], word: string): Span[] {
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}_])${escapeRegExp(word)}(?![\\p{L}\\p{N}_])`, "giu");
  const matches: Span[] = [];
  for (const span of spans) {
    for (const found of span.quote.matchAll(pattern)) {
      if (found.index === undefined) continue;
      matches.push({
        start: span.start + found.index,
        end: span.start + found.index + found[0].length,
        quote: found[0],
      });
    }
  }
  return matches;
}

function mergeSpans(existing: Span[], added: Span[]): Span[] {
  const out = [...existing];
  for (const span of added) {
    if (!out.some((item) => item.start === span.start && item.end === span.end)) {
      out.push(span);
    }
  }
  return out.sort((a, b) => a.start - b.start || a.end - b.end);
}

/** Marks a question that comes from the words someone added in Settings. */
export const WORD_ID = "word-";

/**
 * Marks any item whose quote contains one of the user's extra unclear words
 * as unclear, and adds a question to clarify each matched word.
 */
export function applyWords(brief: Brief, extraUnclear: string[], answers: Readonly<Record<string, string>> = {}): Brief {
  const words = normalizeWords(extraUnclear);
  if (words.length === 0) return brief;

  let changed = false;
  const addedQuestions = new Map<string, Question>();
  const existingIds = new Set([...brief.questions, ...brief.laterQuestions].map((q) => q.id));

  const items: Item[] = brief.items.map((item) => {
    if (item.evidence.length === 0) return item;

    const matchedSpans: Span[] = [];
    const matchedWords: string[] = [];
    const extraDecisionIds: string[] = [];
    const answered: { decisionId: string; text: string }[] = [];

    for (const word of words) {
      const hits = matchWordInSpans(item.evidence, word);
      if (hits.length === 0) continue;
      matchedSpans.push(...hits);
      const shown = hits[0]!.quote;
      matchedWords.push(shown);
      const decisionId = WORD_ID + slugFor(word);
      const told = answers[decisionId];
      if (told) { answered.push({ decisionId, text: told }); continue; }
      extraDecisionIds.push(decisionId);

      const existingQuestion = addedQuestions.get(decisionId);
      if (existingQuestion) {
        if (!existingQuestion.itemIds.includes(item.id)) {
          existingQuestion.itemIds.push(item.id);
        }
      } else if (!existingIds.has(decisionId)) {
        addedQuestions.set(decisionId, {
          id: decisionId,
          type: item.type,
          question: `What do you mean by "${shown}"?`,
          ask: `You mentioned "${shown}". What does that look like in practice?`,
          why: `You marked "${shown}" as unclear in your settings.`,
          options: [],
          rework: 2,
          itemIds: [item.id],
          about: hits[0],
        });
      }
    }

    if (answered.length) changed = true;
    const noted = answered.length ? { ...item, answers: [...(item.answers ?? []), ...answered] } : item;
    if (matchedSpans.length === 0) return noted;
    changed = true;

    const openDecisions = [...item.openDecisions];
    for (const id of extraDecisionIds) {
      if (!openDecisions.includes(id)) openDecisions.push(id);
    }

    return {
      ...noted,
      label: "unclear",
      place: item.condition ? "clear-if" : "waiting",
      vagueWords: mergeSpans(item.vagueWords, matchedSpans),
      openDecisions,
      reason: item.place === "clear" ? `Contains "${matchedWords[0]}", which you marked as unclear.` : item.reason,
    };
  });

  if (!changed) return brief;

  const questions = [...brief.questions];
  const laterQuestions = [...brief.laterQuestions];
  for (const question of addedQuestions.values()) {
    if (questions.length < 3) questions.push(question);
    else laterQuestions.push(question);
  }

  return { ...brief, items, questions, laterQuestions };
}

/** Returns 3 to 5 plain checklist lines tailored to the chosen kind of work. */
export function kindHints(kind: WorkKind): string[] {
  const hints = KIND_HINTS[kind] ?? KIND_HINTS.general;
  return [...hints];
}
