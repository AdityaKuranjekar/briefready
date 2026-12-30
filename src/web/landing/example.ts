import { buildBrief } from "../../engine/buildBrief";
import { extractWithRules } from "../../extract/rules";
import { mask } from "../../privacy/mask";
import { displayLabel, replyText, rowTitle } from "../../reply";

/** One invented client message. Everything the page shows about it comes from the real engine. */
export const message = "Hi! I need a simple website for my bakery, with a menu and photos. Something modern. I need it ASAP, my budget is 40,000 rupees.";
export const brief = buildBrief(message, extractWithRules(message));
export const reply = replyText(brief);

export const lines = brief.items.map((item) => ({
  id: item.id,
  title: rowTitle(item),
  label: displayLabel(item).toLowerCase() as "confirmed" | "unclear" | "missing",
  ask: brief.questions.concat(brief.laterQuestions).find((question) => question.itemIds.includes(item.id))?.question,
}));

/** The message cut into plain pieces and quoted pieces, each quoted piece tied to its line in the brief. */
export const pieces = (() => {
  const quotes = brief.items.flatMap((item) => item.evidence.map((quote) => ({ ...quote, id: item.id }))).sort((a, b) => a.start - b.start);
  const cut: { text: string; id?: string }[] = [];
  let at = 0;
  for (const quote of quotes) {
    if (quote.start < at) continue;
    cut.push({ text: message.slice(at, quote.start) }, { text: message.slice(quote.start, quote.end), id: quote.id });
    at = quote.end;
  }
  return [...cut, { text: message.slice(at) }].filter((piece) => piece.text);
})();

export const privateMessage = "It’s Priya from the bakery. Call me on 98765 43210 or write to priya@example.com. You can send the bill to priya@okhdfcbank.";
export const hidden = mask(privateMessage);
