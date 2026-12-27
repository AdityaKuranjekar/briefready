import type { OpenQuestion, ReplyParts } from "./types";

const marker = /^\s*(?:\d+[.)]|[-*•])\s+/u;
const counting = /\b(?:one thing|two things|three things)\b/iu;
const counts = ["", "one thing", "two things", "three things"];
/** A closing line that only makes sense while something is being asked. */
const invitation = /\b(?:not sure|just say|no idea yet)\b/iu;

/** Splits a reply around its questions, found by their own text. The wording around them does not matter. */
export function replyParts(reply: string, questions: readonly OpenQuestion[]): ReplyParts {
  const lines = reply.split("\n");
  const idOf = (line: string) => questions.find(({ ask }) => line.includes(ask))?.id;
  const first = lines.findIndex((line) => idOf(line) !== undefined);
  if (first === -1) return { before: lines, questions: [], after: [], numbered: false };
  let next = first;
  const asked: ReplyParts["questions"] = [];
  for (let id = idOf(lines[next]!); id !== undefined; id = idOf(lines[++next] ?? "")) {
    asked.push({ id, text: lines[next]!.replace(marker, "") });
  }
  const mark = marker.exec(lines[first]!)?.[0] ?? "";
  const headed = /[:?]\s*$/u.test(lines[first - 1] ?? "");
  return {
    before: lines.slice(0, headed ? first - 1 : first), ...(headed && { heading: lines[first - 1]! }),
    questions: asked.map((question) => ({ ...question, text: /\d/u.test(mark) || !mark ? question.text : mark + question.text })),
    after: lines.slice(next), numbered: /\d/u.test(mark),
  };
}

export function replyString({ before, heading, questions, after, numbered }: ReplyParts): string {
  if (!questions.length) {
    if (heading === undefined && !after.length) return before.join("\n");
    const head = [...before];
    const rest = after.filter((line) => !invitation.test(line));
    while (head.at(-1) === "") head.pop();
    while (rest.at(-1) === "") rest.pop();
    while (rest[0] === "") rest.shift();
    return [...head, ...(head.length && rest.length ? [""] : []), ...rest].join("\n");
  }
  return [
    ...before,
    ...(heading === undefined ? [] : [heading.replace(counting, counts[questions.length] ?? "these things")]),
    ...questions.map(({ text }, index) => (numbered ? index + 1 + ". " : "") + text),
    ...after,
  ].join("\n");
}

/** Leaves one question out. `replyString` renumbers and recounts the rest. */
export function withoutQuestion(parts: ReplyParts, id: string): ReplyParts {
  return { ...parts, questions: parts.questions.filter((question) => question.id !== id) };
}
