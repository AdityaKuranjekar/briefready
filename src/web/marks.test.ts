import { describe, expect, it } from "vitest";
import { buildBrief } from "../engine/buildBrief";
import { extractMessage } from "./extract";
import { marksFor, phraseFor } from "./marks";
import { composedReply } from "./state";

const source = "We need a short video for our gym's opening. We'll send the clips and the logo. Something catchy.";

async function read() {
  const brief = buildBrief(source, (await extractMessage(source)).points);
  const lines = composedReply(brief, []).questions;
  const marks = marksFor(brief, lines).map((mark) => ({ ...mark, words: source.slice(mark.start, mark.end) }));
  return { brief, lines, marks };
}

describe("what is marked in their message", () => {
  it("marks a phrase only when a question is about it or it is vague", async () => {
    const { marks } = await read();
    for (const mark of marks.filter(({ words }) => words.includes("send the clips"))) expect(mark.kind).toBe("clear");
    expect(marks.find(({ words }) => words.includes("catchy"))?.kind).not.toBe("clear");
  });

  it("points every question at the words it is about, or at none", async () => {
    const { brief, lines, marks } = await read();
    lines.forEach((line, at) => {
      const phrase = phraseFor(brief, line);
      expect(marks.some(({ questions }) => questions.includes(at))).toBe(phrase !== undefined);
    });
  });
});
