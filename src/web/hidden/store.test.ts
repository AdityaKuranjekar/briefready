import { describe, expect, it } from "vitest";
import { hideAll, withHidden } from "./store";

describe("withHidden", () => {
  it("never sends the word, and puts it back everywhere in the answer", async () => {
    let sent = "";
    const answer = await withHidden("A site for Sharma Bakery. Sharma Bakery is new.", "Sharma Bakery", async (text) => {
      sent = text;
      return { points: [{ quote: "site for [HIDDEN_1]", settles: [{ quote: "[HIDDEN_1] is new" }] }], mode: "ai", count: 1 };
    });
    expect(sent).not.toContain("Sharma");
    expect(answer).toEqual({ points: [{ quote: "site for Sharma Bakery", settles: [{ quote: "Sharma Bakery is new" }] }], mode: "ai", count: 1 });
  });
  it("changes nothing without words", async () => {
    expect(await withHidden("Plain text", "", async (text) => text)).toBe("Plain text");
  });
});

it("hides private details and chosen words in text that is sent out", () => {
  const sent = hideAll("Sharma Bakery, call 98765 43210 about Project Falcon", "Sharma Bakery, project falcon");
  expect(sent).not.toMatch(/sharma|falcon|98765/i);
  expect(sent).toContain("[hidden]");
});
