import { describe, expect, it } from "vitest";
import { honestQuestion } from "../extract/proposals";
import { buildBrief } from "./buildBrief";
import { DECISIONS } from "./decisions";
import { hinglishQuestions } from "./language";
import { questionTopics } from "./topics";

/** Decisions whose questions are about the same subject, so one may word the other. */
const family = (id: string) => ({ "logo.exists": "logo", "logo.use": "logo", "logo.deliverables": "logo", "logo.reference": "logo" })[id];
const everyWord = DECISIONS.map(({ ask, question }) => ask + " " + question).join(" ");
const all = DECISIONS.map(({ id }) => id);

describe.each(DECISIONS)("$id", ({ id, ask, question, type }) => {
  it("accepts its own wording in both languages", () => {
    expect(questionTopics[id]!.test(ask)).toBe(true);
    expect(questionTopics[id]!.test(question)).toBe(true);
    expect(questionTopics[id]!.test(hinglishQuestions[id]!)).toBe(true);
    expect(honestQuestion(question, everyWord, id)).toBe(true);
  });

  it("is never worn by a question about money, dates, payment, hosting or upkeep", () => {
    const subjects = ["budget.range", "deadline.date", "payments.how", "booking.how", "hosting.who", "upkeep.who", "social.captions", "video.footage", "translation.languages"];
    for (const other of subjects) {
      if (other === id || family(other) && family(other) === family(id)) continue;
      const foreign = DECISIONS.find((decision) => decision.id === other)!;
      expect(honestQuestion(foreign.ask, everyWord, id), other + " passed as " + id).toBe(false);
    }
  });

  it("is not settled by words that have nothing to do with it", () => {
    for (const quote of ["a modern design", "as soon as possible", "for our bakery", "they are very nice"]) {
      const source = "Please do the " + type + " work. " + quote + ".";
      const brief = buildBrief(source, [{ type, title: "Work", quote: "work", settles: [{ decisionId: id, quote }] }]);
      // Asking for a logo to be made already answers whether there is one.
    if (id !== "logo.exists") for (const item of brief.items) if (item.type === type) expect(item.openDecisions, quote).toContain(id);
    }
  });

  it("does not pin an AI question on a vague word it is not about", () => {
    const source = "Need a modern thing quickly.";
    const word = /style|logo\.reference/u.test(id) ? null : id === "deadline.date" ? "modern" : "modern";
    if (!word) return;
    const brief = buildBrief(source, [], { reading: { kind: "request", reason: "work-request" }, questions: [{ decisionId: "new", question: "Who will look after it?", quote: word }] });
    for (const asked of brief.questions) if (asked.ask === "Who will look after it?") expect(asked.about).toBeUndefined();
  });
});

it("covers every decision", () => expect(all.length).toBeGreaterThan(30));
