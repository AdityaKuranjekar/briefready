import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { answerDecision, buildBrief, withCondition } from "../../engine/buildBrief";
import { DECISIONS } from "../../engine/decisions";
import type { ExtractedPoint } from "../../engine/types";
import { assessReadiness } from "./ready";
import { Ready } from "./ReadyView";

describe("assessReadiness", () => {
  it("returns Not yet when price-changing decisions are open", () => {
    const source = "We need a website with online ordering by 20 January. I will send text and photos and I give final approval.";
    const points: ExtractedPoint[] = [
      { type: "pages", title: "Website pages", quote: "website", settles: [] },
      { type: "ordering", title: "Online ordering", quote: "online ordering", settles: [] },
    ];
    const brief = buildBrief(source, points);
    const result = assessReadiness(brief);
    expect(result.verdict).toBe("not-yet");
    expect(result.label).toBe("Not yet");
    expect(result.summary).toMatch(/^\d+ of \d+ decisions settled$/);
    expect(result.summary).not.toContain("%");
    expect(result.reasons.some((r) => r.kind === "price")).toBe(true);
  });

  it("returns Not yet when the client's words clash", () => {
    const source =
      "Keep it simple. We need login, payments, cart, booking, chat and a blog on our home and contact pages. I will send text and photos. Due 20 January. I give final approval.";
    const points: ExtractedPoint[] = [
      {
        type: "pages",
        title: "Home and contact pages",
        quote: "home and contact pages",
        settles: [{ decisionId: "pages.list", quote: "home and contact pages" }],
      },
    ];
    const brief = buildBrief(source, points);
    const result = assessReadiness(brief);
    expect(result.verdict).toBe("not-yet");
    expect(result.reasons.some((r) => r.kind === "clash")).toBe(true);
  });

  it("returns Yes with conditions when only lower-impact decisions or conditions remain", () => {
    const source = "We need home, about and contact pages. I will send text and photos. Due 20 January.";
    const points: ExtractedPoint[] = [
      {
        type: "pages",
        title: "Home, about and contact pages",
        quote: "home, about and contact pages",
        settles: [{ decisionId: "pages.list", quote: "home, about and contact pages" }],
      },
    ];
    const brief = buildBrief(source, points);
    const result = assessReadiness(brief);
    expect(result.verdict).toBe("yes-with-conditions");
    expect(result.label).toBe("Yes with conditions");
    expect(result.settled).toBeLessThan(result.total);
    expect(result.reasons.length).toBeGreaterThan(0);

    // Adding a user condition on an open item still keeps it "Yes with conditions", never plain "Yes".
    const waiting = brief.items.find((i) => i.place === "waiting");
    expect(waiting).toBeDefined();
    const conditioned = withCondition(brief, waiting!.id, "One person approves within 2 days");
    const after = assessReadiness(conditioned);
    expect(after.verdict).toBe("yes-with-conditions");
    expect(after.reasons.some((r) => r.kind === "condition")).toBe(true);
  });

  it("returns Yes when every decision is settled and there are no clashes", () => {
    const source = "We need home, about and contact pages. I will send the text and photos. Needed by 20 January. I give the final approval.";
    const points: ExtractedPoint[] = [
      {
        type: "pages",
        title: "Home, about and contact pages",
        quote: "home, about and contact pages",
        settles: [{ decisionId: "pages.list", quote: "home, about and contact pages" }],
      },
    ];
    let brief = buildBrief(source, points);
    for (const item of brief.items) {
      for (const id of item.openDecisions) {
        const option = DECISIONS.find((d) => d.id === id)?.options[0];
        const answer = id === "deadline.date" ? "20 January 2027" : option ?? "Confirmed";
        brief = answerDecision(brief, id, answer);
      }
    }
    const result = assessReadiness(brief);
    expect(result.reasons).toEqual([]);
    expect(result.verdict).toBe("yes");
    expect(result.label).toBe("Yes");
    expect(result.settled).toBe(result.total);
    expect(result.summary).toBe(`${result.settled} of ${result.total} decisions settled`);
    expect(result.reasons).toEqual([]);
  });
});

describe("Ready component", () => {
  it("renders the heading, verdict, settled count, and reasons without percentages", () => {
    const source = "We need a website with online ordering.";
    const points: ExtractedPoint[] = [
      { type: "pages", title: "Website", quote: "website", settles: [] },
      { type: "ordering", title: "Online ordering", quote: "online ordering", settles: [] },
    ];
    const brief = buildBrief(source, points);
    const html = renderToStaticMarkup(createElement(Ready, { brief }));
    expect(html).toContain("Can I price this?");
    expect(html).toContain("Not yet");
    expect(html).toMatch(/\d+ of \d+ decisions settled/);
    expect(html).not.toContain("%");
  });
});
