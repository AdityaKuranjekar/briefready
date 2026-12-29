import { describe, expect, it } from "vitest";
import { buildBrief } from "./engine/buildBrief";
import type { ExtractedPoint, ReadingDetails } from "./engine/types";
import { extractWithRules } from "./extract/rules";
import { keepClearPoints } from "./extract/run";
import saved from "./liveAnswers.json";
import { checklistText, replyText } from "./reply";

/** What Gemini really answered on the live site on 29 December 2026, saved so its mistakes stay fixed. */
const [statement, bakery, hinglish] = (saved as unknown as { message: string; points: ExtractedPoint[]; details: ReadingDetails }[])
  .map(({ message, points, details }) => buildBrief(message, keepClearPoints(points, extractWithRules(message), message), details));

describe("real answers from the model", () => {
  it("reads the statement's own example as one website, with modern and quickly unclear", () => {
    expect(checklistText(statement!)).toMatch(/^\[ \] Website \(to be confirmed: which pages\)\n\nTo be confirmed\n- Modern look\n/u);
    expect(statement!.questions.map(({ ask }) => ask)).toEqual([expect.stringMatching(/pages/iu), expect.stringMatching(/text/iu), expect.stringMatching(/date/iu)]);
    expect(replyText(statement!)).toMatch(/So you need a modern website/u);
    expect(replyText(statement!)).not.toMatch(/domain|hosting/iu);
  });
  it("asks how customers order before payment, hosting or systems", () => {
    expect(bakery!.questions[0]!.id).toBe("ordering.how");
    expect(replyText(bakery!)).not.toMatch(/domain|hosting|platform|software/iu);
  });
  it("names the website in Hinglish", () => {
    expect(checklistText(hinglish!)).toMatch(/^\[ \] Website, 4 pages/u);
    expect(replyText(hinglish!)).toMatch(/website/iu);
    expect(hinglish!.questions.map(({ id }) => id)).toEqual(["pages.list", "deadline.date"]);
    expect(replyText(hinglish!)).not.toMatch(/domain/iu);
  });
  it("keeps an unknown job whole when a word in it was not read", () => {
    const message = "Build a website and a mascot costume";
    const points = keepClearPoints([{ type: "other", title: message, quote: message, settles: [] }], extractWithRules(message), message);
    expect(points.some(({ type }) => type === "other")).toBe(true);
  });
});
