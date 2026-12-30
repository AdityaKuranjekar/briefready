import { describe, expect, it } from "vitest";
import { disagreements } from "./readers";

const four = (designer: string, developer = designer, client = designer, tester = designer) => ({ designer, developer, client, tester });
const split = (...list: Parameters<typeof four>) => disagreements(["soon"], { phrases: [{ index: 0, ...four(...list) }] }).length;

describe("readers", () => {
  it("treats case, filler, plurals and number words as the same", () => {
    expect(split("Ready in two days", "ready in 2 day", "Ready, in the 2 days.", "2 days ready")).toBe(0);
  });
  it("sees a different number, word or a no", () => {
    expect(split("ready in 2 days", "ready in 5 days")).toBe(1);
    expect(split("brighter colours", "add movement")).toBe(1);
    expect(split("add music", "no music")).toBe(1);
  });
  it("drops a phrase with a missing, long, priced or linked reading", () => {
    expect(split("cheap", "")).toBe(0);
    expect(split("cheap", "x".repeat(161))).toBe(0);
    expect(split("cheap", "costs Rs 500")).toBe(0);
    expect(split("cheap", "see www.example.com")).toBe(0);
    expect(disagreements(["soon"], { phrases: [{ index: 3, ...four("a", "b") }] })).toEqual([]);
    expect(disagreements(["soon"], "junk")).toEqual([]);
  });
});
