import { describe, expect, it } from "vitest";
import { extractWithRules } from "../extract/rules";
import { replyText } from "../reply";
import { answerDecision, buildBrief, settlesDecision } from "./buildBrief";

const read = (message: string) => buildBrief(message, extractWithRules(message));
const upkeep = (message: string) => read(message).items.filter(({ type }) => type === "upkeep");
const open = (message: string) => upkeep(message).some(({ openDecisions }) => openDecisions.includes("upkeep.who"));

describe("who keeps a website up to date, and the monthly cost", () => {
  it("is listed as missing for a website and not for other work", () => {
    expect(upkeep("Need a website for our bakery.")).toMatchObject([{ label: "missing", openDecisions: ["upkeep.who"] }]);
    expect(upkeep("Need a logo for our bakery.")).toEqual([]);
    expect(upkeep("Need 3 reels for our bakery.")).toEqual([]);
  });

  it("never pushes a costlier question out of the three", () => {
    const brief = read("Build a modern website for our bakery with online orders.");
    expect(brief.questions.map(({ id }) => id)).not.toContain("upkeep.who");
    expect(brief.laterQuestions.map(({ id }) => id)).toContain("upkeep.who");
    expect(replyText(brief)).not.toMatch(/up to date/u);
  });

  it.each([
    "Need a website. We need maintenance also.",
    "Need a website with support after launch.",
    "Need a website. Please keep it updated regularly.",
    "Need a website. You handle maintenance.",
    "Need a website. Someone should maintain it later.",
    "Need a website. Maybe we will update it ourselves.",
    "Need a website. Free maintenance chahiye.",
  ])("stays open after %s", (message) => expect(open(message)).toBe(true));

  it.each([
    "Need a website. We will update it ourselves after launch.",
    "Need a website. Please maintain it for Rs 1,500 a month.",
  ])("is settled by %s", (message) => {
    expect(upkeep(message)).toHaveLength(1);
    expect(open(message)).toBe(false);
  });

  it("does not take a loose typed answer", () => {
    for (const loose of ["yes", "later", "regularly", "as needed", "monthly", "some support", "you maintain it"]) {
      expect(settlesDecision("upkeep.who", loose), loose).toBe(false);
    }
    for (const real of ["I will update it", "You look after it for a monthly fee", "We will update it ourselves", "You, Rs 2,000 a month"]) {
      expect(settlesDecision("upkeep.who", real), real).toBe(true);
    }
    const answered = answerDecision(read("Need a website."), "upkeep.who", "I will update it");
    expect(answered.items.find(({ type }) => type === "upkeep")).toMatchObject({ openDecisions: [], place: "clear" });
  });
});
