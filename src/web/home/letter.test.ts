import { describe, expect, it } from "vitest";
import { trades } from "../trades";
import { UNSURE } from "./graph";
import { letterFor, listed, openPhrases } from "./letter";

const { words } = trades.Logo;

describe("the reply letter", () => {
  it("asks all three when nothing was answered", () => {
    expect(letterFor(words, [null, null, null]).open.map(({ text }) => text)).toEqual(words.map(({ client }) => client));
  });

  it("asks only what is still open and keeps what is known", () => {
    const letter = letterFor(words, [1, UNSURE, 0]);
    expect(letter.open.map(({ phrase }) => phrase)).toEqual([1]);
    expect(listed(letter.known)).toBe("a new symbol, this week");
  });

  it("has nothing to ask once all three are read", () => {
    expect(openPhrases([0, 2, 1])).toEqual([]);
  });
});
