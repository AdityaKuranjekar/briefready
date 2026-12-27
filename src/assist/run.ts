/** Test helper: runs one case and returns what it found, in the shape the case expects. */
import { DECISIONS } from "../engine/decisions";
import { answersFound, contradictions, replyChecks, tasteChoices } from "./index";

export const openQuestions = (ids: string[]) => ids.map((id) => DECISIONS.find((d) => d.id === id)!);

export function run(c: { fn: string; message?: string; reply?: string; answer?: string; questions?: string[] }): unknown {
  if (c.fn === "checks") return replyChecks(c.reply!, c.message!).map((f) => f.kind + ":" + f.quote);
  if (c.fn === "contradictions") return contradictions(c.message!).map((f) => f.kind);
  if (c.fn === "taste") return tasteChoices(c.message!).map((f) => f.word.toLowerCase());
  return Object.fromEntries(answersFound(openQuestions(c.questions!), c.answer!).found.map((f) => [f.id, f.quote]));
}
