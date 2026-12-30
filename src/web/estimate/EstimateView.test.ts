import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Brief } from "../../engine/types";
import { Estimate } from "./EstimateView";

const brief: Brief = {
  source: "Need a 3-page site and a booking form.",
  summary: "Three-page site with booking.",
  items: [
    {
      id: "c1",
      type: "pages",
      title: "3 pages",
      label: "confirmed",
      place: "clear",
      origin: "client",
      evidence: [{ start: 7, end: 18, quote: "3-page site" }],
      vagueWords: [],
      openDecisions: [],
      reason: "Stated clearly.",
    },
    {
      id: "c2",
      type: "booking",
      title: "Booking form",
      label: "unclear",
      place: "waiting",
      origin: "client",
      evidence: [{ start: 25, end: 37, quote: "booking form" }],
      vagueWords: [],
      openDecisions: ["booking.slots"],
      reason: "Slot rules are not stated.",
    },
  ],
  questions: [],
  laterQuestions: [],
  unused: [],
  rejected: [],
};

describe("Estimate", () => {
  it("renders one row per point, low/high inputs for open points, and no suggested numbers", () => {
    const html = renderToStaticMarkup(createElement(Estimate, { brief }));
    expect(html).toContain("Price sheet");
    expect(html).toContain("Kept only on this device.");
    expect(html).toContain("Hourly rate");
    expect(html).toContain("3 pages");
    expect(html).toContain("Booking form");
    expect(html).toContain("Hours for 3 pages");
    expect(html).toContain("Low hours for Booking form");
    expect(html).toContain("High hours for Booking form");
    expect(html).toContain("Copy as text");
    expect(html).not.toContain("\u2014");
    expect(html).not.toContain("\u2013");
  });

  it("handles a brief with no points", () => {
    const emptyBrief: Brief = { ...brief, items: [] };
    const html = renderToStaticMarkup(createElement(Estimate, { brief: emptyBrief }));
    expect(html).toContain("No points to price yet.");
  });
});
