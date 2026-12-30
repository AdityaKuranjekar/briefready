import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TrustPage, type TrustResult } from "./TrustPage";

const example: TrustResult = {
  ranAt: "2026-12-30T08:00:00Z",
  mode: "ai",
  model: "example-model",
  cases: 20,
  labelledBy: "Two freelancers on the team",
  measures: [
    {
      name: "Quote grounding",
      plain: "Every quote appears word for word in the client message.",
      wrong: 0,
      total: 20,
      target: 0.95,
    },
    {
      name: "Missed scope items",
      plain: "Every clear piece of work in the message is listed.",
      wrong: 3,
      total: 20,
      target: 0.9,
    },
    {
      name: "False refusals",
      plain: "Real requests are not turned away.",
      wrong: 1,
      total: 20,
      target: 0.95,
    },
  ],
  known: [
    "Mixed Hindi and English messages with typos can miss a second deliverable.",
    "Voice notes pasted without punctuation sometimes split one item into two.",
  ],
};

describe("TrustPage", () => {
  it("shows Not measured yet when no data is passed", () => {
    const html = renderToStaticMarkup(createElement(TrustPage));
    expect(html).toContain("Not measured yet");
    expect(html).not.toContain("Quote grounding");
  });

  it("shows misses first with a sentence, a count, a bar and text status", () => {
    const html = renderToStaticMarkup(createElement(TrustPage, { result: example }));
    const missedIdx = html.indexOf("Missed scope items");
    const quoteIdx = html.indexOf("Quote grounding");
    expect(missedIdx).toBeGreaterThan(-1);
    expect(quoteIdx).toBeGreaterThan(-1);
    expect(missedIdx).toBeLessThan(quoteIdx);

    expect(html).toContain("Every clear piece of work in the message is listed.");
    expect(html).toContain("3 wrong of 20");
    expect(html).toContain("0 wrong of 20");
    expect(html).toContain("Missed target");
    expect(html).toContain("Met target");
    expect(html).toContain('class="trust-bar"');
    expect(html).toContain('class="trust-target"');
  });

  it("states who labelled the cases, when it ran, and how to run it again", () => {
    const html = renderToStaticMarkup(createElement(TrustPage, { result: example }));
    expect(html).toContain("Two freelancers on the team");
    expect(html).toContain("2026-12-30");
    expect(html).toContain("example-model");
    expect(html).toContain("Run this check again");
  });

  it("lists what we still get wrong", () => {
    const html = renderToStaticMarkup(createElement(TrustPage, { result: example }));
    expect(html).toContain("What we still get wrong");
    expect(html).toContain("Mixed Hindi and English messages with typos can miss a second deliverable.");
    expect(html).toContain("Voice notes pasted without punctuation sometimes split one item into two.");
  });
});
