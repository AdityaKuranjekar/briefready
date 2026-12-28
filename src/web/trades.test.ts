import { describe, expect, it } from "vitest";
import { buildBrief } from "../engine/buildBrief";
import { extractWithRules } from "../extract/rules";
import { inr, standing } from "./home/prices";
import { readTrade, trades, type Trade } from "./trades";

// The page states things about each example message. These hold it to what the engine returns.
describe("home page trade examples", () => {
  for (const name of Object.keys(trades) as Trade[]) {
    const { message, words, unsaid } = trades[name];

    it(name + " marks three phrases the message really has, once each, with three readings", () => {
      for (const phrase of words.map(({ text }) => text)) {
        expect(message.split(phrase), phrase).toHaveLength(2);
      }
      expect(words.map(({ readings }) => new Set(readings).size)).toEqual([3, 3, 3]);
      for (const { ask, client } of words) expect([ask.at(-1), client.at(-1)]).toEqual(["?", "?"]);
      expect(unsaid).toHaveLength(3);
      expect(message).not.toMatch(/₹|budget/i);
    });

    it(name + " has three questions, each grown from a marked phrase, and ASAP left open", () => {
      const brief = buildBrief(message, extractWithRules(message));
      expect(brief.items.find(({ type }) => type === "deadline")?.label).toBe("unclear");
      const { questions, reply } = readTrade(name);
      expect(questions.map(({ ask }) => ask)).toEqual(brief.questions.map(({ ask }) => ask));
      expect(questions).toHaveLength(3);
      const marked: readonly string[] = words.map(({ text }) => text);
      for (const { word } of questions) expect(marked).toContain(word);
      for (const { ask } of questions) expect(reply).toContain(ask);
      expect(reply).not.toContain("₹");
    });
  }
});

describe("where a price stands among the five", () => {
  it.each([
    [5000, "None of the five said less. All five said more."],
    [7000, "None of the five said less. Four of the five said more."],
    [12000, "Two of the five said less. Two of the five said more."],
    [20000, "Four of the five said less. One of the five said more."],
    [100000, "Four of the five said less. None of the five said more."],
    [150000, "All five said less. None of the five said more."],
  ])("%i", (price, text) => expect(standing(price)).toBe(text));

  it("writes rupees the Indian way", () => expect(inr(100000)).toBe("₹1,00,000"));
});
