import { describe, expect, test } from "vitest";
import { extractWithRules } from "../extract/rules";
import { restoreDraft } from "../web/state";
import { answerDecision, buildBrief } from "./buildBrief";

const read = (source: string) => buildBrief(source, extractWithRules(source));

describe("one answer, one item", () => {
  const source = "Need a contact form and registration form.";
  const places = (brief: ReturnType<typeof read>) => brief.items.filter(({ type }) => type === "form").map(({ place }) => place);

  test("an answer about one form leaves the other open and still asked", () => {
    const after = answerDecision(read(source), "form.fields", "Name and phone, by email");
    expect(places(after)).toEqual(["clear", "waiting"]);
    expect([...after.questions, ...after.laterQuestions].map(({ id }) => id)).toContain("form.fields");
  });

  test("an old saved draft opens, and the second form can then be answered", () => {
    const answer = { type: "answer", id: "form.fields", value: "Name and phone, by email" };
    const open = (edits: unknown[]) => restoreDraft(JSON.stringify({ message: source, points: extractWithRules(source), edits, reply: null }));
    expect(places(open([answer]).brief!)).toEqual(["clear", "waiting"]);
    // Nothing was "too open": the question is simply about the next form now.
    expect(open([answer]).answers["form.fields"]).toBeUndefined();
    expect(places(open([answer, answer]).brief!)).toEqual(["clear", "clear"]);
  });
});
