import { extractWithRules } from "../extract/rules";
import { buildBrief } from "./buildBrief";
import { displayLabel, replyText } from "../reply";

export type TradeCase = [message: string, work: string, required: string, forbidden: string, relativeDate?: string];

const trade = /^(?:pages|app|logo|video|social|writing|photo|other|document|translation)$/u;
const expectations = /\/[^/]+\/|\S+/gu;

export function checkTradeCase([message, types, required, forbidden, relativeDate]: TradeCase): string[] {
  const brief = buildBrief(message, extractWithRules(message));
  const questions = [...brief.questions, ...brief.laterQuestions];
  const actualTypes = [...new Set(brief.items.filter((item) => item.evidence.length &&
    trade.test(item.type)).map(({ type }) => type))].sort().join(" ");
  const expectedTypes = types.split(" ").sort().join(" ");
  // A Hinglish ask keeps the English wording of a narrowed question in `question`.
  const matches = (rule: string) => rule.startsWith("/")
    ? questions.some(({ ask, question }) => new RegExp(rule.slice(1, -1), "iu").test(ask + " " + question))
    : questions.some(({ id }) => id === rule);

  const errors = [];
  if (actualTypes !== expectedTypes) errors.push(`work: expected ${expectedTypes}, got ${actualTypes}`);
  for (const rule of required.match(expectations) ?? []) {
    if (!matches(rule)) errors.push("missing " + rule);
  }
  for (const rule of forbidden.match(expectations) ?? []) {
    if (matches(rule)) errors.push("unexpected " + rule);
  }
  if (brief.questions.length > 3) errors.push("more than three primary questions");
  for (const item of brief.items.filter(({ place }) => place === "clear")) {
    if (!item.evidence.length || item.evidence.some(({ start, end, quote }) => message.slice(start, end) !== quote)) {
      errors.push("ungrounded Clear: " + item.title);
    }
  }
  if (relativeDate) {
    if (!brief.items.some((item) => item.type === "deadline" && displayLabel(item) === "unclear" &&
        item.evidence.some(({ quote }) => quote === relativeDate))) errors.push("relative date is not quoted as Unclear");
    const date = questions.find(({ id }) => id === "deadline.date");
    if (!date?.ask.includes(`“${relativeDate}”`) || !date.ask.includes("Which date is that?")) {
      errors.push("relative date question does not quote and clarify");
    }
    if (brief.questions.includes(date!) && !replyText(brief).includes(date!.ask)) errors.push("date question omitted from reply");
  }
  return errors;
}
