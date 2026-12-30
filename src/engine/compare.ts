import { cancel } from "../loop/drift";
import type { Brief, Item, ItemType } from "./types";
import { relativeDeadline } from "./work";

export type Change = "added" | "changed" | "dropped" | "unchanged";
/** `was` and `now` are always the client's own words. */
export interface ChangeRow { change: Change; type: ItemType; title: string; was?: string; now?: string }

/** One thing they said, and the sentence they said it in. `key` ignores how it was worded. */
interface Said { key: string; words: string }

const pageName = /\b(?:home|about(?: us)?|menu|contact(?: us)?|services|products|portfolio|gallery|faq|pricing|testimonials|blog)\b(?!\s+form\b)/giu;
const months = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const day = "(?:3[01]|[12]\\d|0?[1-9])(?:st|nd|rd|th)?";
const calendar = new RegExp(`\\b(?:${day}[\\s-]+(?:of\\s+)?${months}|${months}\\s+${day})\\b`, "giu");
const number = "\\d+(?:,\\d+)*(?:\\.\\d+)?";
const scale = "(?:\\s*(?:k|thousand|hazaar|hazar|lakh|lac|crore)\\b)?";
const money = new RegExp(`(?:₹|\\$|£|€|\\b(?:rs\\.?|inr|usd))\\s*${number}${scale}` +
  `|\\b${number}${scale}\\s*(?:rupees|rupaye|dollars|inr|usd)\\b` +
  `|\\b${number}\\s*(?:k|hazaar|hazar|lakh|lac|crore)\\b` +
  `|(?<=\\bbudget\\s+(?:(?:is|of|hai|ab|now)\\s+|[:=]\\s*)?)${number}\\b`, "giu");
const scales: Record<string, number> = { k: 1e3, thousand: 1e3, hazaar: 1e3, hazar: 1e3, lakh: 1e5, lac: 1e5, crore: 1e7 };

const clauses = (text: string) => text.split(/[!?;\n]|\.(?!\d)(?<!\brs\.)|\b(?:but|lekin|instead|uski jagah)\b/iu)
  .map((part) => part.trim()).filter(Boolean);

const amountKey = (text: string) => {
  const unit = /(?:k|thousand|hazaar|hazar|lakh|lac|crore)\b/iu.exec(text)?.[0].toLowerCase();
  return String(Number(/\d[\d,]*(?:\.\d+)?/u.exec(text)![0].replace(/,/g, "")) * (unit ? scales[unit]! : 1));
};
const dateKey = (text: string) => Number(/\d+/u.exec(text)![0]) + " " + /[a-z]{3}/iu.exec(text.replace(/\d+(?:st|nd|rd|th)|\bof\b/giu, ""))![0].toLowerCase();

/** "Not 12 January" and "instead of Rs 5000" name the old value, not a new one. */
const refused = (clause: string, at: number) => /\b(?:not|instead of|rather than)\s+(?:(?:by|on|the)\s+)?$/iu.test(clause.slice(0, at));

function values(texts: string[], pattern: RegExp, key: (found: string) => string): Said[] {
  return texts.flatMap((words) => [...words.matchAll(pattern)]
    .filter((match) => !refused(words, match.index))
    .map((match) => ({ key: key(match[0]), words })));
}

const dates = (texts: string[]) => {
  const exact = values(texts, calendar, dateKey);
  if (exact.length) return exact;
  return values(texts, new RegExp(relativeDeadline.source, "giu"), (found) => found.toLowerCase().replace(/^(?:by|before|on)\s+/u, ""));
};

/** A page word counts only where they are talking about pages, adding one or removing one. */
function pages(texts: string[], known: ReadonlySet<string> = new Set()): (Said & { gone: boolean })[] {
  return texts.flatMap((words) => {
    const gone = cancel.test(words);
    const about = /\bpages?\b/iu.test(words) || /\b(?:add|also|bhi)\b/iu.test(words);
    return [...words.matchAll(pageName)].map(([name]) => ({ key: name.toLowerCase().replace(/ us$/u, ""), words, gone }))
      .filter(({ key }) => about || gone && known.has(key));
  });
}

const pageTitle = (key: string) => (key === "faq" ? "FAQ" : key.charAt(0).toUpperCase() + key.slice(1)) + " page";

/** Pages, the date and the money are read from their words. The rest is matched by type and decision. */
const readFromWords = new Set<ItemType>(["pages", "deadline", "budget"]);
const answerWords = (brief: Brief) => brief.items.flatMap(({ answers }) => (answers ?? []).map(({ text }) => text));
const quoted = (item: Item) => item.evidence.map(({ quote }) => quote).join(", ");

function single(type: ItemType, title: string, old: Said[], now: Said[]): ChangeRow[] {
  const last = old.at(-1);
  // Saying an old value again is not a change. The last value that is new wins.
  const fresh = now.filter(({ key }) => !old.some((said) => said.key === key)).at(-1);
  if (fresh) return [last ? { change: "changed", type, title, was: last.words, now: fresh.words }
    : { change: "added", type, title, now: fresh.words }];
  return last ? [{ change: "unchanged", type, title, was: last.words, now: now.at(-1)?.words ?? last.words }] : [];
}

/**
 * Compares the brief before a follow-up with the brief now. `now.source` is the earlier message with their
 * new words after it. Nothing is called dropped unless they said so: silence is not removal.
 */
export function compareBriefs(before: Brief, now: Brief): ChangeRow[] {
  const added = now.source.startsWith(before.source) ? now.source.slice(before.source.length) : now.source;
  const oldTexts = [...clauses(before.source), ...answerWords(before)];
  const newTexts = clauses(added);
  const rows: ChangeRow[] = [];

  const oldPages = new Map(pages(oldTexts).filter(({ gone }) => !gone).map((said) => [said.key, said]));
  const newPages = new Map(pages(newTexts, new Set(oldPages.keys())).map((said) => [said.key, said]));
  for (const [key, old] of oldPages) {
    const said = newPages.get(key);
    rows.push({ change: said?.gone ? "dropped" : "unchanged", type: "pages", title: pageTitle(key), was: old.words, now: said?.words ?? old.words });
  }
  for (const [key, said] of newPages) {
    if (!said.gone && !oldPages.has(key)) rows.push({ change: "added", type: "pages", title: pageTitle(key), now: said.words });
  }

  rows.push(...single("deadline", "Date", dates(oldTexts), dates(newTexts)));
  rows.push(...single("budget", "Budget", values(oldTexts, money, amountKey), values(newTexts, money, amountKey)));

  const stated = (brief: Brief) => brief.items.filter((item) => !readFromWords.has(item.type) && (item.evidence.length || item.answers?.length));
  const olds = stated(before);
  for (const item of olds) {
    const was = quoted(item) || item.answers![0]!.text;
    const names = item.evidence.map(({ quote }) => quote.toLowerCase());
    const stop = newTexts.find((words) => cancel.test(words) && names.some((name) => words.toLowerCase().includes(name)));
    rows.push({ change: stop ? "dropped" : "unchanged", type: item.type, title: item.title, was, now: stop ?? was });
  }
  for (const item of stated(now)) {
    if (olds.some(({ type }) => type === item.type)) continue;
    const words = item.evidence.find(({ start }) => start >= before.source.length)?.quote ?? item.answers?.at(-1)?.text;
    // "I can pay Rs 6500" is about their budget, not a payment feature.
    const paying = words && /^pay(?:ing)?$/iu.test(words) && newTexts.some((text) => text.search(money) >= 0);
    if (words && !paying) rows.push({ change: "added", type: item.type, title: item.title, now: words });
  }
  // An answer to the same decision that now says something else.
  for (const item of now.items) {
    for (const { decisionId, text } of item.answers ?? []) {
      const old = olds.flatMap(({ answers }) => answers ?? []).find((answer) => answer.decisionId === decisionId);
      const row = old && old.text.toLowerCase() !== text.toLowerCase() && !readFromWords.has(item.type) &&
        rows.find((entry) => entry.type === item.type && entry.change === "unchanged");
      if (row) Object.assign(row, { change: "changed", was: old.text, now: text });
    }
  }
  const order: Change[] = ["added", "changed", "dropped", "unchanged"];
  return rows.sort((a, b) => order.indexOf(a.change) - order.indexOf(b.change));
}
