import { describe, expect, it } from "vitest";
import { buildBrief } from "../engine/buildBrief";
import { checkDetails } from "../extract/proposals";
import { extractMessage } from "./extract";
import { extractWithRules } from "../extract/rules";
import { groupOf, marksFor, phraseFor, toneOf } from "./marks";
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

  it("keeps a hurry word marked vague beside a real date", async () => {
    const text = "Build a website quickly for our bakery. It needs Home and Menu pages. Need it before 15 February.";
    const brief = buildBrief(text, (await extractMessage(text)).points);
    const kindOf = (words: string) => marksFor(brief, []).find(({ start, end }) => text.slice(start, end).includes(words))?.kind;
    expect(kindOf("quickly")).toBe("vague");
    expect(kindOf("15 February")).toBe("clear");
  });

  it("never pins an AI question on a word it is not about", () => {
    const text = "We need a modern website for our bakery. Customers should be able to order online.";
    const brief = buildBrief(text, [
      { type: "style", title: "Modern", quote: "modern", settles: [] },
      { type: "ordering", title: "Online orders", quote: "Customers should be able to order online.", settles: [] },
    ], checkDetails(text, { questions: [
      { decisionId: "ordering.how", question: "How should customers pay when they order online?", quote: "order online" },
      { decisionId: "hosting.who", question: "Do you already have a domain and hosting?", quote: "website" },
    ], summary: "So you need a modern website for your bakery." }));
    const lines = composedReply(brief, []).questions;
    const hosting = lines.find(({ text }) => text.includes("hosting"));
    expect(hosting && phraseFor(brief, hosting)?.quote).toBe("website");
    // Asked how they order, the reply must not ask how they pay.
    expect(lines.find(({ id }) => id === "ordering.how")?.text).toContain("How should your customers order");
  });

  it("points every question at the words it is about, or at none", async () => {
    const { brief, lines, marks } = await read();
    lines.forEach((line, at) => {
      const phrase = phraseFor(brief, line);
      expect(marks.some(({ questions }) => questions.includes(at))).toBe(phrase !== undefined);
    });
  });
});

describe("the colour of a question", () => {
  it("is the status of the point it asks about, never its number", () => {
    const source = "Build a modern website quickly for our bakery. Customers should be able to order online.";
    const brief = buildBrief(source, extractWithRules(source));
    for (const question of [...brief.questions, ...brief.laterQuestions]) {
      const item = brief.items.find(({ id }) => question.itemIds.includes(id))!;
      expect(toneOf(brief, { id: question.id, text: question.ask, question })).toBe(groupOf(item));
    }
    expect(toneOf(brief, { id: "both", text: "Which matters more?" })).toBe("none");
  });
});
