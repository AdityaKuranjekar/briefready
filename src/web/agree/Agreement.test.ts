import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Brief } from "../../engine/types";
import { Agreement } from "./Agreement";

const brief: Brief = {
  source: "Need a 3-page cafe website with menu and contact form. Logo is not ready yet.",
  summary: "Cafe website with menu and contact form.",
  items: [
    {
      id: "c1",
      type: "pages",
      title: "3 pages",
      label: "confirmed",
      place: "clear",
      origin: "client",
      evidence: [{ start: 7, end: 27, quote: "3-page cafe website" }],
      vagueWords: [],
      openDecisions: [],
      reason: "Pages are listed.",
    },
    {
      id: "c2",
      type: "logo",
      title: "Logo",
      label: "unclear",
      place: "waiting",
      origin: "client",
      evidence: [{ start: 57, end: 78, quote: "Logo is not ready yet" }],
      vagueWords: [],
      openDecisions: ["logo.owner"],
      reason: "Who makes the logo is not settled.",
    },
    {
      id: "c3",
      type: "hosting",
      title: "Hosting",
      label: "missing",
      place: "waiting",
      origin: "client",
      evidence: [],
      vagueWords: [],
      openDecisions: ["hosting.owner"],
      reason: "Not mentioned yet.",
    },
  ],
  questions: [
    {
      id: "logo.owner",
      type: "logo",
      question: "Will you send the logo or should I design one?",
      ask: "Will you send the logo, or should I design one?",
      why: "Changes scope and price.",
      options: [],
      rework: 2,
      itemIds: ["c2"],
    },
  ],
  laterQuestions: [],
  unused: [],
  rejected: [],
};

describe("Agreement", () => {
  it("renders confirmed points with quotes and points still open", () => {
    const html = renderToStaticMarkup(createElement(Agreement, { brief }));

    expect(html).toContain("Scope agreement");
    expect(html).toContain("Cafe website with menu and contact form");
    expect(html).toContain("Confirmed points");
    expect(html).toContain("3 pages");
    expect(html).toContain("3-page cafe website");
    expect(html).toContain("Points still open");
    expect(html).toContain("Logo");
    expect(html).toContain("Logo is not ready yet");
    expect(html).toContain("Hosting");
    expect(html).toContain("Will you send the logo, or should I design one?");
  });

  it("renders exclusion clause, change rule, and two signature lines", () => {
    const html = renderToStaticMarkup(createElement(Agreement, { brief }));

    expect(html).toContain("Not included unless we both add it");
    expect(html).toContain("Changes to this scope");
    expect(html).toContain("Client");
    expect(html).toContain("Freelancer");
    const signatureMatches = html.match(/\bSignature\b/g) ?? [];
    expect(signatureMatches.length).toBe(2);
  });

  it("renders Print or save as PDF button and follow-up date reminder controls", () => {
    const html = renderToStaticMarkup(createElement(Agreement, { brief }));

    expect(html).toContain("Print or save as PDF");
    expect(html).toContain('type="date"');
    expect(html).toContain("Download reminder (.ics)");
  });

  it("handles a brief with all points confirmed and no open items", () => {
    const clearBrief: Brief = {
      ...brief,
      items: [brief.items[0]!],
      questions: [],
      laterQuestions: [],
    };
    const html = renderToStaticMarkup(createElement(Agreement, { brief: clearBrief }));

    expect(html).toContain("3 pages");
    expect(html).toContain("All points are confirmed.");
  });

  it("handles a brief with no confirmed points yet", () => {
    const openOnly: Brief = {
      ...brief,
      items: [brief.items[1]!],
    };
    const html = renderToStaticMarkup(createElement(Agreement, { brief: openOnly }));

    expect(html).toContain("No points are confirmed yet.");
    expect(html).toContain("Logo");
  });

  it("contains no em dashes", () => {
    const html = renderToStaticMarkup(createElement(Agreement, { brief }));
    expect(html).not.toContain("\u2014");
  });
});
