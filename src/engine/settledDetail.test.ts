import { describe, expect, it } from "vitest";
import { buildBrief } from "./buildBrief";

const place = (text: string) => buildBrief(text, [{ title: text, type: "other", quote: text, settles: [] }]).items.find((item) => item.type === "other")?.place;

describe("a detail that already says what finished work is", () => {
  it.each(["Files in SVG and PNG", "2 rounds of changes per reel", "Three concepts, one chosen", "Done means all 5 pages live"])("settles %s", (text) => {
    expect(place(text)).toBe("clear");
  });
  it.each(["2-3 options dikhana", "2 to 3 options", "2 or 3 concepts", "Maybe 3 concepts", "3 concepts?", "No PDF please", "Some revisions", "Nice options"])("keeps %s open", (text) => {
    expect(place(text)).not.toBe("clear");
  });
});
