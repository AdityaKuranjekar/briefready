import { describe, expect, it } from "vitest";
import { extractWithRules } from "../extract/rules";
import { answerDecision, buildBrief } from "./buildBrief";

const source = "Hi! We need a logo for our new gym. Something bold, and we need it ASAP.";
const open = () => buildBrief(source, extractWithRules(source));
const waits = (brief: ReturnType<typeof open>, id: string) => brief.items.some((item) => item.openDecisions.includes(id));

describe("an answer the client gave and the owner accepted", () => {
  it("settles the question in the client's own words", () => {
    const { questions } = open();
    expect(questions.length).toBe(3);
    for (const { id } of questions) {
      expect(waits(answerDecision(open(), id, "As we said on the call: round badge, PNG and SVG", true), id)).toBe(false);
    }
  });

  it("still leaves it open when the words are no answer", () => {
    const { id } = open().questions[0]!;
    for (const text of ["not sure yet", "What do you think?", "modern", "  "]) expect(waits(answerDecision(open(), id, text, true), id)).toBe(true);
  });

  it("asks for a date when they only wrote ASAP", () => {
    expect(open().questions.map(({ id }) => id)).toContain("deadline.date");
  });
});
