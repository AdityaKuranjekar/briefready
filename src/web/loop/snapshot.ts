import type { Brief } from "../../engine/types";
import { LIMITS, type SharedPoint, type Snapshot } from "../../loop/types";
import { mask } from "../../privacy/mask";
import { hideAll } from "../hidden/store";
import { displayLabel } from "../../reply";

/** Only what the client needs: points, their quotes and the questions. Every string is masked. */
export function toSnapshot(brief: Brief): Omit<Snapshot, "version"> {
  // A value found anywhere in the message is hidden everywhere, even where a short quote gives no clue.
  const hidden = mask(brief.source).entries;
  const safe = (text: string, limit: number) =>
    hideAll(hidden.reduce((out, { value, placeholder }) => out.split(value).join(placeholder), text)).slice(0, limit);

  const points = brief.items.slice(0, LIMITS.points).map((item): SharedPoint => {
    const quote = item.evidence[0]?.quote;
    return {
      id: item.id, title: safe(item.title, LIMITS.title), status: displayLabel(item),
      ...(quote && quote.trim() !== brief.source.trim() ? { quote: safe(quote, LIMITS.text) } : {}),
    };
  });
  const questions = brief.questions.slice(0, LIMITS.questions).map((question) => ({
    id: question.id, decisionId: question.id, ask: safe(question.ask, LIMITS.text),
    options: question.options.map((option) => safe(option, LIMITS.title)),
  }));
  return { title: safe(brief.summary || "Your project", LIMITS.title), points, questions };
}
