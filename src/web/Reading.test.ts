import { describe, expect, it } from "vitest";
import { pickPhrases } from "./Reading";

describe("pickPhrases", () => {
  it("cuts where they paused, keeps their words and says where they sit", () => {
    const source = "Hi! I need a logo for my gym, something bold.\nBudget is 15,000 rupees";
    const lines = pickPhrases(source);
    expect(lines.map(({ text }) => text)).toEqual(["Hi! I need a logo for my", "gym, something bold.", "Budget is 15,000 rupees"]);
    for (const { start, end, text } of lines) expect(source.slice(start, end).replace(/\s+/g, " ")).toBe(text);
  });

  it("keeps every word of a 9,000 character message in short pieces", () => {
    const source = ("please make our website look modern and clean ".repeat(200) + "x".repeat(500)).slice(0, 9000);
    const lines = pickPhrases(source);
    expect(Math.max(...lines.map(({ text }) => text.length))).toBeLessThanOrEqual(60);
    expect(lines.map(({ text }) => text).join("").replaceAll(" ", "")).toBe(source.replaceAll(" ", ""));
  });

  it("has nothing to show for blank text", () => {
    expect(pickPhrases("  \n ")).toEqual([]);
  });
});
